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
