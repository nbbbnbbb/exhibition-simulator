import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import * as THREE from 'three';
import { storedProject, waitProject } from './placement-test-helpers.mjs';

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-webgl', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1080 } });
page.setDefaultTimeout(20000);
const root = path.resolve('dist'),
  output = 'test-results/scene-objects',
  errors = [];
await fs.mkdir(output, { recursive: true });
page.on('pageerror', (e) => errors.push(e.message));
page.context().on('page', (popup) => popup.on('pageerror', (e) => errors.push(e.message)));
await page.addInitScript(() => {
  const create = URL.createObjectURL.bind(URL),
    blobs = new Map();
  window.__objectExports = [];
  URL.createObjectURL = (blob) => {
    const url = create(blob);
    blobs.set(url, blob);
    return url;
  };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && blobs.has(this.href)) {
      const item = { name: this.download, data: null };
      window.__objectExports.push(item);
      const reader = new FileReader();
      reader.onload = () => {
        item.data = reader.result;
      };
      reader.readAsDataURL(blobs.get(this.href));
    } else return click.call(this);
  };
});
const server = createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) return response.writeHead(403).end();
  try {
    const body = await fs.readFile(file);
    response.writeHead(200, {
      'Content-Type':
        {
          '.html': 'text/html',
          '.js': 'text/javascript',
          '.css': 'text/css',
          '.svg': 'image/svg+xml',
          '.png': 'image/png',
        }[path.extname(file)] || 'application/octet-stream',
    });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const appURL = `http://127.0.0.1:${server.address().port}/`;
const objects = (p) => p.layouts.find((l) => l.id === p.activeLayoutId).sceneObjects;
const library = () => page.locator('.scene-object-library');
const inspector = () => page.locator('.scene-object-inspector');
async function field(scope, name, value) {
  const input = scope.getByRole('spinbutton', { name, exact: true });
  await input.fill(String(value));
  await input.press('Tab');
}
async function planPoint(x, z) {
  return page.locator('.plan-panel svg').evaluate(
    (svg, [x, z]) => {
      const p = new DOMPoint(x, z).matrixTransform(svg.getScreenCTM());
      return { x: p.x, y: p.y };
    },
    [x, z],
  );
}
async function focusPoint(object, normalizedX, normalizedY) {
  const box = await page.locator('canvas').boundingBox();
  const angle = (object.rotation * Math.PI) / 180,
    distance = Math.max(2, (Math.max(object.width, object.height, object.depth) / 1000) * 1.8);
  const target = new THREE.Vector3(
    object.x / 1000,
    (object.y + object.height / 2) / 1000,
    object.z / 1000,
  );
  const camera = new THREE.PerspectiveCamera(50, box.width / box.height, 0.03, 250);
  camera.position
    .copy(target)
    .add(new THREE.Vector3(Math.sin(angle) * distance, distance * 0.2, Math.cos(angle) * distance));
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const p = new THREE.Vector3(
    object.x / 1000 + normalizedX,
    (object.y + normalizedY * object.height) / 1000,
    object.z / 1000,
  ).project(camera);
  return { x: box.x + ((p.x + 1) * box.width) / 2, y: box.y + ((1 - p.y) * box.height) / 2 };
}

try {
  await page.goto(appURL, { waitUntil: 'networkidle' });
  await waitProject(page, (p) => p.layouts[0].sceneObjects.length === 0);
  await page.getByRole('button', { name: /^形状・人/ }).click();
  let count = 0;
  for (const kind of ['box', 'plane', 'table', 'cylinder', 'sphere', 'polygon']) {
    await library().getByRole('combobox', { name: '追加する形状' }).selectOption(kind);
    await field(library(), '幅', 1800);
    await field(library(), '高さ', 900);
    if (kind !== 'plane') await field(library(), '奥行', 700);
    if (kind === 'polygon') {
      await library().getByRole('button', { name: '描き直す', exact: true }).click();
      await library().getByRole('button', { name: '＋ 形状を追加', exact: true }).click();
      await library().getByRole('alert').waitFor();
      const outline = library().getByRole('img', { name: '多角形の輪郭を描く' });
      for (const point of [
        [0, 0],
        [1, 0],
        [1, 0.5],
        [0.5, 0.5],
        [0.5, 1],
        [0, 1],
      ]) {
        const client = await outline.evaluate((svg, [x, y]) => {
          const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
          return { x: p.x, y: p.y };
        }, point);
        await page.mouse.click(client.x, client.y);
      }
    }
    await library().getByRole('button', { name: '＋ 形状を追加', exact: true }).click();
    count++;
    let p = await waitProject(page, (p) => objects(p).length === count);
    const object = objects(p).at(-1);
    assert.equal(object.kind, kind);
    assert.equal(object.width, 1800);
    assert.equal(object.height, 900);
    await field(inspector(), '位置 X', 2500 + (count % 2) * 3000);
    await field(inspector(), '位置 Z', 7000 + count * 2200);
    if (kind === 'plane') {
      await inspector().getByRole('combobox', { name: '平面の向き' }).selectOption('horizontal');
      await field(inspector(), '床からの高さ', 750);
      await waitProject(
        page,
        (p) => objects(p).find((o) => o.id === object.id).orientation === 'horizontal',
      );
    }
  }
  console.log('PASS: six dimensioned shapes, concave outline, horizontal plane and base height');
  await library().getByRole('button', { name: '人物シルエット', exact: true }).click();
  assert.equal(await library().locator('.silhouette-choices button').count(), 11);
  await library().getByRole('button', { name: '人物 11', exact: true }).click();
  await field(library(), '身長', 1800);
  await library().getByRole('slider', { name: '透明度' }).fill('65');
  await library().getByRole('button', { name: '＋ 人物を追加', exact: true }).click();
  count++;
  let p = await waitProject(page, (p) => objects(p).length === count),
    person = objects(p).at(-1);
  assert.equal(person.silhouetteId, 'person-11');
  assert.equal(person.opacity, 0.35);
  assert.equal(person.y, 0);
  await field(inspector(), '位置 X', 4000);
  await field(inspector(), '位置 Z', 24000);
  await field(inspector(), '身長', 1900);
  p = await waitProject(page, (p) => objects(p).at(-1).height === 1900);
  person = objects(p).at(-1);
  await page.getByRole('button', { name: '平面', exact: true }).click();
  const start = await planPoint(person.x, person.z),
    end = await planPoint(person.x + 1000, person.z + 800);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 6 });
  await page.mouse.up();
  p = await waitProject(page, (p) => objects(p).at(-1).x === 5000 && objects(p).at(-1).z === 24800);
  assert.equal(objects(p).at(-1).y, 0);
  console.log('PASS: 11 choices, height/opacity editing and plan drag with feet fixed to floor');
  await inspector().getByRole('button', { name: '複製', exact: true }).click();
  count++;
  await waitProject(page, (p) => objects(p).length === count);
  await inspector().getByRole('button', { name: '配置を削除', exact: true }).click();
  count--;
  await waitProject(page, (p) => objects(p).length === count);
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  count++;
  await waitProject(page, (p) => objects(p).length === count);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  count--;
  await waitProject(page, (p) => objects(p).length === count);
  await page.locator('.scene-object-list button').last().click();
  await inspector().getByRole('button', { name: '3Dでこの配置を見る', exact: true }).click();
  await page.waitForFunction(() => {
    const host = document.querySelector('.scene-host');
    const canvas = host.querySelector('canvas');
    return (
      document.querySelector('.view-modes button.active')?.textContent.trim() === '3D' &&
      Math.abs(parseFloat(canvas.style.width) - host.clientWidth) < 1
    );
  });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  p = await storedProject(page);
  person = objects(p).at(-1);
  const s = (await import('../src/sceneObjects.js')).silhouettes.find(
    (s) => s.id === person.silhouetteId,
  );
  const { makeSceneObject } = await import('../src/SceneObjects3D.js');
  const mesh = makeSceneObject({ ...person, x: 0, z: 0 });
  mesh.updateMatrixWorld(true);
  // Pick an interior torso point on the actual outline rather than its empty bounding box.
  const torsoHits = [];
  for (
    let x = (-s.aspect * person.height) / 2000;
    x < (s.aspect * person.height) / 2000;
    x += 0.01
  ) {
    if (
      new THREE.Raycaster(
        new THREE.Vector3(x, (person.height / 1000) * 0.6, 1),
        new THREE.Vector3(0, 0, -1),
      ).intersectObject(mesh, true).length
    ) {
      torsoHits.push(x);
    }
  }
  assert.ok(torsoHits.length > 0);
  const torso = torsoHits[Math.floor(torsoHits.length / 2)];
  const pt = await focusPoint(person, torso, 0.6);
  await page.mouse.click(pt.x, pt.y, { button: 'right' });
  await page.getByRole('menu', { name: '形状・人物のメニュー' }).waitFor();
  await page.keyboard.press('Escape');
  await page.screenshot({ path: `${output}/silhouette.png`, fullPage: true });
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.down();
  await page.mouse.move(pt.x + 45, pt.y + 10, { steps: 8 });
  await page.mouse.up();
  p = await waitProject(page, (p) => objects(p).at(-1).x !== person.x);
  assert.equal(objects(p).at(-1).y, 0);
  console.log('PASS: copy/delete/undo/redo, 3D selection/context menu and drag');
  const opened = page.waitForEvent('popup');
  await page.getByRole('button', { name: '平面図を別ウィンドウで開く', exact: true }).click();
  const popup = await opened;
  await popup.locator('.plan-svg').waitFor();
  await popup.waitForFunction(
    () => getComputedStyle(document.querySelector('.plan-window')).display === 'flex',
  );
  await popup.getByRole('button', { name: '平面図を拡大', exact: true }).click();
  await popup.waitForFunction(
    () => document.querySelector('.plan-window-toolbar output')?.textContent.trim() === '125%',
  );
  const popupView = await popup.locator('.plan-svg').getAttribute('viewBox');
  person = objects(p).at(-1);
  const popupPoint = (x, z) =>
    popup.locator('.plan-svg').evaluate(
      (svg, [x, z]) => {
        const point = new DOMPoint(x, z).matrixTransform(svg.getScreenCTM());
        return { x: point.x, y: point.y };
      },
      [x, z],
    );
  const popupStart = await popupPoint(person.x, person.z);
  const popupEnd = await popupPoint(person.x + 600, person.z + 400);
  await popup.mouse.move(popupStart.x, popupStart.y);
  await popup.mouse.down();
  await popup.mouse.move(popupEnd.x, popupEnd.y, { steps: 6 });
  await popup.mouse.up();
  p = await waitProject(
    page,
    (q) => objects(q).at(-1).x === person.x + 600 && objects(q).at(-1).z === person.z + 400,
  );
  assert.equal(objects(p).at(-1).y, 0);
  assert.equal(
    await popup.locator('.plan-svg').getAttribute('viewBox'),
    popupView,
    'dragging an object must not pan the detached plan',
  );
  await popup.mouse.click(popupEnd.x, popupEnd.y, { button: 'right' });
  await popup.getByRole('menu', { name: '形状・人物のメニュー' }).waitFor();
  assert.equal(await page.getByRole('menu').count(), 0);
  await popup.keyboard.press('Escape');
  await popup.locator('.plan-window-surface').focus();
  await popup.keyboard.press('Delete');
  await waitProject(page, (q) => objects(q).length === count - 1);
  await popup.keyboard.press('Control+Z');
  await waitProject(page, (q) => objects(q).length === count && objects(q).at(-1).y === 0);
  await popup.close();
  await page.bringToFront();
  console.log(
    'PASS: detached plan zoom, silhouette dragging without panning, popup context menu, Delete and Undo',
  );
  await page.getByRole('button', { name: /^プラン \d/ }).click();
  await page.getByRole('button', { name: '現在のプランを複製', exact: true }).click();
  p = await waitProject(page, (p) => p.layouts.length === 2);
  assert.deepEqual(p.layouts[0].sceneObjects, p.layouts[1].sceneObjects);
  await page.getByRole('button', { name: /^形状・人/ }).click();
  await page.locator('.scene-object-list button').last().click();
  await inspector().getByRole('slider', { name: '透明度' }).fill('20');
  p = await waitProject(page, (p) => objects(p).at(-1).opacity === 0.8);
  assert.equal(p.layouts[0].sceneObjects.at(-1).opacity, 0.35);
  await page.getByRole('button', { name: '書き出す', exact: true }).click();
  await page.waitForFunction(() =>
    window.__objectExports.some((e) => e.name.endsWith('.ma.json') && e.data),
  );
  const exported = await page.evaluate(
    () => window.__objectExports.find((e) => e.name.endsWith('.ma.json')).data,
  );
  const buffer = Buffer.from(exported.split(',')[1], 'base64');
  assert.deepEqual(JSON.parse(buffer), p);
  await page.reload({ waitUntil: 'networkidle' });
  await waitProject(page, (q) => q.layouts.length === 2 && objects(q).length === count);
  await page.getByRole('button', { name: '開く', exact: true }).click();
  await page
    .locator('input[type=file][accept=".json"]')
    .setInputFiles({ name: 'objects.ma.json', mimeType: 'application/json', buffer });
  await waitProject(page, (q) => objects(q).at(-1).opacity === 0.8);
  await page.getByRole('button', { name: /^プラン \d/ }).click();
  await page.getByRole('button', { name: '現在の空間をGLB保存', exact: true }).click();
  await page.waitForFunction(() =>
    window.__objectExports.some((e) => e.name.endsWith('.glb') && e.data),
  );
  const glb = Buffer.from(
    (
      await page.evaluate(() => window.__objectExports.find((e) => e.name.endsWith('.glb')).data)
    ).split(',')[1],
    'base64',
  );
  assert.equal(glb.subarray(0, 4).toString(), 'glTF');
  const jsonLength = glb.readUInt32LE(12),
    gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
  assert.equal(gltf.nodes.filter((n) => n.extras?.sceneObjectId && n.name).length, count);
  await fs.writeFile(`${output}/objects.glb`, glb);
  await page.getByRole('button', { name: /^形状・人/ }).click();
  await page.getByRole('button', { name: '並べる', exact: true }).click();
  await page.screenshot({ path: `${output}/workspace.png`, fullPage: true });
  assert.deepEqual(errors, []);
  console.log(
    'PASS: independent plan copies, save/reload, JSON round trip, GLB with all objects; no browser errors',
  );

  const box = objects(p).find((o) => o.kind === 'box');
  await page.locator('.scene-object-list button').filter({ hasText: 'ボックス' }).click();
  await field(inspector(), '幅', 3800);
  await field(inspector(), '奥行', 1400);
  await field(inspector(), '高さ', 550);
  await field(inspector(), '床からの高さ', 100);
  await library().getByRole('button', { name: '形状', exact: true }).click();
  await library().getByRole('combobox', { name: '追加する形状' }).selectOption('folding-screen');
  const support = (scope) => scope.getByRole('combobox', { name: '屏風の置き場所' });
  let mounted;
  for (const panels of [2, 4, 6]) {
    await library().getByRole('combobox', { name: '屏風の種類' }).selectOption(String(panels));
    await field(library(), '一扇の幅', 650);
    await field(library(), '一扇の高さ', 1250);
    if (panels === 6) await support(library()).selectOption(box.id);
    await library().getByRole('button', { name: '＋ 形状を追加', exact: true }).click();
    count++;
    p = await waitProject(page, (q) => objects(q).length === count);
    mounted = objects(p).at(-1);
    assert.equal(mounted.panelCount, panels);
    assert.equal(mounted.width, 650);
    assert.equal(mounted.height, 1250);
    assert.equal(mounted.y, panels === 6 ? 650 : 0);
    assert.equal(mounted.supportId, panels === 6 ? box.id : null);
  }
  await field(inspector(), '位置 X', box.x + 100);
  await field(inspector(), '一扇の幅', 900);
  await page
    .getByText(/屏風がボックスの上面からはみ出します/)
    .first()
    .waitFor();
  await page.locator('.scene-object-list button').filter({ hasText: 'ボックス' }).click();
  await field(inspector(), '回転', 90);
  await field(inspector(), '高さ', 600);
  p = await waitProject(
    page,
    (q) => objects(q).at(-1).rotation === 90 && objects(q).at(-1).y === 700,
  );
  assert.equal(objects(p).at(-1).width, 650);
  assert.equal(objects(p).at(-1).z, box.z - 100);

  await page.getByRole('button', { name: '平面', exact: true }).click();
  const screenPlan = page.locator(`.plan-panel [data-scene-object-id="${mounted.id}"]`);
  assert.equal(await screenPlan.locator('polygon[fill-opacity]').count(), 6);
  const boxStart = await planPoint(box.x + 500, box.z);
  const boxEnd = await planPoint(box.x + 800, box.z + 200);
  await page.mouse.move(boxStart.x, boxStart.y);
  await page.mouse.down();
  await page.mouse.move(boxEnd.x, boxEnd.y, { steps: 5 });
  assert.match(await screenPlan.getAttribute('transform'), /translate\(300,200\)/);
  await page.mouse.up();
  p = await waitProject(page, (q) => objects(q).at(-1).x === box.x + 300);
  assert.equal(objects(p).at(-1).z, box.z + 100);

  await inspector().getByRole('button', { name: '配置を削除', exact: true }).click();
  await waitProject(page, (q) => objects(q).length === count - 1 && objects(q).at(-1).y === 0);
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await waitProject(
    page,
    (q) => objects(q).length === count && objects(q).at(-1).supportId === box.id,
  );
  await page.reload({ waitUntil: 'networkidle' });
  p = await waitProject(page, (q) => objects(q).at(-1).supportId === box.id);
  assert.equal(objects(p).at(-1).y, 700);
  await page.getByRole('button', { name: /^形状・人/ }).click();
  await page.locator('.scene-object-list button').filter({ hasText: '六曲屏風' }).click();
  await support(inspector()).selectOption('');
  await waitProject(page, (q) => objects(q).at(-1).y === 0 && objects(q).at(-1).supportId === null);
  await support(inspector()).selectOption(box.id);
  await waitProject(
    page,
    (q) => objects(q).at(-1).y === 700 && objects(q).at(-1).supportId === box.id,
  );
  await inspector().getByRole('button', { name: '3Dでこの配置を見る', exact: true }).click();
  await page.screenshot({ path: `${output}/folding-screen.png`, fullPage: true });
  assert.deepEqual(errors, []);
  console.log(
    'PASS: folding screen sizes, floor and box placement, plan drag, box tracking and reload',
  );
} catch (err) {
  console.error('Browser errors:', errors);
  await page.screenshot({ path: `${output}/failure.png`, fullPage: true });
  throw err;
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
