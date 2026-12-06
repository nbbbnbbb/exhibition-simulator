import { useState } from 'react';
import { format } from './domain.js';
import { activeDimensionList, dimensionLength } from './dimensionLines.js';
import './dimensions.css';

export default function DimensionPanel({
  state,
  tool,
  showBuilding,
  onShowBuilding,
  onSettings,
  onStart,
  onCancel,
  onDelete,
  onClear,
  onSave,
  onSwitch,
  onLoad,
  onRemoveSet,
}) {
  const [name, setName] = useState('');
  const { lines } = activeDimensionList(state);
  return (
    <section id="dimension-panel" className="dimensions-panel" aria-label="寸法">
      <div className="dimension-options">
        <label>
          <input
            type="checkbox"
            checked={state.orthogonal}
            onChange={(e) => onSettings('orthogonal', e.target.checked)}
          />
          直交モード
        </label>
        <label>
          <input
            type="checkbox"
            checked={state.snap}
            onChange={(e) => onSettings('snap', e.target.checked)}
          />
          スナップ
        </label>
        <label>
          <input
            type="checkbox"
            checked={state.visible}
            onChange={(e) => onSettings('visible', e.target.checked)}
          />
          寸法線を表示
        </label>
        <label>
          <input
            type="checkbox"
            checked={showBuilding}
            onChange={(e) => onShowBuilding(e.target.checked)}
          />
          建築寸法を表示
        </label>
      </div>
      <button type="button" className="button full" onClick={tool ? onCancel : onStart}>
        {tool ? '寸法の追加を中止' : '＋ 寸法を追加'}
      </button>
      {tool && (
        <p className="muted" role="status">
          {tool.start ? '終点をクリック' : '始点をクリック'} · Esc で中止
        </p>
      )}
      <div className="dimension-section">
        <label htmlFor="dimension-set">表示する寸法一覧</label>
        <select
          id="dimension-set"
          value={state.activeSetId}
          onChange={(e) => onSwitch(e.target.value)}
        >
          <option value="">作業中の寸法</option>
          {state.sets.map((set) => (
            <option key={set.id} value={set.id}>
              {set.name}
            </option>
          ))}
        </select>
        {state.activeSetId && (
          <div className="dimension-actions">
            <button type="button" className="button" onClick={onLoad}>
              作業中に読み込む
            </button>
            <button type="button" className="button danger" onClick={onRemoveSet}>
              保存一覧を削除
            </button>
          </div>
        )}
      </div>
      <div className="dimension-section">
        <div className="dimension-heading">
          <strong>寸法一覧（{lines.length} 件）</strong>
          <button
            type="button"
            className="button danger"
            onClick={onClear}
            disabled={!lines.length}
          >
            一括削除
          </button>
        </div>
        {lines.length ? (
          <ol className="dimension-list" aria-label="寸法一覧">
            {lines.map((line, index) => (
              <li key={line.id}>
                <span>{format(dimensionLength(line))} mm</span>
                <button
                  type="button"
                  className="button danger"
                  aria-label={`寸法 ${index + 1} を削除`}
                  onClick={() => onDelete(line.id)}
                >
                  削除
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">寸法線がありません</p>
        )}
      </div>
      <form
        className="dimension-section"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || !lines.length) return;
          onSave(name.trim());
          setName('');
        }}
      >
        <label htmlFor="dimension-set-name">新しい一覧の名前</label>
        <div className="dimension-actions">
          <input
            id="dimension-set-name"
            value={name}
            maxLength={200}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="button" type="submit" disabled={!name.trim() || !lines.length}>
            名前を付けて保存
          </button>
        </div>
      </form>
    </section>
  );
}
