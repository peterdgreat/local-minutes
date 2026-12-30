# Local Minutes

Offline meeting and interview notes with on-device transcription. Record a meeting or import an audio or video file, get a clickable word level transcript, write notes beside it, and export Markdown, SRT or WebVTT. Audio never leaves the browser.

**Live demo:** [peterajayi.pages.dev/local-minutes](https://peterajayi.pages.dev/local-minutes/)

Local Minutes is an installable local first web app. Install it from the browser menu on desktop or phone and it opens like a desktop app and works offline once the page and a speech model are cached.

## What it does

- Record from the microphone, or import WAV, MP3, M4A, OGG, MP4 or WebM
- Transcribe on device with TinyASR in a Web Worker, with live captions while it runs
- Play the recording back beside a clickable timestamped transcript that highlights the active word
- Write notes in a distraction free editor with automatic local saving
- Search meetings by title, notes or transcript
- Export Markdown notes with timestamps, SRT, WebVTT, or a JSON backup of notes and transcripts
- Store audio, transcripts and notes in IndexedDB on the device
- Install as an app and reopen offline through a service worker app shell
- Keyboard and screen reader friendly, with reduced motion and forced colour support

## Run locally

The app needs no build step. Serve this folder over localhost:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

The first transcription in a language downloads that speech model from Hugging Face (about 33 MB for English) and caches it in Cache Storage for later offline use. The app shell files are cached by the service worker.

## How it is put together

| File | Purpose |
| --- | --- |
| `index.html` | App shell with three views: new recording, library and meeting notes |
| `app.js` | Hash router, IndexedDB storage, recording, import, transcription jobs and exports |
| `styles.css` | Responsive styles built on the portfolio design tokens |
| `sw.js` | Service worker that precaches the app shell and serves it offline |
| `manifest.webmanifest` | Installable app metadata and icons |
| `vendor/tiny-captions/` | Copy of the open source `tiny-captions` library (core helpers, player element and TinyASR adapter) |
| `vendor/tinyasr.wasm` | TinyASR single threaded WebAssembly build |
| `vendor/models/` | TinyASR support files: Silero VAD and paragraph model |
| `sample/demo.m4a` | Short sample recording for the Try the sample button |
| `icons/` | Generated app icons, see `tools/make_icons.py` |

No framework and no bundler. `app.js` imports the vendored ES modules directly.

### Data and privacy

- Audio is decoded in memory and transcribed by WebAssembly and a Web Worker on the device. There is no upload endpoint.
- Meeting records live in the browser's IndexedDB for this origin. Notes and transcripts are plain objects; the audio is stored as a `Blob`.
- Speech model and engine files are fetched from Hugging Face on first use. Like any web request, that download shows your IP address to the host. The model is cached afterwards so later use is offline.
- Clearing site data in the browser removes your meetings. Use Export notes backup for a JSON copy of notes and transcripts. Audio is not included in that backup.
- If the browser refuses to store a large audio file because the quota is full, the meeting is saved without audio and the transcript still opens with a notice.

## Testing

There is no unit test suite in this folder because the logic lives in the browser. The vendored `tiny-captions` core has its own tests:

```sh
cd ../tiny-captions && node --test tests/
```

Manual smoke test:

1. Open `#/new`, press Try the sample recording and wait for the progress card to finish.
2. Confirm the meeting opens with a transcript and player; click a timestamp and a word.
3. Edit the title and add notes, reload, and confirm everything is still there.
4. Download Markdown and check the notes and timestamped transcript.
5. Open Meetings, search for a word, then delete the meeting and confirm the library updates.
6. Go offline in DevTools, reload, and confirm the app shell and saved meetings open.

## Limitations

- TinyASR supports 75 languages, but not Yoruba, Hausa, Igbo or Nigerian Pidgin yet. English recognition handles Nigerian English accents.
- Choose the spoken language yourself. There is no language auto detection in the app.
- Audio is decoded fully in memory, so very long meetings need free RAM. Prefer recordings under a couple of hours on phones.
- Audio is stored in IndexedDB, which browsers usually cap in the hundreds of megabytes per site. Very large files may be saved as transcript only.
- This is an installable PWA, not a native or Tauri shell. Microphone recording and installation depend on browser support.
- Firefox private windows and some embedded browsers block IndexedDB or service workers; the app reports what it can.

## Credits and licences

- Speech recognition: [TinyASR](https://github.com/dkaraush/tinyasr), Apache License 2.0. The WebAssembly build and support model files are unmodified TinyASR files.
- Models are downloaded from the [TinyASR Hugging Face repository](https://huggingface.co/TelegramMessenger/TinyASR).
- TinyASR credits [Silero VAD](https://github.com/snakers4/silero-vad) (MIT) for voice activity detection and uses [YODAS v3](https://huggingface.co/datasets/espnet/yodas3) (CC BY 3.0) among its data sources. Attribution for the underlying models belongs to the TinyASR authors.
- Captions player and helpers: tiny-captions (in the sibling `../tiny-captions` folder, vendored under `vendor/tiny-captions/`), MIT, by Peter Ajayi.
- App code, styles and icons: MIT, by Peter Ajayi.

Built by [Peter Ajayi](https://peterajayi.pages.dev/).
