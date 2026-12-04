import assert from 'node:assert/strict';
import test from 'node:test';
import { cropReady, FULL_QUAD, projectiveTransform, validQuad } from '../src/imagePerspective.js';

test('四点指定は順序の正しい凸四角形だけを保存できる', () => {
  assert.equal(cropReady({ left: 10, top: 15, right: 90, bottom: 80 }), true);
  assert.equal(cropReady({ points: [] }), false);
  assert.equal(validQuad(FULL_QUAD), true);
  const [a, b, c, d] = FULL_QUAD;
  assert.equal(validQuad([a, c, b, d]), false);
  assert.equal(validQuad([a, b, b, d]), false);
  assert.equal(validQuad([a, b, { x: 101, y: 100 }, d]), false);
  assert.equal(validQuad([a, b, { x: 10, y: 10 }, d]), false);
});

test('出力の四隅を入力の台形に写像し、内部を透視補正する', () => {
  const quad = [
    { x: 30, y: 10 },
    { x: 70, y: 10 },
    { x: 90, y: 90 },
    { x: 10, y: 90 },
  ];
  const { ax, bx, cx, ay, by, cy, g, h } = projectiveTransform(quad);
  const map = (u, v) => {
    const w = 1 + g * u + h * v;
    return { x: (ax * u + bx * v + cx) / w, y: (ay * u + by * v + cy) / w };
  };
  assert.deepEqual([map(0, 0), map(1, 0), map(1, 1), map(0, 1)], quad);
  assert.equal(map(0.5, 0.5).x, 50);
  assert.ok(Math.abs(map(0.5, 0.5).y - 110 / 3) < 1e-9);
});
