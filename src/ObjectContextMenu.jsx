import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { format } from './domain.js';
import { dimensionLength } from './dimensionLines.js';

export default function ObjectContextMenu({
  target,
  art,
  partition,
  steelFrame,
  steelLineFace,
  membraneFace,
  sceneObject,
  dimension,
  partitionCount,
  placementCount,
  onClose,
  onInfo,
  onDelete,
  onDeleteAll,
  onDeleteMountedWall,
}) {
  const root = useRef();
  const [position, setPosition] = useState({ x: target.x, y: target.y });
  useLayoutEffect(() => {
    const ownerWindow = root.current.ownerDocument.defaultView;
    const rect = root.current.getBoundingClientRect();
    setPosition({
      x: Math.max(8, Math.min(target.x, ownerWindow.innerWidth - rect.width - 8)),
      y: Math.max(8, Math.min(target.y, ownerWindow.innerHeight - rect.height - 8)),
    });
    root.current.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [target]);
  useEffect(() => {
    const ownerWindow = root.current.ownerDocument.defaultView;
    const anchor = target.anchor;
    const anchorRect = anchor?.getBoundingClientRect();
    const outside = (event) => {
      if (!root.current?.contains(event.target)) onClose();
    };
    const close = () => onClose();
    const scroll = (event) => {
      if (root.current?.contains(event.target)) return;
      if (anchor?.isConnected) {
        const current = anchor.getBoundingClientRect();
        if (current.x === anchorRect.x && current.y === anchorRect.y) return;
      }
      onClose();
    };
    ownerWindow.addEventListener('pointerdown', outside, true);
    ownerWindow.addEventListener('resize', close);
    ownerWindow.addEventListener('scroll', scroll, true);
    ownerWindow.addEventListener('blur', close);
    return () => {
      ownerWindow.removeEventListener('pointerdown', outside, true);
      ownerWindow.removeEventListener('resize', close);
      ownerWindow.removeEventListener('scroll', scroll, true);
      ownerWindow.removeEventListener('blur', close);
    };
  }, [onClose, target]);
  const isMembrane = !!(membraneFace || steelLineFace);
  const catalog = target.type === 'artwork-catalog';
  const isLine = steelFrame?.kind === 'line';
  const name =
    (dimension && `${format(dimensionLength(dimension))} mm`) ||
    art?.title ||
    partition?.name ||
    sceneObject?.name ||
    (membraneFace
      ? `${steelFrame.name} / ${membraneFace.name}の膜`
      : steelLineFace
        ? `${steelLineFace.name}の膜`
        : steelFrame?.name);
  const menuLabel = dimension
    ? '寸法線のメニュー'
    : sceneObject
      ? '形状・人物のメニュー'
      : art
        ? '作品のメニュー'
        : partition
          ? '可動壁のメニュー'
          : isMembrane
            ? '膜のメニュー'
            : isLine
              ? '鉄骨ラインのメニュー'
              : '鉄骨フレームのメニュー';
  const deleteLabel = dimension
    ? '寸法線を削除'
    : sceneObject
      ? '形状・人物の配置を削除'
      : art
        ? catalog && placementCount > 1
          ? '全配置解除'
          : '作品の配置を削除'
        : partition
          ? partitionCount > 1
            ? `選択した可動壁 ${partitionCount} 枚を削除`
            : '可動壁を削除'
          : isMembrane
            ? 'この面の膜を削除'
            : isLine
              ? '鉄骨ラインを削除'
              : '鉄骨フレームを削除';
  const dimensions = art || partition || steelFrame || sceneObject;
  return (
    <div
      ref={root}
      className="object-context-menu"
      role="menu"
      aria-label={menuLabel}
      style={{ left: position.x, top: position.y }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        const items = [...root.current.querySelectorAll('[role="menuitem"]')];
        const index = items.indexOf(root.current.ownerDocument.activeElement);
        if (['Escape', 'Tab'].includes(event.key)) {
          event.stopPropagation();
          onClose();
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? items.length - 1
                : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }
      }}
    >
      <div className="object-menu-summary">
        <strong>{name}</strong>
        {art ? (
          <>
            <span>{[art.artist, art.year].filter(Boolean).join(' / ')}</span>
            <span>
              {format(art.width)} × {format(art.height)} × {format(art.depth)} mm
            </span>
            {catalog && <span>このプランに {placementCount} 点配置中</span>}
          </>
        ) : isMembrane ? (
          <span>{steelLineFace ? '輪郭のラインは残ります' : '鉄骨フレームは残ります'}</span>
        ) : isLine ? (
          <span>長さ {format(Math.hypot(...steelFrame.lineEnd))} mm</span>
        ) : dimensions ? (
          <span>
            {format(dimensions.width)} × {format(dimensions.height)} ×{' '}
            {format(dimensions.thickness ?? dimensions.depth)} mm
          </span>
        ) : null}
      </div>
      {art && (
        <button role="menuitem" onClick={onInfo}>
          作品情報を表示
        </button>
      )}
      {(!catalog || placementCount > 0) && (
        <button role="menuitem" className="context-delete" onClick={onDelete}>
          {deleteLabel}
        </button>
      )}
      {onDeleteAll && (
        <button role="menuitem" className="context-delete" onClick={onDeleteAll}>
          全配置解除
        </button>
      )}
      {onDeleteMountedWall && (
        <button role="menuitem" className="context-delete" onClick={onDeleteMountedWall}>
          この作品が掛かっている可動壁を削除
        </button>
      )}
    </div>
  );
}
