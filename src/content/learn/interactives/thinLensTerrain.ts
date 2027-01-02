/**
 * Procedural ground height for the thin-lens bench.
 * Returns a Y offset above {@link GROUND_Y} (scene units).
 *
 * The playable grid stays a valley floor. Foothills pick up past that and
 * climb into ranges set back from the meadow, so the enclosure is tall
 * without a wall on the grid edge.
 */

import { LAWN_MESH_HALF } from './thinLensSceneShared';

function hash2(ix: number, iz: number) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, z: number) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0);
  const b = hash2(x0 + 1, z0);
  const c = hash2(x0, z0 + 1);
  const d = hash2(x0 + 1, z0 + 1);
  return a
    + (b - a) * ux
    + (c - a) * uz
    + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, octaves = 4) {
  let amp = 1;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * valueNoise(x * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / Math.max(norm, 1e-6);
}

/** Peak meadow-hill height in scene units (~6–7 m at tree scale). Ranges go higher. */
export const TERRAIN_AMPLITUDE = 58;
/** High-resolution valley. The player only walks inside this square. */
export const NEAR_TERRAIN_HALF = 1400;
/** Near ranges. Coarse ring outside {@link NEAR_TERRAIN_HALF}. */
export const RANGE_TERRAIN_HALF = LAWN_MESH_HALF * 3.8;
/** Backdrop ranges, coarser again, behind the near ranges. */
export const FAR_TERRAIN_HALF = 8400;

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Distance from the valley, wandered by low-frequency noise so the slopes
 * are not a circle or a raised box.
 */
function basinRadius(worldX: number, lateralZ: number) {
  const euclid = Math.hypot(worldX, lateralZ);
  const cheb = Math.max(Math.abs(worldX), Math.abs(lateralZ));
  let radius = euclid * 0.84 + cheb * 0.16;
  const wander = fbm(worldX * 0.00055 + 1.7, lateralZ * 0.00055 - 4.2, 3);
  radius += (wander - 0.5) * 380;
  return radius;
}

/**
 * Rolling meadow only. Kept separate so the valley floor does not inherit
 * the rim.
 */
function meadowHillY(worldX: number, lateralZ: number) {
  const n1 = fbm(worldX * 0.00155 + 2.1, lateralZ * 0.00155 - 0.7, 5);
  const n2 = fbm(worldX * 0.0055 - 4.2, lateralZ * 0.0055 + 1.3, 4);
  const n3 = fbm(worldX * 0.014 + 1.0, lateralZ * 0.014 - 2.4, 2);
  /** Stronger low/high contrast so ridges and bowls read clearly. */
  const shaped = (n1 - 0.46) * 1.7 + (n2 - 0.5) * 0.85 + (n3 - 0.5) * 0.28;
  return shaped * TERRAIN_AMPLITUDE;
}

/** Where the valley floor ends and the long climb into the ranges begins. */
const FOOTHILL_START = 860;
/** Distance at which the enclosing ridges reach full height. */
const RIDGE_DISTANCE = 2680;

/**
 * Long grade out of the valley. Flat across the meadow, then foothills,
 * then a ridge tall enough to close the valley. Noise breaks it into
 * spurs instead of one smooth lip.
 */
function foothillY(worldX: number, lateralZ: number) {
  const radius = basinRadius(worldX, lateralZ);
  const t = smoothstep(FOOTHILL_START, RIDGE_DISTANCE, radius);
  if (t <= 0) return 0;
  const ridge = fbm(worldX * 0.00042 + 3.1, lateralZ * 0.00042 + 8.4, 4);
  const spur = fbm(worldX * 0.00115 - 2.2, lateralZ * 0.00115 + 5.6, 3);
  const rolls = (spur - 0.48) * 78 * Math.sin(Math.PI * Math.min(t, 1));
  const gain = 0.7 + ridge * 0.48;
  return ((190 + ridge * 80) * t * gain) + rolls;
}

type DistantRange = {
  x: number;
  z: number;
  radius: number;
  height: number;
};

/**
 * Ranges beyond the meadow. Feet reach back toward the foothills; summits
 * stay well outside the walkable grid.
 */
const DISTANT_RANGES: readonly DistantRange[] = [
  { x: 520, z: 2480, radius: 980, height: 360 },
  { x: 2100, z: 1280, radius: 860, height: 480 },
  { x: 2620, z: -620, radius: 780, height: 300 },
  { x: 980, z: -2360, radius: 940, height: 420 },
  { x: -1180, z: -2140, radius: 880, height: 340 },
  { x: -2460, z: -280, radius: 920, height: 520 },
  { x: -1960, z: 1680, radius: 840, height: 390 },
  { x: -280, z: -2620, radius: 700, height: 260 },
];

/** Broad shoulder that is zero at the radius and round at the summit. */
function rangeBump(distance01: number) {
  if (distance01 >= 1) return 0;
  const s = 1 - distance01 * distance01;
  return s * s;
}

/**
 * Second skyline, past {@link RANGE_TERRAIN_HALF}. Broad shapes only — the
 * mesh that draws them is only a few quads across each peak.
 */
const FAR_RANGES: readonly DistantRange[] = [
  { x: 1600, z: 6200, radius: 2900, height: 620 },
  { x: 5600, z: 1800, radius: 2500, height: 740 },
  { x: 5000, z: -3400, radius: 2600, height: 560 },
  { x: 400, z: -6400, radius: 3000, height: 680 },
  { x: -4600, z: -4200, radius: 2800, height: 720 },
  { x: -6200, z: 900, radius: 2800, height: 800 },
  { x: -2800, z: 5600, radius: 2800, height: 600 },
];

function farRangeY(worldX: number, lateralZ: number) {
  let peak = 0;
  let shoulder = 0;
  for (let i = 0; i < FAR_RANGES.length; i += 1) {
    const mass = FAR_RANGES[i]!;
    const dx = worldX - mass.x;
    const dz = lateralZ - mass.z;
    const bump = rangeBump(Math.hypot(dx, dz) / mass.radius);
    if (bump <= 0) continue;
    const n = fbm(worldX * 0.00045 + mass.x * 0.004, lateralZ * 0.00045 - 2.4, 2);
    /** Wider shoulder than the near ranges so the two layers meet. */
    const broad = Math.pow(bump, 0.55);
    const h = mass.height * broad * (0.78 + n * 0.34);
    shoulder += h;
    if (h > peak) peak = h;
  }
  if (peak <= 0) return 0;
  return peak + (shoulder - peak) * 0.3;
}

function distantRangeY(worldX: number, lateralZ: number) {
  let peak = 0;
  let shoulder = 0;
  for (let i = 0; i < DISTANT_RANGES.length; i += 1) {
    const mass = DISTANT_RANGES[i]!;
    const dx = worldX - mass.x;
    const dz = lateralZ - mass.z;
    const bump = rangeBump(Math.hypot(dx, dz) / mass.radius);
    if (bump <= 0) continue;
    const broad = fbm(
      worldX * 0.00105 + mass.x * 0.01,
      lateralZ * 0.00105 - mass.z * 0.008,
      3,
    );
    const detail = fbm(worldX * 0.0024 + 4.2, lateralZ * 0.0024 - 1.8, 2);
    /** Creases so a range reads as several summits, not one dome. */
    const creases = 1 - Math.abs(broad * 2 - 1);
    const h = mass.height * bump * (0.58 + creases * 0.5 + (detail - 0.5) * 0.16);
    shoulder += h;
    if (h > peak) peak = h;
  }
  if (peak <= 0) return 0;
  return peak + (shoulder - peak) * 0.34;
}

/**
 * Meadow hills, then a long climb into distant ranges.
 * Seeded by world XZ only so bench + sensor views share the same ground.
 */
export function terrainOffsetY(worldX: number, lateralZ: number): number {
  return meadowHillY(worldX, lateralZ)
    + foothillY(worldX, lateralZ)
    + distantRangeY(worldX, lateralZ)
    + farRangeY(worldX, lateralZ);
}

/**
 * Clumpy grass scale factor. Low-frequency FBM makes distinct patches of
 * tall/short; a contrast curve empties the valleys so clumps read clearly.
 * Domain is shifted/rotated away from terrain hills.
 */
export function grassHeightNoise(worldX: number, lateralZ: number): number {
  const ox = worldX + 1730;
  const oz = lateralZ - 2410;
  const rx = ox * 0.819 + oz * 0.574;
  const rz = -ox * 0.574 + oz * 0.819;
  /** Bigger cells than before — meadow clumps, not fine freckle. */
  const clouds = fbm(rx * 0.00115 + 41.7, rz * 0.00115 - 18.3, 5);
  const mid = fbm(rx * 0.0038 - 12.4, rz * 0.0038 + 7.9, 3);
  const detail = fbm(rx * 0.012 - 27.1, rz * 0.012 + 63.4, 2);
  let n = clouds * 0.62 + mid * 0.28 + detail * 0.1;
  /** Harder clump contrast — tall tufts, thin lawn between. */
  n = Math.pow(Math.min(1, Math.max(0, (n - 0.38) / 0.62)), 1.85);
  /** ~0.08–1.35 */
  return 0.08 + n * 1.27;
}

/**
 * Placement weight in [0, 1]. Higher inside tufts so rejection sampling
 * packs blades into clumps without emptying the meadow.
 */
export function grassClumpDensity(worldX: number, lateralZ: number): number {
  const ox = worldX + 1730;
  const oz = lateralZ - 2410;
  const rx = ox * 0.819 + oz * 0.574;
  const rz = -ox * 0.574 + oz * 0.819;
  const clouds = fbm(rx * 0.00105 + 41.7, rz * 0.00105 - 18.3, 4);
  const mid = fbm(rx * 0.0042 - 12.4, rz * 0.0042 + 7.9, 3);
  let n = clouds * 0.7 + mid * 0.3;
  /** Soft clump mask — sparse gaps, still plenty of covered ground. */
  n = Math.pow(Math.min(1, Math.max(0, (n - 0.28) / 0.72)), 1.35);
  /** Floor so rejection never starves the field. */
  return 0.22 + n * 0.78;
}

/**
 * Meadow tint field in [0, 1] — dry → lush patches independent of height.
 * Broad + mid octaves for readable biome islands; still low-frequency so
 * neighboring verts don’t scintillate.
 */
export function grassTintNoise(worldX: number, lateralZ: number): number {
  const ox = worldX - 920;
  const oz = lateralZ + 1840;
  const broad = fbm(ox * 0.00078 + 8.3, oz * 0.00078 - 5.1, 4);
  const mid = fbm(ox * 0.0021 - 3.4, oz * 0.0021 + 11.2, 3);
  const ripples = fbm(ox * 0.0055 + 19.7, oz * 0.0055 - 8.6, 2);
  let t = broad * 0.58 + mid * 0.3 + ripples * 0.12;
  /** Keep most of the range so patches actually diverge. */
  t = 0.5 + (t - 0.5) * 0.92;
  return Math.min(1, Math.max(0, t));
}

/**
 * Cool / damp vs warm / dry axis in [0, 1] — layered with {@link grassTintNoise}
 * for blade color (blue-green hollows vs straw ridges).
 */
export function grassMoistureNoise(worldX: number, lateralZ: number): number {
  const ox = worldX + 410;
  const oz = lateralZ - 1330;
  const broad = fbm(ox * 0.00095 - 2.1, oz * 0.00095 + 6.8, 3);
  const detail = fbm(ox * 0.0034 + 14.2, oz * 0.0034 - 9.5, 2);
  return Math.min(1, Math.max(0, broad * 0.7 + detail * 0.3));
}

type Rgb = readonly [number, number, number];

function lerpRgb(a: Rgb, b: Rgb, t: number): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

const MEADOW_ELEV_LOW: Rgb = [0x3f / 255, 0x4a / 255, 0x38 / 255];
const MEADOW_ELEV_MID: Rgb = [0x4d / 255, 0x5c / 255, 0x44 / 255];
const MEADOW_ELEV_HIGH: Rgb = [0x56 / 255, 0x64 / 255, 0x4a / 255];
const MEADOW_DRY: Rgb = [0x62 / 255, 0x5c / 255, 0x40 / 255];
const MEADOW_OLIVE: Rgb = [0x48 / 255, 0x56 / 255, 0x3e / 255];
const MEADOW_LUSH: Rgb = [0x3a / 255, 0x62 / 255, 0x40 / 255];
/** Middle slopes — warm brown-gray, below the neutral crest cap. */
const MID_SHADOW: Rgb = [0x54 / 255, 0x4c / 255, 0x44 / 255];
const MID_EARTH: Rgb = [0x6c / 255, 0x62 / 255, 0x56 / 255];
const MID_SUN: Rgb = [0x7c / 255, 0x72 / 255, 0x64 / 255];
/** Crest — clearly grayer than the midslope band. */
const CREST_SHADOW: Rgb = [0x70 / 255, 0x70 / 255, 0x6e / 255];
const CREST_GRAY: Rgb = [0x98 / 255, 0x98 / 255, 0x96 / 255];
const CREST_HIGHLIGHT: Rgb = [0xb4 / 255, 0xb4 / 255, 0xb0 / 255];

/** Gentle dome for vertex colors; matches the grass height-map sampling scale. */
function terrainVisualNormal(worldX: number, lateralZ: number): [number, number, number] {
  const eps = 16;
  const yL = terrainOffsetY(worldX - eps, lateralZ);
  const yR = terrainOffsetY(worldX + eps, lateralZ);
  const yD = terrainOffsetY(worldX, lateralZ - eps);
  const yU = terrainOffsetY(worldX, lateralZ + eps);
  const nx = (yL - yR) / (2 * eps);
  const nz = (yD - yU) / (2 * eps);
  const len = Math.hypot(nx, 1, nz);
  return [nx / len, 1 / len, nz / len];
}

/**
 * Height and unit normal already evaluated at this XZ.
 * The ground mesh passes these so coloring does not resample the terrain
 * field (a full normal is four extra height evaluations).
 */
export type MeadowShadeSample = {
  y: number;
  nx: number;
  ny: number;
  nz: number;
};

/**
 * Three bands: meadow, brown-gray midslope, neutral gray crest. Slope, facet
 * lighting, and downhill runnels break up each band so ridges read naturally.
 */
export function meadowSurfaceColor(
  worldX: number,
  lateralZ: number,
  shade?: MeadowShadeSample,
): [number, number, number] {
  const y = shade?.y ?? terrainOffsetY(worldX, lateralZ);
  const [nx, ny, nz] = shade
    ? [shade.nx, shade.ny, shade.nz]
    : terrainVisualNormal(worldX, lateralZ);
  const steep = Math.min(1, Math.max(0, (1 - ny) * 1.18));
  const gentle = 1 - smoothstep(0.12, 0.38, steep);

  const elev = Math.min(1, Math.max(0, y / TERRAIN_AMPLITUDE + 0.45));
  const byElev = elev < 0.5
    ? lerpRgb(MEADOW_ELEV_LOW, MEADOW_ELEV_MID, elev * 2)
    : lerpRgb(MEADOW_ELEV_MID, MEADOW_ELEV_HIGH, (elev - 0.5) * 2);
  const tint = grassTintNoise(worldX, lateralZ);
  const moist = grassMoistureNoise(worldX, lateralZ);
  const byTint = tint < 0.5
    ? lerpRgb(MEADOW_DRY, MEADOW_OLIVE, tint * 2)
    : lerpRgb(MEADOW_OLIVE, MEADOW_LUSH, (tint - 0.5) * 2);
  const blended = lerpRgb(byElev, byTint, 0.55);
  const tuft = fbm(worldX * 0.0016 - 4.0, lateralZ * 0.0016 + 2.2, 2);
  let meadow = lerpRgb(blended, MEADOW_ELEV_LOW, smoothstep(0.58, 0.9, tuft) * 0.06);
  meadow = lerpRgb(meadow, MEADOW_LUSH, smoothstep(0.14, 0.4, tuft) * 0.05);
  meadow = lerpRgb(meadow, byTint, moist * 0.12);
  const fleck = (grassTintNoise(worldX * 1.15 + 20, lateralZ * 1.15 - 9) - 0.5) * 0.02;
  meadow = [
    Math.min(1, Math.max(0, meadow[0] + fleck)),
    Math.min(1, Math.max(0, meadow[1] + fleck * 0.7)),
    Math.min(1, Math.max(0, meadow[2] + fleck * 0.32)),
  ];

  const band = fbm(worldX * 0.00085 + 6.2, lateralZ * 0.00085 - 3.4, 3);
  const h = y + (band - 0.5) * 58;
  const patch = fbm(worldX * 0.0013 - 2.4, lateralZ * 0.0013 + 5.1, 3);
  const breakup = 0.68 + patch * 0.26;

  const faceSun = Math.min(1, Math.max(0, nx * 0.36 + nz * 0.24 + 0.5));
  const radius = basinRadius(worldX, lateralZ);
  const inMeadow = 1 - smoothstep(FOOTHILL_START * 0.82, FOOTHILL_START * 1.12, radius);

  /** Downhill-aligned coords for erosion streaks. */
  const hx = nx;
  const hz = nz;
  const hLen = Math.hypot(hx, hz) || 1;
  const downX = -hx / hLen;
  const downZ = -hz / hLen;
  const acrossX = -downZ;
  const acrossZ = downX;
  const along = worldX * downX + lateralZ * downZ;
  const across = worldX * acrossX + lateralZ * acrossZ;
  const runnel = fbm(across * 0.014 + along * 0.0022, along * 0.00072 - across * 0.0028, 4);
  const rib = fbm(across * 0.009 - 1.7, along * 0.001 + 2.8, 3);

  let meadowW = gentle * (0.42 + inMeadow * 0.58);
  meadowW *= 1 - smoothstep(150, 340, h);
  meadowW = Math.min(1, Math.max(0, meadowW));

  let midW = smoothstep(165, 295, h) * (1 - smoothstep(430, 560, h));
  midW = Math.max(midW, steep * smoothstep(95, 280, h) * 0.9);
  midW = Math.min(1, midW * breakup * (1 - meadowW * 0.92));

  let crestW = smoothstep(400, 520, h);
  crestW = Math.max(crestW, smoothstep(300, 460, h) * smoothstep(0.62, 0.24, ny));
  crestW = Math.min(1, crestW * breakup);
  crestW = Math.max(crestW - meadowW * 0.6, 0);
  crestW = Math.min(1, crestW * 1.08);

  const midLit = faceSun < 0.4
    ? lerpRgb(MID_SHADOW, MID_EARTH, faceSun / 0.4)
    : lerpRgb(MID_EARTH, MID_SUN, (faceSun - 0.4) / 0.6);
  let midCol = lerpRgb(midLit, MID_SHADOW, smoothstep(0.55, 0.85, runnel) * 0.5);
  midCol = lerpRgb(midCol, MID_SUN, smoothstep(0.32, 0.58, rib) * 0.22);

  const crestLit = faceSun < 0.38
    ? lerpRgb(CREST_SHADOW, CREST_GRAY, faceSun / 0.38)
    : lerpRgb(CREST_GRAY, CREST_HIGHLIGHT, (faceSun - 0.38) / 0.62);
  let crestCol = lerpRgb(crestLit, CREST_SHADOW, smoothstep(0.5, 0.82, runnel) * 0.42);
  crestCol = lerpRgb(crestCol, CREST_HIGHLIGHT, smoothstep(0.28, 0.55, rib) * 0.28);

  const valley = meadowW * inMeadow;
  let meadowFin = meadow;
  meadowFin = lerpRgb(meadowFin, MEADOW_ELEV_LOW, smoothstep(0.55, 0.85, runnel) * valley * 0.07);
  meadowFin = lerpRgb(meadowFin, MEADOW_LUSH, smoothstep(0.28, 0.52, rib) * valley * 0.05);

  let col = meadowFin;
  col = lerpRgb(col, midCol, midW);
  col = lerpRgb(col, crestCol, crestW);
  return col;
}
