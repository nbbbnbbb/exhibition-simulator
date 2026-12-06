import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import * as THREE from 'three';
import { DEFAULT_BUILDING } from '../src/domain.js';
import { pointOnPlan, waitProject } from './placement-test-helpers.mjs';

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-webgl', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const button = (name) => page.getByRole('button', { name, exact: true });
const dimensionState = (project) =>
  project.layouts.find((l) => l.id === project.activeLayoutId).dimensionLines;
const plan = page.locator('.plan-panel svg.plan-svg');
const planMarks = plan.locator('[data-dimension-id]');
const sceneMarks = page.locator('.dimension-scene-overlay [data-dimension-id]');
const select = page.getByLabel('表示する寸法一覧');
const start = () => button('＋ 寸法を追加').click();
const saved = (predicate) => waitProject(page, (project) => predicate(dimensionState(project)));
const appURL = process.env.MA_TEST_URL || 'http://127.0.0.1:5173/';

async function pointOnFloor(x, z) {
  const bounds = await page.getByTestId('three-canvas').boundingBox();
  const b = DEFAULT_BUILDING;
  const camera = new THREE.PerspectiveCamera(50, bounds.width / bounds.height);
  camera.position.set(b.mainWidth / 1000 + 22, 29, b.length / 1000 + 13);
  camera.lookAt((b.mainWidth - b.overallWidth) / 4000, 0, b.length / 2000);
  camera.updateMatrixWorld();
  const p = new THREE.Vector3(x / 1000, 0, z / 1000).project(camera);
  const location = {
    x: bounds.x + ((1 + p.x) * bounds.width) / 2,
    y: bounds.y + ((1 - p.y) * bounds.height) / 2,
  };
  await page.mouse.move(location.x, location.y);
  return location;
}

try {
  await page.goto(appURL);
  await page.getByText('保存済み', { exact: false }).first().waitFor();
  await saved((state) => !!state);
  await button('左パネルを折り畳む').click();
  await page.getByTitle('寸法タブを開く', { exact: true }).click();
  await page.getByRole('region', { name: '寸法', exact: true }).waitFor();
  await button('平面').click();

  await start();
  await pointOnPlan(page, 160, 200);
  await plan.locator('[data-dimension-point]').waitFor();
  await pointOnPlan(page, 160, 200, true);
  await page.getByText('終点をクリック', { exact: false }).waitFor();
  await pointOnPlan(page, DEFAULT_BUILDING.mainWidth - 160, 170);
  await plan.locator('[data-dimension-draft]').waitFor();
  await pointOnPlan(page, DEFAULT_BUILDING.mainWidth - 160, 170, true);
  const first = dimensionState(await saved((state) => state.lines.length === 1)).lines[0];
  assert.deepEqual(first.start, [0, 0, 0]);
  assert.deepEqual(first.end, [DEFAULT_BUILDING.mainWidth, 0, 0]);

  await page.getByRole('checkbox', { name: 'スナップ', exact: true }).uncheck();
  await page.getByRole('checkbox', { name: '直交モード', exact: true }).check();
  await start();
  await pointOnPlan(page, 3000, 6000, true);
  await pointOnPlan(page, 6000, 7000, true);
  const second = dimensionState(await saved((state) => state.lines.length === 2)).lines[1];
  assert.equal(second.start[2], second.end[2]);
  assert.ok(second.end[0] - second.start[0] > 2800);
  assert.equal(await planMarks.count(), 2);
  console.log('PASS 平面図で始点・終点を確定し、スナップと直交で複数の寸法を追加');

  await page.getByLabel('新しい一覧の名前').fill('会場の採寸');
  await button('名前を付けて保存').click();
  await saved((state) => state.sets[0]?.name === '会場の採寸');
  await page.reload();
  await page.getByTitle('寸法タブを開く', { exact: true }).click();
  await button('一括削除').click();
  await saved((state) => state.lines.length === 0);
  await select.selectOption({ label: '会場の採寸' });
  await planMarks.last().waitFor();
  assert.equal(await planMarks.count(), 2);
  await button('作業中に読み込む').click();
  assert.equal(await select.inputValue(), '');
  await button('寸法 2 を削除').click();
  await saved((state) => state.lines.length === 1 && state.sets[0].lines.length === 2);
  await page.getByRole('checkbox', { name: '寸法線を表示', exact: true }).uncheck();
  await planMarks.first().waitFor({ state: 'detached' });
  await page.getByRole('checkbox', { name: '寸法線を表示', exact: true }).check();
  await planMarks.first().waitFor();
  console.log('PASS 名前付き保存・再読込・一覧切り替え・表示切替・個別削除・一括削除');

  await pointOnPlan(page, DEFAULT_BUILDING.mainWidth / 2, 0, true, 'right');
  await page.getByRole('menuitem', { name: '寸法線を削除' }).click();
  await saved((state) => state.lines.length === 0);
  await button('3D').click();
  await page.getByRole('checkbox', { name: '梁', exact: true }).uncheck();
  await button('全体を表示').click();
  await page.getByRole('checkbox', { name: '直交モード', exact: true }).uncheck();
  await start();
  const a = await pointOnFloor(800, 16000);
  await page.locator('.dimension-scene-overlay [data-dimension-point]').waitFor();
  await page.mouse.click(a.x, a.y);
  const b = await pointOnFloor(3000, 20000);
  await page.locator('.dimension-scene-overlay [data-dimension-draft]').waitFor();
  await page.mouse.click(b.x, b.y);
  const line = dimensionState(await saved((state) => state.lines.length === 1)).lines[0];
  assert.equal(line.start[1], 0);
  assert.equal(line.end[1], 0);
  assert.ok(Math.abs(line.start[0] - 800) < 120);
  assert.ok(Math.abs(line.end[0] - 3000) < 120);
  await sceneMarks.first().waitFor();
  await page.mouse.click((a.x + b.x) / 2, (a.y + b.y) / 2, { button: 'right' });
  await page.getByRole('menuitem', { name: '寸法線を削除' }).click();
  await saved((state) => state.lines.length === 0);
  console.log('PASS 3Dの床で寸法の追加・表示、平面図と3Dの右クリック削除');

  const opened = page.waitForEvent('popup');
  await button('平面図を別ウィンドウで開く').click();
  const popup = await opened;
  await popup.locator('.plan-svg').waitFor();
  await start();
  const popupPoint = await popup.locator('.plan-svg').evaluate((svg) => {
    const points = [
      [2500, 6000],
      [5500, 6000],
    ];
    return points.map(([x, z]) => {
      const point = new DOMPoint(x, z).matrixTransform(svg.getScreenCTM());
      return [point.x, point.y];
    });
  });
  for (const [x, y] of popupPoint) await popup.mouse.click(x, y);
  await saved((state) => state.lines.length === 1);
  await popup.locator('[data-dimension-id]').waitFor();
  await popup.mouse.click(
    (popupPoint[0][0] + popupPoint[1][0]) / 2,
    (popupPoint[0][1] + popupPoint[1][1]) / 2,
    { button: 'right' },
  );
  await popup.getByRole('menuitem', { name: '寸法線を削除' }).click();
  await saved((state) => state.lines.length === 0);
  await popup.close();
  assert.deepEqual(errors, []);
  console.log('PASS 別ウィンドウの平面図で追加・右クリック削除');
} finally {
  await browser.close();
}
