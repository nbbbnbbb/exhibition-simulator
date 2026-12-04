import * as THREE from 'three';

// UI-only placement helpers: SVG coordinates are transformed to real pointer coordinates.
export async function pointOnPlan(page, x, z, click = false, button = 'left') {
  const point = await page.locator('.plan-panel svg.plan-svg').evaluate(
    (svg, [x, y]) => {
      const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
      return { x: p.x, y: p.y };
    },
    [x, z],
  );
  await page.mouse.move(point.x, point.y);
  if (click) await page.mouse.click(point.x, point.y, { button });
}
export async function selectCropPoints(page, points, touch = false) {
  await page.getByRole('button', { name: '四点指定', exact: true }).click();
  const frame = page.locator('.intake-crop-frame');
  await frame.scrollIntoViewIfNeeded();
  for (const [u, v] of points) {
    const box = await frame.boundingBox();
    const x = box.x + box.width * u;
    const y = box.y + box.height * v;
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  }
}

export async function confirmSteelWorkplane(page) {
  await page.getByRole('button', { name: 'この平面でラインを描く', exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector('.scene-host').dataset.steelWorkplanePhase === 'draw',
  );
}
export async function beginSteelLineDrawing(page) {
  await page.getByRole('button', { name: '作業平面を配置', exact: true }).click();
  await confirmSteelWorkplane(page);
}
export async function openWorkplaneCoordinates(page) {
  if (!(await page.locator('.workplane-coordinates').evaluate((details) => details.open)))
    await page.locator('.workplane-coordinates summary').click();
}
export async function startWalking(page, building, start, toward) {
  await page.getByRole('button', { name: '全体を表示', exact: true }).click();
  await page.getByRole('button', { name: '歩く', exact: true }).click();
  await page.getByText('歩き始める床の位置をクリック', { exact: false }).waitFor();
  const bounds = await page.locator('canvas').boundingBox();
  const camera = new THREE.PerspectiveCamera(50, bounds.width / bounds.height);
  camera.position.set(building.mainWidth / 1000 + 22, 29, building.length / 1000 + 13);
  camera.lookAt((building.mainWidth - building.overallWidth) / 4000, 0, building.length / 2000);
  camera.updateMatrixWorld();
  for (const [index, [x, z]] of [start, toward].entries()) {
    const p = new THREE.Vector3(x / 1000, 0, z / 1000).project(camera);
    await page.mouse.click(
      bounds.x + ((1 + p.x) * bounds.width) / 2,
      bounds.y + ((1 - p.y) * bounds.height) / 2,
    );
    if (index === 0) await page.getByText('ポインタで向きを合わせ', { exact: false }).waitFor();
  }
  await page.getByRole('button', { name: '展示調整', exact: true }).waitFor();
  await page.waitForFunction(([x, z]) => {
    const map = document.querySelector('.mini-map .plan-svg, .plan-panel .plan-svg');
    return (
      Math.abs(Number(map?.dataset.cameraX) - x) < 100 &&
      Math.abs(Number(map?.dataset.cameraZ) - z) < 100
    );
  }, start);
}

export async function placeOnPlan(page, title, x, z) {
  const previousView = (await page.locator('.view-modes button.active').innerText()).trim();
  await page.getByRole('button', { name: '平面', exact: true }).click();
  await page.getByRole('button', { name: `${title}を配置`, exact: true }).click();
  await pointOnPlan(page, x, z);
  await page.waitForFunction(
    () => document.querySelector('.scene-host').dataset.previewValid === 'true',
  );
  await pointOnPlan(page, x, z, true);
  await page.locator('.placement-banner').waitFor({ state: 'hidden' });
  if (previousView !== '平面')
    await page.getByRole('button', { name: previousView, exact: true }).click();
}
export async function addPartitionOnPlan(page, railId = 'rail-cross-3', s) {
  const previousView = (await page.locator('.view-modes button.active').innerText()).trim();
  const project = await storedProject(page);
  const rail = project.rails.find((r) => r.id === railId);
  const length = Math.hypot(rail.x2 - rail.x1, rail.z2 - rail.z1);
  const count = project.layouts.find((l) => l.id === project.activeLayoutId).partitions.length;
  const offset = s ?? length / 2;
  await page.getByRole('button', { name: '平面', exact: true }).click();
  await page.getByRole('button', { name: '＋ 可動壁を追加', exact: true }).click();
  await pointOnPlan(
    page,
    rail.x1 + ((rail.x2 - rail.x1) * offset) / length,
    rail.z1 + ((rail.z2 - rail.z1) * offset) / length,
    true,
  );
  const saved = await waitProject(
    page,
    (p) => p.layouts.find((l) => l.id === p.activeLayoutId).partitions.length === count + 1,
  );
  if (previousView !== '平面')
    await page.getByRole('button', { name: previousView, exact: true }).click();
  return saved;
}
export async function storedProject(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('ma-exhibition-v1', 1);
        req.onsuccess = () => {
          const db = req.result,
            get = db.transaction('projects').objectStore('projects').get('current');
          get.onsuccess = () => {
            resolve(get.result);
            db.close();
          };
          get.onerror = () => {
            reject(get.error);
            db.close();
          };
        };
        req.onerror = () => reject(req.error);
      }),
  );
}
export async function waitProject(page, predicate) {
  for (let i = 0; i < 100; i++) {
    const p = await storedProject(page);
    if (p && predicate(p)) return p;
    await page.waitForTimeout(100);
  }
  throw new Error('保存データが期待する状態になりませんでした');
}
