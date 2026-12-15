import { readFileSync } from 'node:fs';

let src = readFileSync('src/content/learn/interactives/thinLensTerrain.ts', 'utf8');
src = src.replace(/import[\s\S]*?;\r?\n/, 'const LAWN_MESH_HALF = 1000;\n');
src = src.replace(/^export /gm, '');
src = src.replace(/type DistantRange = \{[\s\S]*?\};\r?\n/, '');
src = src.replace(/: readonly DistantRange\[\]/, '');
src = src.replace(/type Rgb = readonly \[number, number, number\];\r?\n/, '');
src = src.replace(/: \[number, number, number\]/g, '');
src = src.replace(/: Rgb/g, '');
src = src.replace(/: number/g, '');
src = src.replace(/!/g, '');
const { terrainOffsetY } = new Function(`${src}; return { terrainOffsetY };`)();

const xs = [-3400, -2460, -1800, -1200, -881, -600, 0, 600, 881, 1200, 2100, 2620, 3400];
console.log(['z', ...xs].join('\t'));
for (const z of [0, -280, 881, 1680, 2480]) {
  console.log([z, ...xs.map((x) => terrainOffsetY(x, z).toFixed(0))].join('\t'));
}
