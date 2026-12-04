import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createProject } from '../src/domain.js';
import { newSteelFrame } from '../src/steelFrames.js';
import { makeSteelFrame } from '../src/SteelFrames3D.js';
import { pickSceneObject } from '../src/objectPicking.js';

const hit = (distance, userData = {}, material = { colorWrite: true }) => ({
  distance,
  object: { userData, material },
});

function pickContextObject(world, art) {
  const target = pickSceneObject(world, art);
  if (!target) return null;
  const { hit, ...object } = target;
  return object;
}

test('見えている鉄骨・ライン膜・作品・可動壁を選び、遮蔽物の奥や膜のない自動面を選ばない', () => {
  const steel = hit(5, { steelFrameId: 'line', uiOnly: true }, { colorWrite: false });
  assert.equal(pickContextObject([steel], []).id, 'line');
  assert.equal(pickContextObject([hit(3), steel], []), null);
  assert.equal(pickContextObject([hit(3)], [hit(4, { placementId: 'art' })]), null);
  assert.equal(pickContextObject([steel], [hit(2, { placementId: 'art' })]).type, 'artwork');
  assert.equal(pickContextObject([hit(2, { partitionId: 'part' }), steel], []).type, 'partition');
  const emptyFace = hit(
    1,
    { steelLineFaceId: 'empty', steelLineMembrane: false },
    { transparent: true, opacity: 0.045 },
  );
  assert.equal(pickContextObject([emptyFace], []), null);
  const membrane = hit(
    1,
    { steelLineFaceId: 'face', steelLineMembrane: true },
    { transparent: true, opacity: 0.35 },
  );
  assert.deepEqual(pickContextObject([membrane, steel], []), {
    type: 'steel-line-face',
    id: 'face',
  });
});

test('膜の内部は膜だけを、境界に近い拡大ヒット領域は鉄骨部材を選ぶ', () => {
  const membrane = hit(
    5,
    { steelLineFaceId: 'face', steelLineMembrane: true },
    { transparent: true, opacity: 0.35 },
  );
  const border = hit(5.05, { steelFrameId: 'border', uiOnly: true }, { colorWrite: false });
  assert.equal(pickContextObject([membrane, border], []).type, 'steel-frame');
  border.distance = 7;
  assert.equal(pickContextObject([membrane, border], []).type, 'steel-line-face');
});

test('実際の3Dフレームの膜に当たった光線は、面番号0を保持して膜を対象にする', () => {
  const project = createProject(),
    frame = newSteelFrame(project, 'rectangle', 'frame');
  frame.membrane.faces = [0];
  const group = makeSteelFrame(frame, project);
  group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(
    new THREE.Vector3(frame.x / 1000, frame.height / 2000, frame.z / 1000 + 3),
    new THREE.Vector3(0, 0, -1),
  );
  assert.deepEqual(pickContextObject(ray.intersectObject(group, true), []), {
    type: 'steel-membrane',
    id: frame.id,
    faceIndex: 0,
  });
  frame.membrane.faces = [];
  const bare = makeSteelFrame(frame, project);
  bare.updateMatrixWorld(true);
  assert.equal(pickContextObject(ray.intersectObject(bare, true), []), null);
});

test('非表示の梁・材質と選択枠を除外し、左右クリックで作品を拾う', () => {
  const work = hit(5, { placementId: 'art' });
  const beam = hit(1);
  beam.object.parent = { visible: false };
  const outline = hit(2, { editorOnly: true });
  const invisibleMaterial = hit(3, {}, { colorWrite: true, visible: false });
  const hiddenRoof = hit(4, {}, { colorWrite: false });
  for (const select of [false, true]) {
    assert.equal(
      pickSceneObject([beam, outline, invisibleMaterial, hiddenRoof], [work], { select }).hit,
      work,
    );
    assert.equal(pickSceneObject([hit(4)], [work], { select }), null);
  }
  work.object.parent = { visible: false };
  assert.equal(pickSceneObject([], [work]), null);
});

test('実物を遮らず、空の面は左クリックのみで選択できる', () => {
  const part = hit(4, { partitionId: 'part' });
  const emptyFace = hit(
    2,
    { steelLineFaceId: 'face', steelLineMembrane: false },
    { transparent: true, opacity: 0.045 },
  );
  assert.equal(pickSceneObject([emptyFace, part], []).id, 'part');
  assert.equal(pickSceneObject([emptyFace, part], [], { select: true }).id, 'face');
  assert.equal(pickSceneObject([emptyFace, part], [], { select: true, walk: true }), null);
});
