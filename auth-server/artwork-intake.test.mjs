import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { build, preview } from 'vite';
import { artworkIntakeHandler } from './artwork-intake.mjs';
import { selectCropPoints } from '../scripts/placement-test-helpers.mjs';

const origin = 'http://127.0.0.1:5173';
const token = 'ghu_artwork_test';
const db = new PGlite();
const schema = await readFile(new URL('./artwork-intake.sql', import.meta.url), 'utf8');
await db.exec(schema);
await db.exec(schema);
const handler = artworkIntakeHandler({
  env: {
    ALLOW_LOCAL_AUTH: '1',
    MA_INTAKE_ORGANIZER_IDS: '42',
    GITHUB_APP_CLIENT_ID: 'test-app',
    GITHUB_APP_CLIENT_SECRET: 'test-secret',
  },
  query: async (sql, params) => (await db.query(sql, params)).rows,
  fetcher: async (url, init) => {
    assert.equal(url, 'https://api.github.com/applications/test-app/token');
    assert.equal(
      init.headers.Authorization,
      'Basic ' + Buffer.from('test-app:test-secret').toString('base64'),
    );
    const { access_token: accessToken } = JSON.parse(init.body);
    if (accessToken === token) return Response.json({ user: { id: 42 } });
    if (accessToken === 'ghu_non_organizer') return Response.json({ user: { id: 43 } });
    return new Response(null, { status: 404 });
  },
});
const service = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/authorize') {
    const data = {
      state: url.searchParams.get('state'),
      type: 'ma:github-sign-in',
      token,
      login: 'organizer',
      expiresAt: Date.now() + 60000,
    };
    res.setHeader('Content-Type', 'text/html');
    return res.end(
      `<script>window.opener.postMessage(${JSON.stringify(data)}, ${JSON.stringify(origin)})</script>`,
    );
  }
  if (url.pathname !== '/api/artwork-intake') {
    res.statusCode = 404;
    return res.end();
  }
  if (req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    req.body = JSON.parse(Buffer.concat(chunks).toString());
  }
  await handler(req, res);
});
let site, browser;
try {
  await new Promise((resolve) => service.listen(0, '127.0.0.1', resolve));
  const auth = `http://127.0.0.1:${service.address().port}`;
  const api = (action, data, credential) =>
    fetch(auth + '/api/artwork-intake', {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        ...(credential ? { Authorization: `Bearer ${credential}` } : {}),
      },
      body: JSON.stringify({ ...data, action }),
    });
  const root = fileURLToPath(new URL('../', import.meta.url));
  process.env.VITE_GITHUB_AUTH_URL = auth;
  process.env.VITE_BASE_PATH = '/exhibition-simulator/';
  const options = { root, build: { outDir: 'test-results/intake/dist' }, logLevel: 'error' };
  await build(options);
  site = await preview({
    ...options,
    preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  });
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    headless: true,
    args: ['--enable-webgl', '--use-angle=swiftshader'],
  });
  const base = origin + '/exhibition-simulator/';
  const organizer = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await organizer.route('https://api.github.com/repos/nbbbnbbb/exhibition-simulator**', (route) => {
    const result = route.request().url().includes('/branches/')
      ? { commit: { sha: 'test' } }
      : { private: false, permissions: { push: true } };
    return route.fulfill({ json: result });
  });
  const admin = await organizer.newPage();
  const openInbox = async () => {
    await admin.getByRole('button', { name: '作品リスト・保存', exact: true }).click();
    await admin.getByRole('button', { name: '作品投稿の受付', exact: true }).click();
    await admin.getByRole('button', { name: '主催者としてGitHubでログイン' }).click();
  };
  await admin.goto(base);
  await openInbox();
  await admin.getByRole('button', { name: 'この展覧会の受付を作成' }).click();
  const inviteField = admin.getByLabel('作家に渡す招待URL');
  await inviteField.waitFor();
  const inviteURL = await inviteField.inputValue();
  assert.ok(inviteURL.startsWith(base + '#artwork-intake='));
  const invite = inviteURL.split('=').at(-1);
  const [{ id: intakeId }] = (await db.query('SELECT id FROM ma_intakes')).rows;
  assert.equal((await api('list', { intakeId })).status, 401);
  assert.equal((await api('list', { intakeId }, 'ghu_non_organizer')).status, 403);
  assert.equal((await api('list', { intakeId }, 'ghu_invalid')).status, 401);
  assert.deepEqual(Object.keys(await (await api('invitation', { invite })).json()), ['name']);

  const artist = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const guest = await artist.newPage();
  await guest.goto(inviteURL);
  await guest.getByLabel('作品名').fill('青い作品');
  await guest.getByLabel('作家名').fill('テスト作家');
  await guest.getByLabel('幅（mm）').fill('620');
  await guest.getByLabel('高さ（mm）').fill('620');
  const input = guest.getByLabel('作品画像');
  const image = await sharp({
    create: { width: 160, height: 80, channels: 3, background: 'red' },
  })
    .composite([
      {
        input: { create: { width: 80, height: 80, channels: 3, background: 'blue' } },
        left: 80,
        top: 0,
      },
    ])
    .png()
    .toBuffer();
  await input.setInputFiles({ name: 'two-colors.png', mimeType: 'image/png', buffer: image });
  await guest.getByAltText('送信するトリミング後の画像').waitFor();
  await selectCropPoints(
    guest,
    [
      [0.6, 0.1],
      [0.95, 0.15],
      [0.9, 0.9],
      [0.55, 0.95],
    ],
    true,
  );
  await guest.getByRole('img', { name: '送信するトリミング後の画像' }).waitFor();
  const posted = guest.waitForRequest(
    (req) =>
      req.method() === 'POST' &&
      req.url().endsWith('/api/artwork-intake') &&
      req.postDataJSON()?.action === 'submit',
  );
  await guest.getByRole('button', { name: '作品を送信', exact: true }).click();
  const sent = await posted;
  assert.equal(sent.headers().authorization, undefined);
  const body = sent.postDataJSON();
  await guest.getByText('作品を送信しました').waitFor();
  assert.equal((await api('submit', body)).status, 200);
  assert.equal(
    (await api('submit', { ...body, details: { ...body.details, title: '変更後' } })).status,
    409,
  );
  assert.equal(
    (await api('submit', { ...body, id: randomUUID(), image: 'data:image/jpeg;base64,/9g=' }))
      .status,
    400,
  );
  assert.equal((await api('image', { intakeId, id: body.id })).status, 401);
  assert.equal((await api('image', { intakeId, id: body.id }, 'ghu_non_organizer')).status, 403);
  const rows = await (await api('list', { intakeId }, token)).json();
  assert.equal(rows.submissions.length, 1);
  assert.equal(rows.submissions[0].image, undefined);
  const savedImage = await (await api('image', { intakeId, id: body.id }, token)).json();
  const pixels = await sharp(Buffer.from(savedImage.image.split(',')[1], 'base64'))
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.ok(pixels.info.width >= 55 && pixels.info.width <= 57);
  assert.ok(pixels.info.height >= 63 && pixels.info.height <= 66);
  const middle =
    (Math.floor(pixels.info.height / 2) * pixels.info.width + Math.floor(pixels.info.width / 2)) *
    3;
  assert.ok(pixels.data[middle + 2] > 220 && pixels.data[middle] < 20);

  await admin.getByRole('button', { name: '一覧を更新' }).click();
  await admin.getByRole('heading', { name: '未確認の投稿（1件）' }).waitFor();
  await admin.getByRole('button', { name: '作品を確認', exact: true }).click();
  await admin.getByAltText('投稿された作品画像').waitFor();
  await admin.getByLabel('幅（mm）').fill('600');
  await admin.getByRole('button', { name: '作品リストに追加', exact: true }).click();
  await admin.getByRole('heading', { name: '未確認の投稿（0件）' }).waitFor();
  await admin.getByRole('checkbox', { name: '追加済みも表示' }).check();
  await admin.getByText('追加済み', { exact: true }).waitFor();
  await admin.getByRole('button', { name: '受付を停止' }).click();
  await admin.getByText('受付停止中', { exact: true }).waitFor();
  await guest.reload();
  await guest.getByRole('alert').getByText('この招待URLの受付は終了しています').waitFor();
  assert.equal((await api('submit', { ...body, id: randomUUID() })).status, 404);
  admin.once('dialog', (dialog) => dialog.accept());
  await admin.getByRole('button', { name: '招待URLを作り直す' }).click();
  await admin.getByRole('button', { name: '受付を再開' }).click();
  assert.notEqual(await inviteField.inputValue(), inviteURL);
  assert.equal((await api('invitation', { invite })).status, 404);

  await admin.getByRole('button', { name: '閉じる', exact: true }).click();
  await admin.getByRole('cell', { name: '青い作品', exact: true }).waitFor();
  const row = admin
    .getByRole('row')
    .filter({ has: admin.getByRole('cell', { name: '青い作品', exact: true }) });
  await row.getByRole('cell', { name: '600', exact: true }).waitFor();
  await admin.waitForFunction(async (id) => {
    return await new Promise((resolve) => {
      const db = indexedDB.open('ma-exhibition-v1', 1);
      db.onsuccess = () => {
        const request = db.result.transaction('projects').objectStore('projects').get('current');
        request.onsuccess = () => {
          db.result.close();
          resolve(request.result?.artworks.some((art) => art.id === id));
        };
      };
    });
  }, 'intake-' + body.id);
  await admin.reload();
  await openInbox();
  await admin.getByRole('heading', { name: '未確認の投稿（0件）' }).waitFor();
  console.log(
    'Artwork intake: mobile four-point correction, private review, safe retry, stop/rotate, and persisted import passed.',
  );
} finally {
  await browser?.close();
  site?.httpServer.close();
  service.close();
  await db.close();
}
