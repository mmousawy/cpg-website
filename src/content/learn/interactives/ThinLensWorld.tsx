'use client';

/**
 * Three.js materials, uniforms, and InstancedMesh visibility are mutated each
 * frame by design — React Compiler’s immutability lint does not apply here.
 */
/* eslint-disable react-hooks/immutability */

import { useGLTF } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AmbientLight,
  BackSide,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Frustum,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Object3D as ThreeObject3D,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Sphere,
  SphereGeometry,
  Vector3,
  type Group,
  type Object3D,
} from 'three';

import {
  CLOUD_SHADOW_GLSL,
  applyCloudShadows,
  cloudShadowTimeUniform,
  sunDayFactorUniform,
  sunDirectionUniform,
  thinLensSunDirection,
} from './thinLensCloudShadows';

import {
  BARREL_RADIUS,
  BODY_HALF_DEPTH,
  BODY_HALF_HEIGHT,
  CAMERA_BODY_BACK_OVERHANG,
  CAMERA_BODY_FRONT_OVERHANG,
  FOV_INFINITY_DEPTH,
  GROUND_Y,
  LAWN_HALF,
  LAWN_MESH_SIZE,
  LENS_APERTURE_HALF_MIN,
  LENS_DRAW_RADIUS,
  LENS_ELEMENT_RX,
  LENS_ELEMENT_RY,
  SENSOR_HALF_HEIGHT,
  SENSOR_HALF_WIDTH,
  TREE_DISPLAY_HEIGHT,
  focusAreaBandScene,
  frustumHalfHeightAtDepth,
  frustumHalfWidthAtDepth,
  playgroundLookDirection,
  type ThinLensCameraView,
  type ThinLensTreeView,
  type TreeId,
} from './thinLensSceneShared';
import {
  TERRAIN_AMPLITUDE,
  grassHeightNoise,
  grassTintNoise,
  terrainOffsetY,
} from './thinLensTerrain';
import {
  TREE_MODEL_URLS,
  buildRandomForestPoses,
  modelUrlForTreeId,
  type ForestTreePose,
  type TreeModelUrl,
} from './thinLensTreeModels';

/** Sky sphere radius — far past the meadow / slab so the dome reads as distant. */
const SKY_SPHERE_RADIUS = 14000;

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

/** One ShaderMaterial per mount; uniform updates belong in layout effects / useFrame. */
function useStableShaderMaterial(factory: () => ShaderMaterial): ShaderMaterial {
  const [material] = useState(factory);
  return material;
}

export type ThinLensWorldMode = 'bench' | 'sensor';

export type ThinLensWorldProps = {
  mode: ThinLensWorldMode;
  trees: readonly ThinLensTreeView[];
  camera: ThinLensCameraView;
  focalLength: number;
  fNumber?: number;
  focusDistance: number | null;
  /** Scene brightness for the sensor view (0 = dark). */
  exposureBrightness?: number;
  onTreePointerDown?: (id: TreeId, event: ThreeEvent<PointerEvent>) => void;
  onCameraPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
};

for (const url of TREE_MODEL_URLS) {
  useGLTF.preload(url);
}

function useScaledTreeClone(
  url: TreeModelUrl,
  height: number,
  castShadow: boolean,
) {
  const { scene } = useGLTF(url);
  return useMemo(() => {
    const clone = scene.clone(true);
    const box = new Box3().setFromObject(clone);
    const size = new Vector3();
    box.getSize(size);
    const scale = height / Math.max(size.y, 1e-3);
    clone.scale.setScalar(scale);
    clone.position.set(0, -box.min.y * scale, 0);
    clone.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((mat) => {
          const cloned = mat.clone();
          applyCloudShadows(cloned);
          return cloned;
        });
      } else if (mesh.material) {
        mesh.material = mesh.material.clone();
        applyCloudShadows(mesh.material);
      }
    });
    return clone;
  }, [castShadow, height, scene]);
}

function GlbTree({
  url,
  worldX,
  worldY,
  lateralZ,
  height,
  rotationY = 0,
  interactive = false,
  castShadow = true,
  /** Rocks / shrubs / snags stay planted; only trees sway. */
  sway = true,
  rootRef,
  onPointerDown,
}: {
  url: TreeModelUrl;
  worldX: number;
  worldY: number;
  lateralZ: number;
  height: number;
  rotationY?: number;
  interactive?: boolean;
  castShadow?: boolean;
  sway?: boolean;
  rootRef?: (group: Group | null) => void;
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
}) {
  const clone = useScaledTreeClone(url, height, castShadow);
  const rootLocalRef = useRef<Group | null>(null);
  const swayRef = useRef<Group>(null);
  const phase = worldX * 0.031 + lateralZ * 0.027;
  const elapsedRef = useRef(0);

  useFrame((_, delta) => {
    if (!sway) return;
    const node = swayRef.current;
    const root = rootLocalRef.current;
    if (!node) return;
    /** Parent LOD clears swayActive when the prop is mid/far. */
    if (root && root.userData.swayActive === false) {
      node.rotation.x = 0;
      node.rotation.z = 0;
      return;
    }
    elapsedRef.current += delta;
    const t = elapsedRef.current;
    /** Gentle lean — taller trees move a hair more. */
    const amp = 0.016 + Math.min(height / TREE_DISPLAY_HEIGHT, 1.4) * 0.012;
    node.rotation.x = Math.sin(t * 0.9 + phase) * amp;
    node.rotation.z = Math.sin(t * 1.15 + phase * 1.35) * amp * 0.65;
  });

  return (
    <group
      ref={(group) => {
        rootLocalRef.current = group;
        rootRef?.(group);
      }}
      position={[worldX, worldY, lateralZ]}
      rotation={[0, rotationY, 0]}
      onPointerDown={interactive ? onPointerDown : undefined}
    >
      <group
        ref={swayRef}
      >
        <primitive
          object={clone}
        />
      </group>
      {interactive ? (
        <mesh
          position={[0, height / 2, 0]}
          visible={false}
        >
          <cylinderGeometry
            args={[22, 22, height, 8]}
          />
          <meshBasicMaterial />
        </mesh>
      ) : null}
    </group>
  );
}

function TreeMesh3D({
  tree,
  interactive,
  onPointerDown,
}: {
  tree: ThinLensTreeView;
  interactive: boolean;
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
}) {
  const worldY = GROUND_Y + terrainOffsetY(tree.worldX, tree.lateralZ);
  return (
    <GlbTree
      url={modelUrlForTreeId(tree.id)}
      worldX={tree.worldX}
      worldY={worldY}
      lateralZ={tree.lateralZ}
      height={tree.height || TREE_DISPLAY_HEIGHT}
      interactive={interactive}
      onPointerDown={onPointerDown}
    />
  );
}

/** Mount this many GLB clones per frame so load doesn’t hitch. */
const FOREST_MOUNT_BATCH = 12;

/**
 * Distance LOD bands from the thin-lens camera body (not the orbiting
 * isometric view cam). XZ-only so height doesn’t skew the rings.
 * Bench uses tight rings; sensor keeps subjects out near the clip plane so
 * telephoto / far focus doesn’t make the world vanish.
 */
const LOD_PROP_NEAR = 900;
const LOD_PROP_MID = 1600;
const LOD_PROP_FAR_BENCH = 2800;
const LOD_PROP_FAR_SENSOR = 12000;
const LOD_GRASS_FAR = 9000;
/** Single ground mesh resolution (tiled LODs left visible seams). */
/** Segment density for the lawn-sized mesh (was tuned for the old 7200 square). */
const GROUND_SEGMENTS = 48;
/** Short earth lip under the meadow (scene units). */
const GROUND_SLAB_DEPTH = 180;

const _lodFrustum = new Frustum();
const _lodProjScreen = new Matrix4();
const _lodSphere = new Sphere();

function distanceLodFromCamera(
  camX: number,
  camZ: number,
  x: number,
  z: number,
  near: number,
  mid: number,
  far: number,
): 0 | 1 | 2 | 3 {
  const dx = camX - x;
  const dz = camZ - z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d > far) return 3;
  if (d > mid) return 2;
  if (d > near) return 1;
  return 0;
}

function setMeshCastShadow(root: Object3D, enabled: boolean) {
  root.traverse((obj) => {
    const mesh = obj as Mesh;
    if (mesh.isMesh) mesh.castShadow = enabled;
  });
}

function ForestTrees({
  cameraView,
  interactiveTrees,
  bench,
}: {
  cameraView: ThinLensCameraView;
  interactiveTrees: readonly ThinLensTreeView[];
  /** Iso bench: frustum-cull off-screen props; live view uses distance only. */
  bench: boolean;
}) {
  const rootRefs = useRef<(Group | null)[]>([]);
  const [mountedCount, setMountedCount] = useState(0);
  const camX = cameraView.frontLensX;
  const camZ = cameraView.lateralZ;

  const poses = useMemo(
    () => buildRandomForestPoses({
      seed: 0x7e3a91c2,
      count: 64,
      groundY: GROUND_Y,
      keepOut: interactiveTrees.map((t) => ({
        worldX: t.worldX,
        lateralZ: t.lateralZ,
      })),
    }),
    // Place once across the full grid; stays put while dragging.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const spheres = useMemo(
    () => poses.map((pose) => {
      const sphere = new Sphere();
      sphere.center.set(
        pose.worldX,
        pose.worldY + pose.height * 0.45,
        pose.lateralZ,
      );
      sphere.radius = Math.max(pose.height * 0.7, 28);
      return sphere;
    }),
    [poses],
  );

  useEffect(() => {
    let cancelled = false;
    let count = 0;
    const pump = () => {
      if (cancelled) return;
      count = Math.min(poses.length, count + FOREST_MOUNT_BATCH);
      setMountedCount(count);
      if (count < poses.length) {
        requestAnimationFrame(pump);
      }
    };
    const idle = window.requestIdleCallback?.(
      () => requestAnimationFrame(pump),
      { timeout: 400 },
    );
    if (idle == null) {
      const t = window.setTimeout(() => requestAnimationFrame(pump), 50);
      return () => {
        cancelled = true;
        window.clearTimeout(t);
      };
    }
    return () => {
      cancelled = true;
      window.cancelIdleCallback?.(idle);
    };
  }, [poses.length]);

  useFrame(({ camera }) => {
    camera.updateMatrixWorld();
    _lodProjScreen.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    _lodFrustum.setFromProjectionMatrix(_lodProjScreen);
    const limit = mountedCount;
    for (let i = 0; i < limit; i += 1) {
      const root = rootRefs.current[i];
      if (!root) continue;
      const sphere = spheres[i]!;
      _lodSphere.copy(sphere);
      const inView = _lodFrustum.intersectsSphere(_lodSphere);
      const distLod = distanceLodFromCamera(
        camX,
        camZ,
        sphere.center.x,
        sphere.center.z,
        LOD_PROP_NEAR,
        LOD_PROP_MID,
        bench ? LOD_PROP_FAR_BENCH : LOD_PROP_FAR_SENSOR,
      );
      /**
       * Iso bench: drop fully off-screen props.
       * Live view: keep in-range trees drawn (and casting) even when the
       * canopy leaves the camera frustum — otherwise shadows that still
       * fall into frame vanish with the mesh (Three skips invisible casters).
       */
      const lod = bench && !inView ? 3 : distLod;
      if (root.userData.lod === lod && root.userData.bench === bench) continue;
      root.userData.lod = lod;
      root.userData.bench = bench;
      root.visible = lod < 3;
      setMeshCastShadow(root, lod < 3);
      root.userData.swayActive = lod === 0 && inView;
    }
  });

  return (
    <group>
      {poses.slice(0, mountedCount).map((pose: ForestTreePose, index) => (
        <GlbTree
          key={pose.key}
          url={pose.url}
          worldX={pose.worldX}
          worldY={pose.worldY}
          lateralZ={pose.lateralZ}
          height={pose.height}
          rotationY={pose.rotationY}
          castShadow
          sway={pose.kind === 'tree'}
          rootRef={(group) => {
            rootRefs.current[index] = group;
          }}
        />
      ))}
    </group>
  );
}

/**
 * Aim quaternion: local −X (barrel look) → playground yaw/pitch.
 * Geometry for the body + frustum is authored in that local frame.
 */
function usePlaygroundAimQuat(yaw: number, pitch: number) {
  return useMemo(() => {
    const look = new Vector3();
    playgroundLookDirection(yaw, pitch, look);
    return new Quaternion().setFromUnitVectors(new Vector3(-1, 0, 0), look);
  }, [pitch, yaw]);
}

function CameraBody({
  camera,
  interactive,
  onPointerDown,
  hideForSensor,
}: {
  camera: ThinLensCameraView;
  interactive: boolean;
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
  hideForSensor: boolean;
}) {
  if (hideForSensor) return null;

  const {
    sensorX,
    frontLensX,
    rearLensX,
    barrelFrontX,
    apertureX,
    apertureHalfHeight,
  } = camera;

  /** Positions relative to barrel front (group origin). */
  const lx = (worldX: number) => worldX - barrelFrontX;

  const bodyMinX = lx(sensorX - CAMERA_BODY_FRONT_OVERHANG);
  const bodyMaxX = lx(sensorX + CAMERA_BODY_BACK_OVERHANG);
  const bodyLen = bodyMaxX - bodyMinX;
  const bodyCenterX = (bodyMinX + bodyMaxX) / 2;
  const barrelLen = Math.max(sensorX - CAMERA_BODY_FRONT_OVERHANG - barrelFrontX, 8);
  const barrelCenterX = lx(barrelFrontX) + barrelLen / 2;
  /** Opening stays inside the glass — wide open ≈ almost full, stopped-down ≈ small hole. */
  const irisOuter = LENS_DRAW_RADIUS * 0.98;
  const irisOpenMax = LENS_DRAW_RADIUS * 0.9;
  const irisOpenMin = LENS_DRAW_RADIUS * 0.16;
  const openT = clamp01(
    (apertureHalfHeight - LENS_APERTURE_HALF_MIN)
    / Math.max(LENS_ELEMENT_RY - LENS_APERTURE_HALF_MIN, 1),
  );
  const irisOpen = irisOpenMin + openT * (irisOpenMax - irisOpenMin);

  return (
    <group
      onPointerDown={interactive ? onPointerDown : undefined}
    >
      {/* Body */}
      <mesh
        position={[bodyCenterX, 0, 0]}
        castShadow
        receiveShadow
      >
        <boxGeometry
          args={[bodyLen, BODY_HALF_HEIGHT * 2, BODY_HALF_DEPTH * 2]}
        />
        <meshStandardMaterial
          color="#3d4654"
          roughness={0.55}
          metalness={0.15}
        />
      </mesh>
      {/* Sensor face */}
      <mesh
        position={[lx(sensorX) - 0.5, 0, 0]}
      >
        <boxGeometry
          args={[1, SENSOR_HALF_HEIGHT * 2, SENSOR_HALF_WIDTH * 2]}
        />
        <meshStandardMaterial
          color="#1a222c"
          roughness={0.8}
        />
      </mesh>
      {/* Barrel */}
      <mesh
        position={[barrelCenterX, 0, 0]}
        rotation={[0, 0, Math.PI / 2]}
        castShadow
        receiveShadow
      >
        <cylinderGeometry
          args={[BARREL_RADIUS, BARREL_RADIUS, barrelLen, 24]}
        />
        <meshStandardMaterial
          color="#2f3742"
          roughness={0.45}
          metalness={0.2}
        />
      </mesh>
      {/* Front glass */}
      <mesh
        position={[lx(frontLensX), 0, 0]}
        rotation={[0, 0, Math.PI / 2]}
      >
        <cylinderGeometry
          args={[LENS_DRAW_RADIUS, LENS_DRAW_RADIUS, LENS_ELEMENT_RX * 1.4, 28]}
        />
        <meshStandardMaterial
          color="#7eb6ff"
          transparent
          opacity={0.35}
          roughness={0.1}
          metalness={0.05}
        />
      </mesh>
      {/* Rear group */}
      <mesh
        position={[lx(rearLensX), 0, 0]}
        rotation={[0, 0, Math.PI / 2]}
      >
        <cylinderGeometry
          args={[LENS_DRAW_RADIUS * 0.92, LENS_DRAW_RADIUS * 0.92, LENS_ELEMENT_RX, 24]}
        />
        <meshStandardMaterial
          color="#9ec8ff"
          transparent
          opacity={0.3}
          roughness={0.12}
        />
      </mesh>
      {/* Iris diaphragm — dark ring; opening never exceeds the glass. */}
      <mesh
        position={[lx(apertureX), 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
      >
        <ringGeometry
          args={[irisOpen, irisOuter, 48]}
        />
        <meshStandardMaterial
          color="#0d1016"
          roughness={0.9}
          side={DoubleSide}
        />
      </mesh>
      {/* Optical axis stub */}
      <mesh
        position={[bodyMaxX / 2, 0, 0]}
      >
        <boxGeometry
          args={[bodyMaxX, 1.2, 1.2]}
        />
        <meshBasicMaterial
          color="#6b7280"
        />
      </mesh>
    </group>
  );
}

/**
 * Frustum corners in barrel-local space (origin at barrel front, look −X).
 * Parent under the playground aim group to place / aim in the world.
 */
function frustumCornerPositions(
  depthNear: number,
  depthFar: number,
  focalLength: number,
): Float32Array {
  const nH = frustumHalfHeightAtDepth(depthNear, focalLength);
  const nW = frustumHalfWidthAtDepth(depthNear, focalLength);
  const fH = frustumHalfHeightAtDepth(depthFar, focalLength);
  const fW = frustumHalfWidthAtDepth(depthFar, focalLength);
  const nX = -depthNear;
  const fX = -depthFar;
  return new Float32Array([
    nX, nH, -nW,
    nX, nH, nW,
    nX, -nH, nW,
    nX, -nH, -nW,
    fX, fH, -fW,
    fX, fH, fW,
    fX, -fH, fW,
    fX, -fH, -fW,
  ]);
}

/** Closed frustum (volume) — includes near/far end caps. */
function buildFrustumSegmentGeometry(
  depthNear: number,
  depthFar: number,
  focalLength: number,
) {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(
      frustumCornerPositions(depthNear, depthFar, focalLength),
      3,
    ),
  );
  geometry.setIndex(new BufferAttribute(new Uint16Array([
    0, 1, 5, 0, 5, 4,
    1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6,
    3, 0, 4, 3, 4, 7,
    4, 5, 6, 4, 6, 7,
    0, 1, 2, 0, 2, 3,
  ]), 1));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Open frustum shell — side walls only. End caps at constant depth render as
 * a hard amber “wall” when used for the focus gradient.
 */
function buildFrustumShellGeometry(
  depthNear: number,
  depthFar: number,
  focalLength: number,
) {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(
      frustumCornerPositions(depthNear, depthFar, focalLength),
      3,
    ),
  );
  geometry.setIndex(new BufferAttribute(new Uint16Array([
    0, 1, 5, 0, 5, 4,
    1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6,
    3, 0, 4, 3, 4, 7,
  ]), 1));
  geometry.computeVertexNormals();
  return geometry;
}

/** Drawn FOV tip — short of {@link FOV_INFINITY_DEPTH} so outlines can fade out. */
const FOV_DRAW_DEPTH = FOV_INFINITY_DEPTH * 0.9;
/** Depth where cyan frustum opacity begins easing toward 0. */
const FOV_FADE_START_DEPTH = FOV_INFINITY_DEPTH * 0.62;

function FocusBandGradient({
  camera,
  focalLength,
  fNumber,
  focusDistance,
}: {
  camera: ThinLensCameraView;
  focalLength: number;
  fNumber: number;
  focusDistance: number | null;
}) {
  const band = useMemo(() => {
    if (focusDistance === null || !Number.isFinite(focusDistance)) {
      return focusAreaBandScene(focusDistance, fNumber, focalLength);
    }
    /** focusDistance is from the front glass; frustum depth starts at barrel front. */
    const barrelOffset = camera.frontLensX - camera.barrelFrontX;
    return focusAreaBandScene(
      Math.max(0, focusDistance - barrelOffset),
      fNumber,
      focalLength,
    );
  }, [
    camera.barrelFrontX,
    camera.frontLensX,
    fNumber,
    focalLength,
    focusDistance,
  ]);

  /**
   * Mesh must end where opacity hits 0 — a far end-cap (or clipping a still-
   * opaque band) reads as a hard amber wall.
   */
  const drawNear = Math.max(0, band.near - band.sigmaNear * 0.5);
  const drawFar = Math.min(
    FOV_DRAW_DEPTH,
    Math.max(band.focus + 1, band.far),
  );
  /** Wide: decay from just past focus. Tele: shorter tip, still a real ramp. */
  const farFadeStartT = 0.05 + (1 - band.farSoftness) * 0.55;
  const farFadePower = 0.7 + (1 - band.farSoftness) * 1.1;

  const geometry = useMemo(
    () => buildFrustumShellGeometry(drawNear, drawFar, focalLength),
    [drawFar, drawNear, focalLength],
  );

  const material = useStableShaderMaterial(() => new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uColor: { value: new Color('#f59e0b') },
      uNear: { value: 0 },
      uFocus: { value: 1 },
      uDrawFar: { value: 2 },
      uSigmaNear: { value: 1 },
      uFarFadeStartT: { value: 0.5 },
      uFarFadePower: { value: 1 },
      uPeakOpacity: { value: 0.48 },
    },
    vertexShader: /* glsl */ `
      varying float vDepth;
      void main() {
        // Local −X is optical depth (geometry authored in barrel frame).
        vDepth = -position.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uNear;
      uniform float uFocus;
      uniform float uDrawFar;
      uniform float uSigmaNear;
      uniform float uFarFadeStartT;
      uniform float uFarFadePower;
      uniform float uPeakOpacity;
      varying float vDepth;
      void main() {
        float depth = vDepth;
        float nearEdge = uNear - uSigmaNear;
        if (depth < nearEdge || depth > uDrawFar) discard;
        float midFront = mix(uNear, uFocus, 0.55);
        float front = smoothstep(nearEdge, midFront, depth);
        front = front * front * (3.0 - 2.0 * front);
        // Opacity must reach 0 at uDrawFar (mesh tip) — no opaque cliff.
        float fadeStart = mix(uFocus, uDrawFar, clamp(uFarFadeStartT, 0.0, 0.9));
        fadeStart = min(fadeStart, uDrawFar - 1.0e-3);
        float back = 1.0 - smoothstep(fadeStart, uDrawFar, depth);
        back = pow(max(back, 0.0), max(uFarFadePower, 0.35));
        float a = uPeakOpacity * front * back;
        if (a < 0.008) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  }));

  useLayoutEffect(() => {
    const uniforms = material.uniforms;
    uniforms.uNear!.value = band.near;
    uniforms.uFocus!.value = band.focus;
    uniforms.uDrawFar!.value = drawFar;
    uniforms.uSigmaNear!.value = band.sigmaNear;
    uniforms.uFarFadeStartT!.value = farFadeStartT;
    uniforms.uFarFadePower!.value = farFadePower;
  }, [
    band.focus,
    band.near,
    band.sigmaNear,
    drawFar,
    farFadePower,
    farFadeStartT,
    material,
  ]);

  return (
    <mesh
      geometry={geometry}
      material={material}
      renderOrder={1}
    />
  );
}

function FovFrustum({
  camera,
  focalLength,
  fNumber,
  focusDistance,
  visible,
}: {
  camera: ThinLensCameraView;
  focalLength: number;
  fNumber: number;
  focusDistance: number | null;
  visible: boolean;
}) {
  const volumeGeometry = useMemo(
    () => buildFrustumSegmentGeometry(0, FOV_DRAW_DEPTH, focalLength),
    [focalLength],
  );

  const volumeMaterial = useStableShaderMaterial(() => new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uColor: { value: new Color('#38bdf8') },
      uFadeStart: { value: FOV_FADE_START_DEPTH },
      uFadeEnd: { value: FOV_DRAW_DEPTH },
      uPeakOpacity: { value: 0.08 },
    },
    vertexShader: /* glsl */ `
      varying float vDepth;
      void main() {
        vDepth = -position.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uFadeStart;
      uniform float uFadeEnd;
      uniform float uPeakOpacity;
      varying float vDepth;
      void main() {
        float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, vDepth);
        float a = uPeakOpacity * fade;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  }));

  if (!visible) return null;

  return (
    <group>
      <mesh
        geometry={volumeGeometry}
        material={volumeMaterial}
        renderOrder={0}
      />
      <FrustumWire
        focalLength={focalLength}
      />
      <FocusBandGradient
        camera={camera}
        focalLength={focalLength}
        fNumber={fNumber}
        focusDistance={focusDistance}
      />
    </group>
  );
}

function FrustumWire({
  focalLength,
}: {
  focalLength: number;
}) {
  const geometry = useMemo(() => {
    const nearX = 0;
    const farX = -FOV_DRAW_DEPTH;
    const nearH = frustumHalfHeightAtDepth(0, focalLength);
    const nearW = frustumHalfWidthAtDepth(0, focalLength);
    const farH = frustumHalfHeightAtDepth(FOV_DRAW_DEPTH, focalLength);
    const farW = frustumHalfWidthAtDepth(FOV_DRAW_DEPTH, focalLength);
    const n = [
      [nearX, nearH, -nearW],
      [nearX, nearH, nearW],
      [nearX, -nearH, nearW],
      [nearX, -nearH, -nearW],
    ] as const;
    const f = [
      [farX, farH, -farW],
      [farX, farH, farW],
      [farX, -farH, farW],
      [farX, -farH, -farW],
    ] as const;
    const segs: number[] = [];
    const pushLoop = (pts: readonly (readonly [number, number, number])[]) => {
      for (let i = 0; i < 4; i += 1) {
        const a = pts[i]!;
        const b = pts[(i + 1) % 4]!;
        segs.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      }
    };
    // Near rectangle only — far tip fades via the longitudinal edges.
    pushLoop(n);
    for (let i = 0; i < 4; i += 1) {
      segs.push(n[i]![0], n[i]![1], n[i]![2], f[i]![0], f[i]![1], f[i]![2]);
    }
    const positions = new Float32Array(segs);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(positions, 3));
    return geo;
  }, [focalLength]);

  const material = useStableShaderMaterial(() => new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new Color('#38bdf8') },
      uFadeStart: { value: FOV_FADE_START_DEPTH },
      uFadeEnd: { value: FOV_DRAW_DEPTH },
      uPeakOpacity: { value: 0.45 },
    },
    vertexShader: /* glsl */ `
      varying float vDepth;
      void main() {
        vDepth = -position.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uFadeStart;
      uniform float uFadeEnd;
      uniform float uPeakOpacity;
      varying float vDepth;
      void main() {
        float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, vDepth);
        float a = uPeakOpacity * fade;
        if (a < 0.02) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  }));

  return (
    <lineSegments
      geometry={geometry}
      material={material}
    />
  );
}

/**
 * Open-top earth cuboid — side rims follow {@link terrainOffsetY} so they
 * meet the meadow edge with no gap or poke-through.
 */
function buildGroundSlabGeometry(
  size: number,
  depth: number,
  segments: number,
): BufferGeometry {
  const half = size * 0.5;
  const bottom = -depth;
  const positions: number[] = [];
  const indices: number[] = [];

  const addWall = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
  ) => {
    const base = positions.length / 3;
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      /** Hair under the meadow rim to avoid z-fight, still reads flush. */
      const yTop = terrainOffsetY(x, z) - 0.08;
      positions.push(x, yTop, z, x, bottom, z);
    }
    for (let i = 0; i < segments; i += 1) {
      const a = base + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, c, b, d);
    }
  };

  /** Perimeter CCW from above → outward-facing walls. */
  addWall(-half, half, half, half);
  addWall(half, half, half, -half);
  addWall(half, -half, -half, -half);
  addWall(-half, -half, -half, half);

  const bot = positions.length / 3;
  positions.push(
    -half, bottom, half,
    half, bottom, half,
    half, bottom, -half,
    -half, bottom, -half,
  );
  /** Bottom face normal −Y. */
  indices.push(bot, bot + 1, bot + 2, bot, bot + 2, bot + 3);

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Meadow top + deep earth cuboid so the grid reads as a tall pedestal. */
function Ground() {
  const topGeometry = useMemo(() => {
    const geo = new PlaneGeometry(
      LAWN_MESH_SIZE,
      LAWN_MESH_SIZE,
      GROUND_SEGMENTS,
      GROUND_SEGMENTS,
    );
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    /** Height band + meadow tint patches (dry → olive → lush). */
    const elevLow = new Color('#3f4a38');
    const elevMid = new Color('#4d5c44');
    const elevHigh = new Color('#5a6c50');
    const dry = new Color('#6a6540');
    const olive = new Color('#4a5840');
    const lush = new Color('#3d6a42');
    const byElev = new Color();
    const byTint = new Color();
    const tmp = new Color();
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = terrainOffsetY(x, z);
      pos.setY(i, y);
      const elev = Math.min(1, Math.max(0, y / TERRAIN_AMPLITUDE + 0.45));
      if (elev < 0.5) byElev.copy(elevLow).lerp(elevMid, elev * 2);
      else byElev.copy(elevMid).lerp(elevHigh, (elev - 0.5) * 2);
      const tint = grassTintNoise(x, z);
      if (tint < 0.5) byTint.copy(dry).lerp(olive, tint * 2);
      else byTint.copy(olive).lerp(lush, (tint - 0.5) * 2);
      /** Speckle so neighboring verts aren’t a flat wash. */
      const fleck = (grassTintNoise(x * 1.4 + 20, z * 1.4 - 9) - 0.5) * 0.06;
      tmp.copy(byElev).lerp(byTint, 0.55);
      tmp.r = Math.min(1, Math.max(0, tmp.r + fleck));
      tmp.g = Math.min(1, Math.max(0, tmp.g + fleck * 0.8));
      tmp.b = Math.min(1, Math.max(0, tmp.b + fleck * 0.4));
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new BufferAttribute(colors, 3));
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }, []);

  const slabGeometry = useMemo(
    () => buildGroundSlabGeometry(
      LAWN_MESH_SIZE,
      GROUND_SLAB_DEPTH,
      GROUND_SEGMENTS,
    ),
    [],
  );

  /** Short brown dirt lip — light mottling only, not a busy soil map. */
  const dirtMaterial = useStableShaderMaterial(() => new ShaderMaterial({
    lights: false,
    uniforms: {
      uBase: { value: new Color('#8a7358') },
      uShade: { value: new Color('#6e5844') },
      uSunDir: sunDirectionUniform,
      uCloudTime: cloudShadowTimeUniform,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPos = world.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uBase;
      uniform vec3 uShade;
      uniform vec3 uSunDir;
      uniform float uCloudTime;
      varying vec3 vWorldPos;
      varying vec3 vNormal;

      ${CLOUD_SHADOW_GLSL}

      float hash21(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      void main() {
        vec3 n = normalize(vNormal);
        vec2 faceUV;
        float faceId;
        if (abs(n.y) > 0.7) {
          faceUV = vWorldPos.xz * 0.035;
          faceId = 0.0;
        } else if (abs(n.x) > abs(n.z)) {
          faceUV = vec2(vWorldPos.z * sign(n.x), vWorldPos.y) * vec2(0.035, 0.07);
          faceId = sign(n.x) * 37.0;
        } else {
          faceUV = vec2(vWorldPos.x * sign(n.z), vWorldPos.y) * vec2(0.035, 0.07);
          faceId = sign(n.z) * 71.0 + 13.0;
        }
        faceUV += vec2(faceId, faceId * 0.37);

        float blot = valueNoise(faceUV * 1.6 + 2.4);
        float fleck = hash21(floor(faceUV * 14.0 + faceId));
        vec3 col = mix(uBase, uShade, blot * 0.35);
        col *= 0.96 + 0.08 * fleck;

        vec3 sun = normalize(uSunDir);
        float key = max(0.0, dot(n, sun));
        float fill = max(0.0, dot(n, normalize(vec3(-0.55, 0.35, -0.4))));
        float light = 0.42 + key * 0.68 + fill * 0.2;
        col *= light * thinLensCloudShadow(vWorldPos.xz, uCloudTime);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  }));

  const meadowMaterial = useMemo(() => {
    const mat = new MeshLambertMaterial({ vertexColors: true });
    applyCloudShadows(mat);
    return mat;
  }, []);

  return (
    <group
      position={[0, GROUND_Y, 0]}
    >
      <mesh
        geometry={topGeometry}
        material={meadowMaterial}
        receiveShadow
      />
      <mesh
        geometry={slabGeometry}
        material={dirtMaterial}
        receiveShadow
      />
    </group>
  );
}

/** Lawn only (±{@link LAWN_HALF}) — same footprint as the terrain mesh. */
const GRASS_COUNT = 22000;
const GRASS_BOUNDS = {
  minX: -LAWN_HALF,
  maxX: LAWN_HALF,
  minZ: -LAWN_HALF,
  maxZ: LAWN_HALF,
} as const;
const GRASS_CELL = 360;
/** Meadow color patches — coarser than cull chunks for smoother macro variation. */
const GRASS_TINT_CELL = GRASS_CELL * 2;
const GRASS_TINT_STEPS = 6;
/** Inflate chunk spheres so tiles don't pop at the frustum edge. */
const GRASS_CULL_PAD = 120;
/** Unscaled blade mesh height — also used for chunk cull bounds. */
const GRASS_BLADE_HEIGHT = 13.5;
const GRASS_BLADE_BASE_WIDTH = 1.28;
/** Soft clamp on instance Y scale after clump × jitter. */
const GRASS_SCALE_MIN = 0.35;
const GRASS_SCALE_MAX = 1.7;
const GRASS_UP = new Vector3(0, 1, 0);
const _grassNormal = new Vector3();
const _grassScale = new Vector3();
const _grassQuat = new Quaternion();
const _grassYaw = new Quaternion();
const _grassDummy = new ThreeObject3D();

function grassHash(i: number): number {
  const n = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function terrainNormalAt(x: number, z: number, out: Vector3): Vector3 {
  const eps = 3;
  const yL = terrainOffsetY(x - eps, z);
  const yR = terrainOffsetY(x + eps, z);
  const yD = terrainOffsetY(x, z - eps);
  const yU = terrainOffsetY(x, z + eps);
  return out.set(yL - yR, eps * 2, yD - yU).normalize();
}

/**
 * Crossed tapered cards (X profile). A single card goes invisible edge-on in
 * the isometric bench; the cross keeps coverage from every yaw.
 */
function createGrassBladeGeometry(
  height = GRASS_BLADE_HEIGHT,
  baseWidth = GRASS_BLADE_BASE_WIDTH,
  segments = 4,
): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushCard = (axis: 'x' | 'z') => {
    const base = positions.length / 3;
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const y = t * height;
      /** Quadratic taper → needle tip. */
      const halfW = (baseWidth * 0.5) * (1 - t) * (1 - t);
      if (axis === 'x') {
        positions.push(-halfW, y, 0, halfW, y, 0);
      } else {
        positions.push(0, y, -halfW, 0, y, halfW);
      }
      uvs.push(0, t, 1, t);
      if (i < segments) {
        const a = base + i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    /** Collapse the tip to a single point. */
    const tip = base + segments * 2;
    positions[tip * 3] = 0;
    positions[tip * 3 + 1] = height;
    positions[tip * 3 + 2] = 0;
    positions[tip * 3 + 3] = 0;
    positions[tip * 3 + 4] = height;
    positions[tip * 3 + 5] = 0;
  };

  pushCard('x');
  pushCard('z');

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

type GrassChunkBlade = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  /** Per-blade RGB tint (dry / olive / lush). */
  tintR: number;
  tintG: number;
  tintB: number;
};

/** Same dry → olive → lush stops as {@link Ground} meadow vertex colors. */
const _grassTintDry = new Color('#6a6540');
const _grassTintOlive = new Color('#4a5840');
const _grassTintLush = new Color('#3d6a42');
const _grassTintTmp = new Color();

function grassBladeTintForGridCell(
  tintCol: number,
  tintRow: number,
  minX: number,
  minZ: number,
  out: Color,
): Color {
  const samples = 3;
  let tintSum = 0;
  for (let si = 0; si < samples; si += 1) {
    for (let sj = 0; sj < samples; sj += 1) {
      const u = (si + 0.5) / samples;
      const v = (sj + 0.5) / samples;
      const sx = minX + (tintCol + u) * GRASS_TINT_CELL;
      const sz = minZ + (tintRow + v) * GRASS_TINT_CELL;
      tintSum += grassTintNoise(sx, sz);
    }
  }
  let tint = tintSum / (samples * samples);
  const steps = GRASS_TINT_STEPS;
  tint = Math.round(tint * (steps - 1)) / (steps - 1);
  if (tint < 0.5) out.copy(_grassTintDry).lerp(_grassTintOlive, tint * 2);
  else out.copy(_grassTintOlive).lerp(_grassTintLush, (tint - 0.5) * 2);
  return out;
}

type GrassChunkBuild = {
  blades: GrassChunkBlade[];
  /** World-space sphere (includes GROUND_Y) for frustum tests. */
  sphere: Sphere;
};

type GrassChunkMesh = {
  mesh: InstancedMesh;
  sphere: Sphere;
};

function buildGrassChunks(): GrassChunkBuild[] {
  const { minX, maxX, minZ, maxZ } = GRASS_BOUNDS;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const cols = Math.max(1, Math.ceil(spanX / GRASS_CELL));
  const rows = Math.max(1, Math.ceil(spanZ / GRASS_CELL));
  const tintCols = Math.max(1, Math.ceil(spanX / GRASS_TINT_CELL));
  const tintRows = Math.max(1, Math.ceil(spanZ / GRASS_TINT_CELL));
  const bins: GrassChunkBlade[][] = Array.from(
    { length: cols * rows },
    () => [],
  );

  for (let i = 0; i < GRASS_COUNT; i += 1) {
    const x = minX + grassHash(i * 3 + 1) * spanX;
    const z = minZ + grassHash(i * 3 + 2) * spanZ;
    const col = Math.min(cols - 1, Math.max(0, Math.floor((x - minX) / GRASS_CELL)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((z - minZ) / GRASS_CELL)));
    const tintCol = Math.min(
      tintCols - 1,
      Math.max(0, Math.floor((x - minX) / GRASS_TINT_CELL)),
    );
    const tintRow = Math.min(
      tintRows - 1,
      Math.max(0, Math.floor((z - minZ) / GRASS_TINT_CELL)),
    );
    const cloud = grassHeightNoise(x, z);
    /** Wide per-blade swing so clumps aren't uniform pickets. */
    const jitter = 0.55 + grassHash(i * 5 + 7) * 0.95;
    const micro = 0.85 + grassHash(i * 7 + 11) * 0.5;
    const heightScale = Math.min(
      GRASS_SCALE_MAX,
      Math.max(GRASS_SCALE_MIN, cloud * jitter * micro),
    );
    grassBladeTintForGridCell(tintCol, tintRow, minX, minZ, _grassTintTmp);
    bins[col + row * cols]!.push({
      x,
      y: terrainOffsetY(x, z),
      z,
      yaw: grassHash(i * 3 + 3) * Math.PI * 2,
      scale: heightScale,
      tintR: _grassTintTmp.r,
      tintG: _grassTintTmp.g,
      tintB: _grassTintTmp.b,
    });
  }

  const chunks: GrassChunkBuild[] = [];
  for (const blades of bins) {
    if (blades.length === 0) continue;
    let minBX = Infinity;
    let maxBX = -Infinity;
    let minBY = Infinity;
    let maxBY = -Infinity;
    let minBZ = Infinity;
    let maxBZ = -Infinity;
    for (const blade of blades) {
      const top = blade.y + blade.scale * GRASS_BLADE_HEIGHT;
      minBX = Math.min(minBX, blade.x);
      maxBX = Math.max(maxBX, blade.x);
      minBY = Math.min(minBY, blade.y);
      maxBY = Math.max(maxBY, top);
      minBZ = Math.min(minBZ, blade.z);
      maxBZ = Math.max(maxBZ, blade.z);
    }
    const sphere = new Sphere();
    sphere.center.set(
      (minBX + maxBX) * 0.5,
      GROUND_Y + (minBY + maxBY) * 0.5,
      (minBZ + maxBZ) * 0.5,
    );
    const hx = (maxBX - minBX) * 0.5 + GRASS_CULL_PAD;
    const hy = (maxBY - minBY) * 0.5 + GRASS_CULL_PAD;
    const hz = (maxBZ - minBZ) * 0.5 + GRASS_CULL_PAD;
    sphere.radius = Math.sqrt(hx * hx + hy * hy + hz * hz);
    chunks.push({ blades, sphere });
  }
  return chunks;
}

/**
 * Chunked instanced blades. Each view (bench / live) culls tiles against its
 * own camera frustum so off-screen blocks are not drawn.
 */
function GrassField({
  exposure,
  bench,
}: {
  exposure: number;
  /** Iso bench needs a lift; live view must not wash out under aperture gain. */
  bench: boolean;
}) {
  const material = useStableShaderMaterial(() => new ShaderMaterial({
    side: DoubleSide,
    transparent: false,
    depthWrite: true,
    /** Pull off the ground a hair to avoid z-fight shimmer. */
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    uniforms: {
      uTime: { value: 0 },
      uGain: { value: 1 },
      uSunDir: sunDirectionUniform,
      uCloudTime: cloudShadowTimeUniform,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying float vH;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vTint;
      void main() {
        vH = uv.y;
        vTint = vec3(0.29, 0.35, 0.26);
        #ifdef USE_INSTANCING_COLOR
          // Three.js already declares instanceColor when this flag is set.
          vTint = instanceColor;
        #endif
        vec3 p = position;
        vec4 pivot = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float wind = sin(uTime * 1.05 + pivot.x * 0.035 + pivot.z * 0.028)
          * 0.22 * vH * vH;
        p.x += wind;
        p.z += wind * 0.4;
        vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vWorldPos = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uSunDir;
      uniform float uGain;
      uniform float uCloudTime;
      varying float vH;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vTint;

      ${CLOUD_SHADOW_GLSL}

      void main() {
        float t = smoothstep(0.0, 1.0, vH);
        /**
         * Base stays near meadow value so roots blend into the turf;
         * tips lift so blades read as separate geometry without overall wash.
         */
        float heightMul = mix(0.9, 1.3, pow(t, 0.72));
        vec3 col = vTint * heightMul;
        float ndl = abs(dot(normalize(vWorldNormal), normalize(uSunDir)));
        /**
         * Soft fill near the ground (avoids dark holes from edge-on cards);
         * more key toward the tip for brighter tops.
         */
        float sun = mix(0.8, 0.56 + 0.4 * ndl, t);
        float cloudSh = thinLensCloudShadow(vWorldPos.xz, uCloudTime);
        cloudSh = mix(cloudSh, 1.0, 0.55);
        col *= sun * uGain * cloudSh;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  }));

  useLayoutEffect(() => {
    /**
     * Scene lights already scale with aperture on the sensor view. Grass is
     * unlit, so only take a fraction of that swing, then bias per view so
     * blades sit next to the Lambert meadow in both canvases.
     */
    const exposureSoft = 0.72 + 0.28 * Math.max(0.5, Math.min(1.35, exposure));
    const viewBias = bench ? 1.22 : 0.98;
    material.uniforms.uGain!.value = exposureSoft * viewBias;
  }, [bench, exposure, material]);

  const geometry = useMemo(() => createGrassBladeGeometry(), []);

  const chunkMeshes = useMemo((): GrassChunkMesh[] => {
    const chunks = buildGrassChunks();
    return chunks.map((chunk) => {
      const instance = new InstancedMesh(geometry, material, chunk.blades.length);
      instance.instanceMatrix.setUsage(DynamicDrawUsage);
      instance.frustumCulled = false;
      instance.renderOrder = 2;
      instance.position.y = GROUND_Y;
      for (let i = 0; i < chunk.blades.length; i += 1) {
        const blade = chunk.blades[i]!;
        terrainNormalAt(blade.x, blade.z, _grassNormal);
        /** Soften slope tilt so wide card bases don’t lift off the turf. */
        _grassNormal.lerp(GRASS_UP, 0.4).normalize();
        _grassQuat.setFromUnitVectors(GRASS_UP, _grassNormal);
        _grassYaw.setFromAxisAngle(GRASS_UP, blade.yaw);
        _grassQuat.multiply(_grassYaw);
        /** Keep blades slim, but wide enough to avoid sub-pixel fuzz. */
        const widthMul = 0.85 + grassHash(i * 11 + 3) * 0.1;
        _grassScale.set(blade.scale * widthMul, blade.scale, blade.scale * widthMul);
        /**
         * Slight embed only — burying too deep made blades vanish into the meadow.
         */
        _grassDummy.position.set(blade.x, blade.y - 0.1, blade.z);
        _grassDummy.quaternion.copy(_grassQuat);
        _grassDummy.scale.copy(_grassScale);
        _grassDummy.updateMatrix();
        instance.setMatrixAt(i, _grassDummy.matrix);
        _grassTintTmp.setRGB(blade.tintR, blade.tintG, blade.tintB);
        instance.setColorAt(i, _grassTintTmp);
      }
      instance.instanceMatrix.needsUpdate = true;
      if (instance.instanceColor) instance.instanceColor.needsUpdate = true;
      return { mesh: instance, sphere: chunk.sphere };
    });
  }, [geometry, material]);

  const grassElapsedRef = useRef(0);

  useFrame(({ camera }, delta) => {
    grassElapsedRef.current += delta;
    material.uniforms.uTime!.value = grassElapsedRef.current;
    camera.updateMatrixWorld();
    _lodProjScreen.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    _lodFrustum.setFromProjectionMatrix(_lodProjScreen);
    const farSq = LOD_GRASS_FAR * LOD_GRASS_FAR;
    for (const chunk of chunkMeshes) {
      _lodSphere.copy(chunk.sphere);
      if (!_lodFrustum.intersectsSphere(_lodSphere)) {
        chunk.mesh.visible = false;
        continue;
      }
      const dx = camera.position.x - chunk.sphere.center.x;
      const dz = camera.position.z - chunk.sphere.center.z;
      chunk.mesh.visible = dx * dx + dz * dz < farSq;
    }
  });

  return (
    <group>
      {chunkMeshes.map((chunk, index) => (
        <primitive
          key={index}
          object={chunk.mesh}
        />
      ))}
    </group>
  );
}

/** Fill / ambient / hemi follow the sun wave so live view darkens with the sky. */
function SkyFillLights({ exposure }: { exposure: number }) {
  const ambientRef = useRef<AmbientLight>(null);
  const fillRef = useRef<DirectionalLight>(null);
  const hemiRef = useRef<HemisphereLight>(null);

  useFrame(() => {
    const amb = ambientRef.current;
    if (amb) amb.intensity = 0.5 * exposure;
    const fill = fillRef.current;
    if (fill) fill.intensity = 0.3 * exposure;
    const hemi = hemiRef.current;
    if (hemi) hemi.intensity = 0.5 * exposure;
  });

  return (
    <>
      <ambientLight
        ref={ambientRef}
        intensity={0.5 * exposure}
        color="#cdd8e6"
      />
      <directionalLight
        ref={fillRef}
        position={[-280, 220, -360]}
        intensity={0.3 * exposure}
        color="#aebed0"
      />
      <hemisphereLight
        ref={hemiRef}
        args={['#dce6f2', '#5c6554', 0.5 * exposure]}
      />
    </>
  );
}

/** Key sunlight — direction follows the sky sun wave; frustum tracks the look area. */
function SunLight({
  intensity,
  aimX,
  aimZ,
  bench,
}: {
  intensity: number;
  aimX: number;
  aimZ: number;
  bench: boolean;
}) {
  const lightRef = useRef<DirectionalLight>(null);
  /** Sensor aims deeper + wider so far meadow trees still land in the map. */
  const lookDepth = bench ? 900 : 3200;
  const shadowExtent = bench ? 2200 : 4800;
  const shadowFar = bench ? 5500 : 12000;
  const mapSize = bench ? 2048 : 4096;

  useFrame(() => {
    const light = lightRef.current;
    if (!light) return;
    if (light.parent && light.target.parent !== light.parent) {
      light.parent.add(light.target);
    }
    const focusX = aimX - lookDepth;
    const sun = sunDirectionUniform.value;
    const dist = 2400;
    light.intensity = intensity;
    light.color.set('#fff1d6');
    light.position.set(
      focusX + sun.x * dist,
      GROUND_Y + sun.y * dist,
      aimZ + sun.z * dist,
    );
    light.target.position.set(focusX, GROUND_Y, aimZ);
    light.target.updateMatrixWorld();
    const cam = light.shadow.camera;
    cam.near = 50;
    cam.far = shadowFar;
    cam.left = -shadowExtent;
    cam.right = shadowExtent;
    cam.top = shadowExtent;
    cam.bottom = -shadowExtent;
    cam.updateProjectionMatrix();
  });

  return (
    <directionalLight
      ref={lightRef}
      castShadow
      intensity={intensity}
      color="#fff1d6"
      shadow-mapSize={[mapSize, mapSize]}
      shadow-bias={-0.0008}
      shadow-normalBias={0.6}
      shadow-intensity={0.62}
      shadow-camera-near={50}
      shadow-camera-far={shadowFar}
      shadow-camera-left={-shadowExtent}
      shadow-camera-right={shadowExtent}
      shadow-camera-top={shadowExtent}
      shadow-camera-bottom={-shadowExtent}
    />
  );
}

/**
 * Sky dome — StillTravelling-style 3D fBm clouds (tdSXzD) + simple blue gradient.
 */
function SkyDome({ exposure }: { exposure: number }) {
  const exposureClamped = Math.max(0.45, Math.min(1.15, exposure));

  const shaderMaterial = useStableShaderMaterial(() => new ShaderMaterial({
    side: BackSide,
    depthWrite: true,
    depthTest: true,
    uniforms: {
      uExposure: { value: 1 },
      uTime: cloudShadowTimeUniform,
      uCameraPos: { value: new Vector3() },
      uGroundY: { value: GROUND_Y },
    },
    vertexShader: /* glsl */ `
      varying float vElev;
      varying vec3 vWorldDir;
      void main() {
        vec3 n = normalize(position);
        vWorldDir = normalize((modelMatrix * vec4(n, 0.0)).xyz);
        vElev = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w - 1e-4;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uExposure;
      uniform float uTime;
      uniform vec3 uCameraPos;
      uniform float uGroundY;
      varying float vElev;
      varying vec3 vWorldDir;

      ${CLOUD_SHADOW_GLSL}

      void main() {
        vec3 d = normalize(vWorldDir);
        vec3 sun = thinLensSunDir(uTime);
        float day = clamp(sun.y * 1.55, 0.0, 1.0);
        vec3 zenith = mix(vec3(0.20, 0.26, 0.46), vec3(0.30, 0.50, 0.76), day);
        vec3 horizon = mix(vec3(0.78, 0.42, 0.28), vec3(0.58, 0.70, 0.84), day);
        float t = smoothstep(0.0, 0.72, vElev);
        vec3 col = mix(horizon, zenith, t);

        float mu = max(dot(d, sun), 0.0);
        vec3 sunCol = mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.93, 0.78), day);
        float disk = smoothstep(0.99915, 0.99972, mu);
        float glow = pow(mu, 42.0);
        float mie = pow(mu, 6.0);
        col += sunCol * (disk * 2.4 + glow * 0.62);
        col += mix(vec3(1.0, 0.48, 0.22), vec3(0.55, 0.70, 0.95), day) * mie * 0.22;

        float dens = thinLensCloudCoverSky(uCameraPos, d, uGroundY, uTime);
        vec3 cloudCol = mix(col, vec3(0.76, 0.82, 0.88), 0.55);
        col = mix(col, cloudCol, clamp(dens, 0.0, 1.0));

        gl_FragColor = vec4(col * uExposure, 1.0);
      }
    `,
  }));

  const geometry = useMemo(
    () => new SphereGeometry(SKY_SPHERE_RADIUS, 64, 40),
    [],
  );

  useLayoutEffect(() => {
    shaderMaterial.uniforms.uExposure!.value = exposureClamped;
  }, [exposureClamped, shaderMaterial]);

  useFrame(({ camera }) => {
    shaderMaterial.uniforms.uTime!.value = cloudShadowTimeUniform.value;
    const u = shaderMaterial.uniforms.uCameraPos;
    if (u?.value instanceof Vector3) {
      u.value.copy(camera.position);
    }
  });

  return (
    <mesh
      geometry={geometry}
      material={shaderMaterial}
      position={[0, GROUND_Y, 0]}
      frustumCulled={false}
      renderOrder={-1000}
    />
  );
}

/** Advances the shared cloud clock for sky + shadows. */
function CloudShadowClock() {
  useFrame(() => {
    cloudShadowTimeUniform.value = performance.now() * 0.001;
    thinLensSunDirection(0, sunDirectionUniform.value);
    sunDayFactorUniform.value = 1;
  });
  return null;
}

export default function ThinLensWorld({
  mode,
  trees,
  camera,
  focalLength,
  fNumber = 5.6,
  focusDistance,
  exposureBrightness = 1,
  onTreePointerDown,
  onCameraPointerDown,
}: ThinLensWorldProps) {
  const rootRef = useRef<Group>(null);
  const isBench = mode === 'bench';
  const lightIntensity = Math.max(0.05, exposureBrightness);
  const aimQuat = usePlaygroundAimQuat(camera.yaw, camera.pitch);

  return (
    <group
      ref={rootRef}
    >
      <CloudShadowClock />
      <SkyFillLights
        exposure={lightIntensity}
      />
      <SunLight
        intensity={2.55 * lightIntensity}
        aimX={camera.barrelFrontX}
        aimZ={camera.lateralZ}
        bench={isBench}
      />
      <SkyDome
        exposure={lightIntensity}
      />
      <Ground />
      <GrassField
        exposure={lightIntensity}
        bench={isBench}
      />
      <ForestTrees
        cameraView={camera}
        interactiveTrees={trees}
        bench={isBench}
      />
      {trees.map((tree) => (
        <TreeMesh3D
          key={tree.id}
          tree={tree}
          interactive={isBench}
          onPointerDown={
            onTreePointerDown
              ? (event) => {
                event.stopPropagation();
                onTreePointerDown(tree.id, event);
              }
              : undefined
          }
        />
      ))}
      <group
        position={[camera.barrelFrontX, camera.worldY, camera.lateralZ]}
        quaternion={aimQuat}
      >
        <FovFrustum
          camera={camera}
          focalLength={focalLength}
          fNumber={fNumber}
          focusDistance={focusDistance}
          visible={isBench}
        />
        <CameraBody
          camera={camera}
          interactive={isBench}
          hideForSensor={!isBench}
          onPointerDown={
            onCameraPointerDown
              ? (event) => {
                event.stopPropagation();
                onCameraPointerDown(event);
              }
              : undefined
          }
        />
      </group>
    </group>
  );
}
