import { randomBytes } from 'node:crypto';
import sharp from 'sharp';

const APP_ORIGIN = 'https://nbbbnbbb.github.io';
const MAX_JPEG = 2 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const invitation = /^[A-Za-z0-9_-]{43}$/;
const adminActions = new Set(['list', 'create', 'set-active', 'rotate', 'image']);
const newInvitation = () => randomBytes(32).toString('base64url');

class IntakeError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function cleanText(value, max, required = true) {
  const result = typeof value === 'string' ? value.trim() : '';
  if ((required && !result) || result.length > max || result.includes('\u0000'))
    throw new IntakeError(400, '入力内容と文字数を確認してください');
  return result;
}

function cleanNumber(value, max, nullable = false) {
  if (nullable && value === null) return value;
  if (!Number.isInteger(value) || value < 1 || value > max)
    throw new IntakeError(400, '寸法または点数を確認してください');
  return value;
}

function cleanDetails(details) {
  if (!details || !['wall', 'table', 'freestanding', 'undecided'].includes(details.displayMethod))
    throw new IntakeError(400, '展示方法を確認してください');
  return {
    title: cleanText(details.title, 300),
    artist: cleanText(details.artist, 300),
    width: cleanNumber(details.width, 30000, true),
    height: cleanNumber(details.height, 30000, true),
    depth: cleanNumber(details.depth, 30000),
    quantity: cleanNumber(details.quantity, 10000),
    displayMethod: details.displayMethod,
    notes: cleanText(details.notes, 3000, false),
  };
}

async function cleanImage(image) {
  const prefix = 'data:image/jpeg;base64,';
  if (
    typeof image !== 'string' ||
    !image.startsWith(prefix) ||
    image.length > prefix.length + Math.ceil(MAX_JPEG / 3) * 4
  )
    throw new IntakeError(400, '送信できるJPEG画像は2 MBまでです');
  const bytes = Buffer.from(image.slice(prefix.length), 'base64');
  if (bytes.length > MAX_JPEG || bytes[0] !== 0xff || bytes[1] !== 0xd8)
    throw new IntakeError(400, '作品画像を読み込めません');
  try {
    const jpeg = await sharp(bytes, { limitInputPixels: 2048 ** 2 })
      .autoOrient()
      .jpeg({ quality: 86 })
      .toBuffer();
    if (jpeg.length > MAX_JPEG) throw new Error('JPEG exceeds storage limit');
    return prefix + jpeg.toString('base64');
  } catch {
    throw new IntakeError(400, '作品画像を読み込めません。別の画像を選んでください');
  }
}

async function requireOrganizer(request, env, fetcher) {
  const authorization = request.headers.authorization || '';
  if (!/^Bearer ghu_[A-Za-z0-9_]{1,200}$/.test(authorization))
    throw new IntakeError(401, '主催者のGitHubログインが必要です');
  const ids = (env.MA_INTAKE_ORGANIZER_IDS || '').split(',').map((id) => id.trim());
  const client = env.GITHUB_APP_CLIENT_ID,
    secret = env.GITHUB_APP_CLIENT_SECRET;
  if (!client || !secret) throw new IntakeError(503, 'GitHubログインの設定が必要です');
  const upstream = await fetcher(
    `https://api.github.com/applications/${encodeURIComponent(client)}/token`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${client}:${secret}`).toString('base64')}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ access_token: authorization.slice('Bearer '.length) }),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (upstream.status === 404) throw new IntakeError(401, 'GitHubに再度ログインしてください');
  if (!upstream.ok)
    throw new IntakeError(503, 'GitHubに接続できません。少し待って再試行してください');
  const { user } = await upstream.json();
  if (!Number.isSafeInteger(user?.id) || !ids.includes(String(user.id)))
    throw new IntakeError(403, 'このGitHubアカウントには作品投稿の管理権限がありません');
}

export function artworkIntakeHandler({ query, env = process.env, fetcher = fetch }) {
  return async (request, response) => {
    const send = (status, data) => {
      response.statusCode = status;
      response.end(data === undefined ? undefined : JSON.stringify(data));
    };
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Vary', 'Origin');
    const origin = request.headers.origin;
    if (
      origin !== APP_ORIGIN &&
      !(
        env.ALLOW_LOCAL_AUTH === '1' &&
        ['http://127.0.0.1:5173', 'http://localhost:5173'].includes(origin)
      )
    )
      return send(403, { error: '展覧会プランナーから開いてください' });
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (request.method === 'OPTIONS') return send(204);
    if (request.method !== 'POST') return send(405, { error: 'この操作は利用できません' });

    try {
      if (!query || !env.MA_INTAKE_ORGANIZER_IDS?.trim())
        throw new IntakeError(503, '作品投稿の保存先と主催者を設定してください');
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || ''))
        throw new IntakeError(415, 'JSONで送信してください');
      const body = request.body;
      if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new IntakeError(400, '送信内容を確認してください');
      if (adminActions.has(body.action)) {
        await requireOrganizer(request, env, fetcher);
        return send(200, await administer(body, query));
      }
      if (!['invitation', 'submit'].includes(body.action) || !invitation.test(body.invite || ''))
        throw new IntakeError(400, '招待URLを確認してください');
      const [open] = await query(
        'SELECT name, active, received FROM ma_intakes WHERE invitation = $1',
        [body.invite],
      );
      if (body.action === 'invitation') {
        if (!open?.active) throw new IntakeError(404, 'この招待URLの受付は終了しています');
        if (open.received >= 200) throw new IntakeError(409, 'この受付は投稿上限に達しました');
        return send(200, { name: open.name });
      }
      if (!open) throw new IntakeError(404, 'この招待URLの受付は終了しています');
      if (!uuid.test(body.id || '')) throw new IntakeError(400, '送信番号が不正です');
      const details = cleanDetails(body.details);
      const image = await cleanImage(body.image);
      const [{ result }] = await query(
        'SELECT ma_submit_artwork($1, $2, $3::jsonb, $4) AS result',
        [body.invite, body.id, JSON.stringify(details), image],
      );
      if (result === 'closed') throw new IntakeError(404, 'この招待URLの受付は終了しています');
      if (result === 'full') throw new IntakeError(409, 'この受付は投稿上限に達しました');
      if (result === 'different')
        throw new IntakeError(409, '変更前の内容は受信済みです。修正は主催者にお伝えください');
      if (result !== 'received') throw new Error('Unexpected database response');
      return send(200, { received: true });
    } catch (error) {
      return send(error instanceof IntakeError ? error.status : 503, {
        error:
          error instanceof IntakeError
            ? error.message
            : '作品投稿につながりません。少し待って再試行してください',
      });
    }
  };
}

async function administer(body, query) {
  if (body.action === 'list' && body.intakeId === null) return { intake: null, submissions: [] };
  const id = body.intakeId;
  if (!uuid.test(id || '')) throw new IntakeError(400, '受付番号が不正です');
  if (body.action === 'create') {
    const name = cleanText(body.name, 200);
    await query(
      'INSERT INTO ma_intakes (id, name, invitation) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING',
      [id, name, newInvitation()],
    );
  }
  if (body.action === 'set-active') {
    if (typeof body.active !== 'boolean') throw new IntakeError(400, '受付状態が不正です');
    await query('UPDATE ma_intakes SET active = $2 WHERE id = $1', [id, body.active]);
  }
  if (body.action === 'rotate')
    await query('UPDATE ma_intakes SET invitation = $2 WHERE id = $1', [id, newInvitation()]);
  if (body.action === 'image') {
    if (!uuid.test(body.id || '')) throw new IntakeError(400, '投稿番号が不正です');
    const [row] = await query(
      'SELECT image FROM ma_intake_submissions WHERE intake_id = $1 AND id = $2',
      [id, body.id],
    );
    if (!row) throw new IntakeError(404, '投稿が見つかりません');
    return row;
  }
  const [intake] = await query(
    'SELECT id, name, invitation, active FROM ma_intakes WHERE id = $1',
    [id],
  );
  if (!intake) throw new IntakeError(404, 'このプロジェクトの投稿受付が見つかりません');
  const submissions = await query(
    'SELECT id, details, submitted_at AS "submittedAt" FROM ma_intake_submissions WHERE intake_id = $1 ORDER BY submitted_at DESC, id',
    [id],
  );
  return { intake, submissions };
}
