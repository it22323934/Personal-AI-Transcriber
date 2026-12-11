// Writes an export plan: every doc becomes a .md or .pdf, then they're zipped
// (or a lone file is downloaded as it is).
import { strToU8, zipSync, type Zippable } from 'fflate';
import { docToMarkdown } from './exportMarkdown';
import type { ExportFormat, ExportPlan } from './exportPlan';

export interface ExportResult {
  fileName: string;
  files: number;
  bytes: number;
}

const MIME: Record<ExportFormat | 'zip', string> = {
  md: 'text/markdown;charset=utf-8',
  pdf: 'application/pdf',
  zip: 'application/zip',
};

const breathe = () => new Promise((r) => setTimeout(r, 0)); // keep the page responsive between files

function download(name: string, data: Uint8Array, type: string): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function runExport(
  plan: ExportPlan,
  format: ExportFormat,
  onProgress?: (done: number, total: number) => void,
): Promise<ExportResult> {
  if (!plan.docs.length) throw new Error('There’s nothing to export with these options.');
  // PDF writing is loaded on demand; Markdown needs nothing extra.
  const toPdf = format === 'pdf' ? (await import('./exportPdf')).docToPdf : null;

  const files: Zippable = {};
  let single: Uint8Array | null = null;
  for (const [i, doc] of plan.docs.entries()) {
    const data = toPdf ? await toPdf(doc) : strToU8(docToMarkdown(doc));
    // PDFs are already compressed, so store them as they are.
    files[`${doc.path.join('/')}.${format}`] = [data, { level: format === 'pdf' ? 0 : 6 }];
    if (plan.docs.length === 1) single = data;
    onProgress?.(i + 1, plan.docs.length);
    await breathe();
  }

  if (single) {
    const fileName = `${plan.docs[0].path.at(-1)}.${format}`;
    download(fileName, single, MIME[format]);
    return { fileName, files: 1, bytes: single.length };
  }
  const zip = zipSync(files);
  const fileName = `${plan.baseName}.zip`;
  download(fileName, zip, MIME.zip);
  return { fileName, files: plan.docs.length, bytes: zip.length };
}
