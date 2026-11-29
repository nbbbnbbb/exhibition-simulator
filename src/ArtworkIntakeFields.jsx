import React from 'react';
import { DISPLAY_METHODS } from './catalog.js';

export const initialIntakeDetails = {
  title: '',
  artist: '',
  width: '',
  height: '',
  depth: 40,
  quantity: 1,
  displayMethod: 'wall',
  notes: '',
};

export function intakeDetails(draft) {
  const number = (value) => (value === '' || value === null ? null : Number(value));
  const title = draft.title.trim(),
    artist = draft.artist.trim();
  if (!title || !artist) throw new Error('作品名と作家名を入力してください');
  return {
    title,
    artist,
    width: number(draft.width),
    height: number(draft.height),
    depth: Number(draft.depth),
    quantity: Number(draft.quantity),
    displayMethod: draft.displayMethod,
    notes: draft.notes.trim(),
  };
}

export default function ArtworkIntakeFields({ draft, onChange }) {
  const edit = (key) => (event) => onChange({ ...draft, [key]: event.target.value });
  return (
    <div className="intake-fields">
      {[
        ['title', '作品名'],
        ['artist', '作家名'],
      ].map(([key, label]) => (
        <label className="intake-field" key={key}>
          {label}
          <input value={draft[key]} onChange={edit(key)} required maxLength={300} />
        </label>
      ))}
      <p className="intake-field-note">
        寸法は額や支持体を含む、1点あたりの外寸です。幅・高さが未定なら空欄にできます。
      </p>
      {[
        ['width', '幅（mm）', 30000],
        ['height', '高さ（mm）', 30000],
        ['depth', '厚み（mm）', 30000],
        ['quantity', '点数', 10000],
      ].map(([key, label, max]) => (
        <label className="intake-field" key={key}>
          {label}
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={max}
            value={draft[key] ?? ''}
            onChange={edit(key)}
            required={key === 'depth' || key === 'quantity'}
          />
        </label>
      ))}
      <label className="intake-field">
        展示方法
        <select value={draft.displayMethod} onChange={edit('displayMethod')}>
          {Object.entries(DISPLAY_METHODS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="intake-field intake-full">
        備考（任意）
        <textarea rows={3} maxLength={3000} value={draft.notes} onChange={edit('notes')} />
      </label>
    </div>
  );
}
