import {
  OUTPUT_SETTINGS,
  getCoverCrop,
  getNextExerciseIndex,
  validateUpload,
} from './app-core.js';

const MANIFEST_URL = './manifest.json';
const PROGRESS_KEY = 'dw5.currentExerciseIndex.v2';
const DB_NAME = 'dw5-practice';
const DB_VERSION = 1;
const STORE_NAME = 'completions';

const refs = {
  exerciseLabel: document.getElementById('exercise-label'),
  progressLabel: document.getElementById('progress-label'),
  libraryButton: document.getElementById('library-button'),
  libraryCount: document.getElementById('library-count'),
  taskImage: document.getElementById('task-image'),
  taskLoading: document.getElementById('task-loading'),
  resultImage: document.getElementById('result-image'),
  resultEmpty: document.getElementById('result-empty'),
  resultLoading: document.getElementById('result-loading'),
  uploadInput: document.getElementById('upload-input'),
  uploadLabel: document.getElementById('upload-label'),
  doneButton: document.getElementById('done-button'),
  actionStatus: document.getElementById('action-status'),
  libraryDialog: document.getElementById('library-dialog'),
  closeLibrary: document.getElementById('close-library'),
  libraryGrid: document.getElementById('library-grid'),
  libraryEmpty: document.getElementById('library-empty'),
  toast: document.getElementById('toast'),
};

let state = {
  images: [],
  currentIndex: 0,
  resultBlob: null,
  resultUrl: '',
  libraryUrls: [],
  completedCount: 0,
  toastTimer: 0,
};

function updateState(changes) {
  state = { ...state, ...changes };
}

function currentTask() {
  return state.images[state.currentIndex] ?? null;
}

function readStoredIndex(total) {
  const parsed = Number.parseInt(localStorage.getItem(PROGRESS_KEY) ?? '0', 10);
  return Number.isInteger(parsed) && parsed >= 0 && parsed < total ? parsed : 0;
}

function showToast(message) {
  window.clearTimeout(state.toastTimer);
  refs.toast.textContent = message;
  refs.toast.hidden = false;
  const toastTimer = window.setTimeout(() => {
    refs.toast.hidden = true;
  }, 3200);
  updateState({ toastTimer });
}

function setResultStatus(message) {
  refs.actionStatus.textContent = message;
}

function releaseResultUrl() {
  if (!state.resultUrl) return;
  URL.revokeObjectURL(state.resultUrl);
  updateState({ resultUrl: '' });
}

function resetResult() {
  releaseResultUrl();
  updateState({ resultBlob: null });
  refs.uploadInput.value = '';
  refs.resultImage.removeAttribute('src');
  refs.resultImage.hidden = true;
  refs.resultEmpty.hidden = false;
  refs.resultLoading.hidden = true;
  refs.doneButton.disabled = true;
  refs.uploadLabel.querySelector('span').textContent = 'Upload';
  setResultStatus('Upload your finished exercise');
}

function renderTask() {
  const task = currentTask();
  if (!task) return;

  refs.exerciseLabel.textContent = `Exercise ${state.currentIndex + 1} of ${state.images.length}`;
  refs.taskLoading.hidden = false;
  refs.taskImage.removeAttribute('src');
  refs.taskImage.alt = `Exercise ${state.currentIndex + 1}`;
  refs.taskImage.src = `./images/${encodeURIComponent(task.file)}`;
}

function updateCompletionCount(count) {
  updateState({ completedCount: count });
  refs.progressLabel.textContent = `${count} completed`;
  refs.libraryCount.textContent = String(count);
  refs.libraryCount.setAttribute('aria-label', `${count} completed exercises`);
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'taskFile' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function useStore(mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    const request = operation(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => reject(transaction.error);
  });
}

function saveCompletion(record) {
  return useStore('readwrite', (store) => store.put(record));
}

function getAllCompletions() {
  return useStore('readonly', (store) => store.getAll());
}

async function refreshCompletionCount() {
  try {
    const records = await getAllCompletions();
    updateCompletionCount(records.length);
  } catch (error) {
    console.error(error);
    updateCompletionCount(0);
  }
}

async function loadSourceImage(file) {
  if ('createImageBitmap' in window) {
    return createImageBitmap(file, { imageOrientation: 'from-image' });
  }

  return new Promise((resolve, reject) => {
    const image = new Image();
    const sourceUrl = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(sourceUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(sourceUrl);
      reject(new Error('The selected image could not be opened.'));
    };
    image.src = sourceUrl;
  });
}

async function convertFile(file) {
  const source = await loadSourceImage(file);
  const sourceWidth = source.width;
  const sourceHeight = source.height;
  const crop = getCoverCrop(
    sourceWidth,
    sourceHeight,
    OUTPUT_SETTINGS.width,
    OUTPUT_SETTINGS.height
  );
  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT_SETTINGS.width;
  canvas.height = OUTPUT_SETTINGS.height;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Image conversion is unavailable in this browser.');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    source,
    crop.sourceX,
    crop.sourceY,
    crop.sourceWidth,
    crop.sourceHeight,
    0,
    0,
    canvas.width,
    canvas.height
  );
  if (typeof source.close === 'function') source.close();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('WebP conversion failed.')),
      OUTPUT_SETTINGS.mimeType,
      OUTPUT_SETTINGS.quality
    );
  });
}

async function handleUpload(file) {
  const validationMessage = validateUpload(file);
  if (validationMessage) {
    showToast(validationMessage);
    refs.uploadInput.value = '';
    return;
  }

  resetResult();
  refs.resultEmpty.hidden = true;
  refs.resultLoading.hidden = false;
  setResultStatus('Resizing to 900 × 1200 WebP…');

  try {
    const resultBlob = await convertFile(file);
    const resultUrl = URL.createObjectURL(resultBlob);
    updateState({ resultBlob, resultUrl });
    refs.resultImage.src = resultUrl;
    refs.resultImage.hidden = false;
    refs.resultLoading.hidden = true;
    refs.doneButton.disabled = false;
    refs.uploadLabel.querySelector('span').textContent = 'Replace';
    setResultStatus(`Ready · ${Math.max(1, Math.round(resultBlob.size / 1024))} KB`);
  } catch (error) {
    console.error(error);
    resetResult();
    showToast('This image could not be prepared. Try a JPG, PNG, or WebP file.');
  }
}

async function completeExercise() {
  const task = currentTask();
  if (!task || !state.resultBlob) return;

  refs.doneButton.disabled = true;
  refs.doneButton.querySelector('span').textContent = 'Saving…';
  setResultStatus('Saving to your library…');

  try {
    await saveCompletion({
      taskFile: task.file,
      exerciseNumber: state.currentIndex + 1,
      resultBlob: state.resultBlob,
      completedAt: new Date().toISOString(),
    });
    const currentIndex = getNextExerciseIndex(state.currentIndex, state.images.length);
    localStorage.setItem(PROGRESS_KEY, String(currentIndex));
    updateState({ currentIndex });
    await refreshCompletionCount();
    resetResult();
    renderTask();
    showToast('Saved. Next exercise ready.');
  } catch (error) {
    console.error(error);
    refs.doneButton.disabled = false;
    setResultStatus('Could not save. Your result is still here.');
    showToast('Could not save on this device. Check browser storage and try again.');
  } finally {
    refs.doneButton.querySelector('span').textContent = 'Done';
  }
}

function clearLibraryUrls() {
  state.libraryUrls.forEach((url) => URL.revokeObjectURL(url));
  updateState({ libraryUrls: [] });
}

function formatCompletedDate(isoDate) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(isoDate));
}

function createLibraryCard(record) {
  const card = document.createElement('article');
  card.className = 'library-card';

  const images = document.createElement('div');
  images.className = 'library-card-images';

  const taskImage = document.createElement('img');
  taskImage.src = `./images/${encodeURIComponent(record.taskFile)}`;
  taskImage.alt = `Exercise ${record.exerciseNumber}`;
  taskImage.loading = 'lazy';

  const resultImage = document.createElement('img');
  const resultUrl = URL.createObjectURL(record.resultBlob);
  updateState({ libraryUrls: [...state.libraryUrls, resultUrl] });
  resultImage.src = resultUrl;
  resultImage.alt = `Result for exercise ${record.exerciseNumber}`;
  resultImage.loading = 'lazy';

  const meta = document.createElement('div');
  meta.className = 'library-card-meta';
  const title = document.createElement('strong');
  title.textContent = `Exercise ${record.exerciseNumber}`;
  const date = document.createElement('span');
  date.textContent = formatCompletedDate(record.completedAt);

  images.append(taskImage, resultImage);
  meta.append(title, date);
  card.append(images, meta);
  return card;
}

async function openLibrary() {
  refs.libraryGrid.replaceChildren();
  refs.libraryEmpty.hidden = true;
  clearLibraryUrls();
  refs.libraryDialog.showModal();

  try {
    const records = await getAllCompletions();
    const sortedRecords = [...records].sort(
      (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
    );
    refs.libraryEmpty.hidden = sortedRecords.length > 0;
    sortedRecords.forEach((record) => refs.libraryGrid.append(createLibraryCard(record)));
  } catch (error) {
    console.error(error);
    refs.libraryEmpty.hidden = false;
    showToast('Your library could not be opened on this device.');
  }
}

function closeLibrary() {
  refs.libraryDialog.close();
  clearLibraryUrls();
}

async function init() {
  const response = await fetch(MANIFEST_URL);
  if (!response.ok) throw new Error(`Manifest request failed: ${response.status}`);
  const manifest = await response.json();
  if (!Array.isArray(manifest.images) || manifest.images.length === 0) {
    throw new Error('The exercise manifest is empty.');
  }

  const currentIndex = readStoredIndex(manifest.images.length);
  updateState({ images: [...manifest.images], currentIndex });
  renderTask();
  await refreshCompletionCount();
}

refs.taskImage.addEventListener('load', () => {
  refs.taskLoading.hidden = true;
});

refs.taskImage.addEventListener('error', () => {
  refs.taskLoading.hidden = true;
  showToast('The exercise image could not be loaded.');
});

refs.uploadInput.addEventListener('change', (event) => {
  const [file] = event.target.files ?? [];
  if (file) handleUpload(file);
});

refs.doneButton.addEventListener('click', completeExercise);
refs.libraryButton.addEventListener('click', openLibrary);
refs.closeLibrary.addEventListener('click', closeLibrary);
refs.libraryDialog.addEventListener('click', (event) => {
  if (event.target === refs.libraryDialog) closeLibrary();
});
refs.libraryDialog.addEventListener('close', clearLibraryUrls);
window.addEventListener('pagehide', () => {
  releaseResultUrl();
  clearLibraryUrls();
});

init().catch((error) => {
  console.error(error);
  refs.taskLoading.hidden = true;
  refs.exerciseLabel.textContent = 'Exercises unavailable';
  showToast('The exercises could not be loaded. Refresh and try again.');
});
