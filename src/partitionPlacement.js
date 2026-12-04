import { clamp, fitPartition, partitionGeometry, railGeometry, walls } from './domain.js';
import { movedSurfaceOverlap, unsupportedBridgedPlacements } from './artworkPlacement.js';

export const DEFAULT_PARTITION_DIMENSIONS = Object.freeze({
  width: 2700,
  height: 5000,
  thickness: 200,
});

const SNAP_DISTANCE = 200;
const activePartitions = (project) =>
  project.layouts.find((layout) => layout.id === project.activeLayoutId).partitions;

function partitionFootprint(partition, rails) {
  const { x, z, tangent } = partitionGeometry(partition, rails);
  const halfX = (tangent.x ? partition.width : partition.thickness) / 2;
  const halfZ = (tangent.x ? partition.thickness : partition.width) / 2;
  return {
    x: [x - halfX, x + halfX],
    z: [z - halfZ, z + halfZ],
  };
}

function partitionObstacles(project, partition, partitions, movingId) {
  const moving = partitionFootprint({ ...partition, s: 0 }, project.rails);
  // Validated rails are horizontal or vertical, with either traversal direction.
  const { tangent } = partitionGeometry(partition, project.rails);
  const along = tangent.x ? 'x' : 'z';
  const across = tangent.x ? 'z' : 'x';
  const fixedWalls = walls(project.building).map((wall) => ({
    x: [Math.min(wall.start.x, wall.end.x), Math.max(wall.start.x, wall.end.x)],
    z: [Math.min(wall.start.z, wall.end.z), Math.max(wall.start.z, wall.end.z)],
    message: '既存の壁と重なる位置には配置できません',
  }));
  const movableWalls = partitions
    .filter((p) => p.id !== movingId)
    .map((p) => ({
      ...partitionFootprint(p, project.rails),
      message: `「${p.name}」と重なる位置には配置できません`,
    }));
  return [...movableWalls, ...fixedWalls].flatMap((obstacle) => {
    if (moving[across][1] <= obstacle[across][0] || moving[across][0] >= obstacle[across][1])
      return [];
    // Strictly between these bounds the footprints overlap. The bounds touch.
    const near = obstacle[along][0] - moving[along][1];
    const far = obstacle[along][1] - moving[along][0];
    const [lower, upper] = tangent[along] > 0 ? [near, far] : [-far, -near];
    return [{ lower, upper, message: obstacle.message }];
  });
}

function overlapAt(obstacles, s) {
  return obstacles.find(({ lower, upper }) => s > lower && s < upper);
}

export function assertPartitionClear(
  project,
  partition,
  movingId,
  partitions = activePartitions(project),
) {
  const conflict = overlapAt(
    partitionObstacles(project, partition, partitions, movingId),
    partition.s,
  );
  if (conflict) throw new Error(conflict.message);
}

export function partitionArtworkProblem(project, layout, partitions, rails) {
  const [placement] = unsupportedBridgedPlacements(project, layout, partitions, rails);
  const artwork = placement && project.artworks.find((art) => art.id === placement.artworkId);
  return artwork
    ? `壁をまたいでいる「${artwork.title}」を先に移動してください`
    : movedSurfaceOverlap(project, layout, partitions, rails);
}

function fitPartitionPreview(project, partition, movingId) {
  const { building, rails } = project;
  let fitted = partition;
  let fitError;
  try {
    fitted = fitPartition(partition, building, rails);
  } catch (error) {
    fitError = error;
  }
  const obstacles = partitionObstacles(project, fitted, activePartitions(project), movingId);
  let nearest = null;
  let distance = SNAP_DISTANCE;
  for (const { lower, upper } of obstacles) {
    // Round away from the obstacle so odd widths can touch within 1 mm.
    for (const s of [Math.floor(lower), Math.ceil(upper)]) {
      const gap = Math.abs(fitted.s - s);
      if (gap > distance || (nearest && gap === distance) || overlapAt(obstacles, s)) continue;
      try {
        const snapped = fitPartition({ ...fitted, s }, building, rails);
        if (snapped.s === s) {
          nearest = snapped;
          distance = gap;
        }
      } catch {
        // The contact point may lie beyond the usable part of the rail.
      }
    }
  }
  if (nearest) return { partition: nearest, valid: true, message: '' };
  if (fitError) return { partition, valid: false, message: fitError.message };
  const conflict = overlapAt(obstacles, fitted.s);
  return { partition: fitted, valid: !conflict, message: conflict?.message || '' };
}

export function pickPartitionRail(rails, point, tolerance) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z)) return null;
  let nearest = null;
  for (const rail of rails) {
    const { length, tangent } = railGeometry(rail);
    const s = clamp((point.x - rail.x1) * tangent.x + (point.z - rail.z1) * tangent.z, 0, length);
    const distance = Math.hypot(
      point.x - rail.x1 - tangent.x * s,
      point.z - rail.z1 - tangent.z * s,
    );
    if (distance <= tolerance && (!nearest || distance < nearest.distance))
      nearest = { railId: rail.id, s, distance };
  }
  return nearest;
}

// A preview is transient: only the click handler adds it to the project/history.
export function previewPartition(project, candidate, fine = false) {
  if (
    !candidate ||
    !project.rails.some((r) => r.id === candidate.railId) ||
    !Number.isFinite(candidate.s)
  )
    return { partition: null, valid: false, message: '可動壁の配置ラインを指してください' };
  const step = fine ? 1 : 10;
  const partition = {
    id: 'partition-preview',
    name: '可動壁プレビュー',
    railId: candidate.railId,
    s: Math.round(candidate.s / step) * step,
    ...DEFAULT_PARTITION_DIMENSIONS,
  };
  return fitPartitionPreview(project, partition);
}

export function previewPartitionMove(
  project,
  partition,
  point,
  tolerance,
  { fine = false, pointer } = {},
) {
  const pointed = pickPartitionRail(project.rails, pointer, tolerance);
  const rail = pointed
    ? pickPartitionRail(
        project.rails.filter((r) => r.id === pointed.railId),
        point,
        Infinity,
      )
    : pickPartitionRail(project.rails, point, tolerance);
  if (!rail)
    return { partition: null, valid: false, message: '可動壁を配置ラインに重ねてください' };
  const step = fine ? 1 : 10;
  const next = { ...partition, railId: rail.railId, s: Math.round(rail.s / step) * step };
  const result = fitPartitionPreview(project, next, partition.id);
  if (!result.valid) return result;
  const layout = project.layouts.find((item) => item.id === project.activeLayoutId);
  const partitions = layout.partitions.map((p) => (p.id === partition.id ? result.partition : p));
  const message = partitionArtworkProblem(project, layout, partitions);
  return message ? { ...result, valid: false, message } : result;
}
