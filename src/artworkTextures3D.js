import * as THREE from 'three';

export function createArtworkTextures(renderer, invalidate) {
  const loader = new THREE.ImageLoader();
  const textures = new Map();
  const pending = new WeakMap();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const maxSize = Math.min(2048, renderer.capabilities.maxTextureSize);

  return {
    get(source) {
      if (!source) return null;
      if (textures.has(source)) return textures.get(source);
      const texture = new THREE.Texture();
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = anisotropy;
      textures.set(source, texture);

      pending.set(
        texture,
        new Promise((resolve) => {
          function finish(image) {
            texture.image = image;
            texture.needsUpdate = true;
            pending.delete(texture);
            resolve();
            if (textures.get(source) === texture) invalidate();
          }
          loader.load(
            source,
            (image) => {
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
