import { Fragment, type ReactNode } from "react";

/**
 * Safe article renderer for blog posts written as plain text. Supports:
 *   ## Heading / ### Subheading, "- " and "1. " list items, blank-line paragraphs,
 *   **bold**, _italic_ and [link text](https://example.com).
 * Everything becomes React text nodes — no HTML from the database is ever injected.
 */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)|(?<![\w])_([^_\n]+)_(?![\w])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={`${key}-b${i}`}>{m[1]}</strong>);
    else if (m[4]) out.push(<em key={`${key}-i${i}`}>{m[4]}</em>);
    else {
      const href = m[3]!;
      const external = href.startsWith("http");
      out.push(
        <a key={`${key}-a${i}`} href={href} className="font-medium text-primary underline underline-offset-4" {...(external ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}>
          {m[2]}
        </a>,
      );
    }
    last = m.index + m[0].length;
    i++;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function ArticleBody({ content }: { content: string }) {
  const blocks = content.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="space-y-4 text-[15px] leading-7 text-foreground">
      {blocks.map((block, bi) => {
        const key = `b${bi}`;
        if (block.startsWith("### ")) return <h3 key={key} className="pt-2 text-lg font-semibold">{inline(block.slice(4), key)}</h3>;
        if (block.startsWith("## ")) return <h2 key={key} className="pt-4 text-xl font-semibold tracking-tight">{inline(block.slice(3), key)}</h2>;
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*[-*] /.test(l))) {
          return (
            <ul key={key} className="list-disc space-y-1.5 pl-6">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*[-*] /, ""), `${key}-${li}`)}</li>
              ))}
            </ul>
          );
        }
        if (lines.every((l) => /^\s*\d+[.)] /.test(l))) {
          return (
            <ol key={key} className="list-decimal space-y-1.5 pl-6">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*\d+[.)] /, ""), `${key}-${li}`)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={key}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li ? <br /> : null}
                {inline(l, `${key}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

/** Rough reading time at ~200 words per minute (minimum 1). */
export function readingMinutes(content: string): number {
  return Math.max(1, Math.round(content.split(/\s+/).filter(Boolean).length / 200));
}
