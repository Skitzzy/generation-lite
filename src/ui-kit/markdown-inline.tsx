import * as React from "react";
import { isExternalUrl, sanitizeSafeUrl } from "./chat-palette-parser.ts";
import { Button } from "./primitives.tsx";

type MdBlock =
  | { readonly kind: "code"; readonly lang: string; readonly code: string }
  | { readonly kind: "heading"; readonly text: string }
  | { readonly kind: "list"; readonly items: readonly string[] }
  | { readonly kind: "paragraph"; readonly text: string };

const CODE_FENCE_RE = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
const INLINE_TOKEN_RE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\n]+\))/g;

function splitTextIntoBlocks(chunk: string): MdBlock[] {
  const blocks: MdBlock[] = [];
  const lines = chunk.split(/\r?\n/);
  let listItems: string[] = [];
  let paraLines: string[] = [];

  const flushPara = (): void => {
    const joined = paraLines.join("\n").trim();
    if (joined) blocks.push({ kind: "paragraph", text: joined });
    paraLines = [];
  };
  const flushList = (): void => {
    if (listItems.length > 0) blocks.push({ kind: "list", items: listItems });
    listItems = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushPara();
      flushList();
      continue;
    }
    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushPara();
      flushList();
      blocks.push({ kind: "heading", text: headingMatch[1] });
      continue;
    }
    const listMatch = trimmed.match(/^(?:[-*]|\d+\.)\s+(.+)$/);
    if (listMatch) {
      flushPara();
      listItems.push(listMatch[1]);
      continue;
    }
    flushList();
    paraLines.push(rawLine);
  }
  flushPara();
  flushList();
  return blocks;
}

function parseMarkdownBlocks(input: string): readonly MdBlock[] {
  const blocks: MdBlock[] = [];
  let cursor = 0;
  CODE_FENCE_RE.lastIndex = 0;
  let match = CODE_FENCE_RE.exec(input);
  while (match !== null) {
    const before = input.slice(cursor, match.index);
    if (before.trim()) blocks.push(...splitTextIntoBlocks(before));
    blocks.push({ kind: "code", lang: match[1] || "text", code: (match[2] ?? "").replace(/\r?\n$/, "") });
    cursor = match.index + match[0].length;
    match = CODE_FENCE_RE.exec(input);
  }
  const tail = input.slice(cursor);
  if (tail.trim()) blocks.push(...splitTextIntoBlocks(tail));
  return blocks;
}

function renderMarkdownLink(token: string, keyIdx: number): React.ReactNode {
  const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  const label = linkMatch?.[1] ?? token;
  const safeUrl = linkMatch?.[2] ? sanitizeSafeUrl(linkMatch[2]) : null;
  if (!safeUrl) return label;
  const external = isExternalUrl(safeUrl);
  return (
    <a
      key={keyIdx}
      className="gl-md-link"
      href={safeUrl}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
    >
      {label}
    </a>
  );
}

function renderInlineToken(token: string, keyIdx: number): React.ReactNode {
  if (token.startsWith("**") && token.endsWith("**")) {
    return <strong key={keyIdx}>{token.slice(2, -2)}</strong>;
  }
  if (token.startsWith("`") && token.endsWith("`")) {
    return (
      <code key={keyIdx} className="gl-md-inline-code">
        {token.slice(1, -1)}
      </code>
    );
  }
  return renderMarkdownLink(token, keyIdx);
}

function renderInlineSpans(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  INLINE_TOKEN_RE.lastIndex = 0;
  let match = INLINE_TOKEN_RE.exec(text);
  let keyIdx = 0;

  while (match !== null) {
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    keyIdx += 1;
    nodes.push(renderInlineToken(match[0], keyIdx));
    cursor = match.index + match[0].length;
    match = INLINE_TOKEN_RE.exec(text);
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function CodeFenceCard({ lang, code }: { readonly lang: string; readonly code: string }): React.JSX.Element {
  const [copied, setCopied] = React.useState(false);

  function handleCopy(): void {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="gl-md-code-block">
      <div className="gl-md-code-head">
        <span className="gl-md-code-lang">{lang}</span>
        <Button variant="ghost" size="sm" onClick={handleCopy}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="gl-md-code-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function MarkdownInline({ text }: { readonly text: string }): React.JSX.Element {
  const blocks = React.useMemo(() => parseMarkdownBlocks(text), [text]);
  return (
    <div className="gl-md-root">
      {blocks.map((block, idx) => {
        if (block.kind === "code") {
          return <CodeFenceCard key={idx} lang={block.lang} code={block.code} />;
        }
        if (block.kind === "heading") {
          return (
            <p key={idx} className="gl-md-heading">
              {renderInlineSpans(block.text)}
            </p>
          );
        }
        if (block.kind === "list") {
          return (
            <ul key={idx} className="gl-md-list">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInlineSpans(item)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} className="gl-pe-chat-text">
            {renderInlineSpans(block.text)}
          </p>
        );
      })}
    </div>
  );
}
