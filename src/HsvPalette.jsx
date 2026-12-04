import React, { useState } from 'react';

function fromHex(color) {
  const [red, green, blue] = color
    .slice(1)
    .match(/../g)
    .map((pair) => parseInt(pair, 16) / 255);
  const value = Math.max(red, green, blue);
  const delta = value - Math.min(red, green, blue);
  let hue = 0;
  if (delta) {
    if (value === red) hue = (green - blue) / delta;
    else if (value === green) hue = 2 + (blue - red) / delta;
    else hue = 4 + (red - green) / delta;
  }
  return {
    hue: (hue * 60 + 360) % 360,
    saturation: value ? (delta / value) * 100 : 0,
    value: value * 100,
  };
}

function toHex({ hue, saturation, value }) {
  const sector = (hue % 360) / 60;
  const peak = value / 100;
  const chroma = (saturation / 100) * peak;
  const middle = chroma * (1 - Math.abs((sector % 2) - 1));
  const low = peak - chroma;
  const rgb = [
    [chroma, middle, 0],
    [middle, chroma, 0],
    [0, chroma, middle],
    [0, middle, chroma],
    [middle, 0, chroma],
    [chroma, 0, middle],
  ][Math.floor(sector)];
  return (
    '#' +
    rgb
      .map((channel) =>
        Math.round(255 * (channel + low))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

const percentage = (position) => Math.round(100 * Math.min(1, Math.max(0, position)));
const controls = [
  ['hue', '色相', 360, '°'],
  ['saturation', '彩度', 100, '%'],
  ['value', '明度', 100, '%'],
];

export default function HsvPalette({ color, onChange }) {
  // Keep the chosen hue while the color is white, grey, or black.
  const [hsv, setHsv] = useState(() => fromHex(color));
  const { hue, saturation, value } = hsv;

  function select(changes) {
    const next = { ...hsv, ...changes };
    setHsv(next);
    onChange(toHex(next));
  }

  function selectOnPlane(event) {
    const bounds = event.currentTarget.getBoundingClientRect();
    select({
      saturation: percentage((event.clientX - bounds.left) / bounds.width),
      value: percentage(1 - (event.clientY - bounds.top) / bounds.height),
    });
  }

  return (
    <details className="intake-color-picker" style={{ '--palette-hue': `hsl(${hue} 100% 50%)` }}>
      <summary>
        余白の色
        <span
          className="intake-color-swatch"
          style={{ backgroundColor: color }}
          aria-hidden="true"
        />
        <span className="intake-color-hex">{color}</span>
      </summary>
      <div className="intake-color-controls" role="group" aria-label="HSVカラーパレット">
        <div
          className="intake-color-plane"
          aria-hidden="true"
          onPointerDown={(event) => {
            if (
              !event.isPrimary ||
              event.button !== 0 ||
              event.currentTarget.closest('fieldset:disabled')
            )
              return;
            event.currentTarget.setPointerCapture(event.pointerId);
            selectOnPlane(event);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) selectOnPlane(event);
          }}
        >
          <span style={{ left: `${saturation}%`, top: `${100 - value}%` }} />
        </div>
        <div className="intake-color-sliders">
          {controls.map(([key, label, max, unit]) => (
            <label key={key}>
              <span>{label}</span>
              <span className="intake-color-reading">
                {Math.round(hsv[key])}
                {unit}
              </span>
              <input
                className={key === 'hue' ? 'intake-hue-slider' : undefined}
                aria-label={label}
                type="range"
                min={0}
                max={max}
                value={Math.round(hsv[key])}
                onChange={(event) => select({ [key]: Number(event.target.value) })}
              />
            </label>
          ))}
        </div>
      </div>
    </details>
  );
}
