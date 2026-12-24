// ExportDoc → PDF, typeset in the browser with pdfmake (Roboto). The Markdown
// is parsed by the same parser the app uses on screen, so a PDF reads like
// the notes do in TORU. pdfmake (~2 MB with its font) is loaded only when a
// PDF is first exported.
import type { Content, ContentText, CustomTableLayout, StyleDictionary, TDocumentDefinitions } from 'pdfmake/interfaces';
import { transcriptLine, type ExportDoc, type Part } from './exportPlan';
import { parseInline, parseMarkdown, type ListNode } from './markdown';

// Print palette: TORU's light theme.
const INK = '#1f1e1a';
const MUTED = '#75736a';
const ACCENT = '#56690f';
const LIME = '#c4d64a';
const PAPER = '#f4f3ee';
const RULE = '#e1e0d8';
const PAGE_WIDTH = 595.28; // A4
const MARGIN_X = 56;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

interface PdfMake {
  createPdf(definition: TDocumentDefinitions): { getBuffer(callback: (buffer: Uint8Array) => void): void };
  vfs?: unknown;
  addVirtualFileSystem?(vfs: unknown): void;
}

let loading: Promise<PdfMake> | null = null;

function loadPdfMake(): Promise<PdfMake> {
  loading ??= (async () => {
    const [pdfMakeModule, vfsModule] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')]);
    const pdfMake = ((pdfMakeModule as { default?: unknown }).default ?? pdfMakeModule) as PdfMake;
    const vfs = (vfsModule as { default?: unknown }).default ?? vfsModule;
    if (pdfMake.addVirtualFileSystem) pdfMake.addVirtualFileSystem(vfs);
    else pdfMake.vfs = vfs;
    return pdfMake;
  })();
  return loading;
}

const STYLES: StyleDictionary = {
  eyebrow: { fontSize: 8, bold: true, color: ACCENT, characterSpacing: 1.2 },
  title: { fontSize: 22, bold: true, color: INK, lineHeight: 1.1, margin: [0, 4, 0, 4] },
  subtitle: { fontSize: 9.5, color: MUTED },
  h1: { fontSize: 20, bold: true, color: INK, margin: [0, 0, 0, 8] },
  h2: { fontSize: 15, bold: true, color: INK, margin: [0, 16, 0, 6] },
  h3: { fontSize: 12.5, bold: true, color: INK, margin: [0, 12, 0, 4] },
  h4: { fontSize: 11, bold: true, color: INK, margin: [0, 9, 0, 3] },
  meta: { fontSize: 9.5, color: MUTED, margin: [0, 0, 0, 8] },
  paragraph: { margin: [0, 0, 0, 7] },
  empty: { italics: true, color: MUTED, margin: [0, 4, 0, 8] },
  time: { fontSize: 8.5, color: MUTED },
  th: { fontSize: 8.5, bold: true, color: MUTED },
  td: { fontSize: 9.5 },
};

// ------------------------------------------------------------------ inline

function inline(text: string): ContentText['text'] {
  return parseInline(text).map((run) => ({
    text: run.text,
    ...(run.bold ? { bold: true } : {}),
    ...(run.italic ? { italics: true } : {}),
    ...(run.code ? { background: PAPER, fontSize: 9.5 } : {}),
    ...(run.link ? { link: run.link, color: ACCENT, decoration: 'underline' as const } : {}),
  }));
}

// ---------------------------------------------------------------- markdown

const headingStyle = (level: number) => (level <= 2 ? 'h2' : level === 3 ? 'h3' : 'h4');

function list(node: ListNode): Content {
  const items: Content[] = node.items.map((item) =>
    item.children.length ? { stack: [{ text: inline(item.text) }, ...item.children.map(list)] } : { text: inline(item.text) },
  );
  return node.ordered
    ? { ol: items, start: node.start, markerColor: MUTED, margin: [0, 0, 0, 7] }
    : { ul: items, markerColor: MUTED, margin: [0, 0, 0, 7] };
}

/** A single-cell table with a coloured left rule: quotes, questions, code. */
function panel(content: Content, opts: { rule?: string; fill?: string } = {}): Content {
  const layout: CustomTableLayout = {
    hLineWidth: () => 0,
    vLineWidth: (i) => (i === 0 && opts.rule ? 2.5 : 0),
    vLineColor: () => opts.rule ?? RULE,
    fillColor: () => opts.fill ?? null,
    paddingLeft: () => 10,
    paddingRight: () => 10,
    paddingTop: () => 6,
    paddingBottom: () => 6,
  };
  return { table: { widths: ['*'], body: [[content]] }, layout, margin: [0, 2, 0, 9] };
}

function markdownBlocks(markdown: string, demote: number): Content[] {
  return parseMarkdown(markdown).map((block): Content => {
    switch (block.kind) {
      case 'heading':
        return { text: inline(block.text), style: headingStyle(block.level + demote) };
      case 'paragraph':
        return { text: inline(block.text), style: 'paragraph' };
      case 'list':
        return list(block.list);
      case 'code':
        return panel({ text: block.text, fontSize: 9, preserveLeadingSpaces: true }, { fill: PAPER });
      case 'quote':
        return panel({ text: inline(block.text), italics: true, color: MUTED }, { rule: LIME });
      case 'hr':
        return rule(6);
    }
  });
}

function rule(space: number, color = RULE, width = 0.75): Content {
  return {
    canvas: [{ type: 'line', x1: 0, y1: 0, x2: CONTENT_WIDTH, y2: 0, lineWidth: width, lineColor: color }],
    margin: [0, space, 0, space],
  };
}

// ------------------------------------------------------------------- parts

function partContent(part: Part): Content[] {
  switch (part.kind) {
    case 'heading':
      return [{ text: part.text, style: `h${part.level}`, ...(part.newPage ? { pageBreak: 'before' as const } : {}) }];
    case 'meta':
      return [{ text: part.text, style: 'meta' }];
    case 'markdown':
      return markdownBlocks(part.text, part.demote);
    case 'empty':
      return [{ text: part.text, style: 'empty' }];
    case 'question':
      return [panel({ text: inline(part.text), bold: true }, { rule: LIME, fill: PAPER })];
    case 'transcript':
      return [
        {
          table: {
            widths: [36, '*'],
            body: part.segments.map((s) => {
              const { time, text } = transcriptLine(s);
              return [
                { text: time, style: 'time', margin: [0, 1.5, 0, 0] },
                { text, lineHeight: 1.4 },
              ];
            }),
          },
          layout: {
            hLineWidth: () => 0,
            vLineWidth: () => 0,
            paddingLeft: () => 0,
            paddingRight: (i) => (i === 0 ? 8 : 0),
            paddingTop: () => 3,
            paddingBottom: () => 3,
          },
        },
      ];
    case 'contents':
      return [
        { text: 'Lectures', style: 'h2' },
        {
          table: {
            headerRows: 1,
            widths: [22, '*', 'auto', 'auto'],
            body: [
              [
                { text: '#', style: 'th' },
                { text: 'Lecture', style: 'th' },
                { text: 'Date', style: 'th' },
                { text: 'Length', style: 'th' },
              ],
              ...part.rows.map((r) => [
                { text: r.number, style: 'td', color: MUTED },
                { text: r.title, style: 'td' },
                { text: r.date, style: 'td', color: MUTED },
                { text: r.length, style: 'td', color: MUTED },
              ]),
            ],
          },
          layout: {
            hLineWidth: (i, node) => (i === 1 || (i > 1 && i < (node.table.body.length ?? 0)) ? 0.5 : 0),
            vLineWidth: () => 0,
            hLineColor: () => RULE,
            paddingLeft: () => 0,
            paddingRight: () => 10,
            paddingTop: () => 5,
            paddingBottom: () => 5,
          },
        },
      ];
  }
}

function definition(doc: ExportDoc): TDocumentDefinitions {
  const footerLabel = doc.title.length > 70 ? `${doc.title.slice(0, 69)}…` : doc.title;
  return {
    pageSize: 'A4',
    pageMargins: [MARGIN_X, 56, MARGIN_X, 60],
    info: { title: doc.title, subject: doc.subtitle, creator: 'TORU', producer: 'TORU' },
    defaultStyle: { font: 'Roboto', fontSize: 10.5, lineHeight: 1.35, color: INK },
    styles: STYLES,
    footer: (page, pages) => ({
      columns: [
        { text: `TORU · ${footerLabel}`, fontSize: 8, color: MUTED },
        { text: `${page} / ${pages}`, fontSize: 8, color: MUTED, alignment: 'right', width: 50 },
      ],
      margin: [MARGIN_X, 24, MARGIN_X, 0],
    }),
    content: [
      { text: 'TORU', style: 'eyebrow' },
      { text: doc.title, style: 'title' },
      { text: doc.subtitle, style: 'subtitle' },
      rule(12, LIME, 1.5),
      ...doc.parts.flatMap(partContent),
    ],
  };
}

export async function docToPdf(doc: ExportDoc): Promise<Uint8Array> {
  const pdfMake = await loadPdfMake();
  return new Promise((resolve, reject) => {
    try {
      pdfMake.createPdf(definition(doc)).getBuffer((buffer) => resolve(new Uint8Array(buffer)));
    } catch (e) {
      reject(e);
    }
  });
}
