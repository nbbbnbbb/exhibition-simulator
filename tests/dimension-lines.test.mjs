import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createProject, validateProject } from '../src/domain.js';
import {
  activeDimensionList,
  addDimensionEdges,
  dimensionLength,
  dimensionPoint,
} from '../src/dimensionLines.js';
import {
  createDimensionPicker,
  pickDimensionMark,
  projectDimensionOverlay,
} from '../src/dimensionScene.js';

test('旧プランから移行し、3Dの実寸と作業中・名前付きの一覧を独立して保存する', () => {
  const project = createProject();
  delete project.layouts[0].dimensionLines;
  const state = validateProject(project).layouts[0].dimensionLines;
  assert.deepEqual(state.lines, []);
  const line = { id: 'test', start: [-300, 0, 10], end: [0, 400, 10] };
  state.lines.push(line);
  state.sets.push({ id: 'walls', name: '壁の寸法', lines: structuredClone(state.lines) });
  state.activeSetId = 'walls';
  state.lines.length = 0;
  const restored = validateProject(JSON.parse(JSON.stringify(project))).layouts[0].dimensionLines;
  assert.equal(dimensionLength(activeDimensionList(restored).lines[0]), 500);
  assert.equal(restored.lines.length, 0);
  restored.sets[0].lines[0].end = line.start;
  assert.throws(
    () =>
      validateProject({
        ...project,
        layouts: [{ ...project.layouts[0], dimensionLines: restored }],
      }),
    /寸法線データ/,
  );
  state.activeSetId = 'missing';
  assert.throws(() => validateProject(project), /寸法線データ/);
});

test('スナップなしの自由点、直交軸、辺と直交軸の交点を区別する', () => {
  const targets = { points: [], edges: [] };
  addDimensionEdges(
    targets,
    [
      [100, 0, -30],
      [100, 0, 30],
    ],
    '壁',
  );
  const project = ([x, , z]) => ({ x, y: z });
  const start = [0, 0, 0];
  assert.deepEqual(dimensionPoint([98.3, 0, 4.2], { snap: false }, targets, project), [98, 0, 4]);
  assert.deepEqual(dimensionPoint([98, 0, 4], { snap: true }, targets, project), [100, 0, 4]);
  assert.deepEqual(
    dimensionPoint([98, 0, 4], { start, orthogonal: true }, targets, project),
    [98, 0, 0],
  );
  assert.deepEqual(
    dimensionPoint([98, 0, 4], { start, orthogonal: true, snap: true }, targets, project),
    [100, 0, 0],
  );
  assert.deepEqual(dimensionPoint([3, 500, 20], { start, orthogonal: true }), [0, 500, 0]);
  assert.deepEqual(dimensionPoint([12, -0.001, 30], {}), [12, 0, 30]);
});

test('3Dの表示中の物体端に吸着し、視点手前を横切る寸法線も表示して選択できる', () => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.03, 250);
  camera.position.set(0, 0, 4);
  camera.updateMatrixWorld();
  const width = 600;
  const height = 600;
  const project = (point) => {
    const world = new THREE.Vector3(...point.map((value) => value / 1000));
    const w = -world.clone().applyMatrix4(camera.matrixWorldInverse).z;
    world.project(camera);
    return { x: ((world.x + 1) * width) / 2, y: ((1 - world.y) * height) / 2, depth: world.z, w };
  };
  project.near = camera.near;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width, height }) };
  const pick = createDimensionPicker(camera, canvas, [mesh]);
  const edge = [500, 500, 500];
  const cursor = project(edge);
  const pointer = { clientX: cursor.x - 4, clientY: cursor.y + 4 };
  assert.deepEqual(pick(pointer, { snap: true }, project), edge);
  assert.notDeepEqual(pick(pointer, { snap: false }, project), edge);
  mesh.visible = false;
  assert.notDeepEqual(pick(pointer, { snap: true }, project), edge);
  mesh.geometry.dispose();
  mesh.material.dispose();

  const line = { id: 'near', start: [0, 0, 5000], end: [0, 0, 0] };
  const { marks, dot } = projectDimensionOverlay(camera, width, height, [line], null, null);
  assert.equal(dot, null);
  assert.equal(marks[0].start.clipped, true);
  assert.equal(pickDimensionMark(marks, width / 2, height / 2), line);
});
