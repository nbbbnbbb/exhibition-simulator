// Odd panel widths can leave half a millimetre at an end snapped on the 1 mm grid.
const JOINT_TOLERANCE = 0.5;

export const wallSurfaceId = (wall) => wall?.surface?.members[0].id ?? wall?.id;
export const sameWallSurface = (a, b) => !!(a && b && wallSurfaceId(a) === wallSurfaceId(b));
export const wallSurfaceName = (wall) => wall.surface?.name ?? wall.name;

export function wallCoordinate(s, from, to) {
  const x = from.start.x - to.start.x + from.tangent.x * s;
  const z = from.start.z - to.start.z + from.tangent.z * s;
  return x * to.tangent.x + z * to.tangent.z;
}

export function connectedPartitionFaces(faces) {
  const planes = new Map();
  const extended = new Map();
  for (const face of faces) {
    const axis = face.normal.x ? 'z' : 'x';
    const across = axis === 'x' ? 'z' : 'x';
    const key = `${across}:${face.start[across]}:${face.normal[across]}`;
    if (!planes.has(key)) planes.set(key, []);
    planes.get(key).push({
      face,
      start: Math.min(face.start[axis], face.end[axis]),
      end: Math.max(face.start[axis], face.end[axis]),
    });
  }
  for (const intervals of planes.values()) {
    intervals.sort((a, b) => a.start - b.start);
    let chain = [];
    const rememberChain = () => {
      if (chain.length < 2) return;
      const members = chain.map(({ face }) => face);
      const surface = {
        members,
        name: `${members[0].name} ほか ${members.length - 1} 枚`,
        heights: [...new Set(members.map(({ height }) => height))],
      };
      for (const face of members) extended.set(face.id, { ...face, surface });
    };
    for (const interval of intervals) {
      const previous = chain.at(-1);
      if (
        previous &&
        (interval.start < previous.end || interval.start > previous.end + JOINT_TOLERANCE)
      ) {
        rememberChain();
        chain = [];
      }
      chain.push(interval);
    }
    rememberChain();
  }
  return faces.map((face) => extended.get(face.id) || face);
}

function wallRanges(wall, top) {
  if (!wall.surface) return top <= wall.height ? [{ start: 0, end: wall.length }] : [];
  const ranges = [];
  const members =
    wall.tangent.x < 0 || wall.tangent.z < 0
      ? wall.surface.members.toReversed()
      : wall.surface.members;
  for (const member of members) {
    if (member.height < top) continue;
    const a = wallCoordinate(0, member, wall);
    const b = wallCoordinate(member.length, member, wall);
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    const previous = ranges.at(-1);
    if (previous && start <= previous.end + JOINT_TOLERANCE) previous.end = end;
    else ranges.push({ start, end });
  }
  return ranges;
}

export function wallSpan(wall) {
  return wallRanges(wall, 0)[0];
}

export const artworkBounds = (art) => ({
  left: -art.width / 2,
  right: art.width / 2,
  bottom: 0,
  top: art.height,
});

export function fitsWall(wall, placement, artwork) {
  return (
    placement.bottom >= 0 &&
    wallRanges(wall, placement.bottom + artwork.height).some(
      ({ start, end }) =>
        placement.s - artwork.width / 2 >= start && placement.s + artwork.width / 2 <= end,
    )
  );
}

// Fit a rectangle relative to an anchor. At a stepped joint the usable ranges
// depend on the top edge of the artwork or group.
export function fitWallArea(wall, bounds, s, bottom) {
  if (!Number.isFinite(s) || !Number.isFinite(bottom)) return null;
  const minimumBottom = 0 - bounds.bottom;
  const desiredBottom = Math.max(bottom, minimumBottom);
  const desiredTop = desiredBottom + bounds.top;
  const levels = wall.surface
    ? [desiredTop, ...wall.surface.heights.filter((height) => height < desiredTop)]
    : [wall.height];
  let best = null;
  let distance = Infinity;
  for (const top of levels) {
    const fittedBottom = Math.min(desiredBottom, top - bounds.top);
    if (fittedBottom < minimumBottom) continue;
    for (const range of wallRanges(wall, fittedBottom + bounds.top)) {
      const min = Math.ceil(range.start - bounds.left);
      const max = Math.floor(range.end - bounds.right);
      if (min > max) continue;
      const fittedS = Math.min(max, Math.max(min, s));
      const offset = Math.hypot(fittedS - s, fittedBottom - bottom);
      if (offset >= distance) continue;
      best = { s: fittedS || 0, bottom: fittedBottom };
      if (offset === 0) return best;
      distance = offset;
    }
  }
  return best;
}

export function anchorPlacement(placement, wall) {
  if (!wall.surface || (placement.s >= 0 && placement.s <= wall.length)) return placement;
  for (const panel of wall.surface.members) {
    const s = wallCoordinate(placement.s, wall, panel);
    if (Number.isInteger(s) && s >= 0 && s <= panel.length)
      return { ...placement, s, wallId: panel.id };
  }
  // Keep the original anchor when changing panels would lose half a millimetre.
  return placement;
}
