import { useState } from 'react';
import { placementImage } from './artworkPlacement.js';
import { format } from './domain.js';
import { readImage } from './storage.js';

export default function PlacementImages({ items, onSave, onClose, Modal, Button }) {
  const [images, setImages] = useState({});
  const [pending, setPending] = useState(0);
  const [errors, setErrors] = useState({});
  const setImage = (id, image) => setImages((current) => ({ ...current, [id]: image }));
  async function assign(id, file) {
    if (!file) return;
    setPending((count) => count + 1);
    setErrors((current) => ({ ...current, [id]: '' }));
    try {
      setImage(id, await readImage(file));
    } catch (error) {
      setErrors((current) => ({ ...current, [id]: error.message }));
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
      <div className="placement-image-list">
        {items.map(({ placement, art, wall }, index) => {
          const id = placement.id;
          const customImage = Object.hasOwn(images, id) ? images[id] : placement.image;
          const image = placementImage({ image: customImage }, art);
          const label = `${index + 1}点目 ${art.title}`;
          return (
            <div className="placement-image-row" key={id}>
              {image ? <img src={image} alt="" /> : <div className="no-art-image">画像なし</div>}
              <div>
                <strong>{label}</strong>
                <p>
                  {wall.name} · 中心 {format(placement.s)} mm · 下端 {format(placement.bottom)} mm
                </p>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label={`${label}の画像`}
                  disabled={pending > 0}
                  onChange={(event) => {
                    assign(id, event.target.files[0]);
                    event.target.value = '';
                  }}
                />
                {customImage && (
                  <button
                    type="button"
                    disabled={pending > 0}
                    onClick={() => setImage(id, undefined)}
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
    </Modal>
  );
}
