import { useRef, useEffect, useMemo, useCallback, useState } from 'react';
import { walls, polygon, format, partitionGeometry } from './domain.js';
import {
  previewArtworkAddition,
  artworkBatchDimensions,
  previewMove,
  pickPlanWall,
} from './artworkPlacement.js';
import { artworkLabelRows } from './artworkLabels.js';
import { frameGeometry, validateFrame } from './steelFrames.js';
import { detectSteelLineFaces } from './steelLineFaces.js';
import { pickPartitionRail, previewPartition, previewPartitionMove } from './partitionPlacement.js';
import { objectFootprint, screenFootprints, validateSceneObject } from './sceneObjects.js';
import { addDimensionEdges, dimensionPoint, dimensionLength } from './dimensionLines.js';
import { DimensionDot, DimensionMark } from './DimensionGraphics.jsx';

const planDimensionPoint = ([x, , z]) => ({ x, y: z });

export default function Plan({
  project,
  selected,
  compare,
  onSelect,
  onObjectContextMenu,
  onMoveGroup,
  artworkMoveIds,
  camera,
  showDimensions = true,
  mini = false,
  selectedPartitions,
  onSelectPartition,
  onPartitionMove,
  selectedSteelFrame,
  selectedSceneObject,
  onSelectSceneObject,
  onSceneObjectMove,
  onSelectSteelFrame,
  onSteelFrameMove,
  selectedSteelLineFace,
  onSelectSteelLineFace,
  showRails = false,
  placingPartition = false,
  partitionPreview,
  onPartitionPreview,
  onPlacePartition,
  placingArtworkId,
  placingArtworkBatch,
  movingPlacementId,
  movingPlacementIds = [],
  onMoveStart,
  onMoveEnd,
  onNotice,
  placementPreview,
  onPreview,
  onPlace,
  labelSettings,
  viewTransform,
  dimensionLines = [],
  dimensionTool,
  dimensionPreview,
  onDimensionPreview,
  onDimensionPoint,
}) {
  const svg = useRef();
  const drag = useRef();
  const steelDrag = useRef();
  const labelRowsByArtwork = useMemo(() => {
    if (mini || !labelSettings?.enabled) return null;
    return new Map(project.artworks.map((art) => [art.id, artworkLabelRows(art, labelSettings)]));
  }, [mini, labelSettings, project.artworks]);
  const b = project.building,
    layout = project.layouts.find((l) => l.id === project.activeLayoutId);
  const movingPart = partitionPreview?.moving && partitionPreview.partition;
  const displayParts = useMemo(
    () =>
      movingPart
        ? layout.partitions.map((p) => (p.id === movingPart.id ? movingPart : p))
        : layout.partitions,
    [movingPart, layout.partitions],
  );
  const ws = useMemo(() => walls(b, displayParts, project.rails), [b, displayParts, project.rails]);
  const wallsById = useMemo(() => new Map(ws.map((wall) => [wall.id, wall])), [ws]);
  const compareWallsById = useMemo(
    () =>
      new Map(
        (compare ? walls(b, compare.partitions, project.rails) : []).map((wall) => [wall.id, wall]),
      ),
    [b, compare, project.rails],
  );
  const artworksById = useMemo(
    () => new Map(project.artworks.map((artwork) => [artwork.id, artwork])),
    [project.artworks],
  );
  const selectedArtworks = useMemo(() => new Set(selected), [selected]);
  const x = b.mainWidth - b.overallWidth;
  const pad = mini ? 1300 : 3300;
  const sw = mini ? 150 : 70;
  const frameGeometries = useMemo(
    () =>
      new Map(
        [...layout.steelFrames, ...(compare?.steelFrames || [])].map((frame) => [
          frame,
          frameGeometry(frame, project),
        ]),
      ),
    [project, compare],
  );
  const footprints = useMemo(
    () =>
      new Map(
        [...layout.sceneObjects, ...(compare?.sceneObjects || [])].map((object) => [
          object,
          object.kind === 'folding-screen' ? screenFootprints(object) : [objectFootprint(object)],
        ]),
      ),
    [layout.sceneObjects, compare?.sceneObjects],
  );
  const faces = useMemo(() => detectSteelLineFaces(layout.steelFrames), [layout.steelFrames]);
  const compareFaces = useMemo(
    () => detectSteelLineFaces(compare?.steelFrames || []),
    [compare?.steelFrames],
  );
  const [minX, maxX, minZ, maxZ] = useMemo(() => {
    const extentPoints = [
      ...polygon(b),
      ...[...frameGeometries.values()].flatMap(({ nodes }) => nodes.map(([x, , z]) => [x, z])),
      ...[...footprints.values()].flat(2),
    ];
    const xs = extentPoints.map(([x]) => x);
    const zs = extentPoints.map(([, z]) => z);
    return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  }, [b, frameGeometries, footprints]);
  const baseWidth = maxX - minX + 2 * pad,
    baseHeight = maxZ - minZ + 2 * pad,
    zoom = viewTransform?.zoom || 1;
  const viewWidth = baseWidth / zoom,
    viewHeight = baseHeight / zoom;
  const [dimensionScale, setDimensionScale] = useState(60);
  const showCustomDimensions = !mini && (dimensionLines.length > 0 || !!dimensionTool);
  useEffect(() => {
    if (!showCustomDimensions) return;
    const element = svg.current;
    const resize = () => {
      const matrix = element.getScreenCTM();
      if (matrix?.a > 0) setDimensionScale(1 / matrix.a);
    };
    resize();
    const observer = new element.ownerDocument.defaultView.ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [showCustomDimensions, viewWidth, viewHeight]);
  const snappingDimensions = !mini && dimensionTool?.snap === true;
  const dimensionPlaneHeight = dimensionTool?.start?.[1] ?? 0;
  const dimensionTargets = useMemo(() => {
    if (!snappingDimensions) return null;
    const targets = { points: [], edges: [] };
    const add = (points, name, closed) =>
      addDimensionEdges(
        targets,
        points.map(([x, z]) => [x, dimensionPlaneHeight, z]),
        name,
        closed,
      );
    add(polygon(b), '床');
    add(
      [
        [-b.columnSize, b.length - 4970 - b.columnSize],
        [0, b.length - 4970 - b.columnSize],
        [0, b.length - 4970],
        [-b.columnSize, b.length - 4970],
      ],
      '柱',
    );
    for (const w of ws)
      add(
        [
          [w.start.x, w.start.z],
          [w.end.x, w.end.z],
        ],
        w.name,
      );
    for (const p of layout.partitions) {
      const g = partitionGeometry(p, project.rails);
      add(
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([s, n]) => [
          g.x + (g.tangent.x * p.width * s + g.normal.x * p.thickness * n) / 2,
          g.z + (g.tangent.z * p.width * s + g.normal.z * p.thickness * n) / 2,
        ]),
        p.name,
      );
    }
    for (const frame of layout.steelFrames) {
      const { nodes, shape } = frameGeometries.get(frame);
      for (const member of shape.members)
        add(
          member.map((i) => [nodes[i][0], nodes[i][2]]),
          frame.name,
        );
    }
    for (const o of layout.sceneObjects)
      for (const footprint of footprints.get(o)) add(footprint, o.name);
    for (const p of layout.placements) {
      const artwork = artworksById.get(p.artworkId);
      const wall = wallsById.get(p.wallId);
      if (!artwork || !wall) continue;
      add(
        [-0.5, 0.5].map((edge) => [
          wall.start.x + wall.tangent.x * (p.s + artwork.width * edge) + wall.normal.x * 105,
          wall.start.z + wall.tangent.z * (p.s + artwork.width * edge) + wall.normal.z * 105,
        ]),
        artwork.title,
      );
    }
    return targets;
  }, [
    snappingDimensions,
    dimensionPlaneHeight,
    b,
    ws,
    layout,
    project.rails,
    frameGeometries,
    footprints,
    artworksById,
    wallsById,
  ]);
  const cancelDrag = useCallback(() => {
    const d = drag.current;
    const steel = steelDrag.current;
    drag.current = null;
    steelDrag.current = null;
    for (const gesture of [d, steel]) {
      if (gesture?.element.hasPointerCapture(gesture.pointerId))
        gesture.element.releasePointerCapture(gesture.pointerId);
    }
    if (steel) for (const element of steel.previewElements) element.removeAttribute('transform');
    if (d?.type === 'partition') onPartitionPreview?.(null);
    else if (d) onMoveEnd?.();
  }, [onMoveEnd, onPartitionPreview]);
  useEffect(() => {
    const ownerDocument = svg.current.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    const key = (event) => {
      if (event.code === 'Escape') cancelDrag();
    };
    const visibility = () => {
      if (ownerDocument.hidden) cancelDrag();
    };
    ownerWindow.addEventListener('keydown', key);
    ownerWindow.addEventListener('blur', cancelDrag);
    ownerDocument.addEventListener('visibilitychange', visibility);
    return () => {
      ownerWindow.removeEventListener('keydown', key);
      ownerWindow.removeEventListener('blur', cancelDrag);
      ownerDocument.removeEventListener('visibilitychange', visibility);
      cancelDrag();
    };
  }, [cancelDrag, layout.id]);
  const artworkAtPointer = (e) => {
    const group = e.target.closest('[data-placement-id]');
    if (!group || !svg.current.contains(group)) return null;
    let target = e.target;
    // A label or expanded hit area may overlap a neighbouring work's visible stroke.
    if (!target.hasAttribute('data-artwork-stroke'))
      target =
        svg.current.ownerDocument
          .elementsFromPoint(e.clientX, e.clientY)
          .find(
            (element) =>
              element.hasAttribute('data-artwork-stroke') && svg.current.contains(element),
          ) || target;
    return {
      placement: layout.placements.find(
        (p) => p.id === target.closest('[data-placement-id]').dataset.placementId,
      ),
      label: !!target.closest('.plan-artwork-label'),
    };
  };
  const point = (e) => {
    const p = svg.current.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    return p.matrixTransform(svg.current.getScreenCTM().inverse());
  };
  const measureAtPointer = (e) => {
    const p = point(e);
    const matrix = svg.current.getScreenCTM();
    const project = ([x, , z]) => new DOMPoint(x, z).matrixTransform(matrix);
    return dimensionPoint(
      [p.x, dimensionPlaneHeight, p.y],
      dimensionTool,
      dimensionTargets,
      project,
      { x: e.clientX, y: e.clientY },
      [0, 2],
    );
  };
  const pointerPreview = (e) => {
    const d = drag.current,
      moving = d && d.type !== 'partition';
    if (mini || (!placingArtworkId && !moving)) return null;
    const pos = point(e),
      scale = svg.current.getScreenCTM();
    const tolerance = 20 / Math.hypot(scale.a, scale.b);
    const r = svg.current.getBoundingClientRect();
    const inside =
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    const nearest = inside && pickPlanWall(project, { x: pos.x, z: pos.y }, tolerance);
    const art = project.artworks.find((a) => a.id === (moving ? d.p.artworkId : placingArtworkId));
    const result =
      nearest?.wall.hangable && art
        ? moving
          ? previewMove(
              project,
              d.p.id,
              {
                wallId: nearest.wall.id,
                s:
                  Math.round(
                    (nearest.s -
                      d.grabX *
                        (nearest.wall.normal.z * nearest.wall.tangent.x -
                          nearest.wall.normal.x * nearest.wall.tangent.z)) /
                      (e.altKey ? 1 : 10),
                  ) * (e.altKey ? 1 : 10),
                bottom: d.p.bottom,
              },
              d.ids,
            )
          : previewArtworkAddition(
              project,
              art.id,
              {
                id: 'preview',
                wallId: nearest.wall.id,
                s: Math.round(nearest.s),
                bottom: Math.max(
                  0,
                  Math.round(1500 - artworkBatchDimensions(art, placingArtworkBatch).height / 2),
                ),
              },
              placingArtworkBatch,
            )
        : {
            placement: null,
            valid: false,
            message: nearest ? 'ガラス面には配置できません' : '平面図の壁面を指してください',
          };
    result.source = 'plan';
    if (moving) d.preview = result;
    onPreview?.(result);
    return result;
  };
  const pointerPartitionPreview = (e) => {
    const pos = point(e),
      scale = svg.current.getScreenCTM();
    const candidate = pickPartitionRail(
      project.rails,
      { x: pos.x, z: pos.y },
      16 / Math.hypot(scale.a, scale.b),
    );
    const result = { ...previewPartition(project, candidate, e.altKey), source: 'plan' };
    onPartitionPreview?.(result);
    return result;
  };
  const down = (e, p, label) => {
    if (e.button !== 0 || !e.isPrimary || drag.current || steelDrag.current) return;
    e.stopPropagation();
    const multi = e.shiftKey || e.ctrlKey || e.metaKey;
    if (mini || label) {
      onSelect(p.id, multi);
      return;
    }
    e.preventDefault();
    const wasSelected = selected.includes(p.id);
    const ids = artworkMoveIds(p.id, multi);
    if (!multi) onSelect(p.id, false, true);
    const w = ws.find((w) => w.id === p.wallId);
    const start = point(e);
    drag.current = {
      pointerId: e.pointerId,
      element: e.currentTarget,
      p,
      ids,
      multi,
      wasSelected,
      startClient: { x: e.clientX, y: e.clientY },
      grabX:
        ((start.x - w.start.x) * w.tangent.x + (start.y - w.start.z) * w.tangent.z - p.s) *
        (w.normal.z * w.tangent.x - w.normal.x * w.tangent.z),
      started: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const downPart = (e, p) => {
    if (e.button !== 0 || !e.isPrimary || drag.current || steelDrag.current) return;
    e.stopPropagation();
    const multi = e.shiftKey || e.ctrlKey || e.metaKey;
    onSelectPartition(p.id, multi);
    if (mini || multi) return;
    drag.current = {
      pointerId: e.pointerId,
      element: e.currentTarget,
      type: 'partition',
      p,
      w: partitionGeometry(p, project.rails),
      start: point(e),
      startClient: { x: e.clientX, y: e.clientY },
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const steelDown = (e, f, type = 'steel') => {
    if (e.button !== 0 || !e.isPrimary || drag.current || steelDrag.current) return;
    e.stopPropagation();
    if (type === 'scene-object') onSelectSceneObject?.(f.id);
    else onSelectSteelFrame?.(f.id);
    if (mini) return;
    const previewElements = [e.currentTarget];
    if (type === 'scene-object' && f.kind === 'box')
      previewElements.push(
        ...svg.current.querySelectorAll(`[data-screen-support="${CSS.escape(f.id)}"]`),
      );
    steelDrag.current = {
      f,
      type,
      start: point(e),
      element: e.currentTarget,
      previewElements,
      pointerId: e.pointerId,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const steelMove = (e) => {
    const d = steelDrag.current;
    if (d?.pointerId !== e.pointerId) return;
    if (!(e.buttons & 1)) return cancelDrag();
    e.stopPropagation();
    const pos = point(e),
      step = e.altKey ? 1 : 10;
    const next = {
      ...d.f,
      x: Math.round((d.f.x + pos.x - d.start.x) / step) * step,
      z: Math.round((d.f.z + pos.y - d.start.y) / step) * step,
    };
    try {
      if (d.type === 'scene-object') validateSceneObject(next);
      else validateFrame(next, project);
      d.next = next;
      for (const element of d.previewElements)
        element.setAttribute('transform', `translate(${next.x - d.f.x},${next.z - d.f.z})`);
    } catch {}
  };
  const steelUp = (e) => {
    const d = steelDrag.current;
    if (d?.pointerId !== e.pointerId) return;
    steelDrag.current = null;
    e.stopPropagation();
    for (const element of d.previewElements) element.removeAttribute('transform');
    if (e.type === 'pointerup' && d.next && (d.next.x !== d.f.x || d.next.z !== d.f.z))
      (d.type === 'scene-object' ? onSceneObjectMove : onSteelFrameMove)?.(d.f.id, {
        x: d.next.x,
        z: d.next.z,
      });
  };
  const move = (e) => {
    const d = drag.current;
    if (d?.pointerId !== e.pointerId) return;
    if (!(e.buttons & 1)) return cancelDrag();
    if (!d.started) {
      if (Math.hypot(e.clientX - d.startClient.x, e.clientY - d.startClient.y) < 3) return;
      d.started = true;
      if (d.type !== 'partition') {
        if (d.multi && !d.wasSelected) onSelect(d.p.id, true);
        onMoveStart?.(d.p.id, d.ids);
      }
    }
    if (d.type !== 'partition') {
      pointerPreview(e);
      return;
    }
    partitionDragPreview(e, d);
  };
  const partitionDragPreview = (e, d) => {
    const pos = point(e);
    const scale = svg.current.getScreenCTM();
    const rect = svg.current.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    const candidate = inside
      ? { x: d.w.x + pos.x - d.start.x, z: d.w.z + pos.y - d.start.y }
      : null;
    const result = previewPartitionMove(
      project,
      d.p,
      candidate,
      16 / Math.hypot(scale.a, scale.b),
      {
        fine: e.altKey,
        pointer: inside ? { x: pos.x, z: pos.y } : null,
      },
    );
    onPartitionPreview?.({ ...result, source: 'plan', moving: true });
    return result;
  };
  const up = (e) => {
    const d = drag.current;
    if (d?.pointerId !== e.pointerId) return;
    if (d.type !== 'partition' && d.started && e.type === 'pointerup') pointerPreview(e);
    drag.current = null;
    if (d.type === 'partition') {
      if (d.started && e.type === 'pointerup') {
        const result = partitionDragPreview(e, d);
        const next = result.partition;
        if (result.valid && (next.railId !== d.p.railId || next.s !== d.p.s))
          onPartitionMove(d.p.id, next);
        if (!result.valid) onNotice?.(result.message);
      }
      onPartitionPreview?.(null);
    } else {
      if (d.started && e.type === 'pointerup') {
        const p = d.preview?.placement;
        if (
          d.preview?.valid &&
          (p.wallId !== d.p.wallId || p.s !== d.p.s || p.bottom !== d.p.bottom)
        )
          onMoveGroup(d.p.id, p, d.ids);
        else if (!d.preview?.valid) onNotice?.(d.preview?.message || '移動を取り消しました');
      } else if (!d.started && d.multi && e.type === 'pointerup') onSelect(d.p.id, true);
      onMoveEnd?.();
    }
  };
  const sceneObject = (object, ghost = false) => {
    const screen = object.kind === 'folding-screen';
    const polygons = footprints.get(object);
    const stroke =
      selectedSceneObject === object.id && !ghost ? '#b68246' : ghost ? '#ab7cba' : '#747a70';
    const thin =
      object.kind === 'silhouette' ||
      (object.kind === 'plane' && object.orientation === 'vertical');
    return (
      <g
        key={object.id}
        data-scene-object-id={ghost ? undefined : object.id}
        data-screen-support={ghost || !screen ? undefined : object.supportId}
        pointerEvents={ghost ? 'none' : undefined}
        className="plan-scene-object"
        opacity={ghost ? 0.3 : 1}
        onPointerDown={ghost ? undefined : (e) => steelDown(e, object, 'scene-object')}
        onPointerMove={ghost ? undefined : steelMove}
        onPointerUp={ghost ? undefined : steelUp}
        onPointerCancel={ghost ? undefined : steelUp}
        onLostPointerCapture={ghost ? undefined : steelUp}
        onContextMenu={
          ghost
            ? undefined
            : (e) => {
                e.preventDefault();
                e.stopPropagation();
                onObjectContextMenu?.({
                  type: 'scene-object',
                  id: object.id,
                  x: e.clientX,
                  y: e.clientY,
                });
              }
        }
      >
        <title>{object.name}</title>
        {polygons.map((corners, i) => {
          const points = corners.map((p) => p.join(',')).join(' ');
          return (
            <g key={i}>
              <polygon
                points={points}
                fill={object.color}
                fillOpacity={object.opacity}
                stroke={stroke}
                strokeWidth={screen ? 24 : thin ? 65 : 35}
              />
              {!ghost && (
                <polygon
                  points={points}
                  fill="transparent"
                  stroke="transparent"
                  strokeWidth={mini ? 400 : 200}
                  pointerEvents="all"
                />
              )}
            </g>
          );
        })}
        {object.kind === 'silhouette' && (
          <text
            x={object.x}
            y={object.z - 230}
            textAnchor="middle"
            fontSize={mini ? 300 : 200}
            fill="#697064"
            pointerEvents="none"
          >
            人
          </text>
        )}
      </g>
    );
  };
  const label = (tx, tz, text, rotate = 0) => (
    <text
      x={tx}
      y={tz}
      transform={rotate ? `rotate(${rotate},${tx},${tz})` : undefined}
      textAnchor="middle"
      className="plan-label"
    >
      {text}
    </text>
  );
  const art = (p, ghost = false) => {
    const a = artworksById.get(p.artworkId),
      w = (ghost ? compareWallsById : wallsById).get(p.wallId);
    if (!a || !w) return null;
    const px = w.start.x + w.tangent.x * p.s,
      pz = w.start.z + w.tangent.z * p.s;
    const thick = mini ? 380 : 210;
    const selectedArt = selectedArtworks.has(p.id);
    const labelRows = ghost ? null : labelRowsByArtwork?.get(a.id);
    const labelFontSize = 330;
    const labelLineHeight = (labelFontSize * (labelSettings?.lineHeight || 150)) / 100;
    const aboveY =
      pz +
      (w.normal.z * thick) / 2 -
      (Math.abs(w.tangent.z) * a.width) / 2 -
      thick / 2 -
      (labelSettings?.gap ?? 90) -
      labelFontSize * 0.3 -
      ((labelRows?.length ?? 0) - 1) * labelLineHeight;
    const labelY =
      labelSettings?.position === 'overlay'
        ? pz +
          (w.normal.z * thick) / 2 +
          labelFontSize * 0.35 -
          (((labelRows?.length ?? 0) - 1) * labelLineHeight) / 2
        : aboveY;
    return (
      <g
        data-placement-id={ghost ? undefined : p.id}
        key={(ghost ? 'g' : '') + p.id}
        className={ghost ? 'ghost-art' : 'plan-art'}
        opacity={!ghost && movingPlacementIds.includes(p.id) ? 0.15 : undefined}
        pointerEvents={ghost ? 'none' : undefined}
      >
        <line
          data-artwork-stroke={ghost ? undefined : ''}
          x1={px - (w.tangent.x * a.width) / 2 + (w.normal.x * thick) / 2}
          y1={pz - (w.tangent.z * a.width) / 2 + (w.normal.z * thick) / 2}
          x2={px + (w.tangent.x * a.width) / 2 + (w.normal.x * thick) / 2}
          y2={pz + (w.tangent.z * a.width) / 2 + (w.normal.z * thick) / 2}
          stroke={ghost ? '#ab7cba' : selectedArt ? '#bd8b49' : '#4f7062'}
          strokeWidth={thick}
          strokeDasharray={ghost ? '150 100' : undefined}
        />
        {!ghost && (
          <line
            x1={px - (w.tangent.x * a.width) / 2 + (w.partitionId ? w.normal.x * 440 : 0)}
            y1={pz - (w.tangent.z * a.width) / 2 + (w.partitionId ? w.normal.z * 440 : 0)}
            x2={px + (w.tangent.x * a.width) / 2 + (w.partitionId ? w.normal.x * 440 : 0)}
            y2={pz + (w.tangent.z * a.width) / 2 + (w.partitionId ? w.normal.z * 440 : 0)}
            stroke="transparent"
            strokeWidth={w.partitionId ? 880 : 1000}
          >
            <title>
              {a.title} · 中心 {format(p.s)} mm · 下端 {format(p.bottom)} mm
            </title>
          </line>
        )}
        {labelRows?.length > 0 && (
          <text
            className="plan-artwork-label"
            data-artwork-label={p.id}
            data-label-position={labelSettings.position}
            x={px}
            y={labelY}
            textAnchor="middle"
            style={{ fontSize: `${labelFontSize}px` }}
          >
            {labelRows.map((row, index) => (
              <tspan
                key={row.key}
                data-label-field={row.key}
                x={px}
                dy={index ? labelLineHeight : 0}
              >
                {`${row.key === 'title' ? '' : row.label + '：'}${row.value}`.slice(0, 80)}
                {row.value.length > 80 ? '…' : ''}
              </tspan>
            ))}
          </text>
        )}
      </g>
    );
  };
  const part = (p, ghost = false, preview = false) => {
    const g = partitionGeometry(p, project.rails);
    const partSelected = !ghost && !preview && selectedPartitions.includes(p.id);
    const invalidMove = !ghost && movingPart?.id === p.id && !partitionPreview.valid;
    const previewing = preview || invalidMove;
    const color = previewing
      ? partitionPreview.valid
        ? '#468950'
        : '#d14935'
      : ghost
        ? '#ab7cba'
        : partSelected
          ? '#b68246'
          : '#697f5b';
    const coords = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]
      .map(
        ([s, n]) =>
          `${g.x + ((g.tangent.x * p.width) / 2) * s + ((g.normal.x * p.thickness) / 2) * n},${g.z + ((g.tangent.z * p.width) / 2) * s + ((g.normal.z * p.thickness) / 2) * n}`,
      )
      .join(' ');
    return (
      <g
        key={(ghost ? 'g' : '') + p.id}
        className={preview ? 'plan-partition-preview' : ghost ? 'ghost-part' : 'plan-partition'}
        data-partition-id={ghost || preview ? undefined : p.id}
        data-selected={partSelected || undefined}
        pointerEvents={ghost || preview ? 'none' : undefined}
        onPointerDown={ghost || preview ? undefined : (e) => downPart(e, p)}
        onContextMenu={
          ghost || preview
            ? undefined
            : (e) => {
                e.preventDefault();
                e.stopPropagation();
                onObjectContextMenu?.({ type: 'partition', id: p.id, x: e.clientX, y: e.clientY });
              }
        }
      >
        <polygon
          points={coords}
          fill={previewing ? color : ghost ? 'none' : partSelected ? '#cfa772' : '#e6e7db'}
          fillOpacity={previewing ? 0.35 : undefined}
          stroke={color}
          strokeWidth={mini ? 100 : 65}
          strokeDasharray={ghost || preview ? '180 100' : undefined}
        />
        {!ghost && !preview && (
          <line
            x1={g.x - (g.tangent.x * p.width) / 2}
            y1={g.z - (g.tangent.z * p.width) / 2}
            x2={g.x + (g.tangent.x * p.width) / 2}
            y2={g.z + (g.tangent.z * p.width) / 2}
            stroke="transparent"
            strokeWidth={mini ? 900 : 800}
          >
            <title>
              {p.name} · {format(p.width)} × {format(p.height)} × {format(p.thickness)} mm
            </title>
          </line>
        )}
      </g>
    );
  };
  const steel = (f, ghost = false) => {
    const { shape, nodes } = frameGeometries.get(f),
      color = ghost ? '#ab7cba' : selectedSteelFrame === f.id ? '#b68246' : '#637e88';
    return (
      <g
        key={`${ghost ? 'ghost-' : ''}${f.id}`}
        className="plan-steel-frame"
        data-steel-frame-id={ghost ? undefined : f.id}
        pointerEvents={ghost ? 'none' : undefined}
        onPointerDown={ghost ? undefined : (e) => steelDown(e, f)}
        onContextMenu={
          ghost
            ? undefined
            : (e) => {
                e.preventDefault();
                e.stopPropagation();
                onObjectContextMenu?.({
                  type: 'steel-frame',
                  id: f.id,
                  x: e.clientX,
                  y: e.clientY,
                });
              }
        }
        onPointerMove={steelMove}
        onPointerUp={steelUp}
        onPointerCancel={steelUp}
        onLostPointerCapture={steelUp}
      >
        <title>
          {f.name} ·{' '}
          {f.kind === 'line'
            ? format(Math.hypot(...f.lineEnd))
            : `${format(f.width)} × ${format(f.height)}`}{' '}
          mm
        </title>
        {!ghost &&
          f.membrane.faces.map((index) => (
            <polygon
              key={`face-${index}`}
              data-steel-membrane-face={index}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onObjectContextMenu?.({
                  type: 'steel-membrane',
                  id: f.id,
                  faceIndex: index,
                  x: e.clientX,
                  y: e.clientY,
                });
              }}
              points={shape.faces[index].nodes
                .map((i) => `${nodes[i][0]},${nodes[i][2]}`)
                .join(' ')}
              fill={f.membrane.color}
              fillOpacity={f.membrane.opacity}
              stroke="none"
            />
          ))}
        {shape.members.map(([a, b], i) => (
          <g key={i}>
            <line
              x1={nodes[a][0]}
              y1={nodes[a][2]}
              x2={nodes[b][0]}
              y2={nodes[b][2]}
              stroke={color}
              strokeWidth={mini ? 110 : 65}
              strokeDasharray={ghost ? '180 100' : undefined}
            />
            {!ghost && (
              <line
                x1={nodes[a][0]}
                y1={nodes[a][2]}
                x2={nodes[b][0]}
                y2={nodes[b][2]}
                stroke="transparent"
                strokeWidth={mini ? 500 : 380}
              />
            )}
          </g>
        ))}
      </g>
    );
  };
  const lineFace = (face, source, ghost = false) => {
    const membrane = source.steelLineMembranes?.find((m) => m.faceId === face.id);
    const path = [face, ...face.holes]
      .map((loop) => `M${loop.points.map((p) => `${p[0]},${p[2]}`).join('L')}Z`)
      .join(' ');
    return (
      <path
        key={`${ghost ? 'ghost-' : ''}${face.id}`}
        data-steel-line-face-id={ghost ? undefined : face.id}
        pointerEvents={ghost ? 'none' : undefined}
        d={path}
        fillRule="evenodd"
        fill={ghost ? 'none' : membrane?.color || '#a4bdaf'}
        fillOpacity={membrane?.opacity ?? 0.05}
        stroke={ghost ? '#ab7cba' : selectedSteelLineFace === face.id ? '#b68246' : '#799b8b'}
        strokeWidth={mini ? 70 : 35}
        strokeDasharray={ghost ? '180 100' : undefined}
        onPointerDown={
          ghost
            ? undefined
            : (e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                onSelectSteelLineFace?.(face.id);
              }
        }
        onContextMenu={
          ghost
            ? undefined
            : (e) => {
                e.preventDefault();
                e.stopPropagation();
                onObjectContextMenu?.(
                  membrane
                    ? { type: 'steel-line-face', id: face.id, x: e.clientX, y: e.clientY }
                    : null,
                );
              }
        }
      >
        <title>{face.name}</title>
      </path>
    );
  };
  return (
    <svg
      data-adding-dimension={String(!!dimensionTool && !mini)}
      data-placing={String(!!(placingArtworkId || movingPlacementId || placingPartition) && !mini)}
      data-placing-partition={String(placingPartition && !mini)}
      data-partition-preview-rail={partitionPreview?.partition?.railId || ''}
      data-partition-preview-s={partitionPreview?.partition?.s ?? ''}
      data-partition-preview-valid={String(partitionPreview?.valid === true)}
      data-moving-artwork={String(!!movingPlacementId && !mini)}
      data-moving-partition={String(!!partitionPreview?.moving && !mini)}
      data-camera-x={camera?.x}
      data-camera-z={camera?.z}
      ref={svg}
      className={mini ? 'plan-svg mini' : 'plan-svg'}
      viewBox={`${minX - pad + (baseWidth - viewWidth) / 2 + (viewTransform?.x || 0)} ${minZ - pad + (baseHeight - viewHeight) / 2 + (viewTransform?.y || 0)} ${viewWidth} ${viewHeight}`}
      role="img"
      aria-label={mini ? '現在地ミニマップ' : '寸法付き展示平面図'}
      onPointerMoveCapture={(e) => {
        if (dimensionTool && !mini) {
          onDimensionPreview(measureAtPointer(e));
          return;
        }
        if (placingPartition && !mini) {
          e.stopPropagation();
          pointerPartitionPreview(e);
          return;
        }
        if (placingArtworkId && !mini) {
          e.stopPropagation();
          pointerPreview(e);
        }
      }}
      onPointerDownCapture={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        if (dimensionTool && !mini) {
          e.stopPropagation();
          e.preventDefault();
          const position = measureAtPointer(e);
          if (position) onDimensionPoint(position);
          return;
        }
        if (placingPartition && !mini) {
          e.stopPropagation();
          e.preventDefault();
          const result = pointerPartitionPreview(e);
          if (result.valid) onPlacePartition?.(result.partition);
          else onNotice?.(result.message);
          return;
        }
        if (!placingArtworkId || mini) {
          const artwork = artworkAtPointer(e);
          if (artwork?.placement) down(e, artwork.placement, artwork.label);
          return;
        }
        e.stopPropagation();
        e.preventDefault();
        const result = pointerPreview(e);
        if (result?.valid) onPlace?.(result.anchor || result.placement);
      }}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenuCapture={(e) => {
        const dimension = e.target.closest('[data-dimension-id]');
        if (dimension) {
          e.preventDefault();
          e.stopPropagation();
          onObjectContextMenu?.({
            type: 'dimension',
            id: dimension.dataset.dimensionId,
            x: e.clientX,
            y: e.clientY,
          });
          return;
        }
        const artwork = artworkAtPointer(e);
        if (!artwork?.placement) return;
        e.preventDefault();
        e.stopPropagation();
        cancelDrag();
        onObjectContextMenu?.({
          type: 'artwork',
          id: artwork.placement.id,
          x: e.clientX,
          y: e.clientY,
        });
      }}
      onPointerLeave={() => {
        if (dimensionTool && !mini) onDimensionPreview(null);
        if (placingPartition && !mini) onPartitionPreview?.(null);
        if (placingArtworkId && !mini) onPreview?.(null);
      }}
      onPointerDown={(e) => {
        if (e.target === svg.current) onSelect(null);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onObjectContextMenu?.(null);
      }}
    >
      <defs>
        <pattern
          id={mini ? 'grid-mini' : 'grid-plan'}
          width="1000"
          height="1000"
          patternUnits="userSpaceOnUse"
        >
          <path d="M 1000 0 L 0 0 0 1000" fill="none" stroke="#cdd4ca" strokeWidth="18" />
        </pattern>
      </defs>
      <polygon
        points={polygon(b)
          .map((p) => p.join(','))
          .join(' ')}
        fill="#f5f5ee"
        stroke="#d6dacf"
        strokeWidth={sw}
      />
      {!mini && (
        <polygon
          points={polygon(b)
            .map((p) => p.join(','))
            .join(' ')}
          fill="url(#grid-plan)"
        />
      )}
      {(showRails || partitionPreview?.moving) &&
        !mini &&
        project.rails.map((r) => (
          <line
            className="partition-floor-line"
            data-rail-id={r.id}
            key={r.id}
            x1={r.x1}
            y1={r.z1}
            x2={r.x2}
            y2={r.z2}
            stroke={
              partitionPreview?.partition?.railId === r.id
                ? partitionPreview.valid
                  ? '#468950'
                  : '#d14935'
                : '#8ba879'
            }
            strokeWidth={placingPartition || partitionPreview?.moving ? '75' : '40'}
            strokeDasharray="180 130"
            opacity=".65"
          >
            <title>{r.name}：可動壁の配置ライン（座標は推定）</title>
          </line>
        ))}
      <rect
        x={-b.columnSize}
        y={b.length - 4970 - b.columnSize}
        width={b.columnSize}
        height={b.columnSize}
        fill="#939d91"
      />
      {ws
        .filter((w) => !w.partitionId)
        .map((w) => (
          <g key={w.id}>
            <line
              x1={w.start.x}
              y1={w.start.z}
              x2={w.end.x}
              y2={w.end.z}
              stroke={w.hangable ? '#4b574c' : '#a7beb6'}
              strokeWidth={mini ? 220 : project.building.wallThickness}
            />
            {!mini &&
              w.hangable &&
              label(
                (w.start.x + w.end.x) / 2 + w.normal.x * 750,
                (w.start.z + w.end.z) / 2 + w.normal.z * 750,
                w.name.split(' · ')[0],
              )}
          </g>
        ))}
      {!mini && showDimensions && (
        <g className="dimension-lines" fill="none" stroke="#9ca795" strokeWidth="24">
          <path
            d={`M0 -650V-1600H${b.mainWidth}V-650 M${x} ${b.length + 700}V${b.length + 1700}H${b.mainWidth}V${b.length + 700} M${b.mainWidth + 650} 0H${b.mainWidth + 1800}V${b.length}H${b.mainWidth + 650}`}
          />
          {label(b.mainWidth / 2, -2000, `${format(b.mainWidth)} mm`)}
          {label((x + b.mainWidth) / 2, b.length + 2500, `${format(b.overallWidth)} mm`)}
          {label(b.mainWidth + 2600, b.length / 2, `${format(b.length)} mm *`, 90)}
        </g>
      )}
      {compare?.partitions.map((p) => part(p, true))}
      {displayParts.map((p) => part(p))}
      {compare && compareFaces.map((face) => lineFace(face, compare, true))}
      {faces.map((face) => lineFace(face, layout))}
      {compare?.steelFrames?.map((f) => steel(f, true))}
      {layout.steelFrames?.map((f) => steel(f))}
      {compare?.sceneObjects?.map((o) => sceneObject(o, true))}
      {layout.sceneObjects.map((o) => o.supportId == null && sceneObject(o))}
      {layout.sceneObjects.map((o) => o.supportId != null && sceneObject(o))}
      {compare?.placements.map((p) => art(p, true))}
      {layout.placements.map((p) => art(p))}
      {!mini &&
        placingPartition &&
        partitionPreview?.partition &&
        part(partitionPreview.partition, false, true)}
      {!mini &&
        (
          placementPreview?.placements ||
          (placementPreview?.placement ? [placementPreview.placement] : [])
        ).map((p) => {
          const a = project.artworks.find((a) => a.id === p.artworkId),
            w = ws.find((w) => w.id === p.wallId);
          if (!a || !w) return null;
          const x = w.start.x + w.tangent.x * p.s + w.normal.x * 140,
            z = w.start.z + w.tangent.z * p.s + w.normal.z * 140;
          return (
            <line
              key={p.id}
              data-preview-placement-id={p.id}
              data-preview-bottom={p.bottom}
              className="plan-placement-preview"
              pointerEvents="none"
              x1={x - (w.tangent.x * a.width) / 2}
              y1={z - (w.tangent.z * a.width) / 2}
              x2={x + (w.tangent.x * a.width) / 2}
              y2={z + (w.tangent.z * a.width) / 2}
              stroke={placementPreview.valid ? '#468950' : '#d14935'}
              strokeWidth="280"
              strokeDasharray="160 80"
            />
          );
        })}
      {camera && (
        <g pointerEvents="none">
          <circle
            cx={camera.x}
            cy={camera.z}
            r={mini ? 400 : 260}
            fill="#bd8849"
            stroke="#fff"
            strokeWidth="100"
          />
          <circle
            cx={camera.x}
            cy={camera.z}
            r={mini ? 900 : 600}
            fill="none"
            stroke="#bd8849"
            strokeWidth="40"
            opacity=".4"
          />
        </g>
      )}
      {!mini && (
        <g className="plan-north" pointerEvents="none">
          <path
            d={`M${x - 1400} 2200v-1500l-250 400m250-400l250 400`}
            fill="none"
            stroke="#79866e"
            strokeWidth="45"
          />
          {label(x - 1400, 3000, '真北 / N')}
        </g>
      )}
      {showCustomDimensions &&
        dimensionLines.map((line) => (
          <DimensionMark
            key={line.id}
            line={line}
            start={planDimensionPoint(line.start)}
            end={planDimensionPoint(line.end)}
            scale={dimensionScale}
            interactive
          />
        ))}
      {showCustomDimensions &&
        dimensionTool &&
        (() => {
          const start = dimensionTool.start;
          const end = dimensionPreview;
          const line = start && end && { start, end };
          if (line && dimensionLength(line))
            return (
              <DimensionMark
                line={line}
                start={planDimensionPoint(start)}
                end={planDimensionPoint(end)}
                scale={dimensionScale}
                draft
              />
            );
          const dot = end || start;
          return dot && <DimensionDot point={planDimensionPoint(dot)} scale={dimensionScale} />;
        })()}
    </svg>
  );
}
