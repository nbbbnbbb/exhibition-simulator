import { walls, fitPlacement, inFloor, mm } from './domain.js';
import { inventoryProblem, quantityLimit, placedCount, placementProblem } from './catalog.js';
import {
  anchorPlacement,
  fitWallArea,
  fitsWall,
  sameWallSurface,
  wallCoordinate,
} from './wallSurfaces.js';

const active = (project) => project.layouts.find((l) => l.id === project.activeLayoutId);
const wallMap = (project, layout, rails = project.rails) =>
  new Map(walls(project.building, layout.partitions, rails).map((wall) => [wall.id, wall]));
export const placementImage = (placement, artwork) => placement?.image ?? artwork.image;

export function overlapProblem(
  project,
  placement,
  layout = active(project),
  ws = wallMap(project, layout),
) {
  const art = project.artworks.find((a) => a.id === placement.artworkId);
  const wall = ws.get(placement.wallId);
  for (const other of layout.placements) {
    const otherWall = ws.get(other.wallId);
    if (other.id === placement.id || !sameWallSurface(wall, otherWall)) continue;
    const a = project.artworks.find((a) => a.id === other.artworkId);
    if (
      a &&
      Math.abs(placement.s - wallCoordinate(other.s, otherWall, wall)) <
        (art.width + a.width) / 2 &&
      placement.bottom < other.bottom + a.height &&
      other.bottom < placement.bottom + art.height
    )
      return `「${a.title}」と重なります。空いている位置を選んでください`;
  }
  return '';
}

// Old placements with size warnings can still be edited. Protect placements
// that were supported by the continuous face and actually used another panel.
export function unsupportedBridgedPlacements(
  project,
  layout,
  nextPartitions,
  nextRails = project.rails,
) {
  if (!layout.placements.length) return [];
  const before = wallMap(project, layout);
  if (![...before.values()].some((wall) => wall.surface)) return [];
  const after = wallMap(project, { partitions: nextPartitions }, nextRails);
  return layout.placements.filter((placement) => {
    const wall = before.get(placement.wallId);
    if (!wall?.surface) return false;
    const art = project.artworks.find((artwork) => artwork.id === placement.artworkId);
    const single = { ...wall, surface: undefined };
    if (!art || fitsWall(single, placement, art) || !fitsWall(wall, placement, art)) return false;
    const next = after.get(placement.wallId);
    return !next || !fitsWall(next, placement, art);
  });
}

export function movedSurfaceOverlap(project, layout, partitions, rails = project.rails) {
  if (!layout.placements.length) return '';
  const afterLayout = { ...layout, partitions };
  const after = wallMap(project, afterLayout, rails);
  if (![...after.values()].some((wall) => wall.surface)) return '';
  const before = wallMap(project, layout);
  for (const placement of layout.placements) {
    const previous = before.get(placement.wallId);
    const next = after.get(placement.wallId);
    if (!previous || !next?.surface) continue;
    if (
      previous.start.x === next.start.x &&
      previous.start.z === next.start.z &&
      previous.normal.x === next.normal.x &&
      previous.normal.z === next.normal.z &&
      previous.tangent.x === next.tangent.x &&
      previous.tangent.z === next.tangent.z
    )
      continue;
    const problem = overlapProblem(project, placement, afterLayout, after);
    if (problem && !overlapProblem(project, placement, layout, before)) return problem;
  }
  return '';
}
export function previewPlacement(project, artworkId, candidate) {
  const art = project.artworks.find((a) => a.id === artworkId);
  try {
    if (!art) throw new Error('作品が見つかりません');
    const layout = active(project);
    const fitted = fitPlacement(
      { ...candidate, artworkId },
      art,
      project.building,
      layout.partitions,
      project.rails,
    );
    const ws = wallMap(project, layout);
    const placement = anchorPlacement(fitted, ws.get(fitted.wallId));
    const message =
      inventoryProblem(art, layout.placements) || overlapProblem(project, placement, layout, ws);
    return { placement, valid: !message, message };
  } catch (err) {
    return { placement: null, valid: false, message: err.message };
  }
}
export function newPlacement(project, artworkId, candidate) {
  const result = previewPlacement(project, artworkId, candidate);
  if (!result.valid) throw new Error(result.message);
  return result.placement;
}
export function artworkBatchDimensions(art, options) {
  const count = options?.count ?? 1,
    columns = options?.columns ?? 1,
    gapX = options?.gapX ?? 0,
    gapY = options?.gapY ?? 0;
  if (!Number.isInteger(count) || count < 1 || count > 10000)
    throw new Error('追加する点数は1〜10,000の整数で指定してください');
  if (!Number.isInteger(columns) || columns < 1 || columns > count)
    throw new Error('列数は1から追加する点数までの整数で指定してください');
  if (![gapX, gapY].every((v) => Number.isInteger(v) && v >= 0 && v <= 100000))
    throw new Error('間隔は0〜100,000 mmの整数で指定してください');
  const rows = Math.ceil(count / columns);
  return {
    count,
    columns,
    rows,
    gapX,
    gapY,
    width: art.width * columns + gapX * (columns - 1),
    height: art.height * rows + gapY * (rows - 1),
  };
}
export function previewArtworkAddition(project, artworkId, candidate, options) {
  if (!options) return previewPlacement(project, artworkId, candidate);
  let placements = [];
  try {
    const art = project.artworks.find((a) => a.id === artworkId);
    if (!art) throw new Error('作品が見つかりません');
    const problem = placementProblem(art);
    if (problem) throw new Error(problem);
    const layout = active(project),
      size = artworkBatchDimensions(art, options),
      limit = quantityLimit(art);
    if (limit === null || placedCount(art, layout.placements) + size.count > limit)
      throw new Error('追加する点数が残りの数量を超えています');
    const ws = wallMap(project, layout);
    const wall = ws.get(candidate.wallId);
    if (!wall?.hangable) throw new Error('展示可能な壁面を選んでください');
    if (!Number.isFinite(candidate.s) || !Number.isFinite(candidate.bottom))
      throw new Error('追加先の座標が不正です');
    const direction = Math.sign(wall.tangent.x * wall.normal.z - wall.tangent.z * wall.normal.x);
    const span = (size.columns - 1) * (art.width + size.gapX);
    const start = { s: mm(candidate.s - span / 2), bottom: mm(candidate.bottom) };
    const fitted = fitWallArea(
      wall,
      {
        left: -art.width / 2,
        right: span + art.width / 2,
        bottom: 0,
        top: size.height,
      },
      start.s,
      start.bottom,
    );
    const { s: startS, bottom } = fitted || start;
    placements = Array.from({ length: size.count }, (_, index) =>
      anchorPlacement(
        {
          id: `preview-${index}`,
          artworkId,
          wallId: wall.id,
          s:
            startS +
            (direction < 0 ? size.columns - 1 - (index % size.columns) : index % size.columns) *
              (art.width + size.gapX),
          bottom:
            bottom + (size.rows - 1 - Math.floor(index / size.columns)) * (art.height + size.gapY),
        },
        wall,
      ),
    );
    const message = !fitted
      ? '行列全体が壁面に収まりません。点数・列数・間隔を変更してください'
      : placements.map((p) => overlapProblem(project, p, layout, ws)).find(Boolean) || '';
    return {
      placement: placements[0],
      placements,
      anchor: { wallId: wall.id, s: startS + span / 2, bottom },
      valid: !message,
      message,
    };
  } catch (error) {
    return { placement: null, placements, valid: false, message: error.message };
  }
}
export function newArtworkBatch(project, artworkId, candidate, options, ids) {
  const result = previewArtworkAddition(project, artworkId, candidate, options);
  if (!result.valid) throw new Error(result.message);
  const placements = result.placements || [result.placement];
  if (ids.length !== placements.length || new Set(ids).size !== ids.length)
    throw new Error('追加する作品の配置IDが不正です');
  return placements.map((p, index) => ({ ...p, id: ids[index] }));
}
export function previewMove(project, placementId, candidate, placementIds = [placementId]) {
  const layout = active(project),
    original = layout.placements.find((p) => p.id === placementId);
  try {
    if (!original) throw new Error('移動する作品が見つかりません');
    const ids = [...new Set(placementIds)];
    if (!ids.includes(placementId)) throw new Error('つかんだ作品を移動対象に含めてください');
    const originals = ids.map((id) => layout.placements.find((p) => p.id === id));
    if (originals.some((p) => !p)) throw new Error('移動する作品が見つかりません');
    const ws = wallMap(project, layout);
    const source = ws.get(original.wallId);
    if (ids.length > 1 && originals.some((p) => !sameWallSurface(ws.get(p.wallId), source)))
      throw new Error('まとめて移動する作品は同じ壁面から選択してください');
    const target = ws.get(candidate.wallId ?? original.wallId);
    if (!target?.hangable) throw new Error('展示可能な壁面を選んでください');
    const facing = (w) => w.tangent.x * w.normal.z - w.tangent.z * w.normal.x;
    const direction = source ? Math.sign(facing(source) * facing(target)) : 1;
    const entries = originals.map((p) => {
      const art = project.artworks.find((a) => a.id === p.artworkId);
      const problem = placementProblem(art);
      if (problem) throw new Error(problem);
      const relativeS = source ? wallCoordinate(p.s, ws.get(p.wallId), source) - original.s : 0;
      return { p, art, ds: mm(relativeS * direction), db: p.bottom - original.bottom };
    });
    // Clamp one common translation, never individual works. Integer limits also
    // account for odd frame widths and keep every relative offset unchanged.
    const bounds = {
      left: Math.min(...entries.map(({ art, ds }) => ds - art.width / 2)),
      right: Math.max(...entries.map(({ art, ds }) => ds + art.width / 2)),
      bottom: Math.min(...entries.map(({ db }) => db)),
      top: Math.max(...entries.map(({ art, db }) => db + art.height)),
    };
    const initialS = sameWallSurface(source, target)
      ? wallCoordinate(original.s, source, target)
      : original.s;
    const s = mm(candidate.s ?? initialS),
      bottom = mm(candidate.bottom ?? original.bottom);
    if (!Number.isFinite(s) || !Number.isFinite(bottom)) throw new Error('移動先の座標が不正です');
    const fitted = fitWallArea(target, bounds, s, bottom);
    if (!fitted) throw new Error('作品全体が壁面に収まりません。より広い壁面を選んでください');
    const placements = entries.map(({ p, ds, db }) =>
      anchorPlacement(
        {
          ...p,
          wallId: target.id,
          s: fitted.s + ds,
          bottom: fitted.bottom + db,
        },
        target,
      ),
    );
    const changed = new Map(placements.map((p) => [p.id, p]));
    const nextLayout = {
      ...layout,
      placements: layout.placements.map((p) => changed.get(p.id) || p),
    };
    const message =
      placements.map((p) => overlapProblem(project, p, nextLayout, ws)).find(Boolean) || '';
    return { placement: changed.get(placementId), placements, valid: !message, message };
  } catch (err) {
    return { placement: null, placements: [], valid: false, message: err.message };
  }
}
export function movedPlacements(project, placementId, candidate, placementIds = [placementId]) {
  const result = previewMove(project, placementId, candidate, placementIds);
  if (!result.valid) throw new Error(result.message);
  return result.placements;
}
export function movedPlacement(project, placementId, candidate) {
  const result = previewMove(project, placementId, candidate);
  if (!result.valid) throw new Error(result.message);
  return result.placement;
}
export function pickPlanWall(project, point, tolerance) {
  let nearest = null;
  const layout = active(project);
  for (const wall of walls(project.building, layout.partitions, project.rails)) {
    const s = Math.max(
      0,
      Math.min(
        wall.length,
        (point.x - wall.start.x) * wall.tangent.x + (point.z - wall.start.z) * wall.tangent.z,
      ),
    );
    const dx = point.x - wall.start.x - wall.tangent.x * s,
      dz = point.z - wall.start.z - wall.tangent.z * s;
    if (dx * wall.normal.x + dz * wall.normal.z < -1) continue;
    const distance = Math.hypot(dx, dz);
    if (distance <= tolerance && (!nearest || distance < nearest.distance))
      nearest = { wall, s, distance };
  }
  return nearest;
}
// Enforce every addition path (including wall duplication), while allowing old
// over-limit plans to open, move, or remove their existing works without data loss.
export function assertInventoryChange(before, next) {
  for (const layout of next.layouts) {
    const previous = before.layouts.find((l) => l.id === layout.id);
    for (const art of next.artworks) {
      const count = placedCount(art, layout.placements),
        limit = quantityLimit(art);
      const oldArt = before.artworks.find((a) => a.id === art.id);
      const oldCount = previous ? placedCount(art, previous.placements) : 0;
      const limitReduced =
        oldArt &&
        ((limit === null && quantityLimit(oldArt) !== null) ||
          (limit !== null && (quantityLimit(oldArt) === null || limit < quantityLimit(oldArt))));
      if ((limit === null ? count > 0 : count > limit) && (count > oldCount || limitReduced))
        throw new Error(
          `${art.title}：${layout.name}に${count}点配置中です。数量${limit ?? '未定'}を超える追加・数量の減少はできません`,
        );
    }
    if (previous) {
      const ws = wallMap(next, layout);
      for (const placement of layout.placements) {
        const old = previous.placements.find((p) => p.id === placement.id);
        if (
          old &&
          old.wallId === placement.wallId &&
          old.s === placement.s &&
          old.bottom === placement.bottom
        )
          continue;
        const problem = overlapProblem(next, placement, layout, ws);
        if (problem) throw new Error(problem);
      }
    }
  }
}
// Coordinates are millimetres. Surface normals face into the usable room.
export function pickWall(project, origin, direction) {
  const layout = active(project),
    b = project.building;
  let nearest = null;
  for (const wall of walls(b, layout.partitions, project.rails)) {
    const dot = direction.x * wall.normal.x + direction.z * wall.normal.z;
    if (dot >= -1e-8) continue;
    const distance =
      ((wall.start.x - origin.x) * wall.normal.x + (wall.start.z - origin.z) * wall.normal.z) / dot;
    if (distance < 0 || (nearest && distance >= nearest.distance)) continue;
    const point = {
      x: origin.x + direction.x * distance,
      y: origin.y + direction.y * distance,
      z: origin.z + direction.z * distance,
    };
    const s = (point.x - wall.start.x) * wall.tangent.x + (point.z - wall.start.z) * wall.tangent.z;
    if (s < 0 || s > wall.length || point.y < 0 || point.y > wall.height) continue;
    // Do not select a wall through the floor or the estimated solid column.
    if (direction.y < 0) {
      const t = -origin.y / direction.y;
      if (
        t > 0 &&
        t < distance &&
        inFloor(origin.x + direction.x * t, origin.z + direction.z * t, b)
      )
        continue;
    }
    nearest = { wall, point, s, distance };
  }
  if (!nearest) return null;
  // The interior column is opaque, even though it is not a hanging surface.
  const min = { x: -b.columnSize, y: 0, z: b.length - 4970 - b.columnSize },
    max = { x: 0, y: b.height, z: b.length - 4970 };
  let near = 0,
    far = nearest.distance;
  for (const axis of ['x', 'y', 'z']) {
    if (Math.abs(direction[axis]) < 1e-9) {
      if (origin[axis] < min[axis] || origin[axis] > max[axis]) {
        near = Infinity;
        break;
      }
    } else {
      const a = (min[axis] - origin[axis]) / direction[axis],
        z = (max[axis] - origin[axis]) / direction[axis];
      near = Math.max(near, Math.min(a, z));
      far = Math.min(far, Math.max(a, z));
    }
  }
  return near <= far ? null : nearest;
}
