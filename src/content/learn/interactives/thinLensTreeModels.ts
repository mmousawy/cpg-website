import {
  LAWN_HALF,
  TREE_DISPLAY_HEIGHT,
  TREE_IDS,
  type TreeId,
} from './thinLensSceneShared';
import { terrainOffsetY } from './thinLensTerrain';

export const TREE_MODEL_URLS = [
  '/learn/models/tree-oak-01.glb',
  '/learn/models/apple-tree.glb',
  '/learn/models/birch-tree.glb',
  '/learn/models/shade-tree.glb',
  '/learn/models/bush-round-01.glb',
  '/learn/models/lineside-shrub.glb',
  '/learn/models/driftwood-snag.glb',
  '/learn/models/boulder.glb',
  '/learn/models/field-boulder.glb',
  '/learn/models/landscape-boulder-01.glb',
] as const;

export type TreeModelUrl = (typeof TREE_MODEL_URLS)[number];

export type ForestPropKind = 'tree' | 'shrub' | 'snag' | 'rock';

/**
 * Ground-plan half extents after {@link ThinLensWorld}'s uniform Y scale (feet on
 * ground). Values from `pnpm measure:model-footprints` (GLB bounds + vertices).
 *
 * Trees store the full scaled XZ AABB; {@link ModelFootprint.trunkBand} shrinks
 * toward the trunk because canopy dominates the mesh bounds.
 */
export type ModelFootprint = {
  halfXPerHeight: number;
  halfZPerHeight: number;
  /** Multiply XZ half extents (trees ~0.26 for lower-trunk walk collision). */
  trunkBand?: number;
};

/** Regenerate with `pnpm measure:model-footprints`. */
export const MODEL_FOOTPRINTS: Record<TreeModelUrl, ModelFootprint> = {
  '/learn/models/tree-oak-01.glb': {
    halfXPerHeight: 0.4046,
    halfZPerHeight: 0.2975,
    trunkBand: 0.26,
  },
  '/learn/models/apple-tree.glb': {
    halfXPerHeight: 0.4054,
    halfZPerHeight: 0.3207,
    trunkBand: 0.26,
  },
  '/learn/models/birch-tree.glb': {
    halfXPerHeight: 0.2289,
    halfZPerHeight: 0.2196,
    trunkBand: 0.34,
  },
  '/learn/models/shade-tree.glb': {
    halfXPerHeight: 0.3444,
    halfZPerHeight: 0.3744,
    trunkBand: 0.26,
  },
  '/learn/models/bush-round-01.glb': {
    halfXPerHeight: 0.7497,
    halfZPerHeight: 0.520,
  },
  '/learn/models/lineside-shrub.glb': {
    halfXPerHeight: 0.5212,
    halfZPerHeight: 0.5845,
  },
  '/learn/models/driftwood-snag.glb': {
    halfXPerHeight: 2.5458,
    halfZPerHeight: 1.2787,
  },
  '/learn/models/boulder.glb': {
    halfXPerHeight: 0.8636,
    halfZPerHeight: 0.73,
  },
  '/learn/models/field-boulder.glb': {
    halfXPerHeight: 0.5635,
    halfZPerHeight: 0.5451,
  },
  '/learn/models/landscape-boulder-01.glb': {
    halfXPerHeight: 0.6006,
    halfZPerHeight: 0.5962,
  },
};

export function modelFootprintHalfExtents(
  url: TreeModelUrl,
  height: number,
): { halfX: number; halfZ: number } {
  const fp = MODEL_FOOTPRINTS[url];
  const band = fp.trunkBand ?? 1;
  const h = Math.max(height, 1e-3);
  /** ~3 cm clearance, scales with prop. */
  const pad = h * 0.004;
  const minHalf = 2.8;
  return {
    halfX: Math.max(minHalf, h * fp.halfXPerHeight * band + pad),
    halfZ: Math.max(minHalf, h * fp.halfZPerHeight * band + pad),
  };
}

type ForestPropDef = {
  url: TreeModelUrl;
  kind: ForestPropKind;
  /** Height as a fraction of {@link TREE_DISPLAY_HEIGHT}. */
  heightMin: number;
  heightMax: number;
  /** Relative pick weight in the grid scatter. */
  weight: number;
};

const FOREST_PROP_DEFS: readonly ForestPropDef[] = [
  { url: '/learn/models/tree-oak-01.glb', kind: 'tree', heightMin: 0.55, heightMax: 1.2, weight: 3.2 },
  { url: '/learn/models/apple-tree.glb', kind: 'tree', heightMin: 0.45, heightMax: 1.0, weight: 2.6 },
  { url: '/learn/models/birch-tree.glb', kind: 'tree', heightMin: 0.55, heightMax: 1.25, weight: 2.8 },
  { url: '/learn/models/shade-tree.glb', kind: 'tree', heightMin: 0.6, heightMax: 1.3, weight: 3.0 },
  { url: '/learn/models/bush-round-01.glb', kind: 'shrub', heightMin: 0.12, heightMax: 0.32, weight: 2.2 },
  { url: '/learn/models/lineside-shrub.glb', kind: 'shrub', heightMin: 0.14, heightMax: 0.38, weight: 2.0 },
  { url: '/learn/models/driftwood-snag.glb', kind: 'snag', heightMin: 0.08, heightMax: 0.22, weight: 1.2 },
  { url: '/learn/models/boulder.glb', kind: 'rock', heightMin: 0.06, heightMax: 0.2, weight: 1.6 },
  { url: '/learn/models/field-boulder.glb', kind: 'rock', heightMin: 0.05, heightMax: 0.18, weight: 1.4 },
  { url: '/learn/models/landscape-boulder-01.glb', kind: 'rock', heightMin: 0.08, heightMax: 0.28, weight: 1.5 },
];

export const FIELD_FOREST_SCATTER_SEED = 0x7e3a91c2;
export const FIELD_FOREST_SCATTER_COUNT = 64;

const SWAYING_TREE_URLS = new Set<string>(
  FOREST_PROP_DEFS.filter((def) => def.kind === 'tree').map((def) => def.url),
);

/** Oaks, apples, birches, and shade trees sway; shrubs, snags, and rocks stay planted. */
export function isSwayingForestTree(url: string): boolean {
  return SWAYING_TREE_URLS.has(url);
}

const PROP_WEIGHT_TOTAL = FOREST_PROP_DEFS.reduce((sum, d) => sum + d.weight, 0);

/** Interactive bench trees each get a distinct GLB. */
export const INTERACTIVE_TREE_MODELS: Record<TreeId, TreeModelUrl> = {
  far: '/learn/models/tree-oak-01.glb',
  mid: '/learn/models/birch-tree.glb',
  near: '/learn/models/apple-tree.glb',
};

export type ForestTreePose = {
  key: string;
  url: TreeModelUrl;
  kind: ForestPropKind;
  worldX: number;
  lateralZ: number;
  /** World Y (absolute) — includes terrain. */
  worldY: number;
  height: number;
  rotationY: number;
};

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pickPropDef(rand: () => number): ForestPropDef {
  let roll = rand() * PROP_WEIGHT_TOTAL;
  for (const def of FOREST_PROP_DEFS) {
    roll -= def.weight;
    if (roll <= 0) return def;
  }
  return FOREST_PROP_DEFS[0]!;
}

export type ForestPlacementParams = {
  seed?: number;
  count?: number;
  /** Base ground Y (mean plane). */
  groundY: number;
  /** Half-extent of the scatter square (defaults to the lawn). */
  halfExtent?: number;
  keepOut?: readonly { worldX: number; lateralZ: number }[];
};

/**
 * Scatter GLB props across the lawn (trees, shrubs, snags, rocks).
 */
export function buildRandomForestPoses(
  params: ForestPlacementParams,
): ForestTreePose[] {
  const {
    seed = 0x7e3a91c2,
    count = 64,
    groundY,
    halfExtent = LAWN_HALF,
    keepOut = [],
  } = params;

  const rand = mulberry32(seed);
  const poses: ForestTreePose[] = [];
  const edge = Math.max(halfExtent - 40, 100);
  let guard = 0;

  while (poses.length < count && guard < count * 60) {
    guard += 1;
    const worldX = (rand() * 2 - 1) * edge;
    const lateralZ = (rand() * 2 - 1) * edge;

    const blocked = keepOut.some((p) => {
      const dx = p.worldX - worldX;
      const dz = p.lateralZ - lateralZ;
      return dx * dx + dz * dz < 70 * 70;
    });
    if (blocked) continue;
    /** Leave the dish rim and distant peaks as open ground. */
    if (terrainOffsetY(worldX, lateralZ) > 96) continue;

    const def = pickPropDef(rand);
    /** Trees need more elbow room than rocks/shrubs. */
    const minDist = def.kind === 'tree' ? 55 : def.kind === 'shrub' ? 28 : 22;
    const minDistSq = minDist * minDist;
    const tooClose = poses.some((p) => {
      const dx = p.worldX - worldX;
      const dz = p.lateralZ - lateralZ;
      return dx * dx + dz * dz < minDistSq;
    });
    if (tooClose) continue;

    const heightFrac = def.heightMin + rand() * (def.heightMax - def.heightMin);
    const heightBoost = def.kind === 'tree' ? rand() * 0.15 : 0;
    poses.push({
      key: `forest-${poses.length}`,
      url: def.url,
      kind: def.kind,
      worldX,
      lateralZ,
      worldY: groundY + terrainOffsetY(worldX, lateralZ),
      height: TREE_DISPLAY_HEIGHT * (heightFrac + heightBoost),
      rotationY: rand() * Math.PI * 2,
    });
  }

  return poses;
}

/** Stable model URL for an interactive tree id. */
export function modelUrlForTreeId(id: TreeId): TreeModelUrl {
  return INTERACTIVE_TREE_MODELS[id] ?? TREE_MODEL_URLS[0]!;
}

export function isTreeId(value: string): value is TreeId {
  return (TREE_IDS as readonly string[]).includes(value);
}
