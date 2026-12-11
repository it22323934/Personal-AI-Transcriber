// Export a lecture, a project or everything as PDF or Markdown, in tidy
// folders inside a .zip. Shows a live preview of the files it will write.
import { useEffect, useMemo, useState } from 'react';
import {
  collectExport,
  planExport,
  SECTION_ORDER,
  unsupportedScript,
  type ExportData,
  type ExportLayout,
  type ExportOptions,
  type ExportScope,
  type SectionKey,
} from '../../lib/exportPlan';
import { runExport } from '../../lib/exportRun';
import { errorMessage } from '../../lib/format';
import { IconCheck, IconDownload, IconFile, IconFolder } from '../icons';
import { toast } from '../toast';
import { Modal } from './Modal';

const PREFS_KEY = 'toru-export-options';
const PREVIEW_LINES = 14;

const DEFAULTS: ExportOptions = {
  format: 'pdf',
  layout: 'folders',
  include: { summary: true, myNotes: true, qa: true, transcript: true },
};

const INCLUDE_LABELS: Record<SectionKey, string> = {
  summary: 'Study notes',
  myNotes: 'My notes',
  qa: 'Questions & answers',
  transcript: 'Transcripts',
};

const LAYOUTS: { value: ExportLayout; label: string; hint: string }[] = [
  { value: 'folders', label: 'Folder per lecture', hint: 'Study notes, transcript and the rest as separate files in each lecture’s folder.' },
  { value: 'files', label: 'File per lecture', hint: 'Everything about a lecture in one file, numbered in course order.' },
  { value: 'single', label: 'One document', hint: 'Every lecture in a single file per project — easy to print or read start to finish.' },
];

function loadPrefs(): ExportOptions {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<ExportOptions> | null;
    if (saved) return { ...DEFAULTS, ...saved, include: { ...DEFAULTS.include, ...saved.include } };
  } catch {
    // ignore: use defaults
  }
  return DEFAULTS;
}

function savePrefs(options: ExportOptions): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(options));
  } catch {
    // ignore
  }
}

/** Folder/file lines for the preview, in order, each path segment once. */
function treeLines(paths: string[][], ext: string) {
  const lines: { key: string; depth: number; name: string; folder: boolean }[] = [];
  const seen = new Set<string>();
  for (const path of paths) {
    path.forEach((segment, depth) => {
      const key = path.slice(0, depth + 1).join('/');
      if (seen.has(key)) return;
      seen.add(key);
      const folder = depth < path.length - 1;
      lines.push({ key, depth, name: folder ? segment : `${segment}.${ext}`, folder });
    });
  }
  return lines;
}

/** How many lectures have something for each section, to label the choices. */
function sectionCounts(data: ExportData): Record<SectionKey, number> {
  const counts: Record<SectionKey, number> = { summary: 0, myNotes: 0, qa: 0, transcript: 0 };
  for (const { lectures } of data.projects) {
    for (const { note, segments, chat } of lectures) {
      if (note.summary?.trim()) counts.summary++;
      if (note.myNotes.trim()) counts.myNotes++;
      if (chat.some((m) => !m.error && m.content.trim() && m.kind !== 'compaction')) counts.qa++;
      if (segments.length) counts.transcript++;
    }
  }
  return counts;
}

export function ExportModal(props: { scope: ExportScope; title: string; onClose: () => void }) {
  const { scope } = props;
  const [data, setData] = useState<ExportData>();
  const [options, setOptions] = useState<ExportOptions>(loadPrefs);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const busy = progress !== null;
  const noteScope = scope.kind === 'note';

  useEffect(() => {
    let alive = true;
    collectExport(scope).then(
      (d) => alive && setData(d),
      (e) => toast(errorMessage(e), 'error'),
    );
    return () => {
      alive = false;
    };
  }, [scope]);

  const plan = useMemo(() => (data ? planExport(data, options) : undefined), [data, options]);
  const counts = useMemo(() => (data ? sectionCounts(data) : undefined), [data]);
  const missingScript = useMemo(() => (plan && options.format === 'pdf' ? unsupportedScript(plan.docs) : null), [plan, options.format]);
  const lines = useMemo(() => (plan ? treeLines(plan.docs.map((d) => d.path), options.format) : []), [plan, options.format]);

  const update = (patch: Partial<ExportOptions>) =>
    setOptions((o) => {
      const next = { ...o, ...patch };
      savePrefs(next);
      return next;
    });
  const toggle = (key: SectionKey) => update({ include: { ...options.include, [key]: !options.include[key] } });

  async function start() {
    if (!plan) return;
    setProgress({ done: 0, total: plan.docs.length });
    try {
      const result = await runExport(plan, options.format, (done, total) => setProgress({ done, total }));
      toast(result.files === 1 ? `Saved ${result.fileName} to Downloads` : `Exported ${result.files} files to Downloads (${result.fileName})`);
      props.onClose();
    } catch (e) {
      toast(`Export failed: ${errorMessage(e)}`, 'error');
      setProgress(null);
    }
  }

  const nothingChosen = SECTION_ORDER.every((k) => !options.include[k]);
  const fileCount = plan?.docs.length ?? 0;
  const layouts = noteScope ? LAYOUTS.filter((l) => l.value !== 'single') : LAYOUTS;
  const layoutHint = layouts.find((l) => l.value === (noteScope && options.layout === 'single' ? 'files' : options.layout))?.hint;

  return (
    <Modal
      title={`Export ${props.title}`}
      subtitle={
        scope.kind === 'all'
          ? 'Every project, in its own folder.'
          : scope.kind === 'project'
            ? 'All lectures in this project, numbered in course order.'
            : 'This lecture.'
      }
      onClose={() => !busy && props.onClose()}
      width={620}
      footer={
        <>
          <span className="export-count faint">
            {busy
              ? `Writing ${progress.done} of ${progress.total}…`
              : plan
                ? fileCount === 0
                  ? 'Nothing to export with these options'
                  : fileCount === 1
                    ? '1 file'
                    : `${fileCount} files in a .zip`
                : 'Gathering lectures…'}
          </span>
          <span className="spacer" />
          <button className="btn btn-ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={start} disabled={busy || !plan || fileCount === 0}>
            <IconDownload size={14} /> {busy ? 'Exporting…' : 'Export'}
          </button>
        </>
      }
    >
      <div className="field">
        <span className="field-label">Format</span>
        <div className="seg" role="radiogroup" aria-label="Format" style={{ justifySelf: 'start' }}>
          {(
            [
              ['pdf', 'PDF'],
              ['md', 'Markdown (.md)'],
            ] as const
          ).map(([value, label]) => (
            <button key={value} role="radio" aria-checked={options.format === value} aria-selected={options.format === value} onClick={() => update({ format: value })} disabled={busy}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">Include</span>
        <div className="export-includes">
          {SECTION_ORDER.map((key) => (
            <button
              key={key}
              className="chip export-include"
              aria-pressed={options.include[key]}
              onClick={() => toggle(key)}
              disabled={busy}
            >
              {options.include[key] && <IconCheck size={13} />}
              {INCLUDE_LABELS[key]}
              {counts && <span className="faint">{counts[key]}</span>}
            </button>
          ))}
        </div>
        {nothingChosen && <div className="field-hint">Choose at least one thing to include.</div>}
      </div>

      <div className="field">
        <span className="field-label">Arrange as</span>
        <div className="seg" role="radiogroup" aria-label="Arrange as" style={{ justifySelf: 'start' }}>
          {layouts.map((l) => (
            <button
              key={l.value}
              role="radio"
              aria-checked={options.layout === l.value || (noteScope && options.layout === 'single' && l.value === 'files')}
              aria-selected={options.layout === l.value || (noteScope && options.layout === 'single' && l.value === 'files')}
              onClick={() => update({ layout: l.value })}
              disabled={busy}
            >
              {l.label}
            </button>
          ))}
        </div>
        {layoutHint && <div className="field-hint">{layoutHint}</div>}
      </div>

      {missingScript && (
        <div className="callout callout-warn">
          <div className="callout-body">
            Some text is in {missingScript}, which the PDF font can’t show, so it will be missing from the PDFs. Markdown keeps every
            script.
          </div>
        </div>
      )}

      <div className="field">
        <span className="field-label">Preview</span>
        <div className="export-tree" aria-label="Files that will be exported">
          {!plan && <div className="faint">Gathering lectures…</div>}
          {plan && lines.length === 0 && <div className="faint">Nothing to export with these options.</div>}
          {lines.slice(0, PREVIEW_LINES).map((line) => (
            <div key={line.key} className={`export-tree-line ${line.folder ? 'folder' : ''}`} style={{ paddingLeft: line.depth * 18 }}>
              {line.folder ? <IconFolder size={14} /> : <IconFile size={14} />}
              <span className="truncate">{line.name}</span>
            </div>
          ))}
          {lines.length > PREVIEW_LINES && (
            <div className="faint export-tree-more">…and {lines.length - PREVIEW_LINES} more</div>
          )}
        </div>
      </div>
    </Modal>
  );
}
