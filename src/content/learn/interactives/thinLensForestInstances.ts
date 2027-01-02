import {
  Box3,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';

import { applyCloudShadows } from './thinLensCloudShadows';
import { isSwayingForestTree } from './thinLensTreeModels';
import { applyTreeWind, bakeTreeHeightAttribute } from './thinLensTreeWind';

export type ForestPrototypePart = {
  geometry: Mesh['geometry'];
  material: Material | Material[];
  localMatrix: Matrix4;
};

export type ForestPrototype = {
  parts: ForestPrototypePart[];
  nativeHeight: number;
  footY: number;
};

const prototypeCache = new Map<string, ForestPrototype>();
const _position = new Vector3();
const _quaternion = new Quaternion();
const _scale = new Vector3();
const _foot = new Matrix4();
const _up = new Vector3(0, 1, 0);

function prepareMaterial(
  material: Material | Material[],
  sway: boolean,
): Material | Material[] {
  const entries = Array.isArray(material) ? material : [material];
  for (const entry of entries) {
    applyCloudShadows(entry);
    if (sway) applyTreeWind(entry);
  }
  return material;
}

/** Shared GLB meshes, scaled later per instance. Materials get cloud shadows once. */
export function getForestPrototype(url: string, scene: Object3D): ForestPrototype {
  const cached = prototypeCache.get(url);
  if (cached) return cached;

  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene);
  const size = new Vector3();
  box.getSize(size);
  const nativeHeight = Math.max(size.y, 1e-3);
  const sway = isSwayingForestTree(url);

  const parts: ForestPrototypePart[] = [];
  scene.traverse((obj) => {
    const mesh = obj as Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (sway) {
      bakeTreeHeightAttribute(
        mesh.geometry as BufferGeometry,
        mesh.matrixWorld,
        box.min.y,
        nativeHeight,
      );
    }
    parts.push({
      geometry: mesh.geometry,
      material: prepareMaterial(mesh.material, sway),
      localMatrix: mesh.matrixWorld.clone(),
    });
  });

  const prototype: ForestPrototype = {
    parts,
    nativeHeight,
    footY: box.min.y,
  };
  prototypeCache.set(url, prototype);
  return prototype;
}

export function writeForestInstanceMatrix(
  target: Matrix4,
  prototype: ForestPrototype,
  partLocal: Matrix4,
  worldX: number,
  worldY: number,
  lateralZ: number,
  height: number,
  rotationY: number,
) {
  const scale = height / prototype.nativeHeight;
  _position.set(worldX, worldY, lateralZ);
  _quaternion.setFromAxisAngle(_up, rotationY);
  _scale.setScalar(scale);
  target.compose(_position, _quaternion, _scale);
  _foot.makeTranslation(0, -prototype.footY, 0);
  target.multiply(_foot);
  target.multiply(partLocal);
}
