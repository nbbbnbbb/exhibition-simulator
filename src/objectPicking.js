// Three.js raycasts also report hidden meshes and editor helpers.
export function isVisibleHit({ object, face }) {
  for (let node = object; node; node = node.parent) {
    if (node.visible === false) return false;
  }
  const material = Array.isArray(object.material)
    ? object.material[face?.materialIndex]
    : object.material;
  return material?.visible !== false;
}

function isOccluder({ object, face }) {
  if (object.isLine || object.userData.editorOnly || object.userData.uiOnly) return false;
  const material = Array.isArray(object.material)
    ? object.material[face?.materialIndex]
    : object.material;
  return (
    material && material.colorWrite !== false && (!material.transparent || material.opacity >= 0.95)
  );
}

// Both buttons resolve the same visible surface. Enlarged steel hit volumes
// keep precedence at membrane edges, and wall-mounted artwork wins wall ties.
export function pickSceneObject(worldHits, artworkHits, { select = false, walk = false } = {}) {
  const world = worldHits.filter(isVisibleHit);
  const occluder = world.find(isOccluder);
  const visible = (hit, allowance = 0.002) =>
    !occluder || hit.distance <= occluder.distance + allowance;
  const art = artworkHits.find(
    (h) => h.object.userData.placementId && isVisibleHit(h) && visible(h),
  );
  const artwork = art && { hit: art, type: 'artwork', id: art.object.userData.placementId };
  if (select && walk) return artwork || null;
  const sceneObject = world.find((h) => h.object.userData.sceneObjectId && visible(h));
  const part = world.find((h) => h.object.userData.partitionId && visible(h));
  const steel = world.find((h) => h.object.userData.steelFrameId && visible(h, 0.08));
  const face = world.find(
    (h) =>
      h.object.userData.steelLineFaceId &&
      (select || h.object.userData.steelLineMembrane) &&
      visible(h) &&
      (!steel || h.distance < steel.distance - 0.08),
  );
  const candidates = [
    artwork,
    sceneObject && {
      hit: sceneObject,
      type: 'scene-object',
      id: sceneObject.object.userData.sceneObjectId,
    },
    part && { hit: part, type: 'partition', id: part.object.userData.partitionId },
    steel && {
      hit: steel,
      type: steel.object.userData.steelMembrane ? 'steel-membrane' : 'steel-frame',
      id: steel.object.userData.steelFrameId,
      faceIndex: steel.object.userData.steelMembraneFace,
    },
    face && { hit: face, type: 'steel-line-face', id: face.object.userData.steelLineFaceId },
  ]
    .filter(Boolean)
    .sort((a, b) => a.hit.distance - b.hit.distance);
  return candidates[0] || null;
}
