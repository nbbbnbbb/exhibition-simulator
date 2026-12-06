import * as THREE from 'three';
import { dimensionLength, dimensionPoint } from './dimensionLines.js';
import { isVisibleHit } from './objectPicking.js';

const toWorld = (point) => new THREE.Vector3(...point.map((value) => value / 1000));
const toMillimeters = (point) => point.toArray().map((value) => value * 1000);

export function createDimensionPicker(camera, canvas, roots) {
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const edgeCache = new WeakMap();
  const surfaceAt = ({ x, y }, rect) => {
    pointer.set(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2);
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects(roots, true).find((hit) => {
      if (!hit.object.isMesh || !isVisibleHit(hit)) return false;
      for (let node = hit.object; node; node = node.parent)
        if (node.userData.editorOnly || node.userData.uiOnly) return false;
      const material = Array.isArray(hit.object.material)
        ? hit.object.material[hit.face?.materialIndex]
        : hit.object.material;
      return material?.colorWrite !== false && material?.opacity > 0;
    });
  };
  const targetsFor = (hits) => {
    const targets = { points: [], edges: [] };
    const seen = new Map();
    const position = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    for (const { object, instanceId } of hits.filter(Boolean)) {
      if (!seen.has(object)) seen.set(object, new Set());
      if (seen.get(object).has(instanceId)) continue;
      seen.get(object).add(instanceId);
      if (instanceId !== undefined) {
        object.getMatrixAt(instanceId, matrix);
        matrix.premultiply(object.matrixWorld);
      } else matrix.copy(object.matrixWorld);
      let edges = edgeCache.get(object.geometry);
      if (!edges) {
        const outline = new THREE.EdgesGeometry(object.geometry, 25);
        edges = outline.getAttribute('position');
        edgeCache.set(object.geometry, edges);
        outline.dispose();
      }
      const read = (i) =>
        toMillimeters(position.fromBufferAttribute(edges, i).applyMatrix4(matrix));
      for (let i = 0; i < edges.count; i += 2) {
        const a = read(i);
        const b = read(i + 1);
        targets.points.push({ point: a }, { point: b });
        targets.edges.push({ a, b });
      }
    }
    return targets;
  };
  return (event, tool, project) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const cursor = { x: event.clientX, y: event.clientY };
    camera.updateWorldMatrix(true, false);
    ray.near = camera.near;
    ray.far = camera.far;
    for (const group of roots) group.updateMatrixWorld(true);
    const hit = surfaceAt(cursor, rect);
    const viewPlane = tool.start
      ? new THREE.Plane().setFromNormalAndCoplanarPoint(
          camera.getWorldDirection(new THREE.Vector3()),
          toWorld(tool.start),
        )
      : floor;
    const point = hit?.point || ray.ray.intersectPlane(viewPlane, new THREE.Vector3());
    const hits = tool.snap
      ? [
          hit,
          ...[
            [-8, 0],
            [8, 0],
            [0, -8],
            [0, 8],
          ].map(([dx, dy]) => surfaceAt({ x: cursor.x + dx, y: cursor.y + dy }, rect)),
        ]
      : [];
    const targetPoint = point || hits.find(Boolean)?.point;
    if (!targetPoint) return null;
    const raw = toMillimeters(targetPoint);
    const result = dimensionPoint(raw, tool, tool.snap ? targetsFor(hits) : null, project, cursor);
    if (!result) return null;
    if (!tool.snap) return result;
    // A nearby edge can lie on the back of a model. Check from the edge's own screen position.
    const screen = project(result);
    if (screen.w < camera.near || Math.hypot(screen.x - cursor.x, screen.y - cursor.y) > 13)
      return point ? dimensionPoint(raw, { ...tool, snap: false }) : null;
    const occluder = surfaceAt(screen, rect);
    if (occluder && occluder.distance + 0.004 < ray.ray.origin.distanceTo(toWorld(result)))
      return point ? dimensionPoint(raw, { ...tool, snap: false }) : null;
    return result;
  };
}

export function projectDimensionOverlay(camera, width, height, lines, start, preview) {
  const screen = (point) => {
    const { x, y } = point.applyMatrix4(camera.projectionMatrix);
    return { x: ((x + 1) * width) / 2, y: ((1 - y) * height) / 2 };
  };
  const view = (point) => toWorld(point).applyMatrix4(camera.matrixWorldInverse);
  const near = -camera.near;
  const mark = (line) => {
    const a = view(line.start);
    const b = view(line.end);
    const clipA = a.z > near;
    const clipB = b.z > near;
    if ((clipA && clipB) || (a.z < -camera.far && b.z < -camera.far)) return null;
    if (clipA) a.lerp(b, (near - a.z) / (b.z - a.z));
    if (clipB) b.lerp(a, (near - b.z) / (a.z - b.z));
    return {
      line,
      start: { ...screen(a), clipped: clipA },
      end: { ...screen(b), clipped: clipB },
    };
  };
  const line = start && preview && { start, end: preview };
  const draft = line && dimensionLength(line) ? mark(line) : null;
  const cursor = (preview || start) && view(preview || start);
  return {
    marks: lines.map(mark).filter(Boolean),
    draft,
    dot: !draft && cursor?.z <= near ? screen(cursor) : null,
  };
}

export function pickDimensionMark(marks, x, y) {
  return marks.findLast(({ start, end, line }) => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const squaredLength = dx * dx + dy * dy;
    const t = squaredLength
      ? Math.max(0, Math.min(1, ((x - start.x) * dx + (y - start.y) * dy) / squaredLength))
      : 0;
    const labelWidth = (Math.round(dimensionLength(line)).toLocaleString('ja-JP').length + 3) * 7;
    return (
      Math.hypot(x - (start.x + dx * t), y - (start.y + dy * t)) <= 8 ||
      (Math.abs(x - (start.x + dx / 2)) <= labelWidth / 2 &&
        y >= start.y + dy / 2 - 23 &&
        y <= start.y + dy / 2 - 3)
    );
  })?.line;
}
