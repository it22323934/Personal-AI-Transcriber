// A small Markdown renderer that builds React elements directly (no
// innerHTML), so model output can never inject markup into the extension.
import type { ReactNode } from 'react';
import { HEADING_RE, HR_RE, parseMarkdown, type ListNode } from '../lib/markdown';

function renderInline(text: string): ReactNode[] {
  // code | **bold** | __bold__ | *italic* | _italic_ | [link](https://…)
  const re =
    /`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)(.+?)\*(?!\*)|(?<!\w)_(?!\s)(.+?)_(?!\w)|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<code key={key++}>{m[1]}</code>);
    else if (m[2] !== undefined || m[3] !== undefined) out.push(<strong key={key++}>{renderInline(m[2] ?? m[3])}</strong>);
    else if (m[4] !== undefined || m[5] !== undefined) out.push(<em key={key++}>{renderInline(m[4] ?? m[5])}</em>);
    else if (m[6] !== undefined)
      out.push(
        <a key={key++} href={m[7]} target="_blank" rel="noreferrer">
          {renderInline(m[6])}
        </a>,
      );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function renderList(list: ListNode, key: number): ReactNode {
  const items = list.items.map((item, i) => (
    <li key={i}>
      {renderInline(item.text)}
      {item.children.map((child, j) => renderList(child, j))}
    </li>
  ));
  return list.ordered ? (
    <ol key={key} start={list.start}>
      {items}
    </ol>
  ) : (
    <ul key={key}>{items}</ul>
  );
}

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const blocks = parseMarkdown(text);
  return (
    <div className={`md ${className}`}>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case 'heading': {
            const Tag = `h${Math.min(b.level, 4)}` as 'h1' | 'h2' | 'h3' | 'h4';
            return <Tag key={i}>{renderInline(b.text)}</Tag>;
          }
          case 'paragraph':
            return <p key={i}>{renderInline(b.text)}</p>;
          case 'list':
            return renderList(b.list, i);
          case 'code':
            return (
              <pre key={i}>
                <code>{b.text}</code>
              </pre>
            );
          case 'quote':
            return <blockquote key={i}>{renderInline(b.text)}</blockquote>;
          case 'hr':
            return <hr key={i} />;
        }
      })}
    </div>
  );
}

/** First sentence-ish line of a summary, stripped of Markdown, for list previews. */
export function summaryPreview(summary: string | undefined, max = 220): string {
  if (!summary) return '';
  for (const raw of summary.split('\n')) {
    const line = raw.trim();
    if (!line || HEADING_RE.test(line) || HR_RE.test(line)) continue;
    const plain = line
      .replace(/^([-*+•]|\d+[.)])\s+/, '')
      .replace(/[*_`]/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim();
    if (plain) return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
  }
  return '';
}
