import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import * as THREE from 'three';
import { createProject, walls, positionOnWall, partitionGeometry } from '../src/domain.js';
import { newSceneObject } from '../src/sceneObjects.js';
import { newSteelFrame } from '../src/steelFrames.js';
import { newSteelLine } from '../src/steelLinePlacement.js';
import { detectSteelLineFaces } from '../src/steelLineFaces.js';
import {
  pointOnPlan,
  selectCropPoints,
  storedProject,
  waitProject,
} from './placement-test-helpers.mjs';

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-webgl', `--use-angle=${process.env.PLAYWRIGHT_ANGLE || 'swiftshader'}`],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1080 } });
page.setDefaultTimeout(45000);
const root = path.resolve('dist'),
  output = 'test-results/object-actions',
  errors = [],
  checks = [];
await fs.mkdir(output, { recursive: true });
page.on('pageerror', (e) => errors.push(e.message));
if (!process.env.MA_TEST_URL)
  await page.context().route('http://127.0.0.1:5173/**', async (route) => {
    const pathname = decodeURIComponent(new URL(route.request().url()).pathname),
      file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + path.sep)) return route.fulfill({ status: 403, body: '' });
    const types = {
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
    };
    try {
      await route.fulfill({
        body: await fs.readFile(file),
        contentType: types[path.extname(file)] || 'application/octet-stream',
      });
    } catch {
      await route.fulfill({ status: 404, body: '' });
    }
  });
const seed = createProject();
seed.name = '右クリックと行列追加の検証';
Object.assign(seed.layouts[0].lighting, { spots: false, rails: false });
Object.assign(seed.artworks[0], {
  quantity: 8,
  width: 600,
  height: 700,
  notes: '作品情報に表示する備考',
});
seed.layouts[0].partitions = [
  {
    id: 'part',
    name: '検証用可動壁',
    railId: 'rail-cross-3',
    s: 4500,
    width: 3000,
    height: 5000,
    thickness: 200,
  },
];
seed.layouts[0].placements = [
  { id: 'p-1', artworkId: 'art-1', wallId: 'west', s: 4000, bottom: 900 },
  { id: 'p-child', artworkId: 'art-2', wallId: 'partition:part:front', s: 1500, bottom: 1000 },
];
const layout = (p) => p.layouts.find((l) => l.id === p.activeLayoutId),
  title = seed.artworks[0].title,
  original = () => page.locator('.plan-panel .plan-art[data-placement-id="p-1"]'),
  menu = () => page.getByRole('menu'),
  undo = () => page.getByRole('button', { name: '元に戻す', exact: true }).click();
const check = (message) => {
  checks.push(message);
  console.log(message);
};
async function beginBatch() {
  await page.getByRole('button', { name: `${title}をまとめて配置`, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '作品をまとめて配置', exact: true });
  for (const [name, value] of [
    ['追加する点数', 4],
    ['列数', 2],
    ['横の間隔', 100],
    ['縦の間隔', 150],
  ])
    await dialog.getByRole('spinbutton', { name, exact: true }).fill(String(value));
  await dialog.getByRole('button', { name: '行列のプレビューを開始', exact: true }).click();
  await page.locator('.placement-banner').waitFor();
}
async function at3D(camera, point, button) {
  const box = await page.getByTestId('three-canvas').boundingBox();
  camera.aspect = box.width / box.height;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const v = new THREE.Vector3(...point.map((n) => n / 1000)).project(camera);
  const x = box.x + ((v.x + 1) * box.width) / 2,
    y = box.y + ((1 - v.y) * box.height) / 2;
  assert.ok(
    x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height,
    '3D target must be visible',
  );
  await page.mouse.move(x, y);
  if (button) await page.mouse.click(x, y, { button });
}
const waitForFrame = () =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
try {
  await page.goto(process.env.MA_TEST_URL || 'http://127.0.0.1:5173/', {
    waitUntil: 'networkidle',
  });
  await waitProject(page, (p) => !!p.rails);
  await page.locator('input[type=file][accept=".json"]').setInputFiles({
    name: 'objects.ma.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(seed)),
  });
  await waitProject(page, (p) => p.name === seed.name);
  await page.getByRole('button', { name: '平面', exact: true }).click();
  await original().click({ button: 'right' });
  await menu().waitFor();
  assert.match(await menu().innerText(), /600 × 700/);
  await page.screenshot({ path: `${output}/plan-menu.png`, fullPage: true });
  await menu().getByRole('menuitem', { name: '作品情報を表示', exact: true }).click();
  let info = page.getByRole('dialog', { name: '作品情報', exact: true });
  await info.waitFor();
  assert.match(await info.innerText(), /作品情報に表示する備考/);
  await info.getByRole('button', { name: '閉じる', exact: true }).first().click();
  await original().click({ button: 'right' });
  await menu().getByRole('menuitem', { name: '作品の配置を削除', exact: true }).click();
  let saved = await waitProject(page, (p) => layout(p).placements.length === 1);
  assert.deepEqual(
    saved.artworks,
    seed.artworks,
    'removing a placement must retain catalog metadata',
  );
  await undo();
  await waitProject(page, (p) => layout(p).placements.some((p) => p.id === 'p-1'));
  await original().click({ button: 'right' });
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator(':focus').innerText(), '作品の配置を削除');
  await page.keyboard.press('Escape');
  await menu().waitFor({ state: 'hidden' });
  check(
    'plan: artwork right-click menu, full metadata, placement-only deletion, one-step Undo, keyboard dismissal',
  );
  const planBox = await original().boundingBox();
  await page.mouse.move(planBox.x + planBox.width / 2, planBox.y + planBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(planBox.x + planBox.width / 2, planBox.y + planBox.height / 2 + 12);
  const plan = page.locator('.plan-panel .plan-svg');
  await plan.and(page.locator('[data-moving-artwork="true"]')).waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.up();
  assert.deepEqual(layout(await storedProject(page)).placements, seed.layouts[0].placements);
  await original().click({ button: 'right' });
  await menu().getByRole('menuitem', { name: '作品情報を表示' }).waitFor();
  await page.keyboard.press('Escape');
  check('plan: a focus loss cancels the drag and the same artwork opens its menu immediately');

  await page.getByRole('button', { name: `${title}をまとめて配置`, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  assert.equal(await page.locator('.placement-banner').count(), 0);
  await beginBatch();
  await pointOnPlan(page, 50, 4000, true);
  assert.equal(await page.locator('.scene-host').getAttribute('data-preview-valid'), 'false');
  assert.equal(layout(await storedProject(page)).placements.length, 2);
  await pointOnPlan(page, 50, 16000);
  await page.waitForFunction(
    () => document.querySelector('.scene-host').dataset.previewValid === 'true',
  );
  assert.equal(await page.locator('.plan-placement-preview').count(), 4);
  await page.waitForTimeout(600);
  assert.equal(layout(await storedProject(page)).placements.length, 2);
  await page.screenshot({ path: `${output}/plan-batch.png`, fullPage: true });
  await pointOnPlan(page, 50, 16000, true);
  saved = await waitProject(page, (p) => layout(p).placements.length === 6);
  const added = layout(saved).placements.filter((p) => !['p-1', 'p-child'].includes(p.id));
  assert.equal(new Set(added.map((p) => p.id)).size, 4);
  assert.equal(added[0].s - added[1].s, 700);
  assert.equal(added[0].bottom - added[2].bottom, 850);
  await undo();
  await waitProject(page, (p) => layout(p).placements.length === 2);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await waitProject(page, (p) => layout(p).placements.length === 6);

  await page.getByRole('button', { name: '5点の画像を個別に割り当て', exact: true }).click();
  const images = page.getByRole('dialog', { name: '作品ごとの画像を割り当て' });
  const files = images.locator('input[type=file]');
  assert.equal(await files.count(), 5);
  for (const [index, color] of ['red', 'blue'].entries()) {
    const data = await page.evaluate((color) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 80;
      const context = canvas.getContext('2d');
      context.fillStyle = color;
      context.fillRect(0, 0, 80, 80);
      return canvas.toDataURL('image/png').split(',')[1];
    }, color);
    await files.nth(index + 2).setInputFiles({
      name: `${color}.png`,
      mimeType: 'image/png',
      buffer: Buffer.from(data, 'base64'),
    });
    await images.getByRole('button', { name: 'ライブラリの画像に戻す' }).nth(index).waitFor();
  }
  await images
    .locator('.placement-image-row')
    .nth(2)
    .getByRole('button', { name: /画像をトリミング/ })
    .click();
  await selectCropPoints(page, [
    [0.2, 0.2],
    [0.82, 0.24],
    [0.76, 0.8],
    [0.24, 0.76],
  ]);
  await images.getByRole('img', { name: '割り当てる作品画像' }).waitFor();
  await images.getByRole('button', { name: 'この画像を適用' }).click();
  await images.getByRole('button', { name: '画像の割り当てを保存' }).click();
  const withImages = await waitProject(
    page,
    (p) => layout(p).placements.filter((p) => p.image).length === 2,
  );
  const copies = layout(withImages).placements.filter((p) => p.image);
  assert.equal(new Set(copies.map((p) => p.image)).size, 2);
  assert.ok(copies.every((p) => p.artworkId === added[0].artworkId));
  const widths = await page.evaluate(
    async (sources) =>
      Promise.all(
        sources.map(async (src) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          return image.naturalWidth;
        }),
      ),
    copies.map((p) => p.image),
  );
  assert.ok(widths.some((width) => width >= 44 && width <= 47));
  assert.ok(widths.includes(80));
  assert.deepEqual(withImages.artworks, seed.artworks);
  // The plan paints the upper piece last when both pieces share a floor position.
  const visibleCopy = copies.at(-1);
  await page
    .locator(`.plan-panel [data-placement-id="${visibleCopy.id}"]`)
    .click({ button: 'right' });
  await menu().getByRole('menuitem', { name: '作品情報を表示' }).click();
  const assigned = page.getByRole('dialog', { name: '作品情報' });
  assert.equal(await assigned.locator('img').getAttribute('src'), visibleCopy.image);
  await assigned.getByRole('button', { name: '閉じる', exact: true }).first().click();
  await undo();
  await waitProject(
    page,
    (p) => layout(p).placements.length === 6 && layout(p).placements.every((p) => !p.image),
  );
  check(
    'same-catalog placements accept different images, details use the override, and Undo clears both',
  );
  await undo();
  await waitProject(page, (p) => layout(p).placements.length === 2);
  check(
    'plan: count/columns/gaps dialog, red overlap prevention, four previews without saves, atomic grid placement and Undo/Redo',
  );

  await original().click();
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.locator('.mini-map svg').waitFor();
  await page.getByRole('button', { name: '作品を正面から確認', exact: true }).press('Enter');
  const p = seed.layouts[0].placements[0],
    art = seed.artworks[0],
    wall = walls(seed.building, seed.layouts[0].partitions, seed.rails).find(
      (w) => w.id === p.wallId,
    ),
    pos = positionOnWall(wall, p.s, p.bottom, art);
  const focused = new THREE.PerspectiveCamera(50, 1, 0.03, 250);
  focused.position.set(
    pos.x / 1000 + wall.normal.x * 3,
    pos.y / 1000,
    pos.z / 1000 + wall.normal.z * 3,
  );
  focused.lookAt(pos.x / 1000, pos.y / 1000, pos.z / 1000);
  await waitForFrame();
  await at3D(focused, [pos.x, pos.y, pos.z]);
  await page.mouse.down();
  await at3D(focused, [pos.x, pos.y, pos.z + 140]);
  await page.locator('.scene-host[data-moving-placement="p-1"]').waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.up();
  await page.locator('.scene-host[data-moving-placement=""]').waitFor();
  assert.deepEqual(layout(await storedProject(page)).placements, seed.layouts[0].placements);
  check('3D: a focus loss restores artwork visibility and ends the drag without moving it');
  await at3D(focused, [pos.x, pos.y, pos.z], 'right');
  await menu().getByRole('menuitem', { name: '作品情報を表示', exact: true }).click();
  info = page.getByRole('dialog', { name: '作品情報', exact: true });
  await info.waitFor();
  await info.getByRole('button', { name: '閉じる', exact: true }).first().click();
  await at3D(focused, [pos.x, pos.y, pos.z], 'right');
  await menu().getByRole('menuitem', { name: '作品の配置を削除', exact: true }).click();
  await waitProject(page, (p) => layout(p).placements.length === 1);
  await undo();
  await waitProject(page, (p) => layout(p).placements.length === 2);
  check(
    '3D: right-click hits artwork without panning, metadata and placement deletion work, Undo restores it',
  );

  await beginBatch();
  await at3D(focused, [0, 1900, 5500]);
  await page.waitForFunction(
    () => document.querySelector('.scene-host').dataset.previewValid === 'true',
  );
  assert.equal(await page.locator('.scene-host').getAttribute('data-preview-count'), '4');
  await page.screenshot({ path: `${output}/3d-batch.png`, fullPage: true });
  await at3D(focused, [0, 1900, 5500], 'left');
  saved = await waitProject(page, (p) => layout(p).placements.length === 6);
  await undo();
  await waitProject(page, (p) => layout(p).placements.length === 2);
  check('3D: all four grid previews render, one click adds four, one Undo removes four');

  await page.getByRole('button', { name: '平面', exact: true }).click();
  await pointOnPlan(page, 3300, seed.rails.find((r) => r.id === 'rail-cross-3').z1, true, 'right');
  await menu().getByRole('menuitem', { name: '可動壁を削除', exact: true }).click();
  assert.equal(await page.getByRole('dialog').count(), 0);
  saved = await waitProject(page, (p) => layout(p).partitions.length === 0);
  assert.equal(layout(saved).placements.length, 1);
  assert.deepEqual(saved.artworks, seed.artworks);
  await undo();
  await waitProject(
    page,
    (p) => layout(p).partitions.length === 1 && layout(p).placements.length === 2,
  );
  check(
    'plan: partition right-click deletion also removes mounted placements, preserves catalog, and Undo restores both',
  );

  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.getByRole('button', { name: '全体を表示', exact: true }).click();
  const overview = new THREE.PerspectiveCamera(50, 1, 0.03, 250),
    b = seed.building,
    g = partitionGeometry(seed.layouts[0].partitions[0], seed.rails);
  overview.position.set(b.mainWidth / 1000 + 22, 29, b.length / 1000 + 13);
  overview.lookAt((b.mainWidth - b.overallWidth) / 4000, 0, b.length / 2000);
  await waitForFrame();
  await at3D(overview, [g.x, 1500, g.z], 'right');
  await menu().getByRole('menuitem', { name: '可動壁を削除', exact: true }).click();
  assert.equal(await page.getByRole('dialog').count(), 0);
  await waitProject(page, (p) => layout(p).partitions.length === 0);
  await undo();
  await waitProject(page, (p) => layout(p).partitions.length === 1);
  await page.reload({ waitUntil: 'networkidle' });
  await waitProject(
    page,
    (p) => layout(p).placements.length === 2 && layout(p).partitions.length === 1,
  );
  check('3D: partition right-click deletion, Undo and reload preserve the project');

  const vertical = seed.rails.find((r) => r.id === 'rail-centre');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.getByRole('button', { name: '全体を表示', exact: true }).click();
  await waitForFrame();
  await at3D(overview, [g.x, 2500, g.z]);
  await page.mouse.down();
  await at3D(overview, [vertical.x1, 0, g.z + 3700]);
  await page.getByText('可動壁を移動中', { exact: true }).waitFor();
  assert.equal(layout(await storedProject(page)).partitions[0].railId, 'rail-cross-3');
  await page.mouse.up();
  const rotated = await waitProject(page, (p) => layout(p).partitions[0].railId === vertical.id);
  assert.deepEqual(layout(rotated).placements, seed.layouts[0].placements);
  assert.equal(layout(rotated).partitions[0].id, 'part');
  check(
    '3D: drag to a perpendicular rail, preview before release, mounted artwork keeps its face and wall coordinates',
  );

  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: '平面図を別ウィンドウで開く' }).click();
  const popup = await popupPromise;
  await popup.bringToFront();
  await popup.waitForFunction(() => {
    const planWindow = document.querySelector('.plan-window');
    return planWindow && getComputedStyle(planWindow).display === 'flex';
  });
  const popupArtwork = popup.locator('[data-placement-id="p-1"]');
  await popupArtwork.click({ button: 'right' });
  await popup.getByRole('menuitem', { name: '作品情報を表示' }).waitFor();
  await popup.keyboard.press('Escape');
  await popup.getByRole('menu').waitFor({ state: 'hidden' });
  await popupArtwork.click();
  await popupArtwork.click({ button: 'right' });
  await popup.getByRole('menuitem', { name: '作品情報を表示' }).waitFor();
  await popup.keyboard.press('Escape');
  const popupWall = popup.locator('[data-partition-id="part"]');
  await popupWall.click({ button: 'right' });
  await popup.getByRole('menuitem', { name: '可動壁を削除', exact: true }).click();
  assert.equal(await popup.getByRole('dialog').count(), 0);
  await waitProject(page, (p) => layout(p).partitions.length === 0);
  await popup.getByRole('button', { name: '元に戻す' }).click();
  await waitProject(page, (p) => layout(p).partitions[0]?.railId === vertical.id);
  await popup.close();
  check('detached plan: right-click deletion is immediate and Undo restores the wall');

  const sidebarProject = structuredClone(seed);
  sidebarProject.name = 'サイドタブの操作検証';
  const sidebarLayout = layout(sidebarProject);
  const second = {
    ...sidebarLayout.partitions[0],
    id: 'part-2',
    name: '二枚目の可動壁',
    railId: 'rail-cross-4',
    s: 7200,
  };
  sidebarLayout.partitions.push(second);
  sidebarLayout.placements.push({ ...sidebarLayout.placements[0], id: 'p-2', s: 8000 });
  sidebarLayout.sceneObjects.push(newSceneObject('table', b, { name: '検証用の台' }, 'table'));
  sidebarLayout.sceneObjects.push(
    newSceneObject('silhouette', b, { name: '検証用の人物', x: 8000 }, 'person'),
  );
  const corners = [
    [2000, 1800, 10000],
    [5000, 1800, 10000],
    [5000, 1800, 12000],
    [2000, 1800, 12000],
  ];
  const edges = corners.map((point, i) =>
    newSteelLine(sidebarProject, point, corners[(i + 1) % corners.length], 'c65', `edge-${i}`),
  );
  const face = detectSteelLineFaces(edges)[0];
  sidebarLayout.steelFrames.push(newSteelFrame(sidebarProject, 'box', 'box'), ...edges);
  sidebarLayout.steelLineMembranes.push({
    faceId: face.id,
    lineIds: face.lineIds,
    color: '#edf4ef',
    opacity: 0.35,
  });
  await page.locator('input[type=file][accept=".json"]').setInputFiles({
    name: 'sidebar.ma.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(sidebarProject)),
  });
  await waitProject(page, (p) => p.name === sidebarProject.name);

  await page.getByRole('button', { name: /^可動壁 \d/ }).click();
  await page.getByRole('button', { name: '全体を表示', exact: true }).click();
  await waitForFrame();
  const geometryBuilds = () => page.locator('.scene-host').getAttribute('data-geometry-builds');
  const before = await geometryBuilds();
  const g2 = partitionGeometry(second, seed.rails);
  await at3D(overview, [g.x, 2500, g.z], 'left');
  await page.keyboard.down('Control');
  await at3D(overview, [g2.x, 2500, g2.z], 'left');
  await page.keyboard.up('Control');
  await page.getByText('2枚の可動壁を選択中').waitFor();
  assert.ok(Number(before) > 0);
  assert.equal(await geometryBuilds(), before);
  check('3D: additive wall selection updates without rebuilding scene geometry');

  await page.getByRole('button', { name: '平面', exact: true }).click();
  await page.getByRole('button', { name: /^作品 \d/ }).click();
  await original().click();
  assert.match(await page.locator('.selected-summary').innerText(), new RegExp(title));
  assert.equal(await geometryBuilds(), before);

  await page.getByRole('button', { name: /^形状・人 \d/ }).click();
  for (const name of ['検証用の人物', '検証用の台']) {
    await page.locator('.scene-object-list button').filter({ hasText: name }).click();
    assert.equal(await page.getByRole('textbox', { name: '形状・人物の名前' }).inputValue(), name);
    assert.equal(await geometryBuilds(), before);
  }

  await page.getByRole('button', { name: /^鉄骨 \d/ }).click();
  for (const card of await page.locator('.steel-frame-card').all()) {
    await card.click();
    assert.match(await card.getAttribute('class'), /selected/);
    assert.equal(await geometryBuilds(), before);
  }
  await page.locator('.steel-line-face-row button').first().click();
  assert.equal(await page.locator('.steel-line-face-row.selected').count(), 1);
  assert.equal(await geometryBuilds(), before);
  check('artwork, people, shapes, steel and membranes select without rebuilding the 3D scene');

  await page.getByRole('button', { name: /^可動壁 \d/ }).click();
  await pointOnPlan(page, g.x, g.z, true);
  await page.keyboard.down('Shift');
  await pointOnPlan(page, g2.x, g2.z, true);
  await page.keyboard.up('Shift');
  assert.equal(await page.locator('.plan-panel .plan-partition[data-selected="true"]').count(), 2);
  const firstWall = page
    .locator('.partition-card')
    .filter({ hasText: seed.layouts[0].partitions[0].name });
  await firstWall.click({ modifiers: ['Shift'] });
  assert.equal(await page.locator('.partition-card[aria-pressed="true"]').count(), 1);
  await firstWall.click({ modifiers: ['Shift'] });
  await firstWall.click({ button: 'right' });
  await menu().getByRole('menuitem', { name: '選択した可動壁 2 枚を削除' }).click();
  saved = await waitProject(page, (p) => layout(p).partitions.length === 0);
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.deepEqual(
    layout(saved).placements.map((p) => p.id),
    ['p-1', 'p-2'],
  );
  await undo();
  await waitProject(
    page,
    (p) => layout(p).partitions.length === 2 && layout(p).placements.length === 3,
  );
  check(
    'sidebar and plan: toggle selected walls, delete the selection immediately, Undo restores displays',
  );

  await page.getByRole('button', { name: /^作品 \d/ }).click();
  await page.getByRole('checkbox', { name: '全体を移動', exact: true }).uncheck();
  await original().click();
  const mountedArtwork = page.locator('.plan-panel .plan-art[data-placement-id="p-child"]');
  await mountedArtwork.click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: '全配置解除', exact: true }).click();
  saved = await waitProject(page, (p) => layout(p).placements.length === 1);
  assert.deepEqual(
    layout(saved).placements.map((p) => p.id),
    ['p-2'],
  );
  await undo();
  await waitProject(page, (p) => layout(p).placements.length === 3);
  await page
    .locator('.art-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
    .click({ button: 'right' });
  await menu().getByRole('menuitem', { name: '全配置解除', exact: true }).click();
  saved = await waitProject(page, (p) => layout(p).placements.length === 1);
  assert.equal(layout(saved).placements[0].id, 'p-child');
  assert.deepEqual(saved.artworks, sidebarProject.artworks);
  await undo();
  await waitProject(page, (p) => layout(p).placements.length === 3);
  check('artwork: remove selected placements together or remove every copy from the catalog card');

  await page.getByRole('button', { name: /^形状・人 \d/ }).click();
  await page
    .locator('.scene-object-list button')
    .filter({ hasText: '検証用の台' })
    .click({ button: 'right' });
  await menu().getByRole('menuitem', { name: '形状・人物の配置を削除' }).click();
  const withPerson = await waitProject(page, (p) => layout(p).sceneObjects.length === 1);
  assert.equal(layout(withPerson).sceneObjects[0].id, 'person');
  await page.getByRole('button', { name: /^鉄骨 \d/ }).click();
  await page.locator('.steel-line-face-row button').first().click({ button: 'right' });
  await menu().getByRole('menuitem', { name: 'この面の膜を削除' }).click();
  saved = await waitProject(page, (p) => layout(p).steelLineMembranes.length === 0);
  assert.equal(layout(saved).steelFrames.length, 5);
  await page.locator('.steel-frame-card').first().click({ button: 'right' });
  await menu().getByRole('menuitem', { name: '鉄骨フレームを削除' }).click();
  await waitProject(page, (p) => layout(p).steelFrames.length === 4);
  check('sidebar: remove a placed object, a membrane, and a steel frame');
  assert.deepEqual(errors, []);
  await fs.writeFile(`${output}/report.json`, JSON.stringify({ checks, errors }, null, 2));
} catch (error) {
  if (errors.length) console.error(errors);
  await page.screenshot({ path: `${output}/failure.png`, fullPage: true }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
