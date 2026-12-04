import { useEffect, useRef, useState } from 'react';
import ArtworkCrop, { FULL_IMAGE } from './ArtworkCrop.jsx';
import { cropReady } from './imagePerspective.js';
import { imageMarginsProblem } from './imageMargins.js';
import { placementImage } from './artworkPlacement.js';
import { format } from './domain.js';
import { cropSavedImage, readImage } from './storage.js';

export default function PlacementImages({ items, onSave, onClose, Modal, Button }) {
  const [images, setImages] = useState({});
  const [pending, setPending] = useState(0);
  const [errors, setErrors] = useState({});
  const [editing, setEditing] = useState(null);
  const [crop, setCrop] = useState(FULL_IMAGE);
  const [margins, setMargins] = useState(undefined);
  const [ready, setReady] = useState(false);
  const [cropError, setCropError] = useState('');
  const files = useRef(new Map());
  const setImage = (id, imageSettings) =>
    setImages((current) => ({ ...current, [id]: imageSettings }));
  const objectURL = editing?.file ? editing.src : null;
  const marginProblem = editing ? imageMarginsProblem(margins, editing.art) : '';
  useEffect(() => {
    if (objectURL) return () => URL.revokeObjectURL(objectURL);
  }, [objectURL]);

  async function assign(id, file, imageMargins) {
    if (!file) return;
    setPending((count) => count + 1);
    setErrors((current) => ({ ...current, [id]: '' }));
    try {
      const image = await readImage(file);
      files.current.set(id, file);
      setImage(id, { image, imageMargins });
    } catch (error) {
      setErrors((current) => ({ ...current, [id]: error.message }));
    } finally {
      setPending((count) => count - 1);
    }
  }

  function editImage(id, image, label, art, custom) {
    const file = files.current.get(id);
    setCrop(FULL_IMAGE);
    setMargins(custom.imageMargins ?? art.imageMargins);
    setReady(false);
    setCropError('');
    setEditing({ id, label, art, custom, file, src: file ? URL.createObjectURL(file) : image });
  }

  async function applyCrop() {
    if (pending || !ready || !cropReady(crop) || marginProblem) return;
    setPending((count) => count + 1);
    setCropError('');
    try {
      const wholeImage = Object.keys(FULL_IMAGE).every((edge) => crop[edge] === FULL_IMAGE[edge]);
      const image = wholeImage
        ? editing.custom.image
        : editing.file
          ? await readImage(editing.file, { crop })
          : await cropSavedImage(editing.src, crop);
      if (!wholeImage) files.current.delete(editing.id);
      setImage(editing.id, {
        image,
        imageMargins: margins === editing.art.imageMargins ? editing.custom.imageMargins : margins,
      });
      setEditing(null);
    } catch {
      setCropError('作品画像を処理できませんでした。範囲を調整してください');
    } finally {
      setPending((count) => count - 1);
    }
  }

  return (
    <Modal
      title="作品ごとの画像を割り当て"
      subtitle="配置ごとに画像を選べます。同じ作品を複数配置している場合も個別に設定できます。"
      onClose={onClose}
      wide
    >
      {editing ? (
        <>
          <p>{editing.label}</p>
          <fieldset className="artwork-form" disabled={pending > 0}>
            <ArtworkCrop
              key={editing.src}
              src={editing.src}
              crop={crop}
              onChange={setCrop}
              dimensions={editing.art}
              margins={margins}
              onMarginsChange={setMargins}
              onImageLoad={() => setReady(true)}
              onImageError={() => setCropError('作品画像を開けませんでした')}
              previewLabel="割り当てプレビュー"
              previewAlt="割り当てる作品画像"
            />
          </fieldset>
          {cropError && (
            <p className="form-error" role="alert">
              {cropError}
            </p>
          )}
          <div className="modal-footer">
            <Button disabled={pending > 0} onClick={() => setEditing(null)}>
              トリミングを取り消す
            </Button>
            <Button
              className="primary"
              disabled={pending > 0 || !ready || !cropReady(crop) || Boolean(marginProblem)}
              onClick={applyCrop}
            >
              この画像を適用
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="placement-image-list">
            {items.map(({ placement, art, wall }, index) => {
              const id = placement.id;
              const custom = images[id] ?? placement;
              const image = placementImage(custom, art);
              const label = `${index + 1}点目 ${art.title}`;
              return (
                <div className="placement-image-row" key={id}>
                  {image ? (
                    <img src={image} alt="" />
                  ) : (
                    <div className="no-art-image">画像なし</div>
                  )}
                  <div>
                    <strong>{label}</strong>
                    <p>
                      {wall.name} · 中心 {format(placement.s)} mm · 下端 {format(placement.bottom)}{' '}
                      mm
                    </p>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      aria-label={`${label}の画像`}
                      disabled={pending > 0}
                      onChange={(event) => {
                        assign(id, event.target.files[0], custom.imageMargins);
                        event.target.value = '';
                      }}
                    />
                    {image && (
                      <button
                        type="button"
                        disabled={pending > 0}
                        aria-label={`${label}の画像をトリミング`}
                        onClick={() => editImage(id, image, label, art, custom)}
                      >
                        画像をトリミング
                      </button>
                    )}
                    {(custom.image || custom.imageMargins) && (
                      <button
                        type="button"
                        disabled={pending > 0}
                        onClick={() => {
                          files.current.delete(id);
                          setImage(id, {});
                        }}
                      >
                        ライブラリの画像に戻す
                      </button>
                    )}
                    {Object.hasOwn(errors, id) && errors[id] && <p role="alert">{errors[id]}</p>}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="modal-footer">
            <Button onClick={onClose}>キャンセル</Button>
            <Button
              className="primary"
              disabled={pending > 0 || !Object.keys(images).length}
              onClick={() => onSave(images)}
            >
              {pending ? '画像を処理中…' : '画像の割り当てを保存'}
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
