import { perspectiveCanvas } from './imagePerspective.js';

const DB = 'ma-exhibition-v1';
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('projects');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function readProject() {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const r = db.transaction('projects').objectStore('projects').get('current');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally {
    db.close();
  }
}
export async function saveProject(project) {
  const db = await openDB();
  try {
    await new Promise((resolve, reject) => {
      const t = db.transaction('projects', 'readwrite');
      t.objectStore('projects').put(project, 'current');
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}
export function download(name, data, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function validateImageFile(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('JPEG・PNG・WebP画像を選んでください');
  if (file.size > 30 * 1024 * 1024) throw new Error('画像は1枚30 MB以内にしてください');
}

function drawImageCrop(image, sourceWidth, sourceHeight, crop) {
  if (crop?.points) return perspectiveCanvas(image, sourceWidth, sourceHeight, crop.points);
  const x = crop ? Math.min(sourceWidth - 1, Math.round((sourceWidth * crop.left) / 100)) : 0;
  const y = crop ? Math.min(sourceHeight - 1, Math.round((sourceHeight * crop.top) / 100)) : 0;
  const right = crop ? Math.round((sourceWidth * crop.right) / 100) : sourceWidth;
  const bottom = crop ? Math.round((sourceHeight * crop.bottom) / 100) : sourceHeight;
  const width = Math.max(1, right - x),
    height = Math.max(1, bottom - y);
  const scale = Math.min(1, 2048 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function cropSavedImage(src, crop) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return drawImageCrop(image, image.naturalWidth, image.naturalHeight, crop).toDataURL(
    'image/jpeg',
    0.9,
  );
}

export async function readImage(file, { crop, maxJPEGBytes } = {}) {
  validateImageFile(file);
  const bitmap = await createImageBitmap(file);
  let canvas;
  try {
    canvas = drawImageCrop(bitmap, bitmap.width, bitmap.height, crop);
  } finally {
    bitmap.close();
  }
  if (!maxJPEGBytes) return canvas.toDataURL('image/jpeg', 0.9);
  for (const quality of [0.9, 0.75, 0.6, 0.4]) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('作品画像を処理できませんでした');
    if (blob.size <= maxJPEGBytes) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('作品画像を処理できませんでした'));
        reader.readAsDataURL(blob);
      });
    }
  }
  throw new Error('画像を2 MB以内に圧縮できませんでした。画像か範囲を変更してください');
}
