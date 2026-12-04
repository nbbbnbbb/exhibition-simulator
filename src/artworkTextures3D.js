import * as THREE from 'three';
import { imageContentRect } from './imageMargins.js';

function framedImage(image, { width, height }, rect, color, maxSize) {
  const longest = Math.max(width, height);
  const scale = Math.min(
    maxSize / longest,
    Math.max(
      512 / longest,
      image.naturalWidth / (width * rect.width),
      image.naturalHeight / (height * rect.height),
    ),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(
    image,
    rect.x * canvas.width,
    rect.y * canvas.height,
    rect.width * canvas.width,
    rect.height * canvas.height,
  );
  return canvas;
}

export function createArtworkTextures(renderer, invalidate) {
  const loader = new THREE.ImageLoader();
  const textures = new Map();
  const pending = new WeakMap();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const maxSize = Math.min(2048, renderer.capabilities.maxTextureSize);

  return {
    get(source, dimensions, margins) {
      if (!source) return null;
      const rect = imageContentRect(margins, dimensions);
      const key = rect
        ? `${dimensions.width},${dimensions.height},${rect.x},${rect.y},${rect.width},${rect.height},${margins.color}:${source}`
        : source;
      if (textures.has(key)) return textures.get(key);
      const texture = new THREE.Texture();
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = anisotropy;
      texture.userData.hasImageMargins = Boolean(rect);
      textures.set(key, texture);

      pending.set(
        texture,
        new Promise((resolve) => {
          function finish(image) {
            texture.image = image;
            texture.needsUpdate = true;
            pending.delete(texture);
            resolve();
            if (textures.get(key) === texture) invalidate();
          }
          loader.load(
            source,
            (image) => {
              if (rect) {
                finish(framedImage(image, dimensions, rect, margins.color, maxSize));
                return;
              }
              const scale = maxSize / Math.max(image.naturalWidth, image.naturalHeight);
              if (scale >= 1) {
                finish(image);
                return;
              }
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
              canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
              canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
              finish(canvas);
            },
            undefined,
            () => {
              const canvas = document.createElement('canvas');
              canvas.width = canvas.height = 1;
              const context = canvas.getContext('2d');
              context.fillStyle = '#eee9de';
              context.fillRect(0, 0, 1, 1);
              finish(canvas);
            },
          );
        }),
      );
      return texture;
    },
    retain(used) {
      for (const [source, texture] of textures) {
        if (used.has(texture)) continue;
        textures.delete(source);
        texture.dispose();
      }
    },
    waitFor(maps = textures.values()) {
      return Promise.all(Array.from(maps, (texture) => pending.get(texture)));
    },
  };
}

export function setArtworkTexture(material, texture) {
  if (material.map === texture) return;
  if ((material.map === null) !== (texture === null)) material.needsUpdate = true;
  material.map = texture;
}
