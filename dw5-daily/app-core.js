export const OUTPUT_SETTINGS = Object.freeze({
  width: 900,
  height: 1200,
  mimeType: 'image/webp',
  quality: 0.32,
});

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export function getCoverCrop(sourceWidth, sourceHeight, targetWidth, targetHeight) {
  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = targetWidth / targetHeight;

  if (sourceRatio > targetRatio) {
    const sourceWidthCropped = sourceHeight * targetRatio;
    return {
      sourceX: (sourceWidth - sourceWidthCropped) / 2,
      sourceY: 0,
      sourceWidth: sourceWidthCropped,
      sourceHeight,
    };
  }

  const sourceHeightCropped = sourceWidth / targetRatio;
  return {
    sourceX: 0,
    sourceY: (sourceHeight - sourceHeightCropped) / 2,
    sourceWidth,
    sourceHeight: sourceHeightCropped,
  };
}

export function getNextExerciseIndex(currentIndex, total) {
  if (!Number.isInteger(total) || total < 1) return 0;
  return (currentIndex + 1) % total;
}

export function validateUpload(file) {
  if (!file || !file.type?.startsWith('image/')) {
    return 'Choose an image file.';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'Choose an image smaller than 50 MB.';
  }
  return '';
}
