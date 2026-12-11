// Markdown parsing shared by the on-screen renderer (ui/Markdown.tsx) and the
// PDF export, so a PDF reads exactly like the notes do in TORU.

export interface ListNode {
  ordered: boolean;
  start: number;
  items: { text: string; children: ListNode[] }[];
}

export type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; list: ListNode }
  | { kind: 'code'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'hr' };

interface ListLine {
  indent: number;
  ordered: boolean;
  num: number;
  text: string;
}

const LIST_RE = /^(\s*)([-*+•]|\d+[.)])\s+(.*)$/;
export const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
export const HR_RE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const BLOCK_START_RE = /^\s{0,3}(#{1,6}\s|```|>)/;

function buildList(lines: ListLine[], start: number, indent: number): [ListNode, number] {
  const node: ListNode = { ordered: lines[start].ordered, start: lines[start].num, items: [] };
  let i = start;
  while (i < lines.length && lines[i].indent >= indent) {
    const line = lines[i];
    if (line.indent > indent) {
      const [child, next] = buildList(lines, i, line.indent);
      if (!node.items.length) node.items.push({ text: '', children: [] });
      node.items[node.items.length - 1].children.push(child);
      i = next;
      continue;
    }
    node.items.push({ text: line.text, children: [] });
    i++;
  }
  return [node, i];
}

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    if (/^\s*```/.test(line)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      blocks.push({ kind: 'code', text: buf.join('\n') });
      continue;
    }

    const heading = line.match(HEADING_RE);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] });
      i++;
      continue;
    }

    if (HR_RE.test(line)) {
      blocks.push({ kind: 'hr' });
      i++;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
      blocks.push({ kind: 'quote', text: buf.join(' ') });
      continue;
    }

    if (LIST_RE.test(line)) {
      const items: ListLine[] = [];
      while (i < lines.length) {
        const l = lines[i];
        const m = l.match(LIST_RE);
        if (m) {
          items.push({
            indent: m[1].replace(/\t/g, '    ').length,
            ordered: /\d/.test(m[2]),
            num: parseInt(m[2], 10) || 1,
            text: m[3],
          });
          i++;
          continue;
        }
        if (!l.trim()) {
          // A blank line continues the list only if another item follows.
          let j = i + 1;
          while (j < lines.length && !lines[j].trim()) j++;
          if (j < lines.length && LIST_RE.test(lines[j])) {
            i = j;
            continue;
          }
          break;
        }
        if (/^\s+\S/.test(l) && items.length) {
          items[items.length - 1].text += ` ${l.trim()}`; // wrapped continuation line
          i++;
          continue;
        }
        break;
      }
      let k = 0;
      while (k < items.length) {
        const [list, next] = buildList(items, k, items[k].indent);
        blocks.push({ kind: 'list', list });
        k = next;
      }
      continue;
    }

    const buf = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !LIST_RE.test(lines[i]) && !BLOCK_START_RE.test(lines[i])) {
      buf.push(lines[i++].trim());
    }
    blocks.push({ kind: 'paragraph', text: buf.join(' ') });
  }
  return blocks;
}

/** A run of inline text with its formatting (nested bold/italic are flattened into flags). */
export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  link?: string;
}

/** Inline Markdown → runs: `code`, **bold**, __bold__, *italic*, _italic_, [link](https://…). */
export function parseInline(text: string, inherited: Omit<InlineRun, 'text'> = {}): InlineRun[] {
  const re =
    /`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)(.+?)\*(?!\*)|(?<!\w)_(?!\s)(.+?)_(?!\w)|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  const out: InlineRun[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ ...inherited, text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ ...inherited, text: m[1], code: true });
    else if (m[2] !== undefined || m[3] !== undefined) out.push(...parseInline(m[2] ?? m[3], { ...inherited, bold: true }));
    else if (m[4] !== undefined || m[5] !== undefined) out.push(...parseInline(m[4] ?? m[5], { ...inherited, italic: true }));
    else if (m[6] !== undefined) out.push(...parseInline(m[6], { ...inherited, link: m[7] }));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ ...inherited, text: text.slice(last) });
  return out;
}
