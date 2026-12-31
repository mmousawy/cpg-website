import {
  GROUND_Y,
  TREE_DISPLAY_HEIGHT,
  WORLD_UNITS_PER_METER,
  type ThinLensTreeView,
} from './thinLensSceneShared';
import {
  buildRandomForestPoses,
  FIELD_FOREST_SCATTER_COUNT,
  FIELD_FOREST_SCATTER_SEED,
  modelFootprintHalfExtents,
  modelUrlForTreeId,
  type ForestTreePose,
} from './thinLensTreeModels';

/** Oriented ellipse in XZ (matches each GLB’s Y rotation). */
export type FieldCameraCollider = {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  rotationY: number;
};

/** Shoulder width in scene units (~0.42 m). */
export const FIELD_CAMERA_PLAYER_RADIUS = WORLD_UNITS_PER_METER * 0.42;

function worldToLocal(
  dx: number,
  dz: number,
  rotationY: number,
): { lx: number; lz: number } {
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c,
  };
}

function localToWorld(
  lx: number,
  lz: number,
  rotationY: number,
  cx: number,
  cz: number,
): { x: number; z: number } {
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  return {
    x: cx + lx * c + lz * s,
    z: cz - lx * s + lz * c,
  };
}

function pushOutOfCollider(
  x: number,
  z: number,
  playerRadius: number,
  c: FieldCameraCollider,
): { x: number; z: number } {
  const { lx, lz } = worldToLocal(x - c.x, z - c.z, c.rotationY);
  const ax = c.halfX + playerRadius;
  const az = c.halfZ + playerRadius;
  const q = (lx * lx) / (ax * ax) + (lz * lz) / (az * az);
  if (q <= 1 && q > 1e-10) {
    const scale = 1 / Math.sqrt(q);
    return localToWorld(lx * scale, lz * scale, c.rotationY, c.x, c.z);
  }
  if (q <= 1e-10) {
    return localToWorld(ax, 0, c.rotationY, c.x, c.z);
  }
  return { x, z };
}

/**
 * Deterministic footprints — same forest scatter as {@link ThinLensWorld}
 * `ForestTrees` (seed + keep-out around the three interactive trees).
 */
export function buildFieldCameraColliders(
  interactiveTrees: readonly ThinLensTreeView[],
  forestPoses?: readonly ForestTreePose[],
): FieldCameraCollider[] {
  const forest = forestPoses ?? buildRandomForestPoses({
    seed: FIELD_FOREST_SCATTER_SEED,
    count: FIELD_FOREST_SCATTER_COUNT,
    groundY: GROUND_Y,
    keepOut: interactiveTrees.map((t) => ({
      worldX: t.worldX,
      lateralZ: t.lateralZ,
    })),
  });

  const colliders: FieldCameraCollider[] = interactiveTrees.map((t) => {
    const h = t.height || TREE_DISPLAY_HEIGHT;
    const url = modelUrlForTreeId(t.id);
    const { halfX, halfZ } = modelFootprintHalfExtents(url, h);
    return {
      x: t.worldX,
      z: t.lateralZ,
      halfX,
      halfZ,
      rotationY: 0,
    };
  });

  for (const pose of forest) {
    const { halfX, halfZ } = modelFootprintHalfExtents(pose.url, pose.height);
    colliders.push({
      x: pose.worldX,
      z: pose.lateralZ,
      halfX,
      halfZ,
      rotationY: pose.rotationY,
    });
  }

  return colliders;
}

/** Slide a horizontal move against oriented ellipse colliders (XZ plane). */
export function resolveFieldCameraXZ(
  startX: number,
  startZ: number,
  dx: number,
  dz: number,
  colliders: readonly FieldCameraCollider[],
  playerRadius = FIELD_CAMERA_PLAYER_RADIUS,
): { x: number; z: number } {
  let x = startX + dx;
  let z = startZ + dz;

  for (let pass = 0; pass < 6; pass += 1) {
    let hit = false;
    for (const c of colliders) {
      const next = pushOutOfCollider(x, z, playerRadius, c);
      if (next.x !== x || next.z !== z) {
        x = next.x;
        z = next.z;
        hit = true;
      }
    }
    if (!hit) break;
  }

  return { x, z };
}
