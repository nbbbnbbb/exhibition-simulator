import React, { useEffect, useRef, useState } from 'react';
import { FULL_QUAD, perspectiveCanvas, validQuad } from './imagePerspective.js';
import {
  DEFAULT_IMAGE_MARGINS,
  MARGIN_EDGES,
  imageContentRect,
  imageMarginsProblem,
} from './imageMargins.js';

export const FULL_IMAGE = { left: 0, top: 0, right: 100, bottom: 100 };
const percent = (n) => Math.max(0, Math.min(100, Math.round(n)));
const finePercent = (n) => Math.max(0, Math.min(100, Math.round(n * 100) / 100));
const corners = ['左上', '右上', '右下', '左下'];
const edgeLabels = ['上', '右', '下', '左'];

function ImageMarginFields({ margins, onChange, problem }) {
  function setEdges(edges, value) {
    onChange({ ...margins, ...Object.fromEntries(edges.map((edge) => [edge, value])) });
  }

  const setColor = (color) =>
    onChange((current) => ({ ...(current ?? DEFAULT_IMAGE_MARGINS), color }));

  async function pickColor() {
    try {
      const { sRGBHex } = await new window.EyeDropper().open();
      setColor(sRGBHex);
    } catch {
      // Dismissing the eyedropper leaves the selected color intact.
    }
  }

  return (
    <div className="intake-crop-margins" role="group" aria-label="余白設定">
      <div className="intake-actions">
        <strong>余白</strong>
        <label className="intake-crop-option">
          <input
            type="checkbox"
            checked={margins.synced}
            onChange={(event) => {
              const synced = event.target.checked;
              onChange({
                ...margins,
                synced,
                ...(synced && Object.fromEntries(MARGIN_EDGES.map((edge) => [edge, margins.top]))),
              });
            }}
          />
          上下左右を同期
        </label>
        <label className="intake-crop-option">
          余白の色
          <input type="color" value={margins.color} onChange={(e) => setColor(e.target.value)} />
        </label>
        {typeof window.EyeDropper === 'function' && (
          <button className="intake-secondary" type="button" onClick={pickColor}>
            スポイト
          </button>
        )}
      </div>
      <div className="intake-crop-margin-values">
        {MARGIN_EDGES.map((edge, index) => (
          <label className="intake-field" key={edge}>
            {edgeLabels[index]}（mm）
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={margins[edge]}
              onChange={(event) =>
                setEdges(margins.synced ? MARGIN_EDGES : [edge], Number(event.target.value))
              }
            />
          </label>
        ))}
      </div>
      {problem && (
        <p className="intake-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

function point(event, round = percent) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return {
    x: round(((event.clientX - bounds.left) / bounds.width) * 100),
    y: round(((event.clientY - bounds.top) / bounds.height) * 100),
  };
}

export default function ArtworkCrop({
  src,
  crop,
  onChange,
  onImageLoad,
  onImageError,
  dimensions,
  margins,
  onMarginsChange,
  previewLabel = '送信プレビュー',
  previewAlt = '送信するトリミング後の画像',
}) {
  const [aspect, setAspect] = useState(null);
  const [drag, setDrag] = useState(null);
  const start = useRef(null);
  const source = useRef(null);
  const preview = useRef(null);
  const previousRect = useRef(FULL_IMAGE);
  const previousPoints = useRef([]);
  const fourPoint = !!crop.points;
  const points = fourPoint ? drag || crop.points : [];
  const valid = fourPoint && validQuad(crop.points);
  const box = fourPoint ? FULL_IMAGE : drag || crop;
  const width = box.right - box.left,
    height = box.bottom - box.top;
  const marginProblem = dimensions ? imageMarginsProblem(margins, dimensions) : '';
  const contentRect = dimensions && !marginProblem ? imageContentRect(margins, dimensions) : null;
  const faceAspect = contentRect ? dimensions.width / dimensions.height : null;
  const faceStyle = contentRect
    ? {
        aspectRatio: faceAspect,
        maxWidth: `${Math.min(100, 150 * faceAspect)}%`,
        backgroundColor: margins.color,
      }
    : undefined;
  const contentStyle = contentRect
    ? {
        left: `${100 * contentRect.x}%`,
        top: `${100 * contentRect.y}%`,
        width: `${100 * contentRect.width}%`,
        height: `${100 * contentRect.height}%`,
      }
    : undefined;

  useEffect(() => {
    if (!aspect || !valid || !preview.current) return;
    const image = source.current;
    perspectiveCanvas(
      image,
      image.naturalWidth,
      image.naturalHeight,
      crop.points,
      400,
      preview.current,
    );
  }, [aspect, crop, valid, Boolean(contentRect)]);

  function chooseMode(usePoints) {
    if (usePoints === fourPoint) return;
    if (fourPoint) {
      previousPoints.current = crop.points;
      onChange(previousRect.current);
    } else {
      previousRect.current = crop;
      onChange({ points: previousPoints.current });
    }
  }

  function updatePoint(index, next) {
    return crop.points.map((current, i) => (i === index ? next : current));
  }

  function down(event) {
    if (
      !aspect ||
      !event.isPrimary ||
      event.button !== 0 ||
      event.currentTarget.closest('fieldset:disabled')
    )
      return;
    if (fourPoint) {
      const handle = event.target.closest('[data-corner]');
      if (!handle) {
        if (crop.points.length < 4)
          onChange({ points: [...crop.points, point(event, finePercent)] });
        return;
      }
      start.current = { id: event.pointerId, corner: Number(handle.dataset.corner) };
    } else start.current = { ...point(event), id: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  const move = (event) => {
    if (start.current?.id !== event.pointerId) return;
    if (fourPoint) {
      const next = updatePoint(start.current.corner, point(event, finePercent));
      if (event.type === 'pointerup') {
        onChange({ points: next });
        start.current = null;
        setDrag(null);
      } else setDrag(next);
      return;
    }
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
        <button
          className="intake-secondary"
          type="button"
          onClick={() => onChange(fourPoint ? { points: FULL_QUAD } : FULL_IMAGE)}
        >
          元の範囲に戻す
        </button>
      </div>
      <div className="intake-crop-modes" role="group" aria-label="トリミング方法">
        <button
          className="intake-secondary"
          type="button"
          aria-pressed={!fourPoint}
          onClick={() => chooseMode(false)}
        >
          矩形
        </button>
        <button
          className="intake-secondary"
          type="button"
          aria-pressed={fourPoint}
          onClick={() => chooseMode(true)}
        >
          四点指定
        </button>
      </div>
      {fourPoint ? (
        <>
          <p aria-live="polite">
            {points.length < 4
              ? `左上 → 右上 → 右下 → 左下の順にクリック。次は「${corners[points.length]}」です。`
              : '点はドラッグや矢印キーで調整できます。右側のプレビューで補正結果を確認してください。'}
          </p>
          {!valid && points.length === 4 && (
            <p className="intake-error" role="alert">
              左上から時計回りに、四辺が交差しないよう調整してください。
            </p>
          )}
        </>
      ) : (
        <p>画像をドラッグするか、下のスライダーで残す範囲を選べます。</p>
      )}
      {onMarginsChange && (
        <ImageMarginFields
          margins={margins ?? DEFAULT_IMAGE_MARGINS}
          onChange={onMarginsChange}
          problem={marginProblem}
        />
      )}
      <div className="intake-crop-images">
        <div
          className={`intake-crop-frame ${fourPoint ? 'four-point' : ''}`}
          style={fourPoint && aspect ? { width: `min(100%, ${420 * aspect}px)` } : undefined}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={move}
          onLostPointerCapture={() => {
            start.current = null;
            setDrag(null);
          }}
        >
          <img
            ref={source}
            src={src}
            alt="トリミング前の作品画像"
            draggable={false}
            onLoad={(event) => {
              setAspect(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight);
              onImageLoad?.();
            }}
            onError={onImageError}
          />
          {aspect && fourPoint && (
            <>
              <svg
                className="intake-crop-quad"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {points.length === 4 && (
                  <path
                    d={`M0 0H100V100H0Z M${points.map(({ x, y }) => `${x},${y}`).join(' L')}Z`}
                    fillRule="evenodd"
                    fill="#1118"
                  />
                )}
                <polyline
                  points={[...points, ...(points.length === 4 ? [points[0]] : [])]
                    .map(({ x, y }) => `${x},${y}`)
                    .join(' ')}
                  fill="none"
                  stroke={points.length === 4 && !validQuad(points) ? '#e95743' : '#fff'}
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              {points.map(({ x, y }, i) => (
                <button
                  type="button"
                  className="intake-crop-handle"
                  key={corners[i]}
                  data-corner={i}
                  style={{ left: `${x}%`, top: `${y}%` }}
                  aria-label={`${i + 1}点目、${corners[i]}`}
                  onKeyDown={(event) => {
                    const steps = {
                      ArrowLeft: [-1, 0],
                      ArrowRight: [1, 0],
                      ArrowUp: [0, -1],
                      ArrowDown: [0, 1],
                    };
                    if (!steps[event.key]) return;
                    event.preventDefault();
                    const [dx, dy] = steps[event.key];
                    const step = event.shiftKey ? 1 : 0.1;
                    onChange({
                      points: updatePoint(i, {
                        x: finePercent(x + dx * step),
                        y: finePercent(y + dy * step),
                      }),
                    });
                  }}
                >
                  {i + 1}
                </button>
              ))}
            </>
          )}
          {aspect && !fourPoint && (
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
        {aspect && fourPoint && valid && (
          <figure className="intake-crop-result">
            <figcaption>{previewLabel}</figcaption>
            {contentRect ? (
              <div className="intake-crop-face" style={faceStyle}>
                <div className="intake-crop-content" style={contentStyle}>
                  <canvas ref={preview} role="img" aria-label={previewAlt} />
                </div>
              </div>
            ) : (
              <canvas ref={preview} role="img" aria-label={previewAlt} />
            )}
          </figure>
        )}
        {aspect && !fourPoint && (
          <figure className="intake-crop-result">
            <figcaption>{previewLabel}</figcaption>
            <div
              className="intake-crop-face"
              style={
                faceStyle ?? {
                  aspectRatio: (aspect * width) / height,
                  maxWidth: `${Math.min(100, (150 * aspect * width) / height)}%`,
                }
              }
            >
              <div className="intake-crop-content" style={contentStyle}>
                <img
                  src={src}
                  alt={previewAlt}
                  style={{
                    width: `${10000 / width}%`,
                    height: contentRect ? `${10000 / height}%` : undefined,
                    left: `${(-100 * box.left) / width}%`,
                    top: `${(-100 * box.top) / height}%`,
                  }}
                />
              </div>
            </div>
          </figure>
        )}
      </div>
      {aspect && fourPoint && (
        <div className="intake-actions intake-crop-adjust">
          <button
            className="intake-secondary"
            type="button"
            disabled={!points.length}
            onClick={() => onChange({ points: points.slice(0, -1) })}
          >
            1点戻す
          </button>
          <button
            className="intake-secondary"
            type="button"
            disabled={!points.length}
            onClick={() => onChange({ points: [] })}
          >
            四点を選び直す
          </button>
        </div>
      )}
      {aspect && !fourPoint && (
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
