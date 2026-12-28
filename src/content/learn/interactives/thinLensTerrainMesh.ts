/**
 * Triangulated meadow height matching {@link buildWorldTerrainGeometry}.
 * Grass roots sample this surface so blades sit on the visible facets.
 */

import {
  DataTexture,
  FloatType,
  NearestFilter,
  NoColorSpace,
  RGBAFormat,
} from 'three';

import {
  FAR_TERRAIN_HALF,
  NEAR_TERRAIN_HALF,
  RANGE_TERRAIN_HALF,
  terrainOffsetY,
} from './thinLensTerrain';

/** Valley mesh. Rings outside this share its edge so the seam doesn't gap. */
export const NEAR_GROUND_SEGMENTS = 112;
/** Steps from the valley edge out to the near ranges. */
export const RANGE_RADIAL_SEGMENTS = 40;
/** Backdrop ranges, still coarser than the slopes you can walk toward. */
export const FAR_RADIAL_SEGMENTS = 12;

export const TERRAIN_MESH_VALLEY_SIZE = NEAR_GROUND_SEGMENTS + 1;
export const TERRAIN_MESH_RING_EDGE_COUNT = NEAR_GROUND_SEGMENTS * 4;
export const TERRAIN_MESH_RANGE_RING_COUNT = RANGE_RADIAL_SEGMENTS + 1;
export const TERRAIN_MESH_FAR_RING_COUNT = FAR_RADIAL_SEGMENTS + 1;

export type TerrainMeshPoint = {
  x: number;
  z: number;
};

export type TerrainMeshSample = {
  y: number;
  nx: number;
  ny: number;
  nz: number;
};

/** Same square-ring walk as the ground mesh: north, east, south, west. */
export function terrainMeshPointAt(
  half: number,
  edgeIndex: number,
  segments = NEAR_GROUND_SEGMENTS,
): TerrainMeshPoint {
  const side = Math.floor(edgeIndex / segments) % 4;
  const i = edgeIndex % segments;
  const along = -half + (2 * half * i) / segments;
  if (side === 0) return { x: along, z: half };
  if (side === 1) return { x: half, z: -along };
  if (side === 2) return { x: -along, z: -half };
  return { x: -half, z: along };
}

function valleyStep() {
  return (NEAR_TERRAIN_HALF * 2) / NEAR_GROUND_SEGMENTS;
}

function valleyVertex(ix: number, iz: number) {
  const step = valleyStep();
  const x = -NEAR_TERRAIN_HALF + ix * step;
  const z = -NEAR_TERRAIN_HALF + iz * step;
  return { x, y: terrainOffsetY(x, z), z };
}

function ringHalf(innerHalf: number, outerHalf: number, radial: number, ring: number) {
  return innerHalf + (outerHalf - innerHalf) * (ring / radial);
}

function ringVertex(
  innerHalf: number,
  outerHalf: number,
  radial: number,
  ring: number,
  edge: number,
) {
  const half = ringHalf(innerHalf, outerHalf, radial, ring);
  const wrapped = ((edge % TERRAIN_MESH_RING_EDGE_COUNT) + TERRAIN_MESH_RING_EDGE_COUNT)
    % TERRAIN_MESH_RING_EDGE_COUNT;
  const { x, z } = terrainMeshPointAt(half, wrapped);
  return { x, y: terrainOffsetY(x, z), z };
}

function barycentricY(
  px: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
) {
  const v0x = bx - ax;
  const v0z = bz - az;
  const v1x = cx - ax;
  const v1z = cz - az;
  const v2x = px - ax;
  const v2z = pz - az;
  const den = v0x * v1z - v1x * v0z;
  const v = (v2x * v1z - v1x * v2z) / den;
  const w = (v0x * v2z - v2x * v0z) / den;
  const u = 1 - v - w;
  return u * ay + v * by + w * cy;
}

function pointInTriangle(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
) {
  const v0x = bx - ax;
  const v0z = bz - az;
  const v1x = cx - ax;
  const v1z = cz - az;
  const v2x = px - ax;
  const v2z = pz - az;
  const den = v0x * v1z - v1x * v0z;
  if (Math.abs(den) < 1e-8) return false;
  const v = (v2x * v1z - v1x * v2z) / den;
  const w = (v0x * v2z - v2x * v0z) / den;
  const u = 1 - v - w;
  return u >= -1e-4 && v >= -1e-4 && w >= -1e-4;
}

function triangleNormal(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): Pick<TerrainMeshSample, 'nx' | 'ny' | 'nz'> {
  const e1x = bx - ax;
  const e1y = by - ay;
  const e1z = bz - az;
  const e2x = cx - ax;
  const e2y = cy - ay;
  const e2z = cz - az;
  let nx = e1y * e2z - e1z * e2y;
  let ny = e1z * e2x - e1x * e2z;
  let nz = e1x * e2y - e1y * e2x;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  return { nx, ny, nz };
}

function sampleTriangle(
  px: number,
  pz: number,
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  c: { x: number; y: number; z: number },
): TerrainMeshSample {
  return {
    y: barycentricY(px, pz, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z),
    ...triangleNormal(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z),
  };
}

function valleyMeshSample(worldX: number, worldZ: number): TerrainMeshSample {
  const step = valleyStep();
  const segments = NEAR_GROUND_SEGMENTS;
  const fx = (worldX + NEAR_TERRAIN_HALF) / step;
  const fz = (worldZ + NEAR_TERRAIN_HALF) / step;
  const ix = Math.min(segments - 1, Math.max(0, Math.floor(fx)));
  const iz = Math.min(segments - 1, Math.max(0, Math.floor(fz)));
  const u = fx - ix;
  const v = fz - iz;
  const a = valleyVertex(ix, iz);
  const b = valleyVertex(ix + 1, iz);
  const c = valleyVertex(ix, iz + 1);
  const d = valleyVertex(ix + 1, iz + 1);
  /** Matches `indices.push(a, b, d, a, d, c)`. */
  if (u >= v) return sampleTriangle(worldX, worldZ, a, b, d);
  return sampleTriangle(worldX, worldZ, a, d, c);
}

function ringEdgeCoord(worldX: number, worldZ: number) {
  const m = Math.max(Math.abs(worldX), Math.abs(worldZ));
  if (m < 1e-8) return 0;
  const segments = NEAR_GROUND_SEGMENTS;
  if (Math.abs(worldZ) >= Math.abs(worldX)) {
    if (worldZ >= 0) return ((worldX + m) / (2 * m)) * segments;
    return 2 * segments + ((-worldX + m) / (2 * m)) * segments;
  }
  if (worldX >= 0) return segments + ((m - worldZ) / (2 * m)) * segments;
  return 3 * segments + ((m + worldZ) / (2 * m)) * segments;
}

function ringBandSample(
  worldX: number,
  worldZ: number,
  innerHalf: number,
  outerHalf: number,
  radial: number,
): TerrainMeshSample {
  const cheb = Math.max(Math.abs(worldX), Math.abs(worldZ));
  const span = outerHalf - innerHalf;
  const u = span <= 1e-8 ? 0 : (cheb - innerHalf) / span;
  const ringF = Math.min(radial - 1e-6, Math.max(0, u * radial));
  const ring = Math.min(radial - 1, Math.max(0, Math.floor(ringF)));
  const edgeCount = TERRAIN_MESH_RING_EDGE_COUNT;
  let edgeF = ringEdgeCoord(worldX, worldZ);
  if (edgeF >= edgeCount) edgeF -= edgeCount;
  if (edgeF < 0) edgeF += edgeCount;
  const edge = Math.min(edgeCount - 1, Math.max(0, Math.floor(edgeF)));
  const next = (edge + 1) % edgeCount;

  const a = ringVertex(innerHalf, outerHalf, radial, ring, edge);
  const b = ringVertex(innerHalf, outerHalf, radial, ring, next);
  const c = ringVertex(innerHalf, outerHalf, radial, ring + 1, edge);
  const d = ringVertex(innerHalf, outerHalf, radial, ring + 1, next);

  if (pointInTriangle(worldX, worldZ, a.x, a.z, b.x, b.z, d.x, d.z)) {
    return sampleTriangle(worldX, worldZ, a, b, d);
  }
  if (pointInTriangle(worldX, worldZ, a.x, a.z, d.x, d.z, c.x, c.z)) {
    return sampleTriangle(worldX, worldZ, a, d, c);
  }
  /** Numerical fallback on shared edges. */
  const yAbd = barycentricY(
    worldX, worldZ, a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z,
  );
  return {
    y: yAbd,
    ...triangleNormal(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z),
  };
}

/**
 * Triangle-interpolated ground height and facet normal at world XZ.
 * Equals {@link terrainOffsetY} on mesh vertices.
 */
export function terrainMeshSample(worldX: number, worldZ: number): TerrainMeshSample {
  const cheb = Math.max(Math.abs(worldX), Math.abs(worldZ));
  if (cheb <= NEAR_TERRAIN_HALF) {
    return valleyMeshSample(worldX, worldZ);
  }
  if (cheb <= RANGE_TERRAIN_HALF) {
    return ringBandSample(
      worldX,
      worldZ,
      NEAR_TERRAIN_HALF,
      RANGE_TERRAIN_HALF,
      RANGE_RADIAL_SEGMENTS,
    );
  }
  return ringBandSample(
    worldX,
    worldZ,
    RANGE_TERRAIN_HALF,
    FAR_TERRAIN_HALF,
    FAR_RADIAL_SEGMENTS,
  );
}

export function terrainMeshOffsetY(worldX: number, worldZ: number) {
  return terrainMeshSample(worldX, worldZ).y;
}

function heightTextureFromGrid(
  width: number,
  height: number,
  sample: (i: number, j: number) => number,
) {
  const data = new Float32Array(width * height * 4);
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const idx = (j * width + i) * 4;
      data[idx] = sample(i, j);
      data[idx + 1] = 0;
      data[idx + 2] = 0;
      data[idx + 3] = 1;
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.colorSpace = NoColorSpace;
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export type TerrainMeshHeightTextures = {
  valleyHeightMap: DataTexture;
  rangeRingHeightMap: DataTexture;
  farRingHeightMap: DataTexture;
};

let meshHeightTextures: TerrainMeshHeightTextures | null = null;

/** Exact mesh-vertex heights for the grass vertex shader. Cached for both canvases. */
export function getTerrainMeshHeightTextures(): TerrainMeshHeightTextures {
  if (meshHeightTextures) return meshHeightTextures;
  meshHeightTextures = {
    valleyHeightMap: heightTextureFromGrid(
      TERRAIN_MESH_VALLEY_SIZE,
      TERRAIN_MESH_VALLEY_SIZE,
      (ix, iz) => valleyVertex(ix, iz).y,
    ),
    rangeRingHeightMap: heightTextureFromGrid(
      TERRAIN_MESH_RING_EDGE_COUNT,
      TERRAIN_MESH_RANGE_RING_COUNT,
      (edge, ring) => ringVertex(
        NEAR_TERRAIN_HALF,
        RANGE_TERRAIN_HALF,
        RANGE_RADIAL_SEGMENTS,
        ring,
        edge,
      ).y,
    ),
    farRingHeightMap: heightTextureFromGrid(
      TERRAIN_MESH_RING_EDGE_COUNT,
      TERRAIN_MESH_FAR_RING_COUNT,
      (edge, ring) => ringVertex(
        RANGE_TERRAIN_HALF,
        FAR_TERRAIN_HALF,
        FAR_RADIAL_SEGMENTS,
        ring,
        edge,
      ).y,
    ),
  };
  return meshHeightTextures;
}

/** GLSL mesh sample — same triangles and vertex heights as the ground mesh. */
export const THIN_LENS_TERRAIN_MESH_GLSL = /* glsl */ `
  const float TL_NEAR_HALF = float(${NEAR_TERRAIN_HALF});
  const float TL_RANGE_HALF = float(${RANGE_TERRAIN_HALF});
  const float TL_FAR_HALF = float(${FAR_TERRAIN_HALF});
  const float TL_NEAR_SEGMENTS = float(${NEAR_GROUND_SEGMENTS});
  const float TL_RANGE_RADIAL = float(${RANGE_RADIAL_SEGMENTS});
  const float TL_FAR_RADIAL = float(${FAR_RADIAL_SEGMENTS});
  const float TL_RING_EDGES = float(${TERRAIN_MESH_RING_EDGE_COUNT});

  vec2 tlTerrainMeshPointAt(float halfExtent, float edgeIndex) {
    float side = mod(floor(edgeIndex / TL_NEAR_SEGMENTS), 4.0);
    float i = mod(edgeIndex, TL_NEAR_SEGMENTS);
    float along = -halfExtent + (2.0 * halfExtent * i) / TL_NEAR_SEGMENTS;
    if (side < 0.5) return vec2(along, halfExtent);
    if (side < 1.5) return vec2(halfExtent, -along);
    if (side < 2.5) return vec2(-along, -halfExtent);
    return vec2(-halfExtent, along);
  }

  float tlValleyHeight(int ix, int iz) {
    int size = int(TL_NEAR_SEGMENTS) + 1;
    ix = clamp(ix, 0, size - 1);
    iz = clamp(iz, 0, size - 1);
    return texelFetch(uValleyHeightMap, ivec2(ix, iz), 0).r;
  }

  float tlRingHeight(sampler2D map, int ring, int edge, int ringCount) {
    int edges = int(TL_RING_EDGES);
    int wrapped = edge - (edge / edges) * edges;
    if (wrapped < 0) wrapped += edges;
    ring = clamp(ring, 0, ringCount - 1);
    return texelFetch(map, ivec2(wrapped, ring), 0).r;
  }

  float tlRingEdgeCoord(vec2 worldXZ) {
    float m = max(abs(worldXZ.x), abs(worldXZ.y));
    if (m < 1.0e-8) return 0.0;
    if (abs(worldXZ.y) >= abs(worldXZ.x)) {
      if (worldXZ.y >= 0.0) return ((worldXZ.x + m) / (2.0 * m)) * TL_NEAR_SEGMENTS;
      return 2.0 * TL_NEAR_SEGMENTS + ((-worldXZ.x + m) / (2.0 * m)) * TL_NEAR_SEGMENTS;
    }
    if (worldXZ.x >= 0.0) {
      return TL_NEAR_SEGMENTS + ((m - worldXZ.y) / (2.0 * m)) * TL_NEAR_SEGMENTS;
    }
    return 3.0 * TL_NEAR_SEGMENTS + ((m + worldXZ.y) / (2.0 * m)) * TL_NEAR_SEGMENTS;
  }

  float tlBaryY(
    vec2 p,
    vec2 a, float ay,
    vec2 b, float by,
    vec2 c, float cy
  ) {
    vec2 v0 = b - a;
    vec2 v1 = c - a;
    vec2 v2 = p - a;
    float den = v0.x * v1.y - v1.x * v0.y;
    float v = (v2.x * v1.y - v1.x * v2.y) / den;
    float w = (v0.x * v2.y - v2.x * v0.y) / den;
    float u = 1.0 - v - w;
    return u * ay + v * by + w * cy;
  }

  bool tlPointInTri(vec2 p, vec2 a, vec2 b, vec2 c) {
    vec2 v0 = b - a;
    vec2 v1 = c - a;
    vec2 v2 = p - a;
    float den = v0.x * v1.y - v1.x * v0.y;
    if (abs(den) < 1.0e-8) return false;
    float v = (v2.x * v1.y - v1.x * v2.y) / den;
    float w = (v0.x * v2.y - v2.x * v0.y) / den;
    float u = 1.0 - v - w;
    return u >= -1.0e-4 && v >= -1.0e-4 && w >= -1.0e-4;
  }

  vec3 tlTriNormal(vec3 a, vec3 b, vec3 c) {
    vec3 n = cross(b - a, c - a);
    float len = length(n);
    n = len > 1.0e-8 ? n / len : vec3(0.0, 1.0, 0.0);
    if (n.y < 0.0) n = -n;
    return n;
  }

  vec4 tlSampleTri(vec2 p, vec3 a, vec3 b, vec3 c) {
    float y = tlBaryY(p, a.xz, a.y, b.xz, b.y, c.xz, c.y);
    vec3 n = tlTriNormal(a, b, c);
    return vec4(y, n);
  }

  vec4 tlValleyMeshSample(vec2 worldXZ) {
    float step = (TL_NEAR_HALF * 2.0) / TL_NEAR_SEGMENTS;
    vec2 f = (worldXZ + vec2(TL_NEAR_HALF)) / step;
    int ix = int(clamp(floor(f.x), 0.0, TL_NEAR_SEGMENTS - 1.0));
    int iz = int(clamp(floor(f.y), 0.0, TL_NEAR_SEGMENTS - 1.0));
    float u = f.x - float(ix);
    float v = f.y - float(iz);
    vec3 a = vec3(-TL_NEAR_HALF + float(ix) * step, tlValleyHeight(ix, iz), -TL_NEAR_HALF + float(iz) * step);
    vec3 b = vec3(a.x + step, tlValleyHeight(ix + 1, iz), a.z);
    vec3 c = vec3(a.x, tlValleyHeight(ix, iz + 1), a.z + step);
    vec3 d = vec3(a.x + step, tlValleyHeight(ix + 1, iz + 1), a.z + step);
    if (u >= v) return tlSampleTri(worldXZ, a, b, d);
    return tlSampleTri(worldXZ, a, d, c);
  }

  vec4 tlRingBandSample(
    vec2 worldXZ,
    float innerHalf,
    float outerHalf,
    float radial,
    sampler2D heightMap,
    int ringCount
  ) {
    float cheb = max(abs(worldXZ.x), abs(worldXZ.y));
    float span = max(outerHalf - innerHalf, 1.0e-6);
    float ringF = clamp(((cheb - innerHalf) / span) * radial, 0.0, radial - 1.0e-4);
    int ring = int(floor(ringF));
    float edgeF = tlRingEdgeCoord(worldXZ);
    if (edgeF >= TL_RING_EDGES) edgeF -= TL_RING_EDGES;
    int edge = int(clamp(floor(edgeF), 0.0, TL_RING_EDGES - 1.0));
    int next = edge + 1;
    if (next >= int(TL_RING_EDGES)) next = 0;

    float innerRingHalf = innerHalf + (outerHalf - innerHalf) * (float(ring) / radial);
    float outerRingHalf = innerHalf + (outerHalf - innerHalf) * (float(ring + 1) / radial);
    vec2 aXZ = tlTerrainMeshPointAt(innerRingHalf, float(edge));
    vec2 bXZ = tlTerrainMeshPointAt(innerRingHalf, float(next));
    vec2 cXZ = tlTerrainMeshPointAt(outerRingHalf, float(edge));
    vec2 dXZ = tlTerrainMeshPointAt(outerRingHalf, float(next));
    vec3 a = vec3(aXZ.x, tlRingHeight(heightMap, ring, edge, ringCount), aXZ.y);
    vec3 b = vec3(bXZ.x, tlRingHeight(heightMap, ring, next, ringCount), bXZ.y);
    vec3 c = vec3(cXZ.x, tlRingHeight(heightMap, ring + 1, edge, ringCount), cXZ.y);
    vec3 d = vec3(dXZ.x, tlRingHeight(heightMap, ring + 1, next, ringCount), dXZ.y);

    if (tlPointInTri(worldXZ, a.xz, b.xz, d.xz)) return tlSampleTri(worldXZ, a, b, d);
    if (tlPointInTri(worldXZ, a.xz, d.xz, c.xz)) return tlSampleTri(worldXZ, a, d, c);
    return tlSampleTri(worldXZ, a, b, d);
  }

  vec4 thinLensTerrainMeshSample(vec2 worldXZ) {
    float cheb = max(abs(worldXZ.x), abs(worldXZ.y));
    if (cheb <= TL_NEAR_HALF) return tlValleyMeshSample(worldXZ);
    if (cheb <= TL_RANGE_HALF) {
      return tlRingBandSample(
        worldXZ,
        TL_NEAR_HALF,
        TL_RANGE_HALF,
        TL_RANGE_RADIAL,
        uRangeRingHeightMap,
        int(TL_RANGE_RADIAL) + 1
      );
    }
    return tlRingBandSample(
      worldXZ,
      TL_RANGE_HALF,
      TL_FAR_HALF,
      TL_FAR_RADIAL,
      uFarRingHeightMap,
      int(TL_FAR_RADIAL) + 1
    );
  }
`;
