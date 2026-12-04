import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createProject } from '../src/domain.js';
import { placeOnPlan, selectCropPoints } from './placement-test-helpers.mjs';
import {
  suppliedArtworks,
  legacySuppliedArtworks,
  SUPPLIED_CATALOG,
  catalogJSON,
} from '../src/catalog.js';

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-webgl', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (err) => errors.push(err.message));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
const output = path.resolve('test-results/catalog');
await fs.mkdir(output, { recursive: true });
const openList = () => page.getByRole('button', { name: '作品リスト・保存', exact: true }).click();
const close = () => page.getByRole('button', { name: '閉じる', exact: true }).click();
const saveDownload = async (button, filename) => {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: button, exact: true }).click();
  const download = await pending;
  const target = path.join(output, filename);
  await download.saveAs(target);
  return fs.readFile(target, 'utf8');
};
const stored = () =>
  page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('ma-exhibition-v1', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      return await new Promise((resolve) => {
        const req = db.transaction('projects').objectStore('projects').get('current');
        req.onsuccess = () => resolve(req.result);
      });
    } finally {
      db.close();
    }
  });
const waitSaved = async (predicate) => {
  for (let i = 0; i < 80; i++) {
    if (predicate(await stored())) return;
    await page.waitForTimeout(100);
  }
  throw new Error('IndexedDB did not reach the expected state');
};
const selectCrop = async (left, top, right, bottom) => {
  const frame = page.locator('.intake-crop-frame');
  await frame.scrollIntoViewIfNeeded();
  const box = await frame.boundingBox();
  const edge = (fraction, size) => Math.max(0.2, Math.min(size - 0.2, fraction * size));
  await page.mouse.move(box.x + edge(left, box.width), box.y + edge(top, box.height));
  await page.mouse.down();
  await page.mouse.move(box.x + edge(right, box.width), box.y + edge(bottom, box.height), {
    steps: 5,
  });
  await page.mouse.up();
};
const imageSample = (source) =>
  page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    return {
      size: [canvas.width, canvas.height],
      rgb: [...ctx.getImageData(canvas.width >> 1, canvas.height >> 2, 1, 1).data].slice(0, 3),
    };
  }, source);

try {
  await page.goto(process.env.APP_URL || 'http://127.0.0.1:5173', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '作品リスト・保存' }).waitFor();
  await waitSaved((p) => p?.artworks.length === 20);
  // Simulate a real previous project, then verify additive startup migration.
  const legacy = createProject();
  legacy.artworks = [...legacy.artworks.slice(0, 4), ...legacySuppliedArtworks()];
  legacy.artworks[0].artist = '既存ユーザーの作家名';
  legacy.layouts[0].placements[0].s = 6500;
  legacy.appliedCatalogs = [SUPPLIED_CATALOG];
  await page.evaluate(async (project) => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('ma-exhibition-v1', 1);
      req.onsuccess = () => resolve(req.result);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite');
      tx.objectStore('projects').put(project, 'current');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, legacy);
  await page.reload({ waitUntil: 'networkidle' });
  await waitSaved((p) => p?.artworks.length === 20 && p.appliedCatalogs?.length === 2);
  let saved = await stored();
  assert.equal(saved.artworks[0].artist, '既存ユーザーの作家名');
  assert.equal(saved.layouts[0].placements[0].s, 6500);
  await openList();
  assert.equal(await page.locator('.catalog-table tbody tr').count(), 20);
  const csv = await saveDownload('作品リストCSVを保存', '作品リスト.csv');
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'@KCUA"'));
  assert.ok(csv.includes('"3列×2段 / 間隔なし 4800×2360 mm"'));
  assert.ok(csv.includes('1350×900×未定 mm / 2梱包'));
  assert.ok(csv.includes('色々（0号程度から20号程度）'));
  const json = JSON.parse(
    await saveDownload('作品リストJSONを保存', '作品リスト.ma-artworks.json'),
  );
  assert.deepEqual(json.artworks.slice(4), suppliedArtworks());
  await page.screenshot({ path: path.join(output, 'list-desktop.png'), fullPage: true });
  await close();

  // Unknown dimensions and unsupported display modes cannot be wall-mounted.
  assert.equal(
    await page.getByRole('button', { name: '花の連作5点を配置', exact: true }).isDisabled(),
    false,
  );
  assert.equal(
    await page.getByRole('button', { name: '出す作品たちを配置', exact: true }).isDisabled(),
    true,
  );
  assert.equal(
    await page.getByRole('button', { name: '四曲屏風を配置', exact: true }).isDisabled(),
    true,
  );
  await page.getByRole('button', { name: '花の連作5点を編集', exact: true }).click();
  assert.equal(
    await page.getByRole('textbox', { name: '制作年', exact: true }).inputValue(),
    '2024-2025',
  );
  assert.equal(await page.getByRole('spinbutton', { name: '幅', exact: true }).inputValue(), '455');
  assert.equal(
    await page.getByRole('combobox', { name: '寸法の確度', exact: true }).inputValue(),
    'provisional',
  );
  await page
    .getByRole('textbox', { name: '備考', exact: true })
    .fill('出したい\n"テスト用採寸", 確認済み');
  for (const [label, value] of [
    ['幅', '800'],
    ['高さ', '600'],
  ]) {
    const field = page.getByRole('spinbutton', { name: label, exact: true });
    await field.fill(value);
    await field.press('Tab');
  }
  await page.screenshot({ path: path.join(output, 'edit-desktop.png'), fullPage: true });
  await page.getByRole('button', { name: '変更を保存', exact: true }).click();
  assert.equal(
    await page.getByRole('button', { name: '花の連作5点を配置', exact: true }).isEnabled(),
    true,
  );
  // No image is necessary for registration, rendering, persistence or export.
  await page.getByRole('button', { name: '作品を登録', exact: true }).click();
  await page.getByRole('textbox', { name: '作品名', exact: true }).fill('画像なし作品');
  await page.getByRole('textbox', { name: '作者', exact: true }).fill('検証作家');
  await page.getByRole('textbox', { name: '制作年', exact: true }).fill('2026');
  await page.getByRole('textbox', { name: '属性', exact: true }).fill('@KCUA');
  await page.getByRole('button', { name: '梱包を追加', exact: true }).click();
  for (const [label, value] of [
    ['梱包1 幅', '1000'],
    ['梱包1 高さ', '500'],
    ['梱包1 奥行', '80'],
    ['梱包1 数量', '1'],
  ]) {
    const field = page.getByRole('spinbutton', { name: label, exact: true });
    await field.fill(value);
    await field.press('Tab');
  }
  for (const [label, value] of [
    ['幅', '1000'],
    ['高さ', '500'],
    ['数量（配置上限）', '2'],
  ]) {
    const field = page.getByRole('spinbutton', { name: label, exact: true });
    await field.fill(value);
    await field.press('Tab');
  }
  assert.equal(
    await page.getByRole('spinbutton', { name: '厚み', exact: true }).inputValue(),
    '40',
  );
  await page.getByRole('button', { name: 'ライブラリに登録', exact: true }).click();
  await placeOnPlan(page, '画像なし作品', 50, 15000);
  await placeOnPlan(page, '画像なし作品', 50, 17000);
  await waitSaved((p) => p?.layouts[0].placements.length === 6);
  saved = await stored();
  assert.equal(saved.artworks.at(-1).image, '');
  assert.equal(saved.artworks.at(-1).depth, 40);
  assert.equal(saved.artworks.at(-1).packages[0].width, 1000);
  assert.equal(saved.artworks.at(-1).packages[0].quantity, 1);
  await page.screenshot({ path: path.join(output, 'no-image-placement.png'), fullPage: true });
  await openList();
  const changed = { ...saved.artworks[4], notes: 'JSONからの更新' };
  await page.getByLabel('作品リストJSONファイル', { exact: true }).setInputFiles({
    name: 'update.json',
    mimeType: 'application/json',
    buffer: Buffer.from(catalogJSON([changed])),
  });
  await waitSaved((p) => p?.artworks[4].notes === 'JSONからの更新');
  assert.deepEqual((await stored()).layouts, saved.layouts);
  await page.getByLabel('作品リストJSONファイル', { exact: true }).setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(catalogJSON([{ ...changed, quantity: -1 }])),
  });
  await page.getByRole('alert').filter({ hasText: '取り込み失敗' }).waitFor();
  assert.equal((await stored()).artworks[4].notes, 'JSONからの更新');
  await close();
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await waitSaved((p) => p?.artworks[4].notes === saved.artworks[4].notes);
  // A deleted supplied item stays deleted after reload.
  await page.getByRole('button', { name: '小さいもの（20×30cm）を編集', exact: true }).click();
  await page.getByRole('button', { name: '作品を削除', exact: true }).click();
  await page.getByRole('button', { name: '全プランから作品を削除する', exact: true }).click();
  await waitSaved((p) => p?.artworks.length === 20);
  await page.reload({ waitUntil: 'networkidle' });
  await openList();
  assert.equal(await page.locator('.catalog-table tbody tr').count(), 20);
  assert.equal(
    await page.getByRole('cell', { name: '小さいもの（20×30cm）', exact: true }).count(),
    0,
  );
  assert.equal(
    await page.getByRole('cell', { name: '小さいもの（30×40cm）', exact: true }).count(),
    1,
  );
  await close();
  const projectJSON = JSON.parse(await saveDownload('書き出す', 'project.ma.json'));
  assert.equal(projectJSON.artworks.find((a) => a.title === '画像なし作品').depth, 40);
  // Crop the original upload, then crop the saved image without having the file.
  const fixture = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 80;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f00';
    ctx.fillRect(0, 0, 80, 80);
    ctx.fillStyle = '#0f0';
    ctx.fillRect(80, 0, 80, 40);
    ctx.fillStyle = '#00f';
    ctx.fillRect(80, 40, 80, 40);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const cropTitle = 'トリミング検証';
  const cropArt = (p) => p?.artworks.find((a) => a.title === cropTitle);
  await page.getByRole('button', { name: '作品を登録', exact: true }).click();
  await page.locator('.modal input[type=file]').setInputFiles({
    name: cropTitle + '.png',
    mimeType: 'image/png',
    buffer: Buffer.from(fixture, 'base64'),
  });
  await page.getByAltText('作品画像プレビュー', { exact: true }).waitFor();
  await selectCrop(0.5, 0, 1, 1);
  await page.getByRole('button', { name: 'ライブラリに登録', exact: true }).click();
  await waitSaved(cropArt);
  const firstCrop = cropArt(await stored()).image;
  const firstSample = await imageSample(firstCrop);
  assert.deepEqual(firstSample.size, [80, 80]);
  assert.ok(firstSample.rgb[1] > 220 && firstSample.rgb[0] < 20);

  const openCrop = async () => {
    await page.getByRole('button', { name: `${cropTitle}を編集`, exact: true }).click();
    await page.getByRole('button', { name: '画像をトリミング', exact: true }).click();
    await page.getByText('保存プレビュー', { exact: true }).waitFor();
  };
  await openCrop();
  await selectCrop(0, 0.5, 1, 1);
  await page.getByRole('button', { name: '画像の変更を取り消す', exact: true }).click();
  assert.equal(
    await page.getByAltText('作品画像プレビュー', { exact: true }).getAttribute('src'),
    firstCrop,
  );
  await close();
  await openCrop();
  await selectCrop(0, 0.5, 1, 1);
  await page.getByRole('button', { name: '変更を保存', exact: true }).click();
  await waitSaved((p) => cropArt(p)?.image !== firstCrop);
  const secondCrop = cropArt(await stored()).image;
  const secondSample = await imageSample(secondCrop);
  assert.deepEqual(secondSample.size, [80, 40]);
  assert.ok(secondSample.rgb[2] > 220 && secondSample.rgb[1] < 20);
  await openCrop();
  await selectCropPoints(page, [
    [0.2, 0.15],
    [0.85, 0.2],
    [0.8, 0.85],
    [0.15, 0.8],
  ]);
  await page.getByRole('spinbutton', { name: '幅', exact: true }).fill('600');
  await page.getByRole('spinbutton', { name: '高さ', exact: true }).fill('400');
  const margin = (edge) => page.getByRole('spinbutton', { name: `${edge}（mm）`, exact: true });
  const sync = page.getByRole('checkbox', { name: '上下左右を同期' });
  const marginColor = page.locator('.intake-color-hex');
  const openPalette = () => page.locator('.intake-color-picker summary').click();
  await margin('上').fill('30');
  await margin('右').fill('50');
  await sync.check();
  assert.deepEqual(
    await Promise.all(['上', '右', '下', '左'].map((edge) => margin(edge).inputValue())),
    ['30', '30', '30', '30'],
  );
  await margin('左').fill('25');
  assert.deepEqual(
    await Promise.all(['上', '右', '下', '左'].map((edge) => margin(edge).inputValue())),
    ['25', '25', '25', '25'],
  );
  await sync.uncheck();
  await margin('右').fill('600');
  assert.equal(
    await page.getByRole('button', { name: '変更を保存', exact: true }).isDisabled(),
    true,
  );
  await margin('右').fill('50');
  await openPalette();
  const palette = page.getByRole('group', { name: 'HSVカラーパレット' });
  await palette.getByRole('slider', { name: '色相' }).fill('30');
  const plane = palette.locator('.intake-color-plane');
  await plane.scrollIntoViewIfNeeded();
  const area = await plane.boundingBox();
  await page.mouse.move(area.x + area.width * 0.3, area.y + area.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width * 0.5, area.y + area.height * 0.2, { steps: 3 });
  await page.mouse.up();
  assert.equal(await palette.getByRole('slider', { name: '彩度' }).inputValue(), '50');
  assert.equal(await palette.getByRole('slider', { name: '明度' }).inputValue(), '80');
  const preview = await page.locator('.intake-crop-face').evaluate((face) => {
    const outer = face.getBoundingClientRect();
    const inner = face.querySelector('canvas').getBoundingClientRect();
    return {
      color: getComputedStyle(face).backgroundColor,
      edges: [
        ((inner.top - outer.top) / outer.height) * 400,
        ((outer.right - inner.right) / outer.width) * 600,
        ((outer.bottom - inner.bottom) / outer.height) * 400,
        ((inner.left - outer.left) / outer.width) * 600,
      ].map(Math.round),
    };
  });
  assert.deepEqual(preview, { color: 'rgb(204, 153, 102)', edges: [25, 50, 25, 25] });
  await page.getByRole('img', { name: '作品画像プレビュー', exact: true }).waitFor();
  await page.getByRole('button', { name: '変更を保存', exact: true }).click();
  await waitSaved((p) => cropArt(p)?.image !== secondCrop);
  const corrected = cropArt(await stored()).image;
  const correctedSample = await imageSample(corrected);
  assert.ok(correctedSample.size[0] >= 51 && correctedSample.size[0] <= 53);
  assert.ok(correctedSample.size[1] >= 25 && correctedSample.size[1] <= 28);
  assert.ok(correctedSample.rgb[2] > 220);
  assert.deepEqual(cropArt(await stored()).imageMargins, {
    top: 25,
    right: 50,
    bottom: 25,
    left: 25,
    color: '#cc9966',
    synced: false,
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: `${cropTitle}を編集`, exact: true }).click();
  assert.equal(
    await page.getByAltText('作品画像プレビュー', { exact: true }).getAttribute('src'),
    corrected,
  );
  await page.getByRole('button', { name: '画像をトリミング', exact: true }).click();
  assert.equal(await margin('右').inputValue(), '50');
  assert.equal(await marginColor.textContent(), '#cc9966');
  await openPalette();
  await palette.getByRole('slider', { name: '彩度' }).fill('0');
  await palette.getByRole('slider', { name: '明度' }).fill('100');
  await page.getByRole('button', { name: '変更を保存', exact: true }).click();
  await waitSaved((p) => cropArt(p)?.imageMargins.color === '#ffffff');
  assert.equal(cropArt(await stored()).image, corrected);
  await openList();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: path.join(output, 'list-mobile.png'), fullPage: true });
  assert.deepEqual(errors, []);
  const report = {
    status: 'passed',
    checks: [
      'legacy migration',
      '14 source rows interpreted as 16 entries',
      'Mitsuhashi mixed group unchanged',
      'numeric packing dimensions and quantities',
      'assembly dimensions and provisional sizes',
      'CSV download',
      'JSON download',
      'metadata edit',
      'unknown dimensions',
      'freestanding classification',
      'image-free registration and 3D placement',
      'multiple panels',
      'JSON merge',
      'invalid import protection',
      'undo',
      'deletion persists',
      'project export',
      'rectangle crop, four-point correction of a saved image, cancel and persist after reload',
      'physical margin preview, synchronized inputs, HSV palette and margin-only edits',
      'mobile overflow',
    ],
    browserErrors: errors,
  };
  await fs.writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
