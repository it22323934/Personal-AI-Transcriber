// ExportDoc → Markdown. Overview tables link to the lecture files with
// relative paths, so the export browses nicely in VS Code, Obsidian or GitHub.
import { transcriptLine, type ExportDoc, type Part } from './exportPlan';

/** Pushes headings down `by` levels so a section's own headings nest under ours. */
export function demoteHeadings(markdown: string, by: number): string {
  if (!by) return markdown;
  return markdown.replace(/^(\s{0,3})(#{1,6})(?=\s)/gm, (_, indent: string, hashes: string) => indent + '#'.repeat(Math.min(6, hashes.length + by)));
}

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

/** A relative link target: each folder/file name URL-encoded, parentheses too. */
const href = (path: string[], ext: string) =>
  path.map((p) => encodeURIComponent(p).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/') + `.${ext}`;

function partToMarkdown(part: Part): string {
  switch (part.kind) {
    case 'heading':
      return `${'#'.repeat(part.level)} ${part.text}`;
    case 'meta':
      return `*${part.text}*`;
    case 'markdown':
      return demoteHeadings(part.text, part.demote);
    case 'transcript':
      return part.segments
        .map((s) => {
          const { time, text } = transcriptLine(s);
          return `**[${time}]** ${text}`;
        })
        .join('\n\n');
    case 'question':
      return part.text
        .split('\n')
        .map((line, i) => `> ${i === 0 ? '**Q:** ' : ''}${line}`)
        .join('\n');
    case 'empty':
      return `_${part.text}_`;
    case 'contents': {
      const withFiles = part.rows.some((r) => r.links.length);
      const head = withFiles ? '| # | Lecture | Date | Length | Files |\n|---|---|---|---|---|' : '| # | Lecture | Date | Length |\n|---|---|---|---|';
      const rows = part.rows.map((r) => {
        const cells = [r.number, cell(r.title), cell(r.date), cell(r.length)];
        if (withFiles) cells.push(r.links.map((l) => `[${cell(l.label)}](${href(l.path, 'md')})`).join(' · ') || '—');
        return `| ${cells.join(' | ')} |`;
      });
      return `## Lectures\n\n${head}\n${rows.join('\n')}`;
    }
  }
}

export function docToMarkdown(doc: ExportDoc): string {
  const out = [`# ${doc.title}`, `*${doc.subtitle}*`, ...doc.parts.map(partToMarkdown)];
  return `${out.join('\n\n')}\n`;
}
