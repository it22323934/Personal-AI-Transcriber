# TORU — lecture notes from any browser tab

A Chrome side-panel extension. Play a video in a tab, press **Start recording**, and TORU:

1. captures **only that tab's audio** (you keep hearing it),
2. transcribes it live with OpenAI or an OpenAI-compatible local server (new lines every 15–30 seconds),
3. writes AI **study notes** when you stop, if you want them: TL;DR, key concepts, how it works, things worth remembering and self-test questions,
4. files everything under a **project** (e.g. "Entra ID"), with your own notes alongside.

When the recorded tab moves to the next lecture (e.g. "Complete and Continue"), TORU finishes the current note and starts a new one automatically.

To focus on the lecture, close the side panel and follow along in the **mini player**: a small bar on the lecture page. Click it to see the live transcript.

Afterwards, **Ask** questions about any lecture ("Quiz me", "Explain this simply", or anything else). Follow-up questions remember the conversation.

TORU follows your system's **light or dark** theme, or the one you pick in Settings.

Notes and settings stay in your browser. Choose OpenAI or local models for transcription and for study notes/Ask. Local transcription uses a Whisper-compatible server; local chat uses Ollama.

---

## Install (one time)

Requires Node 20+ and Chrome 116+.

```bash
npm install
npm run build
```

Then in Chrome:

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose this project's **`dist`** folder.
4. Pin TORU from the puzzle-piece menu so its icon is always in the toolbar.

You don't need the Chrome Web Store. An unpacked extension stays installed across restarts.

## First run

1. Click the TORU icon to open the side panel, then the **settings** icon (top right).
2. Under **Settings → Transcription**, choose **Local server**, configure it, press **Test transcription**, then **Save settings**.
   - For local Whisper on Windows, install Docker Desktop and run:
     `docker run --rm --detach --publish 8000:8000 --volume speaches-cache:/home/ubuntu/.cache/huggingface/hub ghcr.io/speaches-ai/speaches:latest-cpu`
     Before testing transcription, download the model into Speaches with PowerShell:
     `Invoke-RestMethod -Method Post -Uri "http://localhost:8000/v1/models/Systran/faster-whisper-tiny"`
     Then use URL `http://localhost:8000/v1` and model `Systran/faster-whisper-tiny`. You can confirm it is installed with `Invoke-RestMethod -Uri "http://localhost:8000/v1/models"`.
3. Under **Settings → Study notes and questions**, choose **Local Ollama**. Install Ollama, run `ollama pull qwen3:4b` (about 2.5 GB), then use URL `http://localhost:11434/v1` and model `qwen3:4b`. This keeps transcription, summaries and Ask local, with no OpenAI credits required. No API key is needed when both local services are selected.
4. Open the **Save to** dropdown, choose **New project…** and create one, e.g. **Entra ID**. Fill in
   - **What is it about?**: "AZ-104 Azure Administrator — identity section" (gives the AI context)
   - **Vocabulary**: "Entra ID, tenant, RBAC, Conditional Access, PIM, B2B" (helps the transcriber spell jargon)

## Recording a lecture

1. Go to the tab with the video and **click the TORU toolbar icon on that tab**. Chrome only lets an extension capture a tab after you invoke it there.
2. Pick the project, choose whether you want **AI study notes when I stop**, and press **Start recording**. Then play the video.
3. Watch the transcript fill in. Jot anything in **My notes**; the AI makes sure your points are covered.
4. Press **Stop**. If AI notes are on, the study notes appear in **Summary** a few seconds later.

### AI study notes: on or off

Each summary uses the AI service selected in **Settings → Study notes and questions**. OpenAI uses your account credits; Ollama runs locally.

- The **AI study notes when I stop** switch on the recorder sets the default. TORU remembers it, and it's also in Settings.
- **While recording**, the same switch (in the side panel or the mini player) changes it for the current lecture only. When TORU moves on to the next lecture, the new note keeps your choice.
- With it off you still get the full transcript. You can write notes for any lecture later with **Write study notes** on its Summary tab.

### When nothing can be heard

- **While recording:** if the tab plays nothing for 20 seconds (the video is paused or muted, or hasn't started), the side panel and the mini player say **Nothing is playing in the recorded tab**. Recording carries on, and silence isn't sent, so it costs nothing.
- **When you stop:** if nothing was said and you typed no notes, TORU doesn't keep an empty note. It tells you instead: **Nothing was heard in "…", so no note was saved**, in the side panel, and **Nothing was saved** in the mini player. If you typed notes, the note is kept with them.

### Side panel or mini player

You don't need to keep TORU open. Closing the side panel never stops a recording; the toolbar icon shows **REC** (or **II** when paused).

To keep an eye on it without the panel, press **Mini player** in the panel while recording. The panel closes and a small bar appears at the bottom right of the lecture page:

- **Click the bar** to show or hide the live transcript, and the AI-notes switch.
- **Pause** and **Stop** work right there.
- **Drag** it by the dotted handle; it remembers where you put it.
- The **panel icon** in the expanded view switches back to the side panel.
- It follows you to the next lecture, and when you stop it shows "Saved to Entra ID · Study notes ready" with an **Open notes** button.

TORU remembers the view you used last, so the next recording starts in it. You can also set it in **Settings → While recording**. The mini player lives on the page, so it's hidden while the video is in full screen. The recording and transcript carry on regardless.

Other ways to start or stop:

- **Alt+Shift+R** on the tab. You can change this at `chrome://extensions/shortcuts`.
- **Right-click the page → "TORU: start or stop recording this tab"**.

If you see *"Chrome needs your OK for this tab first"*, use one of these two. They always grant permission for the tab. With the mini player view selected, the shortcut starts recording straight into the mini player without opening the panel.

## The library

The book icon in the panel opens the full-page library:

- **Projects**: browse each project, edit its context and vocabulary, and **Export…** it.
- **Notes**: summary, timestamped transcript and your own notes. You can rename, move to another project, copy as Markdown, **export as PDF or .md**, regenerate the summary, or delete.
- **Search**: searches titles, summaries, your notes and full transcripts.

### Export as PDF or Markdown

You can export one lecture (**⋯ → Export as PDF or .md…** on the note), a whole project (**Export…** on the project page), or several projects at once (**Export all…** on the library home, or **Settings → Your data → Export notes…**).

In the export dialog you choose:

- **Projects** (Export all only): every project is selected to start with; click one to leave it out, or use **Clear all** / **Select all**.
- **Format:** **PDF** (typeset A4 pages: TORU heading, page numbers, timestamped transcripts) or **Markdown (.md)**.
- **What to include:** Study notes, My notes, Questions & answers, Transcripts. Sections a lecture doesn't have are skipped, not written as empty files.
- **How to arrange it:**
  - **Folder per lecture:** each lecture gets its own folder with separate files.
  - **File per lecture:** each lecture in one file.
  - **One document:** every lecture of a project in one file, each starting on a new page. Good for printing or reading straight through. In **Export all** this is called **File per project**.
  - **One combined file** (Export all only): all the chosen projects merged into a single PDF or .md, one project after another.

The dialog previews the exact files it will write. Several files download as one `.zip`; a single file downloads on its own. A "folder per lecture" export of a project looks like this:

```
Entra ID/
  00 Overview.md            ← every lecture, with dates, lengths and links to its files
  01 Entra ID Overview/
    Study notes.md
    My notes.md
    Questions and answers.md
    Transcript.md
  02 Demo - Exploring your Entra ID Tenant/
    …
```

- **Ordering:** lectures are numbered oldest first, so they follow the course order.
- **Export all:** unless it's one combined file, this adds a dated top folder (`TORU export 2026-12-11/`) with one folder per project.
- **Markdown links:** the overview's links work in VS Code, Obsidian or on GitHub.
- **Names:** file names are safe on Windows, macOS and Linux.
- **PDF font:** PDFs use the Roboto font, which covers English, German and other Latin-script languages, plus Greek and Cyrillic. Text in Sinhala, Tamil, Hindi, Chinese and similar scripts can't be shown in PDFs. The dialog warns you; use Markdown for those lectures.
- **Download size:** PDF support (about 2 MB) loads only the first time you export a PDF.

### Ask: a conversation about a lecture

Every note has an **Ask** tab, in the side panel and in the library:

- Start with a suggestion (**Explain the main idea simply**, **What should I remember for the exam?**, **Quiz me, one question at a time**, **Give me a real-world example**) or type your own question. Press Enter to send and Shift+Enter for a new line.
- Answers are based on that lecture's transcript, study notes and your own notes, and cite times like **[4:20]** so you can find the moment in the Transcript tab. If the lecture doesn't cover something, the answer says so before adding general knowledge under "Beyond the lecture".
- Follow-up questions carry the conversation. **Quiz me** asks one question at a time and gives feedback on your answer.
- Answers appear as they're written. **Stop** keeps what's there so far; **Try again** retries one that failed.
- Conversations are saved with the note and included in exports (PDF or .md), **Copy as Markdown** and backups. **Clear chat** deletes one.
- You can ask while a lecture is still recording; answers use the transcript so far.

It uses the model set under **Settings → Study notes and questions** (default `gpt-5-mini`).

#### Context meter, long conversations and compaction

Each question sends the lecture plus the conversation so far.

**The meter.** The Ask footer shows **≈ tokens per question** and what share of the model's limit that is. Before sending, it's an estimate based on character count, using the ratio learned from the model provider's reported usage, which varies by language. When available, it also shows the last request's token counts. Hover over it for a breakdown: lecture, conversation, the model's limit, last answer. The bar turns amber at 70% of the model's limit and red at 90%.

**What gets sent per question:**
- The transcript may use up to half of the model's limit, capped at about 100k tokens (roughly 6 hours of lecture). For longer lectures the middle is left out, and the Ask tab says so.
- The conversation is capped at about 24k tokens. Older messages that don't fit aren't sent, and the Ask tab warns you instead of silently forgetting them.

**Compact.** Folds the older messages into a short summary, keeping the 4 newest messages word for word. The summary covers what was asked, the key points of each answer, corrections, and quiz progress such as "3 of 4 correct". Later questions send the summary instead of the originals, so TORU remembers more and each question costs less.
- It's one small extra request, and the lecture isn't re-sent for it.
- The originals stay saved, folded under a divider ("26 earlier messages compacted") with **Show summary** and **Show messages**.
- To have it happen automatically, turn on **Settings → Compact long conversations automatically**.

**Full transcript / Study notes only.** A switch in the Ask footer, set per lecture. **Study notes only** sends the summary and your notes instead of the transcript. It's far cheaper for long lectures, but answers can't cite times.

Model limits come from a built-in table: gpt-5 family 400k, gpt-4.1 about 1M, gpt-4o 128k, o-series 200k, minus each model's reply allowance. Unknown models are treated cautiously as 128k.

### Appearance

**Settings → Appearance**: **System** (default) follows Windows' light or dark mode and switches with it; **Light** and **Dark** override it. The side panel, library and mini player all follow the choice.

## Languages

TORU transcribes about 80 languages, and can write the study notes in a different language from the lecture's.

- **Spoken language** (Settings → Transcription, or per project). Auto-detect works for most lectures, but pick the language for anything other than English. TORU then tells the transcriber to expect that language plus English, because lecturers often mix in English terms. It also asks for the language's own script, so a Sinhala lecture comes back as සිංහල, not romanised or translated. Put names and technical terms in the project's **Vocabulary**, spelled the way they should appear.
- **How well it works.** OpenAI's models are strong for about 57 languages, including English, German, French, Hindi and Tamil. Languages marked **less accurate** in the list, Sinhala among them, are understood too, but expect more mistakes, especially with mixed Sinhala–English speech or poor audio. Local model language support and quality depend on the model you run.
- **Check first.** Settings → **Test transcription** sends one second of silence to the selected service, so you can check that the server/model is reachable.
- **Write study notes in** (Settings → Study notes and questions, or per project). Choose **The language of the lecture** or any other language, for example English notes from a Sinhala or German lecture. The default is English, as before.
- **Ask** answers in the language you write your question in.
- **Display and search.** Sinhala, Tamil, Hindi and other scripts display with Windows' Nirmala UI font (or Noto fonts elsewhere), and search works in any script.

## Costs

| Part | OpenAI model | Roughly |
|---|---|---|
| Transcription | `gpt-transcribe` | per minute of speech; check OpenAI's pricing page for the current rate |
| Study notes (optional) | `gpt-5-mini` | well under 1¢ per lecture, and nothing when AI notes are off |
| Ask (per question) | `gpt-5-mini` | well under 1¢ for an 11-minute lecture; each question re-sends the lecture as context, which OpenAI's automatic prompt caching discounts on follow-ups. The Ask footer shows the real token counts |

These are the prices I last saw; check OpenAI's pricing page. Select local Whisper and Ollama to avoid OpenAI charges for transcription, study notes and Ask. Silent stretches aren't sent, so they cost nothing.

**Transcription model.** TORU uses `gpt-transcribe`, OpenAI's current transcription model, and nothing older. If your settings were saved by an earlier version with `gpt-4o-mini-transcribe`, `gpt-4o-transcribe` or `whisper-1` (which OpenAI shuts down on 26 February 2027), TORU uses `gpt-transcribe` instead, with no action needed.

## Your data

- Notes, transcripts, projects and your API key live in the extension's own storage (IndexedDB) in this Chrome profile.
- **Removing the extension deletes that data.** Reloading or rebuilding it is safe. Use **Settings → Export backup** now and then; **Import backup** restores it. The backup leaves out your API key.
- The manifest pins the extension ID, so moving or re-loading the `dist` folder keeps your data.
- Audio is kept only until its chunk is transcribed, then deleted. Audio that fails (e.g. a bad API key) waits for **Retry**. That's about 1 MB per 30 s, so **Settings → Your data** shows how much space TORU uses and can **discard waiting audio**. Each affected note also has its own **Discard audio** button. Leftovers from deleted notes are cleaned up automatically.

## If something goes wrong

| Symptom | Fix |
|---|---|
| "Chrome needs your OK for this tab first" | Press Alt+Shift+R on the tab, or right-click the page → TORU |
| A note says "Needs attention" | Read the message. **Retry transcription** resends audio that failed; **Try again** rewrites the summary |
| Bad or expired API key mid-recording | Recording continues and the audio is kept. Fix the key in Settings and it's sent automatically |
| "Interrupted" | The browser closed or the extension reloaded mid-recording. Use Retry to finish what was captured |
| Can't record a page | Chrome blocks its own pages (`chrome://`, Web Store). Normal web pages work |
| "Nothing is playing in the recorded tab" | Play the video and check it isn't muted (in the player or on the tab) |
| "Nothing was heard … so no note was saved" | The recording had no speech. Check the video's sound, then record again |
| Test says OpenAI refused a transcription | Read the message. If it's about the language, choose Auto-detect for now, or another language close to it |
| A Sinhala (or other) lecture comes back in English letters or translated | Set the **Spoken language** for the project or in Settings; Auto-detect can mistake it |
| The same sentences appear twice in an older note | On quiet audio the transcriber sometimes returned the context TORU gave it. New recordings drop that copied text |

## Development

```bash
npm run dev        # rebuilds dist/ on every change; then click ↻ on the extension card
npm run typecheck
npm run test:e2e   # builds, loads dist/ into your Chrome (throwaway profile) and runs the end-to-end suite
```

The end-to-end test seeds data, screenshots every view into `.e2e-out/`, then runs full recordings: live chunks, pause/resume, auto-split on navigation, summaries on and off, the mini player on a real web page (expand, pause, AI-notes switch, re-appearing on the next lecture, stop), and clean-up. It uses a synthetic audio stream and a mocked OpenAI API, so it costs nothing. Set `CHROME_PATH` if Chrome is installed somewhere else.

### Memory and performance

- **Recording:** the audio worklet downmixes and resamples to 16 kHz 16-bit on the audio thread, so the recorder only ever holds the small format and encodes each WAV with a single allocation. Measured over a recording: peak audio memory 2.6 MB (was 15.9 MB).
- **Search:** it runs once typing pauses (250 ms). While the search view is open, each lecture's transcript is kept as one string, built with `join`, since a global regex `replace` leaves word-sized string pieces costing ~3× the memory. The cache is released when search closes. With 300 lectures: about 0.4 s of CPU per typed query (was 1.8–3.5 s) and a 20 MB peak (was 33–42 MB).
- **Live updates:** each audio chunk emits several change events; open views reload once per burst. The mini player receives only new transcript lines. Level meters only stream while one is on screen.
- **Measuring:** every TORU page (side panel, library, offscreen recorder) runs in **one renderer process and shares one JS heap**. Measure one page at a time, or the numbers include the others. ArrayBuffers (audio) sit outside the JS heap; read them with CDP `Runtime.getHeapUsage` → `backingStorageSize`.

### How it fits together

```
side panel / library (React)
        │  START ─────────────►  service worker (background.js)
        │                         • tabCapture.getMediaStreamId (needs the tab permission)
        │                         • creates/closes the offscreen recorder
        │                         • auto-split on navigation, REC badge, shortcut, context menu
        │                         • injects the mini player (widget.js) into the recorded page
        │                                   │
        │  STOP / PAUSE ───────►  offscreen document (recorder)
        │                         • plays the tab audio back so you still hear it
        │                         • AudioWorklet → 16 kHz mono WAV chunks, cut at pauses (15–30 s)
        │                         • queue → selected transcription service → segments
        │                         • on stop: selected AI service → study notes (if switched on)
        │                         • pushes live state to the mini player over a port
        ▼
   IndexedDB  ◄── shared by every context; changes broadcast over a BroadcastChannel
```

The **Ask** tab talks to the selected AI provider (streamed chat completions, with a non-streaming fallback). Choose OpenAI or local Ollama in Settings. Conversations are stored in the `messages` store (IndexedDB v2), keyed by note and turn number.

### Transcription requests

Each 15–30 s chunk is sent to the selected service's `/audio/transcriptions` endpoint using the OpenAI-compatible multipart format. For local Whisper with [Speaches](https://speaches.ai/), use API base URL `http://localhost:8000/v1` and model `Systran/faster-whisper-tiny` in **Settings → Transcription**. TORU asks Chrome for access only to that server's origin. For local services, TORU sends `file`, `model`, `response_format`, `language` and `prompt` fields and expects JSON with a `text` property. The selected language, project vocabulary and short context are included in the request.

OpenAI transcription uses `gpt-transcribe`; older model names in saved OpenAI settings are replaced with that model (`src/lib/transcribeModels.ts`). Local model names are sent unchanged. Any sentence copied from the prompt is dropped (`src/lib/promptCopy.ts`). The language table is `src/lib/languages.ts`.

**Local model choices:** The default `Systran/faster-whisper-tiny` is the lightest and fastest option, though accuracy is lower. Try `Systran/faster-whisper-base` for a balance, or `Systran/faster-whisper-small` for better accuracy with more memory. The underlying [whisper.cpp model guide](https://github.com/ggml-org/whisper.cpp) lists approximate memory use of 273 MB (`tiny`), 388 MB (`base`) and 852 MB (`small`). Whisper needs a local transcription server such as Speaches; Ollama's documented audio model is Gemma 4 E2B, not Whisper.

| Path | What's there |
|---|---|
| `src/background/` | Service worker |
| `src/offscreen/` | Recorder: capture, chunking, transcription queue |
| `src/lib/` | Data store, OpenAI client, pipeline, audio encoding, prompts, export |
| `src/ui/` | Design system (`styles.css`), shared components, Markdown renderer |
| `src/sidepanel/`, `src/library/` | The two pages |
| `src/widget/` | The on-page mini player (content script, no framework) |
| `public/` | `manifest.json`, icons, the audio worklet |
| `tests/e2e.cjs` | End-to-end suite |

The default study-notes prompt is in `src/lib/prompts.ts`. You can also override it in Settings, or per project.
