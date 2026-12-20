import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OUTPUT_SETTINGS,
  getCoverCrop,
  getNextExerciseIndex,
  validateUpload,
} from '../app-core.js';

test('uses the exercise asset output format', () => {
  assert.deepEqual(OUTPUT_SETTINGS, {
    width: 900,
    height: 1200,
    mimeType: 'image/webp',
    quality: 0.32,
  });
});

test('cover crop trims a landscape source around its center', () => {
  assert.deepEqual(getCoverCrop(1600, 900, 900, 1200), {
    sourceX: 462.5,
    sourceY: 0,
    sourceWidth: 675,
    sourceHeight: 900,
  });
});

test('cover crop trims a tall portrait source around its center', () => {
  assert.deepEqual(getCoverCrop(900, 1800, 900, 1200), {
    sourceX: 0,
    sourceY: 300,
    sourceWidth: 900,
    sourceHeight: 1200,
  });
});

test('exercise index advances and wraps', () => {
  assert.equal(getNextExerciseIndex(0, 194), 1);
  assert.equal(getNextExerciseIndex(193, 194), 0);
});

test('upload validation rejects unsupported and oversized files', () => {
  assert.equal(validateUpload({ type: 'image/jpeg', size: 1024 }), '');
  assert.match(validateUpload({ type: 'text/plain', size: 1024 }), /image/i);
  assert.match(validateUpload({ type: 'image/jpeg', size: 51 * 1024 * 1024 }), /50 MB/i);
});
