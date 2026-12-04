import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createProject,
  validateProject,
  layoutIssues,
  positionOnWall,
  walls,
} from '../src/domain.js';
import {
  newPlacement,
  previewPlacement,
  assertInventoryChange,
  pickWall,
  previewMove,
  movedPlacement,
  movedPlacements,
  pickPlanWall,
  previewArtworkAddition,
  unsupportedBridgedPlacements,
} from '../src/artworkPlacement.js';
import { arrangeArtworks } from '../src/artworkArrangement.js';
import { previewPartitionMove } from '../src/partitionPlacement.js';
import { wallSurfaceId } from '../src/wallSurfaces.js';
import { inventoryProblem, quantityLimit } from '../src/catalog.js';
import { DEFAULT_LABELS, normalizeLabels, artworkLabelRows } from '../src/artworkLabels.js';
import * as THREE from 'three';
import { clearArtworkLabel, updateArtworkLabels } from '../src/artworkLabels3D.js';
const candidate = (s = 16000, bottom = 1000, wallId = 'west') => ({
  id: crypto.randomUUID(),
  s,
  bottom,
  wallId,
});

function groupProject() {
  const project = createProject();
  Object.assign(project.layouts[0].placements[0], { s: 5000, bottom: 900 });
  Object.assign(project.layouts[0].placements[1], { s: 6500, bottom: 1450 });
  project.layouts[0].placements[2].s = 18000;
  return project;
}
const groupIds = ['p-1', 'p-2'];

function adjoiningWalls() {
  const project = createProject();
  const layout = project.layouts[0];
  const line = project.rails.find((rail) => rail.id === 'rail-cross-3');
  const panel = {
    id: 'left',
    name: '左壁',
    railId: line.id,
    s: 2500,
    width: 3000,
    height: 5000,
    thickness: 200,
  };
  const reversed = { ...line, id: 'reverse', x1: line.x2, x2: line.x1 };
  project.rails.push(reversed);
  const right = { ...panel, id: 'right', name: '右壁', railId: reversed.id, s: line.x2 - 5500 };
  layout.partitions = [panel, right];
  layout.placements = [];
  Object.assign(project.artworks[0], { width: 4200, height: 800, quantity: 3 });
  Object.assign(project.artworks[1], { width: 1000, height: 800, quantity: 5 });
  return { project, layout, line, panel, right };
}

test('逆方向のラインでも接続面をまたいで配置でき、反対面は独立している', () => {
  const { project, layout, line, right } = adjoiningWalls();
  const art = project.artworks[0];
  const z = line.z1 - 100;
  const plan = pickPlanWall(project, { x: 3900, z: z - 2 }, 30);
  const three = pickWall(project, { x: 4100, y: 1500, z: z - 2000 }, { x: 0, y: 0, z: 1 });
  assert.equal(plan.wall.id, 'partition:left:front');
  assert.equal(three.wall.id, 'partition:right:back');
  assert.equal(wallSurfaceId(plan.wall), wallSurfaceId(three.wall));
  const placed = newPlacement(project, art.id, candidate(plan.s, 700, plan.wall.id));
  assert.equal(placed.s, 2900);
  assert.equal(positionOnWall(plan.wall, placed.s, placed.bottom, art).x, 3900);
  layout.placements.push(placed);
  assert.doesNotThrow(() => validateProject(JSON.parse(JSON.stringify(project))));
  assert.doesNotMatch(
    layoutIssues(project)
      .map((issue) => issue.message)
      .join('\n'),
    /壁の範囲外/,
  );
  const otherArt = project.artworks[1];
  assert.match(
    previewPlacement(project, otherArt.id, candidate(three.s, 700, three.wall.id)).message,
    /重なります/,
  );
  assert.equal(
    previewPlacement(project, otherArt.id, candidate(three.s, 700, 'partition:right:front')).valid,
    true,
  );

  const separated = layout.partitions.map((p) => (p.id === right.id ? { ...p, s: p.s - 500 } : p));
  assert.deepEqual(unsupportedBridgedPlacements(project, layout, separated), [placed]);
  const moved = previewPartitionMove(project, right, { x: 6000, z: line.z1 }, 20);
  assert.equal(moved.valid, false);
  assert.match(moved.message, /壁をまたいで/);
  assert.deepEqual(unsupportedBridgedPlacements(project, layout, [layout.partitions[0]]), [placed]);
});

test('高さが異なる接続面では低い壁に収め、離れた壁や曲がり角をまたがない', () => {
  const { project, right, line } = adjoiningWalls();
  right.height = 2000;
  const wide = project.artworks[0];
  const across = previewPlacement(project, wide.id, candidate(2900, 3300, 'partition:left:front'));
  assert.equal(across.valid, true);
  assert.equal(across.placement.bottom, 1200);
  const narrow = previewPlacement(
    project,
    project.artworks[1].id,
    candidate(1200, 3300, 'partition:left:front'),
  );
  assert.equal(narrow.placement.bottom, 3300);
  right.s -= 2;
  assert.equal(
    previewPlacement(project, wide.id, candidate(2900, 700, 'partition:left:front')).valid,
    false,
  );
  project.rails.push({ ...line, id: 'turn', x1: 4100, x2: 4100, z2: line.z1 + 3000 });
  right.railId = 'turn';
  right.s = 1500;
  assert.equal(
    previewPlacement(project, wide.id, candidate(2900, 700, 'partition:left:front')).valid,
    false,
  );
});

test('逆向きの隣接パネルにも一括追加・複数移動・整列を適用する', () => {
  const { project, layout } = adjoiningWalls();
  const art = project.artworks[1];
  const result = previewArtworkAddition(
    project,
    art.id,
    candidate(3000, 700, 'partition:left:front'),
    {
      count: 2,
      columns: 2,
      gapX: 500,
      gapY: 0,
    },
  );
  assert.equal(result.valid, true);
  assert.deepEqual(
    result.placements.map((p) => p.wallId),
    ['partition:right:back', 'partition:left:front'],
  );
  layout.placements = result.placements;
  const ids = layout.placements.map((p) => p.id);
  const moved = previewMove(project, ids[0], { bottom: 900 }, ids);
  assert.equal(moved.valid, true);
  assert.deepEqual(
    moved.placements.map((p) => [p.wallId, p.s]),
    result.placements.map((p) => [p.wallId, p.s]),
  );
  layout.placements[1].bottom = 900;
  const aligned = arrangeArtworks(project, ids, { mode: 'align', alignment: 'top' });
  assert.deepEqual(
    aligned.map((p) => p.bottom),
    [900, 900],
  );
});

test('奇数幅のスナップで生じる0.5 mmの継ぎ目をまたいでも整数座標で保存する', () => {
  const { project, layout, right } = adjoiningWalls();
  right.width = 3001;
  right.s -= 1;
  const placed = newPlacement(
    project,
    project.artworks[0].id,
    candidate(3200, 1000, 'partition:left:front'),
  );
  assert.ok(Number.isInteger(placed.s));
  layout.placements.push(placed);
  assert.doesNotThrow(() => validateProject(project));
});

test('可動壁を別の連続面に移すと作品が重なる場合は壁の移動を拒否する', () => {
  const { project, layout, line, panel } = adjoiningWalls();
  const otherLine = { ...line, id: 'other', z1: line.z1 + 2000, z2: line.z2 + 2000 };
  project.rails.push(otherLine);
  layout.partitions.push({ ...panel, id: 'other', railId: otherLine.id, s: 5500 });
  layout.placements.push(
    newPlacement(project, project.artworks[0].id, candidate(2900, 700, 'partition:left:front')),
    newPlacement(project, project.artworks[1].id, candidate(1000, 700, 'partition:other:front')),
  );
  const preview = previewPartitionMove(project, panel, { x: 2500, z: otherLine.z1 }, 20);
  assert.equal(preview.valid, false);
  assert.match(preview.message, /重なります/);
});

test('複数作品を共通の移動量で動かし、元の選択位置との衝突を除外する', () => {
  const project = groupProject(),
    before = structuredClone(project);
  const result = previewMove(project, 'p-1', { s: 6500, bottom: 1200 }, groupIds);
  assert.equal(result.valid, true);
  assert.deepEqual(
    result.placements.map((p) => [p.id, p.s, p.bottom]),
    [
      ['p-1', 6500, 1200],
      ['p-2', 8000, 1750],
    ],
  );
  assert.deepEqual(project, before, 'preview is never a partial document update');
  const next = structuredClone(project);
  const changes = new Map(
    movedPlacements(project, 'p-1', result.placement, groupIds).map((p) => [p.id, p]),
  );
  next.layouts[0].placements = next.layouts[0].placements.map((p) => changes.get(p.id) || p);
  assert.doesNotThrow(() => assertInventoryChange(project, next));
  assert.deepEqual(next.artworks, project.artworks, 'move does not consume quantities');
  assert.deepEqual(next.layouts[0].placements.slice(2), project.layouts[0].placements.slice(2));
});

test('別の壁へ移動しても正面からの左右順・間隔・高さの差を保つ', () => {
  const project = groupProject();
  const result = movedPlacements(
    project,
    'p-1',
    { wallId: 'east', s: 9000, bottom: 1800 },
    groupIds,
  );
  assert.deepEqual(
    result.map((p) => [p.wallId, p.s, p.bottom]),
    [
      ['east', 9000, 1800],
      ['east', 7500, 2350],
    ],
  );
  const next = structuredClone(project);
  next.layouts[0].placements.splice(0, 2, ...result);
  const back = movedPlacements(next, 'p-1', { wallId: 'west', s: 5000, bottom: 900 }, groupIds);
  assert.deepEqual(back, project.layouts[0].placements.slice(0, 2));
});

test('端・床・天井への制限もグループ全体への同じ平行移動にする', () => {
  const project = groupProject();
  for (const candidate of [
    { s: -10000, bottom: -10000 },
    { s: 100000, bottom: 100000 },
  ]) {
    const result = previewMove(project, 'p-1', candidate, groupIds);
    assert.equal(result.valid, true);
    const [a, b] = result.placements;
    assert.equal(b.s - a.s, 1500);
    assert.equal(b.bottom - a.bottom, 550);
    for (const p of result.placements) {
      const art = project.artworks.find((a) => a.id === p.artworkId);
      assert.ok(p.s - art.width / 2 >= 0 && p.s + art.width / 2 <= 27035);
      assert.ok(p.bottom >= 0 && p.bottom + art.height <= 5500);
    }
  }
});

test('つかんだ作品以外が他作品と重なってもグループ全体を拒否する', () => {
  const project = groupProject();
  Object.assign(project.layouts[0].placements[3], { s: 7500, bottom: 2350 });
  const before = structuredClone(project);
  const candidate = { wallId: 'east', s: 9000, bottom: 1800 };
  const result = previewMove(project, 'p-1', candidate, groupIds);
  assert.equal(result.valid, false);
  assert.match(result.message, /重なります/);
  assert.equal(result.placements.length, 2, 'all previews remain available for red feedback');
  assert.throws(() => movedPlacements(project, 'p-1', candidate, groupIds), /重なります/);
  assert.deepEqual(project, before);
});

test('壁端でまとめて収めた後にも未選択作品との衝突を判定する', () => {
  const project = groupProject();
  Object.assign(project.layouts[0].placements[2], { s: 1950, bottom: 550 });
  const result = previewMove(project, 'p-1', { s: -10000, bottom: -10000 }, groupIds);
  assert.equal(result.placement.s, 450);
  assert.equal(result.placements[1].s, 1950);
  assert.equal(result.valid, false);
});

test('グループが収まらない短い壁・低い可動壁とガラス面には確定できない', () => {
  const project = groupProject();
  project.layouts[0].partitions.push({
    id: 'low',
    name: '低い壁',
    railId: project.rails[0].id,
    s: 4000,
    width: 4000,
    height: 1200,
    thickness: 200,
  });
  for (const wallId of ['west-return', 'partition:low:front', 'north']) {
    const result = previewMove(project, 'p-1', { wallId, s: 1000, bottom: 0 }, groupIds);
    assert.equal(result.valid, false);
    assert.match(result.message, /収まりません|展示可能/);
  }
});

test('可動壁の表裏へ移す際も全員の左右関係と高さを保持する', () => {
  const project = groupProject();
  project.layouts[0].partitions.push({
    id: 'part',
    name: '壁',
    railId: project.rails[0].id,
    s: 4000,
    width: 4000,
    height: 3500,
    thickness: 200,
  });
  for (const face of ['front', 'back']) {
    const result = previewMove(
      project,
      'p-2',
      { wallId: `partition:part:${face}`, s: 2000, bottom: 1450 },
      groupIds,
    );
    assert.equal(result.valid, true);
    const [a, b] = result.placements;
    assert.equal(b.s - a.s, face === 'front' ? 1500 : -1500);
    assert.equal(b.bottom - a.bottom, 550);
    assert.ok(result.placements.every((p) => p.wallId.endsWith(`:${face}`)));
  }
});

test('上下の行列や奇数寸法でも1mm単位の相対座標を変えずに移動する', () => {
  const project = groupProject();
  Object.assign(project.artworks[0], { width: 901, height: 1101 });
  Object.assign(project.artworks[1], { width: 701, height: 901 });
  Object.assign(project.layouts[0].placements[1], { s: 5000, bottom: 2202 });
  const result = previewMove(project, 'p-2', { wallId: 'east', s: 1, bottom: 10000 }, groupIds);
  assert.equal(result.valid, true);
  const [a, b] = result.placements;
  assert.equal(a.s, b.s);
  assert.equal(b.bottom - a.bottom, 1302);
  assert.ok(result.placements.every((p) => Number.isInteger(p.s) && Number.isInteger(p.bottom)));
});

test('異なる壁からの選択や壊れた選択は理由を返して拒否し、重複IDは増殖しない', () => {
  const project = groupProject();
  for (const [ids, pattern] of [
    [['p-1', 'p-4'], /同じ壁面/],
    [['p-1', 'missing'], /見つかりません/],
    [['p-2'], /含めて/],
  ]) {
    const result = previewMove(project, 'p-1', { s: 1000 }, ids);
    assert.equal(result.valid, false);
    assert.match(result.message, pattern);
  }
  const result = previewMove(project, 'p-1', { s: 7000 }, ['p-1', 'p-2', 'p-2']);
  assert.equal(result.valid, true);
  assert.equal(result.placements.length, 2);
  assert.equal(previewMove(project, 'p-1', { s: NaN }, groupIds).valid, false);
});
test('旧作品の数量欠落は1、明示的な未定は追加不可として移行する', () => {
  const p = createProject();
  delete p.artworks[0].quantity;
  delete p.artworkLabels;
  assert.equal(quantityLimit(p.artworks[0]), 1);
  const loaded = validateProject(p);
  assert.equal(loaded.artworks[0].quantity, 1);
  assert.equal(loaded.artworkLabels.enabled, false);
  assert.match(inventoryProblem(p.artworks[0], p.layouts[0].placements), /上限/);
  p.artworks[0].quantity = null;
  assert.match(inventoryProblem(p.artworks[0], []), /入力/);
});
test('数量上限はプランごと。連続追加・可動壁複製による超過も拒否する', () => {
  const p = createProject();
  p.artworks[0].quantity = 2;
  const next = structuredClone(p),
    l = next.layouts[0];
  l.placements.push(newPlacement(next, 'art-1', candidate()));
  assert.doesNotThrow(() => assertInventoryChange(p, next));
  assert.throws(() => newPlacement(next, 'art-1', candidate(19000)), /上限/);
  const over = structuredClone(next);
  over.layouts[0].placements.push({ ...l.placements.at(-1), ...candidate(19000) });
  assert.throws(() => assertInventoryChange(next, over), /数量/);
  const alternate = structuredClone(next.layouts[0]);
  alternate.id = 'alternate';
  next.layouts.push(alternate);
  assert.doesNotThrow(() => assertInventoryChange(p, next));
});
test('追加位置が既存作品と重なる場合は拒否。上下に離す・端を接する配置は許可', () => {
  const p = createProject();
  p.artworks[0].quantity = 3;
  const overlap = previewPlacement(p, 'art-1', candidate(6000, 950));
  assert.equal(overlap.valid, false);
  assert.match(overlap.message, /重なり/);
  assert.throws(() => newPlacement(p, 'art-1', candidate(6000, 950)), /重なり/);
  assert.equal(previewPlacement(p, 'art-1', candidate(6000, 2050)).valid, true);
  assert.equal(previewPlacement(p, 'art-1', candidate(6900, 950)).valid, true);
  const next = structuredClone(p);
  next.layouts[0].placements.push({ ...candidate(6000, 950), artworkId: 'art-1' });
  assert.throws(() => assertInventoryChange(p, next), /重なり/);
});
test('壁端へクランプした後にも重なりを検証する', () => {
  const p = createProject();
  p.artworks[0].quantity = 3;
  const end = p.building.sideDoorAt - p.artworks[0].width / 2;
  p.layouts[0].placements[0].s = end;
  const r = previewPlacement(p, 'art-1', candidate(100000, 950));
  assert.equal(r.placement.s, end);
  assert.equal(r.valid, false);
});
test('配置中の数量を下回る変更を拒否。旧超過データは開き、修正・解除できる', () => {
  const old = createProject();
  old.layouts[0].placements.push({ ...candidate(), artworkId: 'art-1' });
  assert.doesNotThrow(() => validateProject(old));
  assert.ok(layoutIssues(old).some((i) => i.message.includes('数量')));
  const moved = structuredClone(old);
  moved.layouts[0].placements[0].s += 50;
  assert.doesNotThrow(() => assertInventoryChange(old, moved));
  moved.layouts[0].placements.pop();
  assert.doesNotThrow(() => assertInventoryChange(old, moved));
  const p = createProject();
  p.artworks[0].quantity = 2;
  p.layouts[0].placements.push({ ...candidate(), artworkId: 'art-1' });
  const reduced = structuredClone(p);
  reduced.artworks[0].quantity = 1;
  assert.throws(() => assertInventoryChange(p, reduced), /数量/);
  reduced.artworks[0].quantity = null;
  assert.throws(() => assertInventoryChange(p, reduced), /数量/);
});
test('ポインター光線は正しい壁・可動壁の表裏に当たり、床越しには選択しない', () => {
  const p = createProject();
  assert.equal(pickWall(p, { x: 4000, y: 1500, z: 6000 }, { x: -1, y: 0, z: 0 }).wall.id, 'west');
  assert.equal(pickWall(p, { x: 4000, y: 1500, z: 7000 }, { x: 1, y: 0, z: 0 }).wall.id, 'east');
  assert.equal(pickWall(p, { x: 4000, y: 1500, z: 6000 }, { x: 1, y: 0, z: 0 }), null);
  assert.equal(
    pickWall(p, { x: 4000, y: 1500, z: 6000 }, { x: 0, y: 0, z: -1 }).wall.hangable,
    false,
  );
  assert.equal(pickWall(p, { x: 4000, y: 1500, z: 6000 }, { x: -1, y: -1, z: 0 }), null);
  const rail = p.rails.find((r) => r.id === 'rail-cross-3');
  p.layouts[0].partitions.push({
    id: 'partition',
    name: '壁',
    railId: rail.id,
    s: 4000,
    width: 3000,
    height: 5000,
    thickness: 200,
  });
  for (const side of [-1, 1]) {
    const hit = pickWall(
      p,
      { x: 4000, y: 1500, z: rail.z1 + side * 1000 },
      { x: 0, y: 0, z: -side },
    );
    assert.ok(hit.wall.partitionId);
    assert.equal(hit.wall.normal.z, side);
  }
});
test('作品情報の選択項目だけを表示し、空欄を除き、JSONに保存する', () => {
  const p = createProject();
  p.artworkLabels = { enabled: true, fields: ['artist', 'year', 'dimensions', 'quantity'] };
  const rows = artworkLabelRows(p.artworks[0], p.artworkLabels);
  assert.deepEqual(
    rows.map((r) => r.key),
    ['artist', 'dimensions', 'quantity'],
  );
  assert.equal(rows.at(-1).value, '1');
  assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))).artworkLabels, {
    ...DEFAULT_LABELS,
    ...p.artworkLabels,
  });
  assert.deepEqual(normalizeLabels({ enabled: true, fields: ['title', 'invalid', 'title'] }), {
    ...DEFAULT_LABELS,
    enabled: true,
    fields: ['title'],
  });
  p.artworkLabels.fields.push('invalid');
  assert.throws(() => validateProject(p), /表示設定/);
});

test('作品上部の文字サイズ・行間・横幅・余白を保存し、旧設定に初期値を補う', () => {
  const p = createProject();
  p.artworkLabels = {
    ...DEFAULT_LABELS,
    enabled: true,
    fields: ['title', 'artist'],
    fontSize: 28,
    lineHeight: 180,
    width: 1000,
    gap: 200,
  };
  assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))).artworkLabels, p.artworkLabels);
  for (const [key, value] of [
    ['fontSize', 0],
    ['fontSize', 49],
    ['fontSize', '20'],
    ['lineHeight', 119],
    ['width', 2001],
    ['gap', -1],
  ]) {
    const invalid = structuredClone(p);
    invalid.artworkLabels[key] = value;
    assert.throws(() => validateProject(invalid), /表示設定/);
  }
  delete p.artworkLabels;
  assert.deepEqual(validateProject(p).artworkLabels, DEFAULT_LABELS);
});

test('上部ラベルは余白を保ち、オーバーレイは作品面を使って文字のテクスチャを共有する', (t) => {
  let canvases = 0;
  let fills = 0;
  const context = {
    font: '',
    measureText(text) {
      return { width: [...text].length * (parseFloat(this.font.replace('600 ', '')) || 35) };
    },
    fillRect() {
      fills++;
    },
    strokeRect() {},
    fillText() {},
    strokeText() {},
    scale() {},
  };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => {
        canvases++;
        return { getContext: () => context };
      },
    },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
    else delete globalThis.document;
  });
  const art = createProject().artworks[0];
  const surfaces = new Map();
  for (const id of ['first', 'second']) {
    const material = new THREE.MeshStandardMaterial();
    const image = new THREE.Mesh(
      new THREE.PlaneGeometry(art.width / 1000, art.height / 1000),
      material,
    );
    const group = new THREE.Group().add(image);
    surfaces.set(id, { art, group, image, material, wallLength: 3000 });
  }
  const textures = new Map();
  const settings = { ...DEFAULT_LABELS, enabled: true, fields: ['title', 'artist'] };
  assert.equal(updateArtworkLabels(surfaces, textures, settings), 2);
  const first = surfaces.get('first');
  const smallHeight = first.card.geometry.parameters.height;
  assert.equal(first.card.material.map, surfaces.get('second').card.material.map);
  assert.equal(canvases, 1);
  assert.equal(first.card.position.x, 0);
  assert.ok(Math.abs(first.card.position.y - smallHeight / 2 - art.height / 2000 - 0.09) < 1e-9);
  updateArtworkLabels(surfaces, textures, { ...settings, fontSize: 32, gap: 200 });
  const { height: largeHeight } = first.card.geometry.parameters;
  assert.ok(largeHeight > smallHeight);
  assert.ok(Math.abs(first.card.position.y - largeHeight / 2 - art.height / 2000 - 0.2) < 1e-9);
  const overlay = { ...settings, position: 'overlay', fontSize: 24, gap: 1000 };
  const backgroundFills = fills;
  updateArtworkLabels(surfaces, textures, overlay);
  assert.equal(fills, backgroundFills);
  assert.deepEqual(first.group.children, [first.image]);
  assert.notEqual(first.image.material, first.material);
  assert.equal(first.image.material.transparent, false);
  assert.equal(first.image.material.depthWrite, true);
  assert.equal(first.label, surfaces.get('second').label);
  assert.equal(canvases, 3);
  assert.equal(textures.size, 1);

  updateArtworkLabels(surfaces, textures, { ...overlay, enabled: false });
  assert.equal(first.image.material, first.material);
  updateArtworkLabels(surfaces, textures, overlay);
  assert.equal(canvases, 3, 're-enabling reuses the same glyphs');
  surfaces.forEach((surface) => {
    clearArtworkLabel(surface);
    surface.image.geometry.dispose();
    surface.material.dispose();
  });
  textures.forEach((label) => label.map.dispose());
});

test('作品に重ねる表示位置もJSONに保存し、旧ラベルは作品の上を初期値にする', () => {
  const p = createProject();
  p.artworkLabels.position = 'overlay';
  assert.equal(validateProject(JSON.parse(JSON.stringify(p))).artworkLabels.position, 'overlay');
  delete p.artworkLabels.position;
  assert.equal(validateProject(p).artworkLabels.position, 'above');
  p.artworkLabels.position = 'invalid';
  assert.throws(() => validateProject(p), /表示設定/);
  assert.equal(normalizeLabels({ position: 'overlay' }).position, 'overlay');
});
test('数量上限1の配置済み作品を別の壁面へ移動してもID・数量・保存前の状態を保つ', () => {
  const p = createProject(),
    original = structuredClone(p);
  const moved = movedPlacement(p, 'p-1', {
    wallId: 'east',
    s: 1000,
    bottom: 1200,
    id: 'forged',
    artworkId: 'art-2',
  });
  assert.equal(moved.id, 'p-1');
  assert.equal(moved.artworkId, 'art-1');
  assert.equal(moved.wallId, 'east');
  assert.equal(moved.bottom, 1200);
  assert.deepEqual(p, original);
  const next = structuredClone(p);
  next.layouts[0].placements[0] = moved;
  assert.doesNotThrow(() => assertInventoryChange(p, next));
  assert.equal(next.layouts[0].placements.length, 4);
});
test('自分自身との接触は除外し、別の壁の作品との重なり・ガラスへの移動は拒否する', () => {
  const p = createProject();
  assert.equal(previewMove(p, 'p-1', { s: 6000 }).valid, true);
  assert.equal(previewMove(p, 'p-1', { wallId: 'east', s: 12000, bottom: 1100 }).valid, false);
  assert.throws(() => movedPlacement(p, 'p-1', { wallId: 'north', s: 4000 }), /壁面/);
  const next = structuredClone(p);
  Object.assign(next.layouts[0].placements[0], { wallId: 'east', s: 12000, bottom: 1100 });
  assert.throws(() => assertInventoryChange(p, next), /重なり/);
});
test('可動壁の表裏へ移動でき、壁端・高さに収めてから重なりを判定する', () => {
  const p = createProject(),
    rail = p.rails.find((r) => r.id === 'rail-cross-3');
  p.layouts[0].partitions.push({
    id: 'part',
    name: '可動壁',
    railId: rail.id,
    s: 4000,
    width: 3000,
    height: 5000,
    thickness: 200,
  });
  for (const face of ['front', 'back']) {
    const moved = movedPlacement(p, 'p-1', {
      wallId: `partition:part:${face}`,
      s: -1000,
      bottom: 10000,
    });
    assert.equal(moved.s, 450);
    assert.equal(moved.bottom, 3900);
  }
  assert.equal(pickPlanWall(p, { x: 4000, z: rail.z1 - 120 }, 500).wall.id, 'partition:part:front');
  assert.equal(pickPlanWall(p, { x: 4000, z: rail.z1 + 120 }, 500).wall.id, 'partition:part:back');
});
