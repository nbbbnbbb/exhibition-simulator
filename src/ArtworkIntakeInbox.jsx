import React, { useEffect, useRef, useState } from 'react';
import { intakeArtworkId, intakeRequest, invitationURL } from './artworkIntake.js';
import { GITHUB_AUTH_URL, signInToGitHub } from './githubSignIn.js';
import { connectGitHub, DEFAULT_CLOUD_CONFIG } from './cloudStorage.js';
import ArtworkIntakeFields, { intakeDetails } from './ArtworkIntakeFields.jsx';
import './artwork-intake.css';

export default function ArtworkIntakeInbox({
  project,
  session,
  onSession,
  onConnectIntake,
  onImport,
  onClose,
  Modal,
  Button,
}) {
  const [model, setModel] = useState(null);
  const [review, setReview] = useState(null);
  const [showImported, setShowImported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const inFlight = useRef(false);
  const newIntakeId = useRef(null);
  const reviewForm = useRef(null);
  const projectId = project.artworkIntakeId ?? null;
  const token = session?.expiresAt > Date.now() ? session.token : '';
  const intake = model?.intake;
  const imported = new Set(project.artworks.map((art) => art.id));
  const submissions = model?.submissions ?? [];
  const pending = submissions.filter(({ id }) => !imported.has(intakeArtworkId(id)));
  const visible = showImported ? submissions : pending;

  function showError(err) {
    setError(err.message);
    if (err.status === 401 || err.status === 403) onSession(null);
  }

  async function run(action) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  useEffect(() => {
    setModel(null);
    setReview(null);
    if (!token) return;
    let live = true;
    setError('');
    intakeRequest('list', { intakeId: projectId }, token).then(
      (result) => {
        if (live) setModel(result);
      },
      (err) => {
        if (live) showError(err);
      },
    );
    return () => {
      live = false;
    };
  }, [token, projectId]);

  useEffect(() => {
    if (review?.id) reviewForm.current?.focus();
  }, [review?.id]);

  const send = (action, data = {}) =>
    intakeRequest(action, { intakeId: projectId, ...data }, token);
  const url = intake ? invitationURL(intake.invitation) : '';

  return (
    <Modal
      title="作品投稿の受付"
      wide
      onClose={() => {
        if (!inFlight.current) onClose();
      }}
      subtitle="作家は招待URLからログインせずに投稿できます。受け取った作品を確認して、このプロジェクトに追加します。"
    >
      <div className="intake-inbox">
        {error && (
          <p className="intake-error" role="alert">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        {!GITHUB_AUTH_URL ? (
          <p>作品投稿の接続先が設定されていません。</p>
        ) : !token ? (
          <Button
            className="primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const identity = await signInToGitHub();
                const cloud = await connectGitHub(DEFAULT_CLOUD_CONFIG, identity.token);
                onSession({ ...cloud, ...identity });
              })
            }
          >
            主催者としてGitHubでログイン
          </Button>
        ) : model === null ? (
          <Button disabled={busy} onClick={() => run(async () => setModel(await send('list')))}>
            受付を読み込む
          </Button>
        ) : !intake ? (
          <Button
            className="primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                newIntakeId.current ??= crypto.randomUUID();
                const data = await send('create', {
                  intakeId: newIntakeId.current,
                  name: project.name,
                });
                onConnectIntake(data.intake.id);
              })
            }
          >
            この展覧会の受付を作成
          </Button>
        ) : (
          <>
            <section className="intake-inbox-invitation">
              <div>
                <h3>{intake.name}</h3>
                <p>{intake.active ? '受付中' : '受付停止中'}</p>
              </div>
              <label className="intake-field">
                作家に渡す招待URL
                <input readOnly value={url} onFocus={(e) => e.target.select()} />
              </label>
              <div className="intake-actions">
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await navigator.clipboard.writeText(url);
                      setMessage('招待URLをコピーしました');
                    })
                  }
                >
                  招待URLをコピー
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      setModel(await send('set-active', { active: !intake.active }));
                    })
                  }
                >
                  {intake.active ? '受付を停止' : '受付を再開'}
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        '招待URLを作り直すと古いURLは使えなくなります。作り直しますか？',
                      )
                    )
                      run(async () => setModel(await send('rotate')));
                  }}
                >
                  招待URLを作り直す
                </Button>
              </div>
            </section>
            <div className="intake-actions">
              <h3>未確認の投稿（{pending.length}件）</h3>
              <Button disabled={busy} onClick={() => run(async () => setModel(await send('list')))}>
                一覧を更新
              </Button>
              <label>
                <input
                  type="checkbox"
                  checked={showImported}
                  onChange={(e) => setShowImported(e.target.checked)}
                />{' '}
                追加済みも表示
              </label>
            </div>
            <p className="intake-field-note">
              作品の追加先は現在のプロジェクトです。公開GitHubに保存すると、追加した画像と作品情報も公開されます。
            </p>
            {visible.length === 0 && <p>表示する投稿はありません。</p>}
            <ul className="intake-submissions">
              {visible.map(({ id, details, submittedAt }) => (
                <li key={id}>
                  <div>
                    <strong>{details.title}</strong>
                    <br />
                    {details.artist}
                    <br />
                    <small>{new Date(submittedAt).toLocaleString('ja-JP')}</small>
                  </div>
                  {imported.has(intakeArtworkId(id)) ? (
                    <span>追加済み</span>
                  ) : (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const { image } = await send('image', { id });
                          setReview({ id, image, details });
                        })
                      }
                    >
                      作品を確認
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {review && (
              <form
                ref={reviewForm}
                className="intake-review"
                aria-label="追加する作品を確認"
                tabIndex={-1}
                onSubmit={(event) => {
                  event.preventDefault();
                  run(async () => {
                    onImport({
                      ...intakeDetails(review.details),
                      image: review.image,
                      id: intakeArtworkId(review.id),
                    });
                    setReview(null);
                    setMessage('作品リストに追加しました');
                  });
                }}
              >
                <h3>追加する作品を確認</h3>
                <img src={review.image} alt="投稿された作品画像" />
                <ArtworkIntakeFields
                  draft={review.details}
                  onChange={(details) => setReview({ ...review, details })}
                />
                <div className="intake-actions">
                  <Button type="submit" className="primary" disabled={busy}>
                    作品リストに追加
                  </Button>
                  <Button type="button" disabled={busy} onClick={() => setReview(null)}>
                    確認を閉じる
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
