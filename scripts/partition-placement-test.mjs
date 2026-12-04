import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import * as THREE from 'three';
import { pointOnPlan, storedProject, waitProject } from './placement-test-helpers.mjs';

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-webgl', `--use-angle=${process.env.PLAYWRIGHT_ANGLE || 'swiftshader'}`],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1080 } });
page.setDefaultTimeout(45000);
const output = 'test-results/partition-placement',
  root = path.resolve('dist');
await fs.mkdir(output, { recursive: true });
const errors = [],
  checks = [];
page.on('pageerror', (error) => errors.push(error.message));
// Use a separate browser profile and the local build; leave the user's saved plans alone.
if (!process.env.MA_TEST_URL)
  await page.route('http://127.0.0.1:5173/**', async (route) => {
    const pathname = decodeURIComponent(new URL(route.request().url()).pathname);
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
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
const parts = (p) => p.layouts.find((l) => l.id === p.activeLayoutId).partitions;
const host = page.locator('.scene-host');
const start = () => page.getByRole('button', { name: '＋ 可動壁を追加', exact: true }).click();
const check = (message) => {
  checks.push(message);
  console.log(message);
};
const preview = () =>
  host.evaluate((el) => ({
    railId: el.dataset.partitionPreviewRail,
    s: Number(el.dataset.partitionPreviewS),
    valid: el.dataset.partitionPreviewValid === 'true',
  }));
const undo = () => page.getByRole('button', { name: '元に戻す', exact: true }).click();
async function at3D(project, x, z, click = false, y = 0) {
  const rect = await page.locator('canvas').boundingBox();
  const b = project.building;
  const camera = new THREE.PerspectiveCamera(50, rect.width / rect.height, 0.03, 250);
  camera.position.set(b.mainWidth / 1000 + 22, 29, b.length / 1000 + 13);
  camera.lookAt((b.mainWidth - b.overallWidth) / 4000, 0, b.length / 2000);
  camera.updateMatrixWorld();
  const p = new THREE.Vector3(x / 1000, y, z / 1000).project(camera);
  const screen = {
    x: rect.x + ((p.x + 1) * rect.width) / 2,
    y: rect.y + ((1 - p.y) * rect.height) / 2,
  };
  await page.mouse.move(screen.x, screen.y);
  if (click) await page.mouse.click(screen.x, screen.y);
}
try {
  await page.goto(process.env.MA_TEST_URL || 'http://127.0.0.1:5173/', {
    waitUntil: 'networkidle',
  });
  const project = await waitProject(page, (p) => !!p.rails);
  const rail = project.rails.find((r) => r.id === 'rail-cross-3');
  await page.getByRole('button', { name: /^可動壁 \d/ }).click();
  await page.getByRole('button', { name: '平面', exact: true }).click();
  const floorToggle = page
    .locator('.bottom-controls')
    .getByRole('checkbox', { name: '可動壁の床ライン', exact: true });
  await floorToggle.uncheck();
  assert.equal(await page.locator('.partition-floor-line').count(), 0);
  await start();
  assert.equal(await page.locator('.partition-floor-line').count(), project.rails.length);
  await pointOnPlan(page, 1490, rail.z1);
  assert.deepEqual(await preview(), { railId: rail.id, s: 1350, valid: true });
  await pointOnPlan(page, 3304, rail.z1);
  await page.waitForFunction(
    () => document.querySelector('.scene-host').dataset.partitionPreviewValid === 'true',
  );
  let pending = await preview();
  assert.equal(pending.railId, rail.id);
  assert.equal(pending.s, 3300);
  assert.equal(await page.locator('.plan-partition-preview').count(), 1);
  await page.waitForTimeout(600);
  assert.equal(parts(await storedProject(page)).length, 0, 'hover must not save a wall');
  await page.screenshot({ path: `${output}/plan-preview.png`, fullPage: true });
  await pointOnPlan(page, 3304, rail.z1, true);
  let saved = await waitProject(page, (p) => parts(p).length === 1);
  assert.equal(parts(saved)[0].s, pending.s);
  assert.equal(parts(saved)[0].railId, pending.railId);
  assert.equal(await page.locator('.partition-floor-line').count(), 0);
  assert.equal(await floorToggle.isChecked(), false);
  assert.equal(await page.getByTestId('partition-width').inputValue(), '2700');
  await undo();
  await waitProject(page, (p) => parts(p).length === 0);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await waitProject(page, (p) => parts(p).length === 1);
  check(
    'plan: hover preview only, click saves exact position once, temporary floor guides, single undo/redo',
  );

  await start();
  await pointOnPlan(page, 100, rail.z1);
  assert.equal((await preview()).s, 1350);
  await pointOnPlan(page, -7000, 20000, true);
  assert.equal((await preview()).valid, false);
  assert.equal(await page.locator('.plan-partition-preview').count(), 0);
  assert.equal(parts(await storedProject(page)).length, 1);
  const vertical = project.rails.find((r) => r.id === 'rail-centre');
  await pointOnPlan(page, vertical.x1, 20000);
  pending = await preview();
  assert.equal(pending.railId, vertical.id);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.partition-placement-banner').count(), 0);
  assert.equal(await page.locator('.plan-partition-preview').count(), 0);
  check(
    'plan: auto-select vertical rail, fit wall at endpoint, reject off-line click, Escape cancels',
  );

  const placed = parts(await storedProject(page))[0];
  const beginMove = async () => {
    await pointOnPlan(page, placed.s, rail.z1);
    await page.mouse.down();
    await pointOnPlan(page, vertical.x1, rail.z1 + 2200);
  };
  await beginMove();
  await page.getByText('可動壁を移動中', { exact: true }).waitFor();
  const plan = page.locator('.plan-panel .plan-svg');
  assert.equal(await plan.getAttribute('data-partition-preview-rail'), vertical.id);
  assert.equal(await plan.locator('.partition-floor-line').count(), project.rails.length);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.deepEqual(parts(await storedProject(page)), [placed]);
  await beginMove();
  await page.mouse.up();
  saved = await waitProject(page, (p) => parts(p)[0]?.railId === vertical.id);
  assert.equal(parts(saved)[0].id, placed.id);
  await undo();
  await waitProject(page, (p) => parts(p)[0]?.railId === rail.id);
  check('plan: temporary line guides, cancel, move to a perpendicular rail and undo');

  await page.getByRole('button', { name: '3D', exact: true }).click();
  await start();
  await at3D(project, 5650, rail.z1, true);
  assert.equal((await preview()).valid, false);
  assert.equal(await host.getAttribute('data-placing-partition'), 'true');
  await at3D(project, 5950, rail.z1);
  await page.waitForFunction(
    () => document.querySelector('.scene-host').dataset.partitionPreviewValid === 'true',
  );
  pending = await preview();
  assert.equal(pending.railId, rail.id);
  assert.equal(pending.s, 6000);
  assert.equal(parts(await storedProject(page)).length, 1);
  await page.screenshot({ path: `${output}/3d-preview.png`, fullPage: true });
  await at3D(project, 5950, rail.z1, true);
  saved = await waitProject(page, (p) => parts(p).length === 2);
  assert.equal(parts(saved)[1].s, pending.s);
  assert.equal(parts(saved)[1].railId, rail.id);
  assert.equal(await host.getAttribute('data-placing-partition'), 'false');

  await at3D(project, 6000, rail.z1, false, 2.5);
  await page.mouse.down();
  await at3D(project, 5200, rail.z1, false, 2.5);
  await page.getByText('可動壁を移動中', { exact: true }).waitFor();
  await page
    .locator('.drag-feedback.invalid')
    .getByText(/と重なる位置には配置できません/)
    .waitFor();
  await page.mouse.up();
  await page.getByText(/と重なる位置には配置できません/).waitFor();
  check('3D: drag into an overlap and reject release there');

  await page.reload({ waitUntil: 'networkidle' });
  const restored = await waitProject(page, (p) => parts(p).length === 2);
  assert.deepEqual(parts(restored), parts(saved));
  assert.equal(await host.getAttribute('data-placing-partition'), 'false');
  check('3D: reject overlapping placement, snap to the adjacent wall, persist after reload');

  await page.getByRole('button', { name: /^可動壁 \d/ }).click();
  await page.getByRole('button', { name: '平面', exact: true }).click();
  await pointOnPlan(page, 6000, rail.z1);
  await page.mouse.down();
  await pointOnPlan(page, 5000, rail.z1);
  await page.getByText('可動壁を移動中', { exact: true }).waitFor();
  assert.equal(await plan.getAttribute('data-partition-preview-valid'), 'false');
  assert.equal(
    await plan.locator(`[data-partition-id="${parts(saved)[1].id}"] polygon`).getAttribute('fill'),
    '#d14935',
  );
  await page.mouse.up();
  await page.getByText(/と重なる位置には配置できません/).waitFor();
  assert.deepEqual(parts(await storedProject(page)), parts(saved));
  await pointOnPlan(page, 6000, rail.z1);
  await page.mouse.down();
  await pointOnPlan(page, 5100, rail.z1);
  assert.equal(await plan.getAttribute('data-partition-preview-valid'), 'false');
  await pointOnPlan(page, 1700, saved.rails.find((r) => r.id === 'rail-cross-2').z1);
  await page.mouse.up();
  await waitProject(page, (p) => parts(p)[1]?.railId === 'rail-cross-2');
  await undo();
  await waitProject(page, (p) => parts(p)[1]?.railId === rail.id);
  check('plan: drag through an overlapping position, reject release there, and move past it');

  await pointOnPlan(page, 6000, rail.z1, true);
  const center = page.getByTestId('partition-s');
  await center.fill('5000');
  await center.press('Tab');
  assert.equal(await center.inputValue(), '6000');
  assert.equal(parts(await storedProject(page))[1].s, 6000);
  check('inspector: reject an overlapping center coordinate and restore the saved value');

  await start();
  await pointOnPlan(page, 4200, rail.z1);
  await page.getByRole('button', { name: '追加を中止', exact: true }).click();
  assert.equal(await page.locator('.plan-partition-preview').count(), 0);
  await start();
  await page.getByRole('button', { name: /^作品 \d/ }).click();
  await page.locator('.partition-placement-banner').waitFor({ state: 'hidden' });
  check('cancel button and library switch clean up the preview');

  const invalid = structuredClone(saved);
  invalid.name = '低い天井の配置検証';
  invalid.layouts.forEach((l) => {
    l.partitions = [];
  });
  invalid.building.height = 4500;
  await page.locator('input[type=file][accept=".json"]').setInputFiles({
    name: 'low-ceiling.ma.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(invalid)),
  });
  await waitProject(page, (p) => p.name === invalid.name);
  await page.getByRole('button', { name: '平面', exact: true }).click();
  await page.getByRole('button', { name: /^可動壁 \d/ }).click();
  await start();
  await pointOnPlan(page, 4200, rail.z1, true);
  assert.equal((await preview()).valid, false);
  assert.equal(await page.locator('.plan-partition-preview').count(), 1);
  assert.equal(parts(await storedProject(page)).length, 0);
  await page.screenshot({ path: `${output}/invalid-preview.png`, fullPage: true });
  await page.keyboard.press('Escape');
  check('invalid height: red preview, click cannot save a wall');

  const joined = structuredClone(saved);
  joined.name = '可動壁をまたぐ配置の検証';
  const placedWorks = (p) => p.layouts.find((l) => l.id === p.activeLayoutId).placements;
  placedWorks(joined).splice(0);
  const art = joined.artworks[0];
  Object.assign(art, { title: '可動壁をまたぐ作品', width: 4200, height: 800, quantity: 3 });
  await page.locator('input[type=file][accept=".json"]').setInputFiles({
    name: 'joined-walls.ma.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(joined)),
  });
  await waitProject(page, (p) => p.name === joined.name);
  await page.getByRole('button', { name: '平面', exact: true }).click();
  await page.getByRole('button', { name: /^作品 \d/ }).click();
  const addArt = page.getByRole('button', { name: `${art.title}を配置`, exact: true });
  await addArt.click();
  await pointOnPlan(page, 4550, rail.z1 - 130, true);
  const front = await waitProject(page, (p) => placedWorks(p).length === 1);
  assert.equal(placedWorks(front)[0].wallId, `partition:${parts(joined)[0].id}:front`);
  assert.equal(placedWorks(front)[0].s, 2600);
  const wallSelect = page.getByRole('combobox', { name: '配置する壁面' });
  assert.equal(
    await wallSelect
      .locator('option')
      .filter({ hasText: /ほか 1 枚/ })
      .count(),
    2,
  );

  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.getByRole('button', { name: '全体を表示', exact: true }).click();
  await addArt.click();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await at3D(joined, 5100, rail.z1 + 100, false, 1.5);
  await page.waitForFunction(
    () => document.querySelector('.scene-host').dataset.previewValid === 'true',
  );
  await at3D(joined, 5100, rail.z1 + 100, true, 1.5);
  const bothSides = await waitProject(page, (p) => placedWorks(p).length === 2);
  assert.equal(placedWorks(bothSides)[1].wallId, `partition:${parts(joined)[1].id}:back`);
  await page.reload({ waitUntil: 'networkidle' });
  await waitProject(page, (p) => p.name === joined.name && placedWorks(p).length === 2);
  check(
    'connected panels: hang a work wider than one panel from plan and 3D, with independent faces',
  );

  await page.getByRole('button', { name: /^可動壁 \d/ }).click();
  await page
    .locator('.partition-card')
    .filter({ hasText: parts(joined)[1].name })
    .click({ button: 'right' });
  await page.getByRole('menuitem', { name: '可動壁を削除', exact: true }).click();
  await waitProject(page, (p) => parts(p).length === 1 && placedWorks(p).length === 0);
  await undo();
  await waitProject(page, (p) => parts(p).length === 2 && placedWorks(p).length === 2);
  check('delete an adjoining panel: remove unsupported placements and undo in one step');

  assert.deepEqual(errors, []);
  await fs.writeFile(`${output}/report.json`, JSON.stringify({ checks, errors }, null, 2));
} catch (error) {
  await page.screenshot({ path: `${output}/failure.png`, fullPage: true }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
