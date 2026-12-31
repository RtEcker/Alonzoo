import { useState } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"

import type { ZooImage } from "@/lib/chat"

// Markers become links by name, because markdown may re-encode the real picture links
const IMAGE_LINK = "zoo-image:"

function Picture({ name, image }: { name: string; image: ZooImage }) {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <span className="block opacity-85">
        (The picture of {name} couldn&apos;t be loaded.)
      </span>
    )
  }
  return (
    <span className="my-3 block w-64 max-w-full">
      <img
        src={image.url}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full rounded-lg border bg-white"
      />
      {image.credit && (
        <span className="mt-1 block text-xs opacity-85">
          Photo: {image.credit}
        </span>
      )}
    </span>
  )
}

/** The guide's answer: markdown, with [[image: name]] markers shown as pictures. */
export function Reply({
  text,
  images,
}: {
  text: string
  images: Record<string, ZooImage>
}) {
  const markdown = text.replace(
    /\[\[image:\s*(.+?)\]\]/g,
    (_, name: string) => {
      const image = images[name.trim().toLowerCase()]
      return image
        ? `\n\n![${name.trim()}](${IMAGE_LINK}${encodeURIComponent(name.trim().toLowerCase()).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"))})\n\n`
        : ""
    }
  )

  return (
    <div className="flex flex-col gap-3 [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) =>
          /^https?:/i.test(url) || url.startsWith(IMAGE_LINK) ? url : ""
        }
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-3"
            >
              {children}
            </a>
          ),
          // only show pictures from the gift shop or the photographer
          img: ({ src, alt }) => {
            const image = src?.startsWith(IMAGE_LINK)
              ? images[decodeURIComponent(src.slice(IMAGE_LINK.length))]
              : undefined
            return image ? <Picture name={alt ?? ""} image={image} /> : null
          },
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  )
}
