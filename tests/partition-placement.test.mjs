import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, partitionGeometry, validateProject } from '../src/domain.js';
import {
  assertPartitionClear,
  pickPartitionRail,
  previewPartition,
  previewPartitionMove,
} from '../src/partitionPlacement.js';

function addWall(project, railId, s, changes = {}) {
  const parts = project.layouts.find((layout) => layout.id === project.activeLayoutId).partitions;
  const partition = {
    id: `wall-${parts.length}`,
    name: '可動壁 A',
    railId,
    s,
    width: 3000,
    height: 5000,
    thickness: 200,
    ...changes,
  };
  parts.push(partition);
  return partition;
}

test('別ラインに移すプレビューは壁のID・実寸を維持し、ライン外では確定できない', () => {
  const project = createProject();
  const initial = previewPartition(project, { railId: 'rail-cross-3', s: 3200 }).partition;
  const vertical = project.rails.find((r) => r.id === 'rail-centre');
  const point = { x: vertical.x1, z: vertical.z1 + 4803 };
  const result = previewPartitionMove(project, initial, point, 20, { fine: true });
  assert.deepEqual(result, {
    partition: { ...initial, railId: vertical.id, s: 4803 },
    valid: true,
    message: '',
  });
  assert.equal(initial.railId, 'rail-cross-3');
  assert.deepEqual(
    previewPartitionMove(project, initial, { ...point, x: point.x + 1250 }, 20, {
      fine: true,
      pointer: point,
    }),
    result,
  );
  assert.equal(previewPartitionMove(project, initial, { x: -10000, z: 0 }, 20).valid, false);
});

test('指したラインを距離で選び、水平・垂直・反転ラインの起点距離を求める', () => {
  const rails = [
    { id: 'horizontal', x1: 0, z1: 1000, x2: 8000, z2: 1000 },
    { id: 'vertical', x1: 4000, z1: 0, x2: 4000, z2: 12000 },
    { id: 'reversed', x1: 8000, z1: 9000, x2: 0, z2: 9000 },
  ];
  assert.deepEqual(pickPartitionRail(rails, { x: 3200, z: 1010 }, 20), {
    railId: 'horizontal',
    s: 3200,
    distance: 10,
  });
  assert.deepEqual(pickPartitionRail(rails, { x: 4008, z: 6500 }, 20), {
    railId: 'vertical',
    s: 6500,
    distance: 8,
  });
  assert.deepEqual(pickPartitionRail(rails, { x: 2500, z: 9000 }, 20), {
    railId: 'reversed',
    s: 5500,
    distance: 0,
  });
  assert.equal(pickPartitionRail(rails, { x: 2000, z: 4000 }, 20), null);
  assert.equal(pickPartitionRail(rails, { x: -1000, z: 1000 }, 20), null);
  assert.equal(pickPartitionRail(rails, { x: NaN, z: 1000 }, 20), null);
});

test('プレビューはプロジェクトを変更せず、10 mm・Altの1 mm単位で配置する', () => {
  const project = createProject();
  const before = structuredClone(project);
  const candidate = { railId: 'rail-cross-3', s: 3204.3 };
  const preview = previewPartition(project, candidate);
  assert.equal(preview.valid, true);
  assert.equal(preview.partition.s, 3200);
  assert.equal(preview.partition.width, 2700);
  assert.equal(preview.partition.height, 5000);
  assert.equal(preview.partition.thickness, 200);
  assert.equal(previewPartition(project, candidate, true).partition.s, 3204);
  assert.deepEqual(project, before);
});

test('壁の幅をライン内に収め、指した縦ラインの向きに合わせる', () => {
  const project = createProject();
  assert.equal(previewPartition(project, { railId: 'rail-cross-3', s: 5 }).partition.s, 1350);
  const result = previewPartition(project, { railId: 'rail-centre', s: 20000 });
  assert.equal(result.valid, true);
  assert.equal(partitionGeometry(result.partition, project.rails).tangent.x, 0);
  const rail = project.rails.find((r) => r.id === 'rail-cross-3');
  assert.equal(
    previewPartition(project, { railId: rail.id, s: 100000 }).partition.s,
    rail.x2 - rail.x1 - 1350,
  );
});

test('短すぎるライン・天井高不足は赤いプレビュー用の無効結果となり、ライン外は消える', () => {
  const project = createProject();
  project.rails.push({ id: 'short', x1: 2000, z1: 6000, x2: 4000, z2: 6000 });
  assert.equal(previewPartition(project, { railId: 'short', s: 1000 }).valid, false);
  project.building.height = 4500;
  const low = previewPartition(project, { railId: 'rail-cross-3', s: 4000 });
  assert.equal(low.valid, false);
  assert.ok(low.partition);
  assert.match(low.message, /天井高/);
  for (const candidate of [
    null,
    { railId: 'missing', s: 4000 },
    { railId: 'rail-cross-3', s: NaN },
  ]) {
    assert.equal(previewPartition(project, candidate).partition, null);
    assert.equal(previewPartition(project, candidate).valid, false);
  }
});

test('同一直線で端同士が接する位置に吸着し、重なる位置では確定できない', () => {
  const project = createProject();
  const railId = 'rail-cross-3';
  const wall = addWall(project, railId, 3300);
  const overlap = previewPartition(project, { railId, s: 5700 });
  assert.equal(overlap.valid, false);
  assert.equal(overlap.partition.s, 5700);
  assert.match(overlap.message, /可動壁 A/);
  assert.throws(() => assertPartitionClear(project, overlap.partition), /重なる/);
  for (const s of [6000, 6150, 6300]) {
    const result = previewPartition(project, { railId, s });
    assert.equal(result.valid, true);
    assert.equal(result.partition.s, 6150);
    assert.doesNotThrow(() => assertPartitionClear(project, result.partition));
  }
  assert.doesNotThrow(() => assertPartitionClear(project, wall, wall.id));
});

test('交差するラインでは厚みの側面へ吸着し、交差したままの移動を拒否する', () => {
  const project = createProject();
  const horizontal = project.rails.find((rail) => rail.id === 'rail-cross-3');
  const vertical = project.rails.find((rail) => rail.id === 'rail-centre');
  addWall(project, horizontal.id, vertical.x1, { thickness: 350 });
  const moving = addWall(project, vertical.id, 20000);
  const contactZ = horizontal.z1 + 175 + moving.width / 2;
  const point = (z) => ({ x: vertical.x1, z });
  const near = previewPartitionMove(project, moving, point(contactZ - 50), 20);
  assert.equal(near.valid, true);
  assert.equal(near.partition.s, contactZ - vertical.z1);
  const crossingZ = horizontal.z1 + 250;
  const crossing = previewPartitionMove(project, moving, point(crossingZ), 20, { fine: true });
  assert.equal(crossing.valid, false);
  assert.equal(crossing.partition.s, crossingZ - vertical.z1);
  const beyond = previewPartitionMove(project, moving, point(horizontal.z1 - 2500), 20);
  assert.equal(beyond.valid, true);
});

test('既存壁の内側の面に吸着し、開口部の空間は壁として扱わない', () => {
  const project = createProject();
  const railId = 'rail-cross-3';
  assert.equal(previewPartition(project, { railId, s: 1490 }).partition.s, 1350);
  assert.equal(
    previewPartition(project, { railId, s: 7510 }).partition.s,
    project.building.mainWidth - 1350,
  );
  const openingRail = project.rails.find((rail) => rail.id === 'rail-cross-1');
  assert.ok(openingRail.z1 > project.building.eastDoorAt);
  assert.ok(openingRail.z1 < project.building.eastDoorAt + project.building.eastDoorWidth);
  assert.equal(previewPartition(project, { railId: openingRail.id, s: 7510 }).partition.s, 7510);
});

test('逆方向のラインと奇数幅でも重ならない最も近い1 mm単位の位置に吸着する', () => {
  const project = createProject();
  const rail = project.rails.find((rail) => rail.id === 'rail-cross-3');
  project.rails.push({ ...rail, id: 'reverse', x1: rail.x2, x2: rail.x1 });
  addWall(project, rail.id, 3300, { width: 3001 });
  const result = previewPartition(project, { railId: 'reverse', s: 2700 });
  assert.equal(result.valid, true);
  assert.equal(result.partition.s, rail.x2 - 6151);
});

test('既に重なっている旧データは開けて、壁を重ならない場所へ移せる', () => {
  const project = createProject();
  const rail = project.rails.find((rail) => rail.id === 'rail-cross-3');
  addWall(project, rail.id, 3300);
  const moving = addWall(project, rail.id, 5700);
  assert.doesNotThrow(() => validateProject(project));
  assert.equal(previewPartitionMove(project, moving, { x: 6500, z: rail.z1 }, 20).valid, true);
  assert.equal(previewPartitionMove(project, moving, { x: 5500, z: rail.z1 }, 20).valid, false);
});
