import { TinyASR, LANGUAGES } from './vendor/tiny-captions/tinyasr.js';
import { formatClock, joinWords, slugify, toMarkdown } from './vendor/tiny-captions/core.js';
import './vendor/tiny-captions/captioned-audio.js';

const $ = (id) => document.getElementById(id);

const STORE = 'sessions';
const DB_NAME = 'local-minutes';
const DB_VERSION = 1;

/* ------------------------------------------------------------------ */
/* Local storage (IndexedDB)                                          */
/* ------------------------------------------------------------------ */

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('This browser does not support local storage for meetings.'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('created', 'created');
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open local storage.'));
    });
  }
  return dbPromise;
}

async function withStore(mode, callback) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let result;
    const request = callback(store);
    if (request) request.onsuccess = () => { result = request.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('Local storage failed.'));
    tx.onabort = () => reject(tx.error || new Error('Local storage was interrupted.'));
  });
}

const getAllSessions = () => withStore('readonly', (store) => store.getAll());
const getSession = (id) => withStore('readonly', (store) => store.get(id));
const putSession = (session) => withStore('readwrite', (store) => store.put(session));
const removeSession = (id) => withStore('readwrite', (store) => store.delete(id));

/* ------------------------------------------------------------------ */
/* Small helpers                                                      */
/* ------------------------------------------------------------------ */

const newId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const reduceMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function formatMb(bytes) {
  return `${(Number(bytes || 0) / 1e6).toFixed(1)} MB`;
}

function displayTitle(session) {
  return (session.title || '').trim() || 'Untitled meeting';
}

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function languageLabel(code) {
  return (LANGUAGES[code] && LANGUAGES[code].label) || code || 'Unknown';
}

function noiseFallbackTitle() {
  return `Recording ${new Date().toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  })}`;
}

function transcriptText(words) {
  return joinWords(words || []).replace(/\s*\n+\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

function snippetFor(session, limit = 170) {
  const source = (session.notes || '').trim() || transcriptText(session.words);
  if (!source) return '';
  const flat = source.replace(/\s+/g, ' ').trim();
  return flat.length > limit ? `${flat.slice(0, limit).trimEnd()}…` : flat;
}

function downloadFile(filename, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand && document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('Clipboard is not available in this browser.');
}

/* ------------------------------------------------------------------ */
/* Element references                                                 */
/* ------------------------------------------------------------------ */

const views = {
  new: $('view-new'),
  sessions: $('view-sessions'),
  session: $('view-session'),
};
const navLinks = Array.from(document.querySelectorAll('[data-nav]'));
const announcer = $('app-announcer');
const offlineChip = $('offline-chip');
const installButton = $('install-button');

const languageSelect = $('language');
const modelHint = $('model-hint');
const recordForm = $('record-form');
const recordTitle = $('record-title');
const recordStart = $('record-start');
const recordStop = $('record-stop');
const recordTimer = $('record-timer');
const recordNote = $('record-note');
const importForm = $('import-form');
const importTitle = $('import-title');
const importFile = $('import-file');
const importStart = $('import-start');
const sampleStart = $('sample-start');

const progressCard = $('progress-card');
const progressTitle = $('progress-title');
const progressBar = $('progress-bar');
const progressStatus = $('progress-status');
const cancelTranscribe = $('cancel-transcribe');
const retryTranscribe = $('retry-transcribe');
const previewWrap = $('preview-wrap');
const previewPlayer = $('preview-player');

const sessionsTitle = $('sessions-title');
const sessionSearch = $('session-search');
const sessionList = $('session-list');
const sessionsEmpty = $('sessions-empty');
const sessionsNoMatch = $('sessions-no-match');
const libraryStatus = $('library-status');
const exportBackupButton = $('export-backup');

const sessionHeading = $('session-heading');
const sessionMeta = $('session-meta');
const sessionTitle = $('session-title');
const sessionStatus = $('session-status');
const sessionPlayer = $('session-player');
const sessionNoAudio = $('session-no-audio');
const sessionNotes = $('session-notes');
const exportMdButton = $('export-md');
const copyMdButton = $('copy-md');
const deleteSessionButton = $('delete-session');

const deleteDialog = $('delete-dialog');
const deleteCancel = $('delete-cancel');
const deleteConfirm = $('delete-confirm');

/* ------------------------------------------------------------------ */
/* Announcer, network and install                                     */
/* ------------------------------------------------------------------ */

let announceTimer = 0;
function announce(message) {
  clearTimeout(announceTimer);
  announcer.textContent = '';
  announceTimer = setTimeout(() => {
    announcer.textContent = message;
  }, 40);
}

function updateNetworkChip() {
  offlineChip.hidden = navigator.onLine !== false;
}

window.addEventListener('online', () => {
  updateNetworkChip();
  announce('Back online.');
});
window.addEventListener('offline', () => {
  updateNetworkChip();
  announce('You are offline. Saved meetings and downloaded speech models still work.');
});
updateNetworkChip();

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});
installButton.addEventListener('click', async () => {
  if (!installPrompt) return;
  const promptEvent = installPrompt;
  installPrompt = null;
  installButton.hidden = true;
  try {
    promptEvent.prompt();
    await promptEvent.userChoice;
  } catch {
    // The browser may dismiss the prompt.
  }
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  installButton.hidden = true;
  announce('Local Minutes was installed on this device.');
});

/* ------------------------------------------------------------------ */
/* Transcription engine                                               */
/* ------------------------------------------------------------------ */

let engine = null;
function getEngine() {
  if (!engine) {
    engine = new TinyASR({
      wasmUrl: new URL('./vendor/tinyasr.wasm', import.meta.url).href,
      workerUrl: new URL('./vendor/tiny-captions/tinyasr-worker.js', import.meta.url).href,
      assetsBase: new URL('./vendor/models/', import.meta.url).href,
      cacheName: 'tinyasr-models-v1',
    });
  }
  return engine;
}

/* ------------------------------------------------------------------ */
/* Job state and progress UI                                          */
/* ------------------------------------------------------------------ */

let activeJob = null;
let failedJob = null;
let selectedFile = null;
let previewUrl = null;

function updateModelHint() {
  const info = LANGUAGES[languageSelect.value] || LANGUAGES.en;
  modelHint.textContent = `First use downloads the ${info.label} speech model, about ${Math.round(info.sizeMb)} MB, and caches it for offline use.`;
}

function updateControls() {
  const busy = Boolean(activeJob);
  const isRecording = Boolean(recording);
  languageSelect.disabled = busy;
  importFile.disabled = busy;
  importStart.disabled = busy || !selectedFile;
  recordStart.disabled = busy || isRecording;
  recordStop.disabled = busy || !isRecording;
  sampleStart.disabled = busy || isRecording;
  cancelTranscribe.hidden = !busy;
  retryTranscribe.hidden = !failedJob || busy;
  if (busy) retryTranscribe.hidden = true;
}

function resetProgressCard() {
  progressCard.hidden = true;
  previewWrap.hidden = true;
  progressBar.hidden = false;
  progressBar.removeAttribute('value');
  progressStatus.classList.remove('error');
  progressTitle.textContent = 'Transcribing on this device';
}

function showNotice(message, { isError = false, title = 'Heads up' } = {}) {
  progressCard.hidden = false;
  progressTitle.textContent = title;
  progressBar.hidden = true;
  progressStatus.textContent = message;
  progressStatus.classList.toggle('error', isError);
  previewWrap.hidden = true;
  cancelTranscribe.hidden = true;
  retryTranscribe.hidden = true;
}

function setPreviewUrl(blob) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = blob ? URL.createObjectURL(blob) : null;
  if (previewUrl) {
    previewPlayer.setAttribute('src', previewUrl);
  } else {
    previewPlayer.removeAttribute('src');
    previewPlayer.setWords([]);
  }
}

async function saveSessionWithFallback(session) {
  try {
    await putSession(session);
    return { session, audioOmitted: false };
  } catch (firstError) {
    console.warn('Full session save failed, trying without audio', firstError);
    const lean = { ...session, audio: null, audioOmitted: true, mime: '', size: 0 };
    await putSession(lean);
    return { session: lean, audioOmitted: true };
  }
}

async function transcribeBlob(blob, rawTitle, language) {
  if (activeJob) return;
  failedJob = null;
  const fallback = noiseFallbackTitle();
  const title = (rawTitle || '').trim() || fallback;
  const languageLabelText = languageLabel(language);

  resetProgressCard();
  progressCard.hidden = false;
  progressTitle.textContent = 'Transcribing on this device';
  progressBar.hidden = false;
  progressBar.removeAttribute('value');
  progressStatus.classList.remove('error');
  progressStatus.textContent = 'Preparing the recording...';
  previewWrap.hidden = true;

  const job = {
    controller: new AbortController(),
    blob,
    rawTitle,
    language,
  };
  activeJob = job;
  setPreviewUrl(blob);
  previewPlayer.setAttribute('label', `Live transcript of ${title}`);
  previewPlayer.setAttribute('filename', slugify(title, 'recording'));
  previewPlayer.setWords([]);
  updateControls();
  announce('Transcription started on this device.');

  let latestWords = [];
  let revealed = false;

  try {
    const result = await getEngine().transcribe(blob, {
      language,
      signal: job.controller.signal,
      onProgress: (event) => {
        if (event.phase === 'engine') {
          progressStatus.textContent = 'Starting the speech engine on this device...';
          progressBar.removeAttribute('value');
        } else if (event.phase === 'download') {
          if (event.cached) {
            progressStatus.textContent = `Using the cached ${languageLabelText} speech model.`;
            progressBar.value = 1;
          } else {
            const pct = event.progress != null ? ` (${Math.round(event.progress * 100)}%)` : '';
            const size = event.loaded
              ? `: ${formatMb(event.loaded)}${event.total ? ` of ${formatMb(event.total)}` : ''}`
              : '';
            progressStatus.textContent = `Downloading the ${languageLabelText} speech model, one time only${size}${pct}...`;
            if (event.progress != null) progressBar.value = event.progress;
            else progressBar.removeAttribute('value');
          }
        } else if (event.phase === 'decode') {
          progressStatus.textContent = 'Decoding the audio for transcription...';
          progressBar.removeAttribute('value');
        } else if (event.phase === 'transcribe') {
          if (event.progress != null && event.progress > 0) {
            progressBar.value = event.progress;
            progressStatus.textContent = `Transcribing on this device... ${Math.round(event.progress * 100)}%`;
          } else {
            progressBar.removeAttribute('value');
            progressStatus.textContent = 'Transcribing on this device...';
          }
          if (event.words && event.words.length) {
            latestWords = event.words;
            if (!revealed) {
              revealed = true;
              previewWrap.hidden = false;
            }
            previewPlayer.setWords(event.words);
          }
        }
      },
    });

    if (!result.words.length) {
      progressBar.hidden = true;
      progressStatus.textContent = 'No speech was recognised in this recording. Nothing was saved. Try another file or check the spoken language.';
      progressStatus.classList.add('error');
      progressTitle.textContent = 'Nothing to save';
      cancelTranscribe.hidden = true;
      announce('No speech was recognised. Nothing was saved.');
      return;
    }

    const now = new Date().toISOString();
    const session = {
      id: newId(),
      title,
      created: now,
      updated: now,
      duration: result.duration || 0,
      language: result.language || language,
      requestedLanguage: language,
      words: result.words,
      notes: '',
      audio: blob,
      mime: blob.type || '',
      size: blob.size,
      audioOmitted: false,
    };

    const saved = await saveSessionWithFallback(session);
    const record = saved.session;
    const wordCount = record.words.length;
    const speed = result.rtf > 0 ? `, ${(1 / result.rtf).toFixed(1)} times faster than real time` : '';
    const summary = `${wordCount} words transcribed in ${result.elapsed.toFixed(1)} seconds${speed}.`;

    selectedFile = null;
    importFile.value = '';
    importTitle.value = '';
    recordTitle.value = '';
    setPreviewUrl(null);
    resetProgressCard();

    const onNewView = parseHash().name === 'new';
    if (onNewView) {
      announce(`Meeting saved. ${summary}`);
      location.hash = `#/session/${encodeURIComponent(record.id)}`;
    } else {
      announce(
        `Meeting saved to your library. ${summary}${saved.audioOmitted ? ' The audio was too large to store, so only the transcript was kept.' : ''}`,
      );
    }
  } catch (error) {
    if (error && error.name === 'AbortError') {
      progressBar.hidden = true;
      progressTitle.textContent = 'Transcription cancelled';
      progressStatus.textContent = 'Nothing was saved. You can choose the file again or record a new meeting.';
      progressStatus.classList.remove('error');
      retryTranscribe.hidden = true;
      previewWrap.hidden = true;
      announce('Transcription cancelled. Nothing was saved.');
    } else {
      console.error(error);
      failedJob = { blob, rawTitle, language };
      progressBar.hidden = true;
      progressTitle.textContent = 'Could not finish transcribing';
      progressStatus.textContent = `Something went wrong: ${error.message || error}`;
      progressStatus.classList.add('error');
      previewWrap.hidden = !latestWords.length;
      announce('Transcription failed. Nothing was saved.');
    }
  } finally {
    if (activeJob === job) activeJob = null;
    updateControls();
  }
}

/* ------------------------------------------------------------------ */
/* Microphone recording                                               */
/* ------------------------------------------------------------------ */

let recording = null;

function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return options.find((type) => {
    try {
      return MediaRecorder.isTypeSupported(type);
    } catch {
      return false;
    }
  }) || '';
}

function extensionForMime(mime) {
  if (/mp4|m4a|aac/i.test(mime)) return 'm4a';
  if (/ogg/i.test(mime)) return 'ogg';
  if (/mpeg|mp3/i.test(mime)) return 'mp3';
  if (/wav/i.test(mime)) return 'wav';
  return 'webm';
}

function resetRecordUi() {
  clearInterval(recording ? recording.timer : 0);
  recordTimer.textContent = '00:00';
  recordTimer.classList.remove('active');
}

function finishRecording(finished) {
  clearInterval(finished.timer);
  try {
    finished.stream.getTracks().forEach((track) => track.stop());
  } catch {
    // Tracks may already be stopped.
  }
  if (recording === finished) recording = null;
  recordTimer.textContent = '00:00';
  recordTimer.classList.remove('active');
  updateControls();
  if (finished.discard) return;

  const mime = finished.recorder.mimeType || finished.mime || 'audio/webm';
  const blob = new Blob(finished.chunks, { type: mime });
  if (!blob.size) {
    showNotice('No audio was recorded. Check that your microphone is connected and allowed, then try again.', {
      isError: true,
      title: 'Nothing was recorded',
    });
    updateControls();
    return;
  }
  transcribeBlob(blob, recordTitle.value, languageSelect.value);
}

function discardRecording() {
  if (!recording) return;
  recording.discard = true;
  try {
    if (recording.recorder.state !== 'inactive') recording.recorder.stop();
  } catch {
    // The recorder may already be inactive.
  }
}

recordStart.addEventListener('click', async () => {
  if (activeJob || recording) return;
  try {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function' || typeof MediaRecorder === 'undefined') {
      showNotice('Recording is not supported in this browser. Import an audio file instead.', {
        isError: true,
        title: 'Recording unavailable',
      });
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = pickRecorderMime();
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const current = {
      stream,
      recorder,
      mime,
      chunks: [],
      discard: false,
      startedAt: performance.now(),
      timer: 0,
    };
    recording = current;

    recorder.addEventListener('dataavailable', (event) => {
      if (event.data && event.data.size) current.chunks.push(event.data);
    });
    recorder.addEventListener('error', () => {
      showNotice('The microphone stopped unexpectedly. Nothing was recorded.', {
        isError: true,
        title: 'Recording stopped',
      });
      current.discard = true;
      finishRecording(current);
    });
    recorder.addEventListener('stop', () => finishRecording(current));

    recorder.start();
    recordTimer.textContent = '00:00';
    recordTimer.classList.add('active');
    current.timer = setInterval(() => {
      if (recording !== current) return;
      const total = Math.floor((performance.now() - current.startedAt) / 1000);
      recordTimer.textContent = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    }, 250);
    resetProgressCard();
    progressStatus.textContent = '';
    updateControls();
    announce('Recording. Press Stop and transcribe when you are done.');
  } catch (error) {
    if (recording) {
      clearInterval(recording.timer);
      recording.stream.getTracks().forEach((track) => track.stop());
      recording = null;
    }
    updateControls();
    const message =
      error && error.name === 'NotAllowedError'
        ? 'Microphone access was blocked. Allow microphone access in the browser, or import an audio file instead.'
        : `Could not start recording: ${error.message || error}`;
    showNotice(message, { isError: true, title: 'Recording unavailable' });
  }
});

recordStop.addEventListener('click', () => {
  updateControls();
  if (!recording) return;
  recordStop.disabled = true;
  try {
    recording.recorder.stop();
  } catch {
    finishRecording(recording);
  }
});

/* ------------------------------------------------------------------ */
/* Import                                                             */
/* ------------------------------------------------------------------ */

importFile.addEventListener('change', () => {
  selectedFile = importFile.files && importFile.files[0] ? importFile.files[0] : null;
  updateControls();
  if (selectedFile) {
    resetProgressCard();
    announce(`Selected ${selectedFile.name}. Ready to transcribe on this device.`);
  }
});

importForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!selectedFile || activeJob) return;
  if (selectedFile.size > 600 * 1024 * 1024) {
    showNotice('That file is larger than 600 MB. Trim it or split it into shorter recordings before transcribing.', {
      isError: true,
      title: 'File too large',
    });
    return;
  }
  transcribeBlob(selectedFile, importTitle.value, languageSelect.value);
});

sampleStart.addEventListener('click', async () => {
  if (activeJob || recording) return;
  sampleStart.disabled = true;
  try {
    const response = await fetch('./sample/demo.m4a');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    await transcribeBlob(blob, 'Sample meeting recording', languageSelect.value);
  } catch (error) {
    showNotice(`Could not load the sample recording: ${error.message || error}`, {
      isError: true,
      title: 'Sample unavailable',
    });
  } finally {
    updateControls();
  }
});

languageSelect.addEventListener('change', updateModelHint);

cancelTranscribe.addEventListener('click', () => {
  if (activeJob) activeJob.controller.abort();
  if (recording) discardRecording();
});

retryTranscribe.addEventListener('click', () => {
  if (activeJob || !failedJob) return;
  const retry = failedJob;
  failedJob = null;
  transcribeBlob(retry.blob, retry.rawTitle, retry.language);
});

/* ------------------------------------------------------------------ */
/* Router                                                             */
/* ------------------------------------------------------------------ */

function parseHash() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  if (parts[0] === 'sessions') return { name: 'sessions' };
  if (parts[0] === 'session' && parts[1]) return { name: 'session', id: parts[1] };
  return { name: 'new' };
}

let currentSession = null;
let sessionPlayerUrl = null;
let saveTimer = 0;
let savePromise = Promise.resolve();
let routeToken = 0;
let allSessions = [];

function setSessionStatus(message, isError = false) {
  sessionStatus.textContent = message;
  sessionStatus.classList.toggle('error', Boolean(isError));
}

function setLibraryStatus(message) {
  libraryStatus.textContent = message;
}

async function flushSave() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (!currentSession) return;
  const snapshot = { ...currentSession, updated: new Date().toISOString() };
  currentSession.updated = snapshot.updated;
  savePromise = savePromise
    .then(() => putSession(snapshot))
    .then(() => {
      if (currentSession && currentSession.id === snapshot.id) setSessionStatus('Changes saved on this device.');
    })
    .catch((error) => {
      if (currentSession && currentSession.id === snapshot.id) {
        setSessionStatus(`Could not save changes: ${error.message || error}`, true);
      }
    });
  await savePromise;
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    flushSave();
  }, 400);
}

function cleanupSessionView() {
  // Pending edits are flushed by the route handler before this runs.
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (sessionPlayerUrl) {
    URL.revokeObjectURL(sessionPlayerUrl);
    sessionPlayerUrl = null;
  }
  if (sessionPlayer) {
    sessionPlayer.removeAttribute('src');
    sessionPlayer.setWords([]);
  }
  currentSession = null;
}

function setActiveNav(name) {
  const active = name === 'sessions' || name === 'session' ? 'sessions' : 'new';
  for (const link of navLinks) {
    if (link.dataset.nav === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function showView(name) {
  for (const [key, element] of Object.entries(views)) element.hidden = key !== name;
}

function focusHeading(heading) {
  if (!heading) return;
  try {
    heading.focus({ preventScroll: true });
  } catch {
    heading.focus();
  }
  window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
}

async function renderNewView() {
  document.title = 'Local Minutes | Offline meeting notes';
  updateModelHint();
  updateControls();
}

async function renderSessionsView(token) {
  document.title = 'Your meetings | Local Minutes';
  setActiveNav('sessions');
  setLibraryStatus('Loading meetings...');
  try {
    const sessions = (await getAllSessions()) || [];
    if (token !== routeToken) return;
    allSessions = sessions.sort((a, b) => String(b.created).localeCompare(String(a.created)));
    renderLibrary();
  } catch (error) {
    if (token !== routeToken) return;
    console.error(error);
    setLibraryStatus(`Could not open your meetings on this device: ${error.message || error}`, { isError: true });
  }
}

function renderLibrary() {
  const query = (sessionSearch.value || '').trim().toLowerCase();
  const matches = allSessions.filter((session) => {
    if (!query) return true;
    const haystack = [session.title || '', session.notes || '', transcriptText(session.words), (session.words || []).map((w) => w.text || '').join(' ')]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });

  sessionList.textContent = '';
  sessionsEmpty.hidden = allSessions.length > 0;
  sessionsNoMatch.hidden = !(allSessions.length > 0 && matches.length === 0);
  sessionList.hidden = matches.length === 0;

  if (allSessions.length > 0) {
    libraryStatus.textContent =
      query && matches.length !== allSessions.length
        ? `${matches.length} of ${allSessions.length} meetings match “${sessionSearch.value.trim()}”.`
        : `${allSessions.length} meeting${allSessions.length === 1 ? '' : 's'} saved in this browser.`;
  } else {
    libraryStatus.textContent = '';
  }

  const fragment = document.createDocumentFragment();
  for (const session of matches) {
    const item = document.createElement('li');
    const card = document.createElement('article');
    card.className = 'session-card';

    const heading = document.createElement('h2');
    const link = document.createElement('a');
    link.href = `#/session/${encodeURIComponent(session.id)}`;
    link.textContent = displayTitle(session);
    heading.appendChild(link);
    card.appendChild(heading);

    const meta = document.createElement('p');
    meta.className = 'meta';
    const parts = [formatDateTime(session.created), formatClock(session.duration || 0), languageLabel(session.language)];
    if (session.audioOmitted) parts.push('transcript only');
    meta.textContent = parts.filter(Boolean).join(' · ');
    card.appendChild(meta);

    const snippet = document.createElement('p');
    const text = snippetFor(session);
    snippet.className = text ? 'snippet' : 'snippet empty';
    snippet.textContent = text || 'No notes yet. Open to add notes.';
    card.appendChild(snippet);

    item.appendChild(card);
    fragment.appendChild(item);
  }
  sessionList.appendChild(fragment);
}

async function renderSessionView(id, token) {
  setActiveNav('session');
  try {
    const session = await getSession(id);
    if (token !== routeToken) return;
    if (!session) {
      announce('That meeting was not found. Showing your library instead.');
      location.replace('#/sessions');
      return;
    }
    currentSession = session;
    const title = displayTitle(session);
    document.title = `${title} | Local Minutes`;
    sessionHeading.textContent = title;
    sessionTitle.value = session.title || '';
    sessionNotes.value = session.notes || '';
    setSessionStatus('');
    const wordCount = (session.words || []).length;
    const metaParts = [formatDateTime(session.created), formatClock(session.duration || 0), languageLabel(session.language)];
    if (wordCount) metaParts.push(`${wordCount} words`);
    sessionMeta.textContent = metaParts.filter(Boolean).join(' · ');

    sessionPlayer.setAttribute('label', title);
    sessionPlayer.setAttribute('filename', slugify(title, 'meeting'));
    if (session.audio instanceof Blob) {
      sessionPlayerUrl = URL.createObjectURL(session.audio);
      sessionPlayer.setAttribute('src', sessionPlayerUrl);
      sessionPlayer.setWords(session.words || []);
      sessionNoAudio.hidden = true;
    } else {
      sessionPlayer.removeAttribute('src');
      sessionPlayer.setWords(session.words || []);
      sessionNoAudio.hidden = false;
      sessionNoAudio.textContent = session.audioOmitted
        ? 'The audio was too large to store on this device, so playback is unavailable. The transcript and notes are still here.'
        : 'No audio was stored with this meeting. The transcript and notes are still here.';
    }
  } catch (error) {
    if (token !== routeToken) return;
    console.error(error);
    announce(`Could not open this meeting: ${error.message || error}`);
    location.replace('#/sessions');
  }
}

async function handleRoute({ initial = false } = {}) {
  const route = parseHash();
  const token = ++routeToken;

  if (currentSession) await flushSave();
  cleanupSessionView();
  if (recording && route.name !== 'new') discardRecording();

  showView(route.name);
  setActiveNav(route.name);

  if (route.name === 'new') await renderNewView();
  else if (route.name === 'sessions') await renderSessionsView(token);
  else if (route.name === 'session') await renderSessionView(route.id, token);

  if (token !== routeToken) return;

  if (!initial) {
    if (route.name === 'new') focusHeading($('new-title'));
    else if (route.name === 'sessions') focusHeading(sessionsTitle);
    else focusHeading(sessionHeading);
  }
}

window.addEventListener('hashchange', () => {
  handleRoute();
});

/* ------------------------------------------------------------------ */
/* Library controls                                                   */
/* ------------------------------------------------------------------ */

sessionSearch.addEventListener('input', renderLibrary);

exportBackupButton.addEventListener('click', async () => {
  try {
    const sessions = (await getAllSessions()) || [];
    if (!sessions.length) {
      setLibraryStatus('There are no meetings to back up yet.');
      return;
    }
    const backup = {
      app: 'Local Minutes',
      exportedAt: new Date().toISOString(),
      note: 'Notes and transcripts only. Audio files stay on the device and are not included.',
      sessions: sessions.map((session) => {
        const { audio, ...rest } = session;
        return rest;
      }),
    };
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(`local-minutes-backup-${stamp}.json`, JSON.stringify(backup, null, 2), 'application/json');
    announce(`Backup of ${sessions.length} meeting${sessions.length === 1 ? '' : 's'} exported. Audio is not included.`);
    setLibraryStatus(`Backup exported with notes and transcripts for ${sessions.length} meeting${sessions.length === 1 ? '' : 's'}. Audio is not included.`);
  } catch (error) {
    console.error(error);
    setLibraryStatus(`Could not export the backup: ${error.message || error}`, { isError: true });
  }
});

/* ------------------------------------------------------------------ */
/* Session view controls                                              */
/* ------------------------------------------------------------------ */

sessionTitle.addEventListener('input', () => {
  if (!currentSession) return;
  const title = sessionTitle.value;
  currentSession.title = title;
  const shown = title.trim() || 'Untitled meeting';
  sessionHeading.textContent = shown;
  sessionPlayer.setAttribute('label', shown);
  sessionPlayer.setAttribute('filename', slugify(shown, 'meeting'));
  document.title = `${shown} | Local Minutes`;
  setSessionStatus('Saving...');
  scheduleSave();
});

sessionTitle.addEventListener('blur', () => {
  if (currentSession && saveTimer) flushSave();
});

sessionNotes.addEventListener('input', () => {
  if (!currentSession) return;
  currentSession.notes = sessionNotes.value;
  setSessionStatus('Saving...');
  scheduleSave();
});

sessionNotes.addEventListener('blur', () => {
  if (currentSession && saveTimer) flushSave();
});

function markdownFor(session) {
  const name = displayTitle(session);
  return toMarkdown({
    title: name,
    date: formatDate(session.created),
    duration: session.duration || 0,
    notes: session.notes || '',
    words: session.words || [],
  });
}

exportMdButton.addEventListener('click', () => {
  if (!currentSession) return;
  const name = displayTitle(currentSession);
  const md = markdownFor(currentSession);
  downloadFile(`${slugify(name, 'meeting')}.md`, md, 'text/markdown');
  setSessionStatus(`Markdown file “${slugify(name, 'meeting')}.md” downloaded.`);
  announce('Markdown file downloaded.');
});

copyMdButton.addEventListener('click', async () => {
  if (!currentSession) return;
  try {
    await copyText(markdownFor(currentSession));
    setSessionStatus('Markdown copied to the clipboard.');
    announce('Markdown copied to the clipboard.');
  } catch (error) {
    setSessionStatus(`Could not copy Markdown: ${error.message || error}`, true);
  }
});

deleteSessionButton.addEventListener('click', () => {
  if (!currentSession) return;
  if (typeof deleteDialog.showModal === 'function') {
    deleteDialog.showModal();
  } else if (window.confirm('Delete this meeting? This removes the notes, transcript and audio from this device.')) {
    confirmDelete();
  }
});

deleteCancel.addEventListener('click', () => deleteDialog.close());

deleteDialog.addEventListener('click', (event) => {
  if (event.target === deleteDialog) deleteDialog.close();
});

async function confirmDelete() {
  if (!currentSession) return;
  const id = currentSession.id;
  try {
    clearTimeout(saveTimer);
    saveTimer = 0;
    await savePromise.catch(() => {});
    await removeSession(id);
    if (deleteDialog.open) deleteDialog.close();
    currentSession = null;
    announce('Meeting deleted from this device.');
    if (parseHash().name === 'session') location.hash = '#/sessions';
  } catch (error) {
    if (deleteDialog.open) deleteDialog.close();
    setSessionStatus(`Could not delete this meeting: ${error.message || error}`, true);
  }
}

deleteConfirm.addEventListener('click', confirmDelete);

/* ------------------------------------------------------------------ */
/* Navigation guards and startup                                      */
/* ------------------------------------------------------------------ */

window.addEventListener('pagehide', () => {
  if (currentSession) flushSave();
  if (recording) discardRecording();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && currentSession) flushSave();
});

if (!location.hash) history.replaceState(null, '', '#/new');
handleRoute({ initial: true });
updateModelHint();
updateControls();

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service worker registration failed', error);
    });
  });
}
