import { authServiceURL, GITHUB_AUTH_URL } from './githubSignIn.js';

const invitationPrefix = '#artwork-intake=';
export const INTAKE_JPEG_BYTES = 2 * 1024 * 1024;

export function readInvitation(hash) {
  return hash.startsWith(invitationPrefix) ? hash.slice(invitationPrefix.length) : null;
}

export function invitationURL(invite, href = window.location.href) {
  const url = new URL(href);
  url.search = '';
  url.hash = invitationPrefix + invite;
  return url.href;
}

export const intakeArtworkId = (id) => `intake-${id}`;

export async function intakeRequest(action, data, token) {
  if (!GITHUB_AUTH_URL) throw new Error('作品投稿の接続先が設定されていません');
  const url = new URL('/api/artwork-intake', authServiceURL(GITHUB_AUTH_URL));
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ ...data, action }),
      cache: 'no-store',
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw new Error('作品投稿につながりません。通信状態を確認して再試行してください');
  }
  const result = await response.json().catch(() => null);
  if (response.ok && result) return result;
  const error = new Error(
    result?.error ||
      (response.status === 413 ? '画像が大きすぎます' : '作品投稿の接続先を確認してください'),
  );
  error.status = response.status;
  throw error;
}
