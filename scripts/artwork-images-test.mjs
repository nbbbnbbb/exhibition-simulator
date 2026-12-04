import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { PerspectiveCamera, Vector3 } from 'three';
import { createProject, positionOnWall, walls } from '../src/domain.js';
import { pointOnPlan, startWalking, waitProject } from './placement-test-helpers.mjs';

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
  args: [
    `--use-angle=${process.env.PLAYWRIGHT_ANGLE || (process.platform === 'win32' ? 'd3d11' : 'swiftshader')}`,
  ],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error' && message.text().includes('THREE.WebGLProgram'))
    errors.push(message.text());
});
page.on('pageerror', (error) => errors.push(error.message));
await page.addInitScript(() => {
  window.artworkUploads = {};
  const upload = WebGL2RenderingContext.prototype.texSubImage2D;
  WebGL2RenderingContext.prototype.texSubImage2D = function (...args) {
    const image = args.at(-1);
    if (image instanceof HTMLImageElement) {
      const width = image.naturalWidth;
      window.artworkUploads[width] = (window.artworkUploads[width] ?? 0) + 1;
    }
    return upload.apply(this, args);
  };
});

async function makeImage(width, color) {
  return page.evaluate(
    ([width, color]) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = 31;
      const context = canvas.getContext('2d');
      context.fillStyle = color;
      context.fillRect(0, 0, width, 31);
      return canvas.toDataURL('image/png');
    },
    [width, color],
  );
}

async function seeColor(color, centerOnly = false) {
  await page.waitForFunction(
    ({ color, centerOnly }) => {
      const canvas = document.querySelector('[data-testid="three-canvas"]');
      const sample = document.createElement('canvas');
      sample.width = 160;
      sample.height = 100;
      const ctx = sample.getContext('2d');
      ctx.drawImage(canvas, 0, 0, 160, 100);
      const pixels = centerOnly
        ? ctx.getImageData(74, 44, 12, 12).data
        : ctx.getImageData(0, 0, 160, 100).data;
      let matches = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
        if (
          (color === 'magenta' && r > g + 30 && b > g + 30) ||
          (color === 'red' && r > g + 45 && r > b + 45) ||
          (color === 'green' && g > r + 30 && g > b + 30) ||
          (color === 'cyan' && g > r + 30 && b > r + 30)
        )
          matches++;
      }
      return matches > 45;
    },
    { color, centerOnly },
    { polling: 200, timeout: 8000 },
  );
}

try {
  await page.goto(process.env.APP_URL || 'http://127.0.0.1:5173', { waitUntil: 'networkidle' });
  const magenta = await makeImage(47, '#ff00ff');
  const green = await makeImage(53, '#00ff00');
  const cyan = await makeImage(61, '#00ffff');
  const previewCyan = await makeImage(71, '#00ffff');
  const project = createProject();
  const art = project.artworks[0];
  art.image = magenta;
  art.quantity = 3;
  const newWork = project.artworks[1];
  newWork.image = previewCyan;
  const layout = project.layouts[0];
  const first = layout.placements[0];
  layout.placements = [first, { ...first, id: 'same-image', s: first.s - 950 }];
  project.layouts.push({
    ...layout,
    id: 'comparison',
    name: '画像の比較案',
    placements: [{ ...first, id: 'comparison-image', s: first.s + 950, image: cyan }],
  });
  await page.locator('.header-actions input[type=file]').setInputFiles({
    name: 'artwork-images.ma.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await waitProject(page, (saved) => saved.artworks[0].image === magenta);
  await page
    .locator('.plan-panel .plan-art[data-placement-id="p-1"] line')
    .last()
    .click({ force: true });
  await page.getByRole('button', { name: '作品を正面から確認', exact: true }).click();
  await seeColor('magenta', true);
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await seeColor('magenta', true);
  assert.equal(await page.evaluate(() => window.artworkUploads[47]), 1);

  await page.getByRole('button', { name: /^プラン \d/ }).click();
  await page.locator('#compare-select').selectOption('comparison');
  await seeColor('cyan');
  await seeColor('magenta', true);
  const builds = await page.locator('.scene-host').getAttribute('data-geometry-builds');
  await page.getByRole('checkbox', { name: '全体を移動', exact: true }).uncheck();
  await page.getByRole('button', { name: 'この配置の画像を割り当て', exact: true }).click();
  await page.locator('.placement-image-list input[type=file]').setInputFiles({
    name: 'override.png',
    mimeType: 'image/png',
    buffer: Buffer.from(green.split(',')[1], 'base64'),
  });
  await page.getByRole('button', { name: '画像の割り当てを保存', exact: true }).click();
  await seeColor('green', true);
  await seeColor('magenta');
  await seeColor('cyan');
  assert.equal(await page.locator('.scene-host').getAttribute('data-geometry-builds'), builds);
  assert.deepEqual(
    await page.evaluate(() => [47, 53, 61].map((width) => window.artworkUploads[width])),
    [1, 1, 1],
  );

  const exported = page.waitForEvent('download');
  await page.getByRole('button', { name: '現在の空間をGLB保存', exact: true }).click();
  const bytes = await readFile(await (await exported).path());
  const model = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  assert.equal(model.images.length, 2, 'GLB embeds both active artwork images');

  const screenshot = page.waitForEvent('download');
  await page.getByRole('button', { name: '3D画像を保存', exact: true }).click();
  assert.equal((await screenshot).suggestedFilename(), 'MA-view.png');

  const canvas = await page.getByTestId('three-canvas').boundingBox();
  const x = canvas.x + canvas.width / 2;
  const y = canvas.y + canvas.height / 2;
  const backgroundY = canvas.y + canvas.height * 0.84;
  const frontView = await page
    .getByTestId('three-canvas')
    .evaluate((element) => element.toDataURL());
  await page.mouse.move(x, backgroundY);
  await page.mouse.down();
  await page.mouse.move(x + canvas.height / 10, backgroundY, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction(
    (image) => document.querySelector('[data-testid="three-canvas"]').toDataURL() !== image,
    frontView,
  );
  await seeColor('green', true);
  await page.getByRole('button', { name: '作品を正面から確認', exact: true }).click();
  await seeColor('green', true);

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 20, { steps: 4 });
  await page.waitForFunction(() => {
    const scene = document.querySelector('.scene-host');
    return scene.dataset.movingCount === '1' && scene.dataset.previewCount === '1';
  });
  await seeColor('green', true);
  const expectedBottom = Number(
    await page.locator('.scene-host').getAttribute('data-preview-bottom'),
  );
  await page.mouse.up();
  assert.notEqual(expectedBottom, first.bottom);
  const moved = await waitProject(
    page,
    (saved) =>
      saved.layouts[0].placements.find((p) => p.id === first.id)?.bottom === expectedBottom,
  );
  assert.ok(moved.layouts[0].placements.find((p) => p.id === first.id).image);
  await seeColor('green', true);
  await page.mouse.move(x, y - 20);
  await page.mouse.down();
  await page.mouse.move(x, y - 35, { steps: 4 });
  // Keep the original textured face visible until there is a wall for the preview.
  await page.mouse.move(canvas.x - 10, y, { steps: 6 });
  await page.waitForFunction(() => {
    const scene = document.querySelector('.scene-host');
    return scene.dataset.movingCount === '1' && scene.dataset.previewCount === '0';
  });
  await seeColor('green', true);
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.artworkUploads[53]), 1);

  await page.locator('#compare-select').selectOption('');
  await page.getByRole('button', { name: /^作品 \d/ }).click();
  await page.getByRole('button', { name: '並べる', exact: true }).click();
  await page.getByRole('button', { name: `${newWork.title}を配置`, exact: true }).click();
  await pointOnPlan(page, 50, first.s + 950);
  await page.waitForFunction(
    () => document.querySelector('.scene-host').dataset.previewValid === 'true',
  );
  await seeColor('cyan');
  assert.equal(await page.evaluate(() => window.artworkUploads[71]), 1);

  await page.getByRole('button', { name: '3D', exact: true }).click();
  const placementCanvas = await page.getByTestId('three-canvas').boundingBox();
  const wallX =
    placementCanvas.x +
    placementCanvas.width / 2 -
    (0.95 * placementCanvas.height) / (2 * 3 * Math.tan((25 * Math.PI) / 180));
  const wallY = placementCanvas.y + placementCanvas.height / 2;
  await page.mouse.move(wallX, wallY);
  await page.waitForFunction(() => {
    const scene = document.querySelector('.scene-host').dataset;
    return scene.previewValid === 'true' && scene.previewWall === 'west';
  });
  await page.mouse.click(wallX, wallY);
  await page.waitForFunction(
    () => document.querySelector('.scene-host').dataset.previewCount === '0',
  );
  await waitProject(page, (saved) =>
    saved.layouts[0].placements.some((p) => p.artworkId === newWork.id),
  );
  await seeColor('cyan');
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '並べる', exact: true }).click();
  await page
    .locator('.plan-panel .plan-art')
    .filter({ hasText: newWork.title })
    .locator('line')
    .last()
    .click({ force: true });
  await page.getByRole('button', { name: '作品を正面から確認', exact: true }).click();
  await seeColor('cyan', true);

  await page.getByRole('button', { name: 'この配置の画像を割り当て', exact: true }).click();
  await page.getByRole('button', { name: /の画像をトリミング$/ }).click();
  const top = Math.round(newWork.height / 5);
  const left = Math.round(newWork.width / 4);
  await page.getByRole('spinbutton', { name: '上（mm）', exact: true }).fill(String(top));
  await page.getByRole('spinbutton', { name: '左（mm）', exact: true }).fill(String(left));
  await page.locator('.intake-color-picker summary').click();
  await page.getByRole('slider', { name: '彩度', exact: true }).fill('100');
  await page.getByRole('button', { name: 'この画像を適用', exact: true }).click();
  await page.getByRole('button', { name: '画像の割り当てを保存', exact: true }).click();
  const marginSaved = await waitProject(page, (saved) =>
    saved.layouts[0].placements.some((placement) => placement.imageMargins?.left === left),
  );
  const framedPlacement = marginSaved.layouts[0].placements.find(
    (placement) => placement.artworkId === newWork.id,
  );
  assert.deepEqual(framedPlacement.imageMargins, {
    top,
    right: 0,
    bottom: 0,
    left,
    color: '#ff0000',
    synced: false,
  });
  assert.equal(framedPlacement.image, undefined);
  await seeColor('red');
  await seeColor('cyan', true);

  const walkProject = createProject();
  Object.assign(walkProject.artworkLabels, { enabled: true, position: 'overlay' });
  const walkArt = walkProject.artworks[0];
  Object.assign(walkArt, { image: magenta, width: 3600, height: 2500 });
  const { building, displaySettings } = walkProject;
  const wall = walls(building).find(({ id }) => id === 'east');
  const spawnZ = building.length - 8000;
  const pose = {
    id: 'walk-art',
    artworkId: walkArt.id,
    wallId: wall.id,
    s: spawnZ - 10000 - wall.start.z,
    bottom: displaySettings.eyeHeight - walkArt.height / 2,
  };
  walkProject.layouts[0].placements = [pose];
  await page.locator('.header-actions input[type=file]').setInputFiles({
    name: 'walk-artwork.ma.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(walkProject)),
  });
  await waitProject(page, (saved) => saved.layouts[0].placements[0]?.id === pose.id);
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await startWalking(
    page,
    building,
    [building.mainWidth / 2, spawnZ],
    [building.mainWidth / 2, spawnZ - 5000],
  );
  await seeColor('magenta');
  const walkCanvas = await page.getByTestId('three-canvas').boundingBox();
  const camera = new PerspectiveCamera(50, walkCanvas.width / walkCanvas.height, 0.03, 250);
  camera.position.set(building.mainWidth / 2000, displaySettings.eyeHeight / 1000, spawnZ / 1000);
  camera.updateMatrixWorld();
  const position = positionOnWall(wall, pose.s, pose.bottom, walkArt);
  const point = new Vector3(position.x / 1000, position.y / 1000, position.z / 1000).project(
    camera,
  );
  const hitX = walkCanvas.x + ((point.x + 1) * walkCanvas.width) / 2;
  const hitY = walkCanvas.y + ((1 - point.y) * walkCanvas.height) / 2;
  await page.getByRole('button', { name: '展示調整', exact: true }).click();
  await page.mouse.click(hitX, hitY);
  await page.getByRole('button', { name: '作品を正面から確認', exact: true }).waitFor();
  await page.getByRole('button', { name: '展示調整を終了', exact: true }).click();
  await page.mouse.move(hitX, hitY);
  await page.mouse.down();
  const turn = Math.atan2(
    position.x / 1000 - camera.position.x,
    camera.position.z - position.z / 1000,
  );
  await page.mouse.move(hitX + turn / 0.003, hitY, { steps: 5 });
  assert.equal(await page.locator('.scene-host').getAttribute('data-moving-count'), '0');
  await seeColor('magenta', true);
  await page.mouse.up();

  assert.deepEqual(errors, []);
  console.log(
    'Artwork pixels, orbit, walk, placement, comparison, GPU uploads and exports verified.',
  );
} finally {
  await browser.close();
}
