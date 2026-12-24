// Plans an export: which documents to write, where, and what's in them.
// Pure apart from collectExport(); the Markdown and PDF writers turn each
// ExportDoc into a file, and the runner zips them.
//
// Layouts (lectures numbered oldest first, i.e. in course order):
//   folders: <Project>/00 Overview, <Project>/01 <Lecture>/Study notes, Transcript, …
//   files:   <Project>/00 Overview, <Project>/01 <Lecture> (all chosen sections in one file)
//   single:  <Project> (one document with every lecture)
//   combined: one document with every lecture of every chosen project
import { formatClock, formatDateLong, formatDuration, isoDay } from './format';
import * as store from './store';
import type { ChatMessage, Note, Project, Segment } from './types';

export type ExportFormat = 'pdf' | 'md';
export type ExportLayout = 'folders' | 'files' | 'single' | 'combined';
export type ExportScope = { kind: 'all' } | { kind: 'project'; projectId: string } | { kind: 'note'; noteId: string };
export type SectionKey = 'summary' | 'myNotes' | 'qa' | 'transcript';

export interface ExportOptions {
  format: ExportFormat;
  layout: ExportLayout;
  include: Record<SectionKey, boolean>;
}

export const SECTION_ORDER: SectionKey[] = ['summary', 'myNotes', 'qa', 'transcript'];
export const SECTION_NAMES: Record<SectionKey, string> = {
  summary: 'Study notes',
  myNotes: 'My notes',
  qa: 'Questions and answers',
  transcript: 'Transcript',
};

export interface Lecture {
  note: Note;
  segments: Segment[];
  chat: ChatMessage[];
}

export interface ProjectBundle {
  project: Project;
  lectures: Lecture[];
}

export interface ExportData {
  scope: ExportScope;
  projects: ProjectBundle[];
  exportedAt: number;
  /** Only some of the projects were picked, so it isn't "all projects". */
  partial?: boolean;
}

export interface ContentsRow {
  number: string;
  title: string;
  date: string;
  length: string;
  /** Files for this lecture, relative to the contents document's folder. */
  links: { label: string; path: string[] }[];
}

export type Part =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string; newPage?: boolean }
  | { kind: 'meta'; text: string }
  /** Markdown body; `demote` pushes its headings down so they nest under ours. */
  | { kind: 'markdown'; text: string; demote: number }
  | { kind: 'transcript'; segments: Segment[] }
  | { kind: 'question'; text: string }
  | { kind: 'empty'; text: string }
  | { kind: 'contents'; rows: ContentsRow[] };

export interface ExportDoc {
  /** Folders, then the file name (without extension). */
  path: string[];
  title: string;
  subtitle: string;
  parts: Part[];
}

export interface ExportPlan {
  docs: ExportDoc[];
  /** Download name (without extension): the .zip, or the file when there's only one. */
  baseName: string;
  lectureCount: number;
}

// ------------------------------------------------------------- collecting

export async function collectExport(scope: ExportScope): Promise<ExportData> {
  let projects = await store.listProjects();
  let notes: Note[];
  if (scope.kind === 'note') {
    const note = await store.getNote(scope.noteId);
    notes = note ? [note] : [];
    projects = projects.filter((p) => p.id === note?.projectId);
  } else if (scope.kind === 'project') {
    notes = await store.listNotes(scope.projectId);
    projects = projects.filter((p) => p.id === scope.projectId);
  } else {
    notes = await store.listNotes();
  }
  const bundles: ProjectBundle[] = [];
  for (const project of projects) {
    const own = notes.filter((n) => n.projectId === project.id).sort((a, b) => a.createdAt - b.createdAt);
    if (!own.length) continue;
    const lectures: Lecture[] = [];
    for (const note of own) {
      const [segments, chat] = await Promise.all([store.getSegments(note.id), store.getMessages(note.id)]);
      lectures.push({ note, segments, chat });
    }
    bundles.push({ project, lectures });
  }
  return { scope, projects: bundles, exportedAt: Date.now() };
}

/** Narrows an export to the picked projects. */
export function pickProjects(data: ExportData, picked: (projectId: string) => boolean): ExportData {
  const projects = data.projects.filter((p) => picked(p.project.id));
  return { ...data, projects, partial: projects.length < data.projects.length };
}

/** The layout that applies: "combined" needs several projects, "single" several lectures. */
export function layoutFor(scope: ExportScope, layout: ExportLayout): ExportLayout {
  if (scope.kind === 'note') return layout === 'folders' ? 'folders' : 'files';
  return scope.kind === 'project' && layout === 'combined' ? 'single' : layout;
}

// ------------------------------------------------------------------ names

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** A name that's valid on Windows, macOS and Linux. */
export function fileSafe(name: string, max = 80): string {
  let s = name
    .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .replace(/[. ]+$/, ''); // Windows drops trailing dots and spaces
  if (!s) s = 'Untitled';
  if (RESERVED.test(s)) s += ' (file)';
  return s;
}

/** Hands out names that are unique (case-insensitively) within each folder. */
class Names {
  private used = new Map<string, Set<string>>();

  take(folder: string[], wanted: string): string {
    const key = folder.join('/').toLowerCase();
    let set = this.used.get(key);
    if (!set) this.used.set(key, (set = new Set()));
    let name = wanted;
    for (let n = 2; set.has(name.toLowerCase()); n++) name = `${wanted} (${n})`;
    set.add(name.toLowerCase());
    return name;
  }
}

// ------------------------------------------------------------- the parts

function lectureMeta(note: Note, project: Project): string {
  return [project.name, formatDateLong(note.createdAt), note.durationMs ? formatDuration(note.durationMs) : '']
    .filter(Boolean)
    .join(' · ');
}

/** The parts for one section of a lecture, or null when it has nothing in it. */
function sectionParts(lecture: Lecture, key: SectionKey, demote: number): Part[] | null {
  const { note } = lecture;
  switch (key) {
    case 'summary':
      return note.summary?.trim() ? [{ kind: 'markdown', text: note.summary.trim(), demote }] : null;
    case 'myNotes':
      return note.myNotes.trim() ? [{ kind: 'markdown', text: note.myNotes.trim(), demote }] : null;
    case 'transcript':
      return lecture.segments.length ? [{ kind: 'transcript', segments: lecture.segments }] : null;
    case 'qa': {
      const turns = lecture.chat.filter((m) => !m.error && m.content.trim() && m.kind !== 'compaction');
      if (!turns.length) return null;
      return turns.map((m): Part =>
        m.role === 'user' ? { kind: 'question', text: m.content.trim() } : { kind: 'markdown', text: m.content.trim(), demote },
      );
    }
  }
}

function contentsRow(number: string, lecture: Lecture, links: ContentsRow['links']): ContentsRow {
  return {
    number,
    title: lecture.note.title,
    date: formatDateLong(lecture.note.createdAt),
    length: lecture.note.durationMs ? formatDuration(lecture.note.durationMs) : '—',
    links,
  };
}

function totalLength(lectures: Lecture[]): string {
  const ms = lectures.reduce((sum, l) => sum + l.note.durationMs, 0);
  return ms ? formatDuration(ms) : '';
}

const lectureTally = (n: number) => `${n} lecture${n === 1 ? '' : 's'}`;

interface NumberedLecture {
  lecture: Lecture;
  number: string;
}

function numberLectures(lectures: Lecture[]): NumberedLecture[] {
  const width = Math.max(2, String(lectures.length).length);
  return lectures.map((lecture, i) => ({ lecture, number: String(i + 1).padStart(width, '0') }));
}

/** A whole project as one run of parts: its contents, then every lecture on a new page. */
function projectParts({ project, lectures }: ProjectBundle, sections: SectionKey[]): Part[] {
  const numbered = numberLectures(lectures);
  const parts: Part[] = [];
  if (project.description) parts.push({ kind: 'markdown', text: project.description, demote: 0 });
  parts.push({ kind: 'contents', rows: numbered.map(({ lecture, number }) => contentsRow(number, lecture, [])) });
  for (const { lecture, number } of numbered) {
    parts.push({ kind: 'heading', level: 2, text: `${number} · ${lecture.note.title}`, newPage: true });
    parts.push({ kind: 'meta', text: lectureMeta(lecture.note, project) });
    let any = false;
    for (const key of sections) {
      const body = sectionParts(lecture, key, 2);
      if (!body) continue;
      any = true;
      parts.push({ kind: 'heading', level: 3, text: SECTION_NAMES[key] }, ...body);
    }
    if (!any) parts.push({ kind: 'empty', text: 'Nothing to export for this lecture with the chosen options.' });
  }
  return parts;
}

// --------------------------------------------------------------- planning

export function planExport(data: ExportData, options: ExportOptions): ExportPlan {
  const sections = SECTION_ORDER.filter((k) => options.include[k]);
  const names = new Names();
  const docs: ExportDoc[] = [];
  const day = isoDay(data.exportedAt);
  const exported = `exported ${formatDateLong(data.exportedAt)}`;
  const lectureCount = data.projects.reduce((n, p) => n + p.lectures.length, 0);
  const noteScope = data.scope.kind === 'note';
  let layout = layoutFor(data.scope, options.layout);
  if (layout === 'combined' && data.projects.length === 1) layout = 'single';

  const root =
    data.scope.kind === 'all'
      ? [fileSafe(`TORU export ${day}`)]
      : data.scope.kind === 'project' && data.projects[0]
        ? [fileSafe(data.projects[0].project.name)]
        : [];

  const projectNames = data.projects.map((p) => p.project.name);
  const scopeName =
    data.scope.kind === 'note'
      ? (data.projects[0]?.lectures[0]?.note.title ?? 'lecture')
      : data.scope.kind === 'project'
        ? (projectNames[0] ?? 'project')
        : !data.partial
          ? 'all projects'
          : projectNames.length <= 3
            ? projectNames.join(' + ')
            : `${projectNames.length} projects`;
  const baseName = `${fileSafe(`TORU — ${scopeName}`, 105)} — ${day}`;

  if (layout === 'combined' && data.projects.length) {
    const parts: Part[] = [
      { kind: 'heading', level: 2, text: 'Projects' },
      ...data.projects.map(
        ({ project, lectures }): Part => ({
          kind: 'meta',
          text: [project.name, lectureTally(lectures.length), totalLength(lectures)].filter(Boolean).join(' · '),
        }),
      ),
    ];
    for (const bundle of data.projects) {
      parts.push({ kind: 'heading', level: 1, text: bundle.project.name, newPage: true }, ...projectParts(bundle, sections));
    }
    const length = totalLength(data.projects.flatMap((p) => p.lectures));
    docs.push({
      path: [baseName],
      title: data.partial ? 'Selected projects' : 'All projects',
      subtitle: [`${data.projects.length} projects`, lectureTally(lectureCount), length, exported].filter(Boolean).join(' · '),
      parts,
    });
    return { docs, baseName, lectureCount };
  }

  for (const { project, lectures } of data.projects) {
    const numbered = numberLectures(lectures);

    if (layout === 'single') {
      // One file per project: at the top of the zip ("all") or on its own.
      const dir = data.scope.kind === 'all' ? root : [];
      const parts = projectParts({ project, lectures }, sections);
      const length = totalLength(lectures);
      docs.push({
        path: [...dir, names.take(dir, fileSafe(project.name))],
        title: project.name,
        subtitle: [lectureTally(lectures.length), length, exported].filter(Boolean).join(' · '),
        parts,
      });
      continue;
    }

    const folder = data.scope.kind === 'all' ? [...root, names.take(root, fileSafe(project.name))] : root;
    // The overview is named first so it gets "00 Overview" even if a lecture is called that.
    const overviewName = noteScope ? '' : names.take(folder, '00 Overview');
    const projectDocs: ExportDoc[] = [];
    const rows: ContentsRow[] = [];
    for (const { lecture, number } of numbered) {
      const { note } = lecture;
      const meta = lectureMeta(note, project);
      const base = noteScope ? fileSafe(note.title) : `${number} ${fileSafe(note.title, 72)}`;

      if (layout === 'files') {
        const parts: Part[] = [];
        for (const key of sections) {
          const body = sectionParts(lecture, key, 1);
          if (body) parts.push({ kind: 'heading', level: 2, text: SECTION_NAMES[key] }, ...body);
        }
        if (!parts.length) parts.push({ kind: 'empty', text: 'Nothing to export for this lecture with the chosen options.' });
        const name = names.take(folder, base);
        projectDocs.push({ path: [...folder, name], title: note.title, subtitle: meta, parts });
        rows.push(contentsRow(number, lecture, [{ label: 'Open', path: [name] }]));
        continue;
      }

      // folders: one file per section inside a folder per lecture
      const lectureFolderName = names.take(folder, base);
      const lectureFolder = [...folder, lectureFolderName];
      const links: ContentsRow['links'] = [];
      for (const key of sections) {
        const body = sectionParts(lecture, key, 0);
        if (!body) continue;
        const name = names.take(lectureFolder, SECTION_NAMES[key]);
        projectDocs.push({ path: [...lectureFolder, name], title: note.title, subtitle: `${SECTION_NAMES[key]} · ${meta}`, parts: body });
        links.push({ label: SECTION_NAMES[key], path: [lectureFolderName, name] });
      }
      rows.push(contentsRow(number, lecture, links));
    }

    // A contents page first in each project's folder (not for a single lecture).
    if (!noteScope && projectDocs.length) {
      const length = totalLength(lectures);
      const parts: Part[] = [];
      if (project.description) parts.push({ kind: 'markdown', text: project.description, demote: 0 });
      parts.push({ kind: 'contents', rows });
      docs.push({
        path: [...folder, overviewName],
        title: project.name,
        subtitle: [lectureTally(lectures.length), length, exported].filter(Boolean).join(' · '),
        parts,
      });
    }
    docs.push(...projectDocs);
  }

  return { docs, baseName, lectureCount };
}

/** Plain-text rendering of a transcript line, shared by the writers. */
export function transcriptLine(s: Segment): { time: string; text: string } {
  return { time: formatClock(s.startMs), text: s.text };
}

/**
 * The PDF font (Roboto) covers Latin, Greek and Cyrillic. Returns the name of
 * another script found in the docs (Sinhala, Tamil, …) so the UI can warn
 * that it won't show in PDFs, or null.
 */
export function unsupportedScript(docs: ExportDoc[]): string | null {
  const names: [RegExp, string][] = [
    [/\p{Script=Sinhala}/u, 'Sinhala'],
    [/\p{Script=Tamil}/u, 'Tamil'],
    [/\p{Script=Devanagari}/u, 'Hindi (Devanagari)'],
    [/\p{Script=Arabic}/u, 'Arabic'],
    [/\p{Script=Hebrew}/u, 'Hebrew'],
    [/\p{Script=Thai}/u, 'Thai'],
    [/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, 'Chinese or Japanese'],
    [/\p{Script=Hangul}/u, 'Korean'],
  ];
  const other = /[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Common}\p{Script=Inherited}]/u;
  for (const doc of docs) {
    const texts = [doc.title, ...doc.parts.map((p) => ('text' in p ? p.text : p.kind === 'transcript' ? p.segments.map((s) => s.text).join(' ') : ''))];
    for (const text of texts) {
      if (!other.test(text)) continue;
      for (const [re, name] of names) if (re.test(text)) return name;
      return 'non-Latin';
    }
  }
  return null;
}
