import { snapSteelPoint, constrainSteelPoint } from './steelSnapping.js';

export function createDimensionState() {
  return { lines: [], sets: [], activeSetId: '', snap: true, orthogonal: false, visible: true };
}

export function activeDimensionList(state) {
  return state.sets.find((set) => set.id === state.activeSetId) || state;
}

export function dimensionLength({ start, end }) {
  return Math.hypot(...end.map((coordinate, axis) => coordinate - start[axis]));
}

function validPoint(point) {
  return Array.isArray(point) && point.length === 3 && [...point].every(Number.isSafeInteger);
}

function validList(lines) {
  const ids = new Set();
  return (
    Array.isArray(lines) &&
    lines.every((line) => {
      if (
        !line ||
        typeof line.id !== 'string' ||
        !line.id ||
        ids.has(line.id) ||
        !validPoint(line.start) ||
        !validPoint(line.end) ||
        !dimensionLength(line)
      )
        return false;
      ids.add(line.id);
      return true;
    })
  );
}

export function validateDimensionState(layout) {
  const state = layout.dimensionLines ?? createDimensionState();
  if (
    !validList(state.lines) ||
    !['snap', 'orthogonal', 'visible'].every((key) => typeof state[key] === 'boolean') ||
    !Array.isArray(state.sets) ||
    new Set(state.sets.map((set) => set?.id)).size !== state.sets.length ||
    !state.sets.every(
      (set) =>
        typeof set?.id === 'string' &&
        set.id &&
        typeof set.name === 'string' &&
        set.name.trim() &&
        set.name.length <= 200 &&
        validList(set.lines),
    ) ||
    !(state.activeSetId === '' || state.sets.some((set) => set.id === state.activeSetId))
  )
    throw new Error('寸法線データが不正です');
  layout.dimensionLines = state;
}

export function dimensionPoint(raw, tool, targets, project, cursor, axes = [0, 1, 2]) {
  if (!raw || !raw.every(Number.isFinite)) return null;
  const point = raw.map(Math.round);
  let constraint = null;
  if (tool.orthogonal && tool.start) {
    const axis = axes.reduce((best, i) =>
      Math.abs(raw[i] - tool.start[i]) > Math.abs(raw[best] - tool.start[best]) ? i : best,
    );
    constraint = { origin: tool.start, axes: [axis] };
  }
  const snap =
    tool.snap && targets && snapSteelPoint(point, targets, project, { cursor, constraint });
  return (snap?.point || constrainSteelPoint(point, constraint)).map((value) =>
    value === 0 ? 0 : value,
  );
}

export function addDimensionEdges(targets, vertices, label, closed = true) {
  for (const point of vertices) targets.points.push({ point, label });
  for (let i = 1; i < vertices.length; i++)
    targets.edges.push({ a: vertices[i - 1], b: vertices[i], label });
  if (closed && vertices.length > 2)
    targets.edges.push({ a: vertices.at(-1), b: vertices[0], label });
}
