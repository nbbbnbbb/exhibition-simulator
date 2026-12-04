import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ArtworkCrop, { FULL_IMAGE } from './ArtworkCrop.jsx';
import { cropReady } from './imagePerspective.js';
import ArtworkIntakeFields, {
  initialIntakeDetails,
  intakeDetails,
} from './ArtworkIntakeFields.jsx';
import { intakeRequest, INTAKE_JPEG_BYTES } from './artworkIntake.js';
import { readImage } from './storage.js';
import './artwork-intake.css';

function ArtworkSubmissionPage({ invite }) {
  const [exhibition, setExhibition] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState(initialIntakeDetails);
  const [image, setImage] = useState(null);
  const [crop, setCrop] = useState(FULL_IMAGE);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const requestId = useRef(null);
  const sending = useRef(false);

  useEffect(() => {
    let live = true;
    intakeRequest('invitation', { invite }).then(
      ({ name }) => {
        if (live) setExhibition(name);
      },
      (err) => {
        if (live) setLoadError(err.message);
      },
    );
    return () => {
      live = false;
    };
  }, [invite, attempt]);

  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image.src);
    },
    [image],
  );

  function chooseImage(file) {
    setImage(null);
    setCrop(FULL_IMAGE);
    setError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('JPEG・PNG・WebPの画像を選んでください');
    } else if (file.size > 30 * 1024 * 1024) {
      setError('元の画像は30 MB以内にしてください');
    } else setImage({ file, src: URL.createObjectURL(file) });
  }

  async function submit(event) {
    event.preventDefault();
    if (sending.current || !cropReady(crop)) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      if (!image) throw new Error('作品画像を選んでください');
      const details = intakeDetails(draft);
      const jpeg = await readImage(image.file, { crop, maxJPEGBytes: INTAKE_JPEG_BYTES });
      requestId.current ??= crypto.randomUUID();
      await intakeRequest('submit', { invite, id: requestId.current, details, image: jpeg });
      setImage(null);
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="intake-page">
      <header className="intake-page-header">
        <p>間 MA · 展覧会プランナー</p>
        <h1>作品を投稿</h1>
        {exhibition && <p className="intake-exhibition">{exhibition}</p>}
      </header>
      {loadError ? (
        <div className="intake-card">
          <p role="alert" className="intake-error">
            {loadError}
          </p>
          <button
            type="button"
            className="intake-secondary"
            onClick={() => {
              setLoadError('');
              setAttempt(attempt + 1);
            }}
          >
            招待URLを再確認
          </button>
        </div>
      ) : !exhibition ? (
        <p role="status">受付を確認しています…</p>
      ) : sent ? (
        <div className="intake-card">
          <h2 role="status">作品を送信しました</h2>
          <p>主催者が内容を確認します。</p>
          <button
            type="button"
            className="intake-secondary"
            onClick={() => {
              requestId.current = null;
              setDraft({ ...initialIntakeDetails, artist: draft.artist });
              setCrop(FULL_IMAGE);
              setSent(false);
            }}
          >
            別の作品を投稿する
          </button>
        </div>
      ) : (
        <form className="intake-card intake-form" onSubmit={submit}>
          <fieldset disabled={busy}>
            <ArtworkIntakeFields draft={draft} onChange={setDraft} />
            <label className="intake-field intake-file">
              作品画像
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => chooseImage(e.target.files[0])}
              />
              <small>1作品につき1枚。JPEG・PNG・WebP、元の画像は30 MBまで。</small>
            </label>
            {image && (
              <ArtworkCrop
                key={image.src}
                src={image.src}
                crop={crop}
                onChange={setCrop}
                onImageError={() => {
                  setImage(null);
                  setError('画像を開けませんでした。別の画像を選んでください');
                }}
              />
            )}
            <p className="intake-field-note">
              画像は主催者に送られます。展覧会の計画に使用できる画像を選んでください。
            </p>
            {error && (
              <p role="alert" className="intake-error">
                {error}
              </p>
            )}
            <button className="intake-primary" type="submit" disabled={!cropReady(crop)}>
              {busy ? '送信しています…' : '作品を送信'}
            </button>
          </fieldset>
        </form>
      )}
    </main>
  );
}

export function openSubmissionPage(invite) {
  document.title = '間 MA — 作品を投稿';
  createRoot(document.getElementById('root')).render(<ArtworkSubmissionPage invite={invite} />);
}
