# Alonzoo

A virtual zoo run by a team of AI agents. Visitors chat with Artemis, the zoo guide, who passes each question to the right team member:

![A visit to Alonzoo: showing the ticket, meeting the elephant family, buying a plush and a mug, and asking for a photo](docs/alonzoo.gif)

| Agent | What it does |
| --- | --- |
| Zookeeper | Knows every animal at Alonzoo, and can tell you stories about them. |
| Zoologist | Will answer any scientific questions about animals. |
| Photographer | Will show you a wildlife photo of your choosing. |
| Salesperson | Will help you browse the shop and make a purchase (no real payments). |

The agents are built with [Deep Agents](https://github.com/langchain-ai/deepagents) and LangChain in `Alonzoo.ipynb`. The chat page uses React and shadcn/ui, with a small FastAPI server in between.

## Run it

You need Python, [Node.js](https://nodejs.org) and an [OpenAI API key](https://platform.openai.com/api-keys). These commands are for macOS and Linux:

```bash
git clone https://github.com/RtEcker/Alonzoo.git
cd Alonzoo

python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

cd web
npm install
npm run build
cd ..

.venv/bin/python server.py
```

Then open http://localhost:8000. The ticket price is one OpenAI API key.

Built and tested with Python 3.14 and Node.js 26 on macOS.

## About your API key

- The key goes from the page to the server on your own computer, which uses it to talk to OpenAI. It's kept in memory only, and forgotten when the server stops.
- Your questions are billed to your OpenAI account.
- To skip the ticket question, put `OPENAI_API_KEY=your-key` in a file named `.env`. Git ignores that file.
- The server is meant for one person on their own computer. Everyone using it would share the same key, so don't host it publicly as it is.

## Files

- `Alonzoo.ipynb`: the agents, their tools and prompts
- `server.py`: connects the chat page to the agents, and prints their calls in the terminal
- `web/`: the chat page
- `zoo_animals_list.xlsx`, `alonzoo_gift_shop.xlsx`: the animals and the shop's stock
- `zoo_wiki/`: the zookeeper's saved stories
