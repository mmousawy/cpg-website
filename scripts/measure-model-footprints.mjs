/**
 * Measure ground footprints for learn GLBs using the same scale/placement as
 * ThinLensWorld `useScaledTreeClone` (uniform scale to target height, feet on Y=0).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getBounds, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MODEL_DIR = path.join(ROOT, '../public/learn/models');
const TARGET_HEIGHT = 88; // TREE_DISPLAY_HEIGHT

const MODELS = [
  'tree-oak-01.glb',
  'apple-tree.glb',
  'birch-tree.glb',
  'shade-tree.glb',
  'bush-round-01.glb',
  'lineside-shrub.glb',
  'driftwood-snag.glb',
  'boulder.glb',
  'field-boulder.glb',
  'landscape-boulder-01.glb',
];

/** Trees: trunk / base band only; props: full mesh XZ. */
const TREE_FILES = new Set([
  'tree-oak-01.glb',
  'apple-tree.glb',
  'birch-tree.glb',
  'shade-tree.glb',
]);

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  });

function prepareBounds(nativeMin, nativeMax, height) {
  const nativeY = nativeMax[1] - nativeMin[1];
  const scale = height / Math.max(nativeY, 1e-3);
  const footY = -nativeMin[1] * scale;
  return { scale, footY, nativeMin, nativeMax };
}

function footprintFromAccessors(doc, scale, footYOffset, yMaxFraction, nativeMin, nativeMax) {
  const yMin = footYOffset + nativeMin[1] * scale;
  const yMax = footYOffset + nativeMax[1] * scale;
  const yCut = yMin + (yMax - yMin) * yMaxFraction;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let count = 0;

  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      if (!pos) continue;
      const arr = pos.getArray();
      for (let i = 0; i < arr.length; i += 3) {
        const y = arr[i + 1] * scale + footYOffset;
        if (y > yCut) continue;
        const x = arr[i] * scale;
        const z = arr[i + 2] * scale;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
        count += 1;
      }
    }
  }

  if (count === 0) {
    minX = nativeMin[0] * scale;
    maxX = nativeMax[0] * scale;
    minZ = nativeMin[2] * scale;
    maxZ = nativeMax[2] * scale;
  }

  return {
    halfX: (maxX - minX) * 0.5,
    halfZ: (maxZ - minZ) * 0.5,
    verts: count,
  };
}

const results = [];

for (const file of MODELS) {
  const abs = path.join(MODEL_DIR, file);
  const doc = await io.read(abs);
  await doc.transform(dequantize());
  const scene = doc.getRoot().listScenes()[0];
  const { min, max } = getBounds(scene);
  const prep = prepareBounds(min, max, TARGET_HEIGHT);
  const yFrac = TREE_FILES.has(file) ? 0.24 : 1;
  const fp = footprintFromAccessors(
    doc,
    prep.scale,
    prep.footY,
    yFrac,
    min,
    max,
  );
  results.push({
    file,
    ...fp,
    halfXPerHeight: fp.halfX / TARGET_HEIGHT,
    halfZPerHeight: fp.halfZ / TARGET_HEIGHT,
    nativeSize: [
      max[0] - min[0],
      max[1] - min[1],
      max[2] - min[2],
    ],
  });
}

console.log(JSON.stringify(results, null, 2));
console.log('\n// MODEL_FOOTPRINTS (trees: add trunkBand ~0.26 in thinLensTreeModels.ts):');
for (const r of results) {
  const url = `/learn/models/${r.file}`;
  const trunk = TREE_FILES.has(r.file) ? ', trunkBand: 0.26' : '';
  console.log(
    `  '${url}': { halfXPerHeight: ${r.halfXPerHeight.toFixed(4)}, halfZPerHeight: ${r.halfZPerHeight.toFixed(4)}${trunk} },`,
  );
}