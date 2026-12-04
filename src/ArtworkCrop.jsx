import React, { useRef, useState } from 'react';

export const FULL_IMAGE = { left: 0, top: 0, right: 100, bottom: 100 };
const percent = (n) => Math.max(0, Math.min(100, Math.round(n)));

function point(event) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return {
    x: percent(((event.clientX - bounds.left) / bounds.width) * 100),
    y: percent(((event.clientY - bounds.top) / bounds.height) * 100),
  };
}

export default function ArtworkCrop({
  src,
  crop,
  onChange,
  onImageLoad,
  onImageError,
  previewLabel = '送信プレビュー',
  previewAlt = '送信するトリミング後の画像',
}) {
  const [aspect, setAspect] = useState(null);
  const [drag, setDrag] = useState(null);
  const start = useRef(null);
  const box = drag || crop;
  const width = box.right - box.left,
    height = box.bottom - box.top;
  const move = (event) => {
    if (start.current?.id !== event.pointerId) return;
    const from = start.current,
      to = point(event);
    const next = {
      left: Math.min(from.x, to.x),
      top: Math.min(from.y, to.y),
      right: Math.max(from.x, to.x),
      bottom: Math.max(from.y, to.y),
    };
    const valid = next.right > next.left && next.bottom > next.top;
    if (event.type === 'pointerup') {
      if (valid) onChange(next);
      start.current = null;
      setDrag(null);
    } else setDrag(valid ? next : null);
  };
  return (
    <section className="intake-crop" aria-label="トリミング">
      <div className="intake-crop-heading">
        <h2>画像をトリミング</h2>
        <button className="intake-secondary" type="button" onClick={() => onChange(FULL_IMAGE)}>
          元の範囲に戻す
        </button>
      </div>
      <p>画像をドラッグするか、下のスライダーで残す範囲を選べます。</p>
      <div className="intake-crop-images">
        <div
          className="intake-crop-frame"
          onPointerDown={(event) => {
            if (!aspect || !event.isPrimary || event.button !== 0) return;
            start.current = { ...point(event), id: event.pointerId };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={move}
          onPointerUp={move}
          onLostPointerCapture={() => {
            start.current = null;
            setDrag(null);
          }}
        >
          <img
            src={src}
            alt="トリミング前の作品画像"
            draggable={false}
            onLoad={(event) => {
              setAspect(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight);
              onImageLoad?.();
            }}
            onError={onImageError}
          />
          {aspect && (
            <div
              className="intake-crop-selection"
              style={{
                left: `${box.left}%`,
                top: `${box.top}%`,
                width: `${width}%`,
                height: `${height}%`,
              }}
            />
          )}
        </div>
        {aspect && (
          <figure className="intake-crop-result">
            <figcaption>{previewLabel}</figcaption>
            <div
              style={{
                aspectRatio: (aspect * width) / height,
                maxWidth: `${Math.min(100, (150 * aspect * width) / height)}%`,
              }}
            >
              <img
                src={src}
                alt={previewAlt}
                style={{
                  width: `${10000 / width}%`,
                  left: `${(-100 * box.left) / width}%`,
                  top: `${(-100 * box.top) / height}%`,
                }}
              />
            </div>
          </figure>
        )}
      </div>
      {aspect && (
        <details className="intake-crop-adjust">
          <summary>トリミング範囲を微調整</summary>
          <div className="intake-fields">
            {[
              ['left', '左端', 0, crop.right - 1],
              ['top', '上端', 0, crop.bottom - 1],
              ['right', '右端', crop.left + 1, 100],
              ['bottom', '下端', crop.top + 1, 100],
            ].map(([key, name, min, max]) => (
              <label className="intake-field" key={key}>
                {name}（{crop[key]}%）
                <input
                  aria-label={name}
                  type="range"
                  min={0}
                  max={100}
                  value={crop[key]}
                  onChange={(e) =>
                    onChange({
                      ...crop,
                      [key]: Math.max(min, Math.min(max, Number(e.target.value))),
                    })
                  }
                />
              </label>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
