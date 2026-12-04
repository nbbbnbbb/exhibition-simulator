import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createProject } from '../src/domain.js';
import { pointOnPlan, waitProject } from './placement-test-helpers.mjs';

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
  args: ['--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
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
          (color === 'green' && g > r + 30 && g > b + 30) ||
          (color === 'cyan' && g > r + 30 && b > r + 30)
        )
          matches++;
      }
      return matches > 45;
    },
    { color, centerOnly },
    { polling: 200 },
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
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 20, { steps: 4 });
  await page.waitForFunction(() => {
    const scene = document.querySelector('.scene-host');
    return scene.dataset.movingCount === '1' && scene.dataset.previewCount === '1';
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

  assert.deepEqual(errors, []);
  console.log(
    'Artwork pixels, comparison, drag, live replacement, GPU uploads and exports verified.',
  );
} finally {
  await browser.close();
}
