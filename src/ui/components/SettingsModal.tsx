import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { downloadFile } from '../../lib/export';
import { errorMessage, formatBytes } from '../../lib/format';
import { chatComplete, listModels } from '../../lib/openai';
import { discardAudio, testTranscription } from '../../lib/pipeline';
import { DEFAULT_SUMMARY_PROMPT } from '../../lib/prompts';
import {
  normalizeLocalEndpoint,
  requestLocalEndpointPermission,
  requestLocalEndpointPermissions,
} from '../../lib/localEndpoint';
import * as store from '../../lib/store';
import type { Settings, ThemePreference } from '../../lib/types';
import { IconCheck, IconDownload, IconEye, IconEyeOff, IconUpload } from '../icons';
import { toast } from '../toast';
import { applyTheme } from '../theme';
import { getLanguage, languageOptions } from '../../lib/languages';
import { transcribeModelFor } from '../../lib/transcribeModels';
import { Modal, useConfirm } from './Modal';
import { ComboInput, Select } from './Select';

const OPENAI_TRANSCRIBE_MODELS = [{ value: 'gpt-transcribe', description: 'OpenAI’s current transcription model' }];
const LOCAL_TRANSCRIBE_MODELS = [
  { value: 'Systran/faster-whisper-tiny', description: 'Smallest and fastest Whisper model' },
  { value: 'Systran/faster-whisper-base', description: 'Good balance of speed and accuracy' },
  { value: 'Systran/faster-whisper-small', description: 'Better accuracy, uses more memory' },
];
const OLLAMA_CHAT_MODELS = [
  { value: 'qwen3:4b', description: 'Lightweight multilingual chat model' },
  { value: 'gemma4:e2b', description: 'Multimodal model; larger download' },
];
const SUMMARY_MODELS = [
  { value: 'gpt-5-mini', description: 'Balanced quality and cost (default)' },
  { value: 'gpt-5', description: 'Best answers, slower and pricier' },
  { value: 'gpt-5-nano', description: 'Cheapest, fine for short lectures' },
  { value: 'gpt-4.1-mini', description: 'Fast, no reasoning step' },
  { value: 'gpt-4.1', description: 'Strong, no reasoning step' },
  { value: 'gpt-4o-mini', description: 'Older and cheap' },
];
const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];
const SETTINGS_TABS = [
  { id: 'transcription', label: 'Transcription' },
  { id: 'ai', label: 'AI services' },
  { id: 'study', label: 'Study notes & Ask' },
  { id: 'recording', label: 'Recording' },
  { id: 'general', label: 'Appearance & data' },
] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];

export function SettingsModal({
  initial,
  onClose,
  onExportAll,
}: {
  initial: Settings;
  onClose: () => void;
  /** Opens the export dialog for everything (Settings closes first). */
  onExportAll?: () => void;
}) {
  const [draft, setDraft] = useState<Settings>(initial);
  const [activeTab, setActiveTab] = useState<SettingsTab>('transcription');
  const [showKey, setShowKey] = useState(false);
  const [test, setTest] = useState<{ state: 'idle' | 'testing' | 'ok' | 'fail'; message?: string }>({ state: 'idle' });
  const [aiTest, setAiTest] = useState<{ state: 'idle' | 'testing' | 'ok' | 'fail'; message?: string }>({ state: 'idle' });
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const usage = useStorageUsage();
  const { confirm, element: confirmEl } = useConfirm();

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setDraft((d) => ({ ...d, [key]: value }));

  function moveTabFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % SETTINGS_TABS.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? SETTINGS_TABS.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    setActiveTab(SETTINGS_TABS[next].id);
    tabRefs.current[next]?.focus();
  }

  /** Checks the selected transcription service with one second of silence. */
  async function testTranscriptionService() {
    setTest({ state: 'testing' });
    const model =
      draft.transcribeProvider === 'openai'
        ? transcribeModelFor(draft.transcribeModel)
        : draft.localTranscribeModel.trim();
    const lang = getLanguage(draft.language);
    const inLang = lang ? ` in ${lang.name}` : '';
    try {
      let missing: string[] = [];
      if (draft.transcribeProvider === 'local') {
        await requestLocalEndpointPermission(draft.localTranscribeUrl);
      } else {
        if (!draft.apiKey.trim()) throw new Error('Add your OpenAI API key in Settings first.');
        const models = await listModels(draft.apiKey.trim());
        missing = [
          model,
          ...(draft.aiProvider === 'openai' ? [draft.summaryModel] : []),
        ].filter((m) => !models.includes(m));
      }
      await testTranscription(
        {
          ...draft,
          apiKey: draft.apiKey.trim(),
          transcribeModel: draft.transcribeModel,
          localTranscribeModel: model,
          localTranscribeUrl:
            draft.transcribeProvider === 'local' ? normalizeLocalEndpoint(draft.localTranscribeUrl) : draft.localTranscribeUrl,
        },
        draft.language,
      );
      setTest({
        state: 'ok',
        message:
          draft.transcribeProvider === 'local'
            ? `Local transcription with ${model}${inLang} works.`
            : `${missing.length ? `Key works, but this account can’t see: ${missing.join(', ')}.` : 'Key works. Both models are available.'} Transcription with ${model}${inLang} works.`,
      });
    } catch (e) {
      setTest({ state: 'fail', message: errorMessage(e) });
    }
  }

  async function testLocalAI() {
    setAiTest({ state: 'testing' });
    try {
      await requestLocalEndpointPermission(draft.localAiUrl);
      await chatComplete({
        apiKey: '',
        provider: 'ollama',
        endpoint: normalizeLocalEndpoint(draft.localAiUrl),
        model: draft.localAiModel.trim(),
        messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
      });
      setAiTest({ state: 'ok', message: `Connected to Ollama using ${draft.localAiModel.trim()}.` });
    } catch (e) {
      setAiTest({ state: 'fail', message: errorMessage(e) });
    }
  }

  async function save() {
    setSaving(true);
    try {
      const localEndpoints = [
        ...(draft.transcribeProvider === 'local' ? [draft.localTranscribeUrl] : []),
        ...(draft.aiProvider === 'ollama' ? [draft.localAiUrl] : []),
      ];
      await requestLocalEndpointPermissions(localEndpoints);
      if (draft.aiProvider === 'ollama' && !draft.localAiModel.trim()) {
        throw new Error('Enter the Ollama model name to use for summaries and Ask.');
      }
      await store.saveSettings({
        ...draft,
        apiKey: draft.apiKey.trim(),
        localTranscribeUrl:
          draft.transcribeProvider === 'local'
            ? normalizeLocalEndpoint(draft.localTranscribeUrl)
            : draft.localTranscribeUrl.trim(),
        transcribeModel: transcribeModelFor(draft.transcribeModel),
        localTranscribeModel: draft.localTranscribeModel.trim(),
        localAiUrl:
          draft.aiProvider === 'ollama' ? normalizeLocalEndpoint(draft.localAiUrl) : draft.localAiUrl.trim(),
        localAiModel: draft.localAiModel.trim(),
        summaryModel: draft.summaryModel.trim() || store.DEFAULT_SETTINGS.summaryModel,
      });
      toast('Settings saved');
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function exportData() {
    const backup = await store.exportBackup();
    const date = new Date().toISOString().slice(0, 10);
    downloadFile(`toru-backup-${date}.json`, JSON.stringify(backup, null, 2), 'application/json');
  }

  async function importData(file: File) {
    try {
      const result = await store.importBackup(JSON.parse(await file.text()));
      toast(`Imported ${result.notes} notes in ${result.projects} projects`);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function discardWaiting() {
    if (!usage) return;
    const ok = await confirm({
      title: 'Discard all waiting audio?',
      message: `${formatBytes(usage.backlog.bytes)} of audio from ${usage.backlog.noteIds.length} lecture(s) couldn’t be transcribed yet. Their existing transcripts are kept; the audio can’t be retried afterwards. A recording in progress isn’t touched.`,
      confirmLabel: 'Discard audio',
      danger: true,
    });
    if (!ok) return;
    try {
      const n = await discardAudio();
      toast(`Discarded waiting audio from ${n} lecture${n === 1 ? '' : 's'}`);
      usage.refresh();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  return (
    <>
    <Modal
      title="Settings"
      subtitle="Everything is stored locally in this Chrome profile."
      onClose={onClose}
      width={900}
      className="settings-modal"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save settings'}
          </button>
        </>
      }
    >
      <div className="settings-tabbar" role="tablist" aria-label="Settings sections">
        {SETTINGS_TABS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            id={`settings-tab-${tab.id}`}
            className="settings-tab"
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls="settings-panel"
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(event) => moveTabFocus(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        id="settings-panel"
        className="settings-panel"
        role="tabpanel"
        aria-labelledby={`settings-tab-${activeTab}`}
        tabIndex={0}
      >
      {activeTab === 'general' && <>
      <section className="modal-section">
        <h3>Appearance</h3>
        <div className="field">
          <div className="seg" role="radiogroup" aria-label="Theme" style={{ justifySelf: 'start' }}>
            {THEMES.map((t) => (
              <button
                key={t.value}
                role="radio"
                aria-selected={draft.theme === t.value}
                aria-checked={draft.theme === t.value}
                onClick={() => {
                  // Applies straight away, so you can see it before saving the rest.
                  set('theme', t.value);
                  applyTheme(t.value);
                  void store.saveSettings({ theme: t.value });
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="field-hint">System follows your Windows light or dark setting.</div>
        </div>
      </section>
      </>}

      {activeTab === 'ai' && <>
      <section className="modal-section">
        <h3>OpenAI</h3>
        <div className="field">
          <label htmlFor="apiKey">API key</label>
          <div className="row">
            <div className="grow" style={{ position: 'relative' }}>
              <input
                id="apiKey"
                className="input mono"
                type={showKey ? 'text' : 'password'}
                placeholder="sk-…"
                autoComplete="off"
                spellCheck={false}
                value={draft.apiKey}
                onChange={(e) => {
                  set('apiKey', e.target.value);
                  setTest({ state: 'idle' });
                }}
                style={{ paddingRight: 40 }}
              />
              <button
                className="icon-btn"
                style={{ position: 'absolute', right: 3, top: 3 }}
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <IconEyeOff /> : <IconEye />}
              </button>
            </div>
          </div>
          <div className="field-hint">
            Create one at{' '}
            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
              platform.openai.com/api-keys
            </a>
            . It’s sent only to api.openai.com. It’s used for AI study notes and Ask when OpenAI is selected, and for
            transcription when OpenAI is selected there.
          </div>
        </div>
      </section>
      </>}

      {activeTab === 'transcription' && <>
      <section className="modal-section">
        <h3>Transcription</h3>
        <div className="field">
          <span className="field-label">Transcription service</span>
          <div className="seg" role="radiogroup" aria-label="Transcription service" style={{ justifySelf: 'start' }}>
            {([
              ['openai', 'OpenAI'],
              ['local', 'Local server'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                role="radio"
                aria-selected={draft.transcribeProvider === value}
                aria-checked={draft.transcribeProvider === value}
                onClick={() => {
                  set('transcribeProvider', value);
                  setTest({ state: 'idle' });
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="field-hint">
            {draft.transcribeProvider === 'local'
              ? 'Uses a local Whisper-compatible transcription server such as Speaches. Audio goes to this server; choose the AI service below separately for summaries and Ask.'
              : 'Audio chunks are sent to OpenAI. Configure its API key in AI services.'}
          </div>
        </div>
        {draft.transcribeProvider === 'local' && (
          <div className="field">
            <label htmlFor="localTranscribeUrl">Local server URL</label>
            <input
              id="localTranscribeUrl"
              className="input mono"
              type="url"
              placeholder="http://localhost:8000/v1"
              value={draft.localTranscribeUrl}
              onChange={(e) => {
                set('localTranscribeUrl', e.target.value);
                setTest({ state: 'idle' });
              }}
            />
            <div className="field-hint">
              Enter the API base URL (usually ending in <code>/v1</code>). TORU requests{' '}
              <code>/audio/transcriptions</code> and asks permission to connect only to this server’s origin.
            </div>
          </div>
        )}
        <div className="grid-2">
          <div className="field">
            <label htmlFor="tmodel">Model</label>
            <ComboInput
              id="tmodel"
              value={draft.transcribeProvider === 'local' ? draft.localTranscribeModel : draft.transcribeModel}
              onChange={(v) => {
                set(draft.transcribeProvider === 'local' ? 'localTranscribeModel' : 'transcribeModel', v);
                setTest({ state: 'idle' });
              }}
              suggestions={draft.transcribeProvider === 'local' ? LOCAL_TRANSCRIBE_MODELS : OPENAI_TRANSCRIBE_MODELS}
            />
            {draft.transcribeProvider === 'local' && (
              <div className="field-hint">
                Use a Whisper model supported by your server. Tiny is the lightest; choose base or small for better accuracy.
              </div>
            )}
          </div>
          <div className="field">
            <label htmlFor="lang">Spoken language</label>
            <Select
              id="lang"
              ariaLabel="Spoken language"
              value={draft.language}
              options={languageOptions([{ value: '', label: 'Auto-detect' }])}
              onChange={(v) => {
                set('language', v);
                setTest({ state: 'idle' });
              }}
              listMinWidth={280}
            />
          </div>
        </div>
        <div className="field">
          <button
            className="btn"
            onClick={testTranscriptionService}
            disabled={
              test.state === 'testing' ||
              !(draft.transcribeProvider === 'local' ? draft.localTranscribeModel : draft.transcribeModel).trim() ||
              (draft.transcribeProvider === 'openai' && !draft.apiKey.trim()) ||
              (draft.transcribeProvider === 'local' && !draft.localTranscribeUrl.trim())
            }
          >
            {test.state === 'testing' ? 'Testing…' : 'Test transcription'}
          </button>
          {test.message && (
            <div className={`callout ${test.state === 'ok' ? 'callout-lime' : 'callout-error'}`}>
              {test.state === 'ok' && <IconCheck />}
              <div className="callout-body">{test.message}</div>
            </div>
          )}
        </div>
        <div className="field-hint">
          For anything other than English, choose the language: TORU asks for its own script (සිංහල, தமிழ், हिन्दी…)
          and keeps English terms in English. Languages marked “less accurate” work, but expect more mistakes. Projects
          can set their own.
        </div>
      </section>
      </>}

      {activeTab === 'recording' && <>
      <section className="modal-section">
        <h3>While recording</h3>
        <div className="field">
          <span className="field-label">Follow along in</span>
          <div className="seg" role="radiogroup" aria-label="Recording view" style={{ justifySelf: 'start' }}>
            <button
              role="radio"
              aria-selected={draft.recordingView === 'panel'}
              aria-checked={draft.recordingView === 'panel'}
              onClick={() => set('recordingView', 'panel')}
            >
              Side panel
            </button>
            <button
              role="radio"
              aria-selected={draft.recordingView === 'mini'}
              aria-checked={draft.recordingView === 'mini'}
              onClick={() => set('recordingView', 'mini')}
            >
              Mini player on the page
            </button>
          </div>
          <div className="field-hint">
            The mini player is a small bar on the lecture page with the timer, pause and stop. Click it to see the live
            transcript. You can switch views any time while recording; TORU remembers the one you used last.
          </div>
        </div>
      </section>
      <section className="modal-section">
        <h3>Automatic note splitting</h3>
        <label className="switch">
          <input type="checkbox" checked={draft.autoSplit} onChange={(e) => set('autoSplit', e.target.checked)} />
          <span className="switch-text">
            <strong>New note per page</strong>
            <span className="field-hint">
              When the recorded tab moves to another page (e.g. “Complete and Continue”), finish the current note and
              start a new one automatically.
            </span>
          </span>
        </label>
      </section>
      </>}

      {activeTab === 'ai' && <>
      <section className="modal-section">
        <h3>Study notes and questions</h3>
        <div className="field">
          <span className="field-label">AI service</span>
          <div className="seg" role="radiogroup" aria-label="AI service" style={{ justifySelf: 'start' }}>
            {([
              ['openai', 'OpenAI'],
              ['ollama', 'Local Ollama'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                role="radio"
                aria-selected={draft.aiProvider === value}
                aria-checked={draft.aiProvider === value}
                onClick={() => {
                  set('aiProvider', value);
                  setAiTest({ state: 'idle' });
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="field-hint">
            {draft.aiProvider === 'ollama'
              ? 'Study notes, Ask, and conversation compaction run on your local Ollama server without using OpenAI credits.'
              : 'Study notes, Ask, and conversation compaction use OpenAI and your API credits.'}
          </div>
        </div>
        {draft.aiProvider === 'ollama' ? (
          <>
            <div className="field">
              <label htmlFor="localAiUrl">Ollama URL</label>
              <input
                id="localAiUrl"
                className="input mono"
                type="url"
                placeholder="http://localhost:11434/v1"
                value={draft.localAiUrl}
                onChange={(e) => {
                  set('localAiUrl', e.target.value);
                  setAiTest({ state: 'idle' });
                }}
              />
              <div className="field-hint">
                Use Ollama’s OpenAI-compatible URL. TORU requests access only to this server’s origin.
              </div>
            </div>
            <div className="field">
              <label htmlFor="localAiModel">Ollama model</label>
              <ComboInput
                id="localAiModel"
                value={draft.localAiModel}
                onChange={(v) => {
                  set('localAiModel', v);
                  setAiTest({ state: 'idle' });
                }}
                suggestions={OLLAMA_CHAT_MODELS}
              />
              <div className="field-hint">Any Ollama chat model you have pulled can be entered here.</div>
            </div>
            <div className="field">
              <button
                className="btn"
                onClick={testLocalAI}
                disabled={aiTest.state === 'testing' || !draft.localAiUrl.trim() || !draft.localAiModel.trim()}
              >
                {aiTest.state === 'testing' ? 'Testing…' : 'Test local AI'}
              </button>
              {aiTest.message && (
                <div className={`callout ${aiTest.state === 'ok' ? 'callout-lime' : 'callout-error'}`}>
                  <div className="callout-body">{aiTest.message}</div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="field">
            <label htmlFor="smodel">Model</label>
            <ComboInput
              id="smodel"
              value={draft.summaryModel}
              onChange={(v) => set('summaryModel', v)}
              suggestions={SUMMARY_MODELS}
            />
            <div className="field-hint">Used for the study notes and for answering your questions in the Ask tab.</div>
          </div>
        )}
      </section>
      </>}

      {activeTab === 'study' && <>
      <section className="modal-section">
        <h3>Study notes & Ask</h3>
        <div className="field">
          <label htmlFor="nlang">Write study notes in</label>
          <Select
            id="nlang"
            ariaLabel="Write study notes in"
            value={draft.notesLanguage}
            options={languageOptions([{ value: 'spoken', label: 'The language of the lecture' }])}
            onChange={(v) => set('notesLanguage', v)}
            listMinWidth={280}
          />
          <div className="field-hint">For example English notes from a Sinhala or German lecture. Projects can choose their own.</div>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={draft.autoSummarize}
            onChange={(e) => set('autoSummarize', e.target.checked)}
          />
          <span className="switch-text">
            <strong>AI study notes when a recording stops</strong>
            <span className="field-hint">
              The default for new recordings. With OpenAI selected, summaries use your API credits. With Ollama
              selected, they run locally. You can switch this per recording, and write notes for any lecture later.
            </span>
          </span>
        </label>
        <label className="switch">
          <input type="checkbox" checked={draft.autoCompact} onChange={(e) => set('autoCompact', e.target.checked)} />
          <span className="switch-text">
            <strong>Compact long conversations automatically</strong>
            <span className="field-hint">
              When older Ask messages no longer fit what’s sent with a question, summarise them first so TORU keeps their
              gist. The selected AI service handles compaction too.
            </span>
          </span>
        </label>
        <div className="field">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <label htmlFor="prompt" className="field-label">
              Default instructions
            </label>
            {draft.summaryPrompt !== DEFAULT_SUMMARY_PROMPT && (
              <button className="btn btn-ghost btn-sm" onClick={() => set('summaryPrompt', DEFAULT_SUMMARY_PROMPT)}>
                Reset to default
              </button>
            )}
          </div>
          <textarea
            id="prompt"
            className="input mono"
            rows={9}
            style={{ fontSize: 12 }}
            value={draft.summaryPrompt}
            onChange={(e) => set('summaryPrompt', e.target.value)}
          />
          <div className="field-hint">Projects can override this with their own instructions.</div>
        </div>
      </section>
      </>}

      {activeTab === 'general' && <>
      <section className="modal-section">
        <h3>Your data</h3>
        <div className="field-hint" style={{ marginTop: -6 }}>
          Notes live inside this extension’s storage. <strong>Removing the extension deletes them</strong>, so export a
          backup first. (Reloading or updating it is safe.)
        </div>
        {usage && (
          <div className="callout">
            <div className="callout-body">
              <span>
                TORU is using <strong>{formatBytes(usage.bytes)}</strong> in this browser.{' '}
                {usage.backlog.chunks
                  ? `${formatBytes(usage.backlog.bytes)} of that is audio from ${usage.backlog.noteIds.length} lecture${usage.backlog.noteIds.length === 1 ? '' : 's'} still waiting to be transcribed.`
                  : 'No audio is waiting to be transcribed. Audio is deleted as soon as it has been transcribed.'}
              </span>
              {usage.backlog.chunks > 0 && (
                <div className="callout-actions">
                  <button className="btn btn-sm btn-danger" onClick={discardWaiting}>
                    Discard waiting audio
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {onExportAll && (
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="field-hint">Your notes and transcripts as PDF or Markdown files, in a folder per project.</span>
            <button
              className="btn btn-sm"
              onClick={() => {
                onClose();
                onExportAll();
              }}
            >
              <IconDownload size={14} /> Export notes…
            </button>
          </div>
        )}
        <div className="row">
          <button className="btn btn-sm" onClick={exportData}>
            <IconDownload size={14} /> Export backup
          </button>
          <button className="btn btn-sm" onClick={() => fileRef.current?.click()}>
            <IconUpload size={14} /> Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importData(file);
              e.target.value = '';
            }}
          />
        </div>
      </section>
      </>}
      </div>
    </Modal>
    {confirmEl}
    </>
  );
}

function useStorageUsage() {
  const [usage, setUsage] = useState<{ bytes: number; backlog: Awaited<ReturnType<typeof store.audioBacklog>> }>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    Promise.all([navigator.storage.estimate(), store.audioBacklog()]).then(
      ([estimate, backlog]) => alive && setUsage({ bytes: estimate.usage ?? 0, backlog }),
      console.error,
    );
    return () => {
      alive = false;
    };
  }, [version]);
  return usage && { ...usage, refresh: () => setVersion((v) => v + 1) };
}
