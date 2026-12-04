import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createArtworkOverlayPreview } from '../src/artworkOverlayPreview.js';

test('3Dラベルは選択変更だけなら遮蔽判定を再利用し、カメラやシーンが変われば更新する', (t) => {
  const painted = [];
  const ctx = {
    setTransform() {},
    clearRect() {
      painted.length = 0;
    },
    strokeText() {},
    fillText(text) {
      painted.push(text);
    },
    measureText(text) {
      return { width: text.length * 6 };
    },
  };
  const canvas = {
    dataset: {},
    setAttribute() {},
    getContext: () => ctx,
    remove() {
      this.parentNode = null;
    },
  };
  globalThis.document = { createElement: () => canvas };
  globalThis.window = { devicePixelRatio: 1 };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  const host = {
    appendChild(element) {
      element.parentNode = this;
    },
  };
  const camera = new THREE.PerspectiveCamera(40, 2, 0.1, 300);
  camera.position.z = 100;
  camera.updateMatrixWorld();
  const surfaces = new Map(
    ['A', 'B'].map((id, i) => {
      const group = new THREE.Group();
      const image = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
      image.position.x = i === 0 ? -15 : 15;
      group.add(image);
      group.updateMatrixWorld();
      return [
        id,
        {
          group,
          image,
          label: { summary: id },
          overlay: { visible: { value: true }, textHeight: 0.2 },
        },
      ];
    }),
  );
  const blocker = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  blocker.position.x = 50;
  blocker.updateMatrixWorld();
  let rays = 0;
  blocker.raycast = () => {
    rays++;
  };
  const preview = createArtworkOverlayPreview(host, camera, surfaces, [blocker]);
  const settings = { enabled: true, position: 'overlay', fontSize: 12 };

  preview.resize(400, 200);
  preview.draw(settings, []);
  assert.equal(rays, 2);
  assert.deepEqual(painted, ['A', 'B']);
  preview.draw(settings, ['B']);
  assert.equal(rays, 2);
  assert.deepEqual(painted, ['B', 'A']);

  camera.position.z = 90;
  camera.updateMatrixWorld();
  preview.draw(settings, ['A']);
  assert.equal(rays, 4);
  preview.invalidate();
  preview.draw(settings, ['B']);
  assert.equal(rays, 6);
});
