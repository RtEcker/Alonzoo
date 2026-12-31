"""Alonzoo web app: connects the chat page in web/ to the zoo_guide agent in Alonzoo.ipynb.

Run it with:  .venv/bin/python server.py   and open http://localhost:8000

The page asks for an OpenAI API key (the "ticket") before the visit starts. The key is kept
in memory only, and forgotten when the server stops. To skip the question on your own
computer, put OPENAI_API_KEY=... in a file named .env (git ignores it).
"""
import getpass
import json
import os
import re
import threading
import traceback
from pathlib import Path

import openai
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from langchain_core.callbacks import BaseCallbackHandler
from pydantic import BaseModel, SecretStr

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)  # the notebook opens its spreadsheets by relative path


def load_env() -> None:
    """Read KEY=value lines from .env. Variables that are already set win."""
    env_file = ROOT / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        key, separator, value = line.partition("=")
        if separator and not key.strip().startswith("#"):
            os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


def load_notebook(key: str) -> dict:
    """Run the notebook's code cells, stopping once zoo_guide exists.
    Cells below it (your own experiments) are not run."""
    getpass.getpass = lambda *args, **kwargs: key  # the notebook asks for the key: hand it over

    notebook = json.loads((ROOT / "Alonzoo.ipynb").read_text(encoding="utf-8"))
    names: dict = {"__name__": "alonzoo_notebook"}
    for number, cell in enumerate(notebook["cells"], start=1):
        if cell["cell_type"] == "code":
            exec(compile("".join(cell["source"]), f"Alonzoo.ipynb cell {number}", "exec"), names)
            if "zoo_guide" in names:
                return names
    raise RuntimeError("Alonzoo.ipynb doesn't define zoo_guide.")


load_env()
# Everything the notebook defines. None until someone shows a ticket.
zoo = load_notebook(os.environ["OPENAI_API_KEY"]) if os.environ.get("OPENAI_API_KEY") else None
gate = threading.Lock()  # one ticket is checked at a time
app = FastAPI()


class Ticket(BaseModel):
    key: SecretStr  # shown as ********** if it's ever printed


@app.get("/api/ticket")
def has_ticket() -> dict:
    return {"admitted": zoo is not None}


@app.post("/api/ticket")
def check_ticket(ticket: Ticket) -> dict:
    """Check the key with OpenAI (listing models is free), then open the zoo with it."""
    global zoo
    key = ticket.key.get_secret_value().strip()
    if not key or not key.isascii() or any(c.isspace() for c in key):
        raise HTTPException(400, "That doesn't look like an OpenAI API key. Please check it and try again.")
    with gate:
        try:
            openai.OpenAI(api_key=key, timeout=15, max_retries=1).models.list()
        except openai.AuthenticationError:
            raise HTTPException(401, "OpenAI didn't accept this key. Please check it and try again.") from None
        except openai.PermissionDeniedError:
            pass  # a restricted key may not list models, but can still work for the chat
        except openai.APIError:
            raise HTTPException(502, "I couldn't check the key with OpenAI. Please try again in a moment.") from None
        try:
            zoo = load_notebook(key)
        except Exception:
            traceback.print_exc()
            raise HTTPException(500, "The zoo couldn't open. The terminal shows what went wrong.") from None
    return {"admitted": True}


class Question(BaseModel):
    message: str
    thread_id: str  # one per visit, so the guide remembers the conversation


def find_images(text: str) -> dict:
    """The picture and credit for every [[image: name]] marker in the text."""
    available = zoo["shop_images"]() | zoo["PHOTOS"]
    wanted = {name.strip().lower() for name in re.findall(r"\[\[image:\s*(.+?)\]\]", text)}
    return {name: available[name] for name in wanted if name in available}


class CallLog(BaseCallbackHandler):
    """Print every call the agents make, and what came back, in the terminal."""

    def __init__(self):
        self.agent = {}  # run id -> the agent it belongs to
        self.tool = {}  # run id -> tool name

    def on_chain_start(self, serialized, inputs, *, run_id, parent_run_id=None, **kwargs):
        self.agent[run_id] = self.agent.get(parent_run_id, "guide")

    def on_chat_model_start(self, serialized, messages, *, run_id, parent_run_id=None, **kwargs):
        self.agent[run_id] = self.agent.get(parent_run_id, "guide")

    def on_llm_end(self, response, *, run_id, **kwargs):
        # web searches run inside the model's reply, not as a separate tool
        for block in response.generations[0][0].message.content_blocks:
            if block["type"] == "server_tool_call":
                self.show(f"{self.agent.get(run_id, 'guide')} -> {block.get('name')}", block.get("args"))

    def on_tool_start(self, serialized, input_str, *, run_id, parent_run_id=None, inputs=None, **kwargs):
        caller = self.agent.get(parent_run_id, "guide")
        name = self.tool[run_id] = serialized["name"]
        inputs = inputs or {}
        if name == "task":  # the guide passing a request to a team member
            self.agent[run_id] = self.tool[run_id] = inputs.get("subagent_type", "team")
            self.show(f"{caller} -> {self.agent[run_id]}", inputs.get("description"))
        else:
            self.agent[run_id] = "zookeeper" if name == "ask_zookeeper" else caller
            self.show(f"{caller} -> {name}", inputs or input_str)

    def on_tool_end(self, output, *, run_id, parent_run_id=None, **kwargs):
        if update := getattr(output, "update", None):  # a team member's reply comes wrapped
            output = update["messages"][-1]
        self.show(f"{self.agent.get(parent_run_id, 'guide')} <- {self.tool.get(run_id)}", getattr(output, "text", output))

    def on_tool_error(self, error, *, run_id, **kwargs):
        self.show(f"{self.tool.get(run_id)} FAILED", repr(error))

    @staticmethod
    def show(title, details):
        details = str(details)
        if len(details) > 1500:
            details = details[:1500] + " ..."
        print(f"\n[{title}]\n{details}", flush=True)


def answer(question: Question):
    """Yield one JSON line per event: who the guide is asking, then the reply."""
    global zoo

    def event(**data) -> str:
        return json.dumps(data) + "\n"

    if zoo is None:  # for example, the server was restarted during a visit
        yield event(type="ticket", text="Your ticket has expired. Please show your key again.")
        return

    print(f"\n{'=' * 60}\n[visitor] {question.message}", flush=True)
    try:
        last = None
        for state in zoo["zoo_guide"].stream(
            {"messages": [{"role": "user", "content": question.message}]},
            config={"configurable": {"thread_id": question.thread_id}, "callbacks": [CallLog()]},
            stream_mode="values",
        ):
            last = state["messages"][-1]
            for call in getattr(last, "tool_calls", None) or []:
                if call["name"] == "task":
                    yield event(type="status", who=call["args"].get("subagent_type", "team"))

        if last is None or last.type != "ai" or not last.text.strip():
            yield event(type="error", text="The guide didn't come up with an answer. Please try asking again.")
        else:
            CallLog.show("guide -> visitor", last.text)
            yield event(type="reply", text=last.text, images=find_images(last.text))
    except openai.AuthenticationError:
        zoo = None
        yield event(type="ticket", text="OpenAI no longer accepts this key. Please try another one.")
    except openai.RateLimitError as error:
        if error.code == "insufficient_quota":
            zoo = None
            yield event(type="ticket", text="This key has no credit left. Add credit at OpenAI, or try another key.")
        else:
            yield event(type="error", text="It's very busy right now. Please wait a moment and ask again.")
    except Exception:
        traceback.print_exc()  # details go to the terminal, not to the visitor
        yield event(type="error", text="Something went wrong while asking the guide. Please try again.")


@app.post("/api/chat")
def chat(question: Question):
    return StreamingResponse(answer(question), media_type="application/x-ndjson")


if (ROOT / "web" / "dist").exists():
    app.mount("/", StaticFiles(directory=ROOT / "web" / "dist", html=True))


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", 8000)))
