/**
 * Procedural ground height for the thin-lens bench.
 * Returns a Y offset above {@link GROUND_Y} (scene units).
 */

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

/** Peak mound height in scene units (~6–7 m at tree scale). */
export const TERRAIN_AMPLITUDE = 58;

/**
 * Smooth hills for the forest floor. Seeded by world XZ only so bench +
 * sensor views share the same ground.
 */
export function terrainOffsetY(worldX: number, lateralZ: number): number {
  const n1 = fbm(worldX * 0.00155 + 2.1, lateralZ * 0.00155 - 0.7, 5);
  const n2 = fbm(worldX * 0.0055 - 4.2, lateralZ * 0.0055 + 1.3, 4);
  const n3 = fbm(worldX * 0.014 + 1.0, lateralZ * 0.014 - 2.4, 2);
  /** Stronger low/high contrast so ridges and bowls read clearly. */
  const shaped = (n1 - 0.46) * 1.7 + (n2 - 0.5) * 0.85 + (n3 - 0.5) * 0.28;
  return shaped * TERRAIN_AMPLITUDE;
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
  /** Push mass into clumps; slightly softer than before for mid heights. */
  n = Math.pow(Math.min(1, Math.max(0, (n - 0.28) / 0.72)), 1.45);
  /** ~0.15–1.4 — short lawn / tall meadow without multi-metre blades. */
  return 0.15 + n * 1.25;
}

/**
 * Meadow tint field in [0, 1] — dry / olive / lush patches independent of height.
 * Kept low-frequency so grid cells and ground verts don’t flip hue neighbor-to-neighbor.
 */
export function grassTintNoise(worldX: number, lateralZ: number): number {
  const ox = worldX - 920;
  const oz = lateralZ + 1840;
  const broad = fbm(ox * 0.00078 + 8.3, oz * 0.00078 - 5.1, 3);
  const gentle = fbm(ox * 0.00155 - 3.4, oz * 0.00155 + 11.2, 2);
  let t = broad * 0.82 + gentle * 0.18;
  /** Narrow the sweep toward olive so patches read calmer. */
  t = 0.5 + (t - 0.5) * 0.48;
  return Math.min(1, Math.max(0, t));
}
