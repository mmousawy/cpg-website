'use client';

/**
 * Three.js materials, uniforms, and InstancedMesh visibility are mutated each
 * frame by design — React Compiler’s immutability lint does not apply here.
 */
/* eslint-disable react-hooks/immutability */

import { useGLTF } from '@react-three/drei';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AmbientLight,
  BackSide,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  OrthographicCamera as ThreeOrthographicCamera,
  MeshLambertMaterial,
  type Material,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type Group,
} from 'three';

import {
  CLOUD_SHADOW_GLSL,
  applyCloudShadows,
  cloudLayoutSeedUniform,
  cloudShadowTimeUniform,
  ensureCloudLayoutSeed,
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
  FOCAL_LENGTH_LIMITS,
  FOV_INFINITY_DEPTH,
  GROUND_Y,
  WORLD_UNITS_PER_METER,
  clamp,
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
import { THIN_LENS_GRASS_TEXTURE_GLSL } from './thinLensGrassShaderChunks';
import {
  loadGrassFieldTextures,
  type GrassFieldTextures,
} from './thinLensGrassTextures';
import {
  getForestPrototype,
  writeForestInstanceMatrix,
} from './thinLensForestInstances';
import {
  FAR_TERRAIN_HALF,
  meadowSurfaceColor,
  type MeadowShadeSample,
  NEAR_TERRAIN_HALF,
  RANGE_TERRAIN_HALF,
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

/**
 * Custom shaders author display sRGB. The live-view composer renders to a
 * linear HDR target and encodes on output, so those values have to be linear
 * first or grass/sky wash out. Same chunks as Mesh* materials for the bench.
 */
const SHADER_SRGB_FRAG_OUTPUT = /* glsl */ `
        gl_FragColor = sRGBTransferEOTF(vec4(col, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
`;

/** Sensor composer applies ACES — sky only converts authored sRGB to linear HDR. */
const SHADER_SENSOR_LINEAR_FRAG_OUTPUT = /* glsl */ `
        gl_FragColor = vec4(sRGBTransferEOTF(vec4(col, 1.0)).rgb, 1.0);
`;

const _meadowVertColor = new Color();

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
    getForestPrototype(url, scene);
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
    });
    return clone;
  }, [castShadow, height, scene, url]);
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
      sway={false}
      onPointerDown={onPointerDown}
    />
  );
}

/** Single ground mesh resolution (tiled LODs left visible seams). */
/** Segment density for the lawn-sized mesh (was tuned for the old 7200 square). */
/** Valley mesh. Rings outside this share its edge so the seam doesn't gap. */
const NEAR_GROUND_SEGMENTS = 112;
/** Steps from the valley edge out to the near ranges. */
const RANGE_RADIAL_SEGMENTS = 40;
/** Backdrop ranges, still coarser than the slopes you can walk toward. */
const FAR_RADIAL_SEGMENTS = 12;
const GROUND_WALL_SEGMENTS = 48;
/** Short earth lip under the meadow (scene units). */
const GROUND_SLAB_DEPTH = 180;

const _forestInstanceMatrix = new Matrix4();

function ForestModelInstances({
  url,
  poses,
}: {
  url: TreeModelUrl;
  poses: readonly ForestTreePose[];
}) {
  const { scene } = useGLTF(url);
  const gl = useThree((state) => state.gl);
  const prototype = useMemo(() => getForestPrototype(url, scene), [scene, url]);

  const meshes = useMemo(() => {
    if (poses.length === 0) return [];
    return prototype.parts.map((part) => {
      const mesh = new InstancedMesh(part.geometry, part.material, poses.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      for (let i = 0; i < poses.length; i += 1) {
        const pose = poses[i]!;
        writeForestInstanceMatrix(
          _forestInstanceMatrix,
          prototype,
          part.localMatrix,
          pose.worldX,
          pose.worldY,
          pose.lateralZ,
          pose.height,
          pose.rotationY,
        );
        mesh.setMatrixAt(i, _forestInstanceMatrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      return mesh;
    });
  }, [poses, prototype]);

  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, meshes]);

  useEffect(() => () => {
    for (const mesh of meshes) mesh.dispose();
  }, [meshes]);

  if (meshes.length === 0) return null;

  return (
    <group>
      {meshes.map((mesh, index) => (
        <primitive
          key={`${url}-${index}`}
          object={mesh}
          dispose={null}
        />
      ))}
    </group>
  );
}

function ForestTrees({
  interactiveTrees,
}: {
  interactiveTrees: readonly ThinLensTreeView[];
}) {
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

  const posesByUrl = useMemo(() => {
    const grouped = new Map<TreeModelUrl, ForestTreePose[]>();
    for (const url of TREE_MODEL_URLS) grouped.set(url, []);
    for (const pose of poses) {
      grouped.get(pose.url)?.push(pose);
    }
    return grouped;
  }, [poses]);

  return (
    <group>
      {TREE_MODEL_URLS.map((url) => (
        <Suspense
          key={url}
          fallback={null}
        >
          <ForestModelInstances
            url={url}
            poses={posesByUrl.get(url) ?? []}
          />
        </Suspense>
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
    fog: false,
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
    fog: false,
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
    fog: false,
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

/**
 * One ground surface. The valley is a fine grid; the ranges are coarser
 * rings that reuse the valley's edge vertices, so there is no second mesh
 * and no seam.
 */
let worldTerrainGeometry: BufferGeometry | null = null;

function buildWorldTerrainGeometry(): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const segments = NEAR_GROUND_SEGMENTS;
  const valleyHalf = NEAR_TERRAIN_HALF;
  const step = (valleyHalf * 2) / segments;

  const addVertex = (x: number, z: number) => {
    positions.push(x, terrainOffsetY(x, z), z);
    return (positions.length / 3) - 1;
  };

  const grid: number[][] = [];
  for (let iz = 0; iz <= segments; iz += 1) {
    const row: number[] = [];
    const z = -valleyHalf + iz * step;
    for (let ix = 0; ix <= segments; ix += 1) {
      row.push(addVertex(-valleyHalf + ix * step, z));
    }
    grid.push(row);
  }

  for (let iz = 0; iz < segments; iz += 1) {
    for (let ix = 0; ix < segments; ix += 1) {
      const a = grid[iz]![ix]!;
      const b = grid[iz]![ix + 1]!;
      const c = grid[iz + 1]![ix]!;
      const d = grid[iz + 1]![ix + 1]!;
      indices.push(a, b, d, a, d, c);
    }
  }

  /** Same walk as the outer rings: north, east, south, west, corners once. */
  const perimeter: number[] = [];
  for (let i = 0; i < segments; i += 1) perimeter.push(grid[segments]![i]!);
  for (let i = 0; i < segments; i += 1) perimeter.push(grid[segments - i]![segments]!);
  for (let i = 0; i < segments; i += 1) perimeter.push(grid[0]![segments - i]!);
  for (let i = 0; i < segments; i += 1) perimeter.push(grid[i]![0]!);

  const pointAt = (half: number, edgeIndex: number) => {
    const side = Math.floor(edgeIndex / segments) % 4;
    const i = edgeIndex % segments;
    const along = -half + (2 * half * i) / segments;
    if (side === 0) return { x: along, z: half };
    if (side === 1) return { x: half, z: -along };
    if (side === 2) return { x: -along, z: -half };
    return { x: -half, z: along };
  };

  const addRing = (
    innerHalf: number,
    outerHalf: number,
    radialSegments: number,
    innerLoop: number[],
  ) => {
    let current = innerLoop;
    for (let ring = 1; ring <= radialSegments; ring += 1) {
      const u = ring / radialSegments;
      const half = innerHalf + (outerHalf - innerHalf) * u;
      const loop: number[] = [];
      for (let edge = 0; edge < current.length; edge += 1) {
        const { x, z } = pointAt(half, edge);
        loop.push(addVertex(x, z));
      }
      for (let edge = 0; edge < current.length; edge += 1) {
        const next = (edge + 1) % current.length;
        const a = current[edge]!;
        const b = current[next]!;
        const c = loop[edge]!;
        const d = loop[next]!;
        indices.push(a, b, d, a, d, c);
      }
      current = loop;
    }
    return current;
  };

  const rangeEdge = addRing(
    valleyHalf,
    RANGE_TERRAIN_HALF,
    RANGE_RADIAL_SEGMENTS,
    perimeter,
  );
  addRing(
    RANGE_TERRAIN_HALF,
    FAR_TERRAIN_HALF,
    FAR_RADIAL_SEGMENTS,
    rangeEdge,
  );

  const geo = new BufferGeometry();
  const positionArray = new Float32Array(positions);
  geo.setAttribute('position', new BufferAttribute(positionArray, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const colors = new Float32Array(positionArray.length);
  const position = geo.getAttribute('position');
  const normal = geo.getAttribute('normal');
  for (let i = 0; i < position.count; i += 1) {
    const i3 = i * 3;
    let nx = normal.getX(i);
    let ny = normal.getY(i);
    let nz = normal.getZ(i);
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const shade: MeadowShadeSample = {
      y: position.getY(i),
      nx,
      ny,
      nz,
    };
    const [r, g, b] = meadowSurfaceColor(
      position.getX(i),
      position.getZ(i),
      shade,
    );
    _meadowVertColor.setRGB(r, g, b, SRGBColorSpace);
    colors[i3] = _meadowVertColor.r;
    colors[i3 + 1] = _meadowVertColor.g;
    colors[i3 + 2] = _meadowVertColor.b;
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  return geo;
}

function getWorldTerrainGeometry(): BufferGeometry {
  if (!worldTerrainGeometry) worldTerrainGeometry = buildWorldTerrainGeometry();
  return worldTerrainGeometry;
}

/** Meadow top + deep earth cuboid so the grid reads as a tall pedestal. */
function Ground() {
  const terrainGeometry = useMemo(() => getWorldTerrainGeometry(), []);

  const slabGeometry = useMemo(
    () => buildGroundSlabGeometry(
      FAR_TERRAIN_HALF * 2,
      GROUND_SLAB_DEPTH,
      GROUND_WALL_SEGMENTS,
    ),
    [],
  );

  /** Short brown dirt lip — light mottling only, not a busy soil map. */
  const dirtMaterial = useStableShaderMaterial(() => new ShaderMaterial({
    lights: false,
    fog: true,
    uniforms: {
      uBase: { value: new Color('#8a7358') },
      uShade: { value: new Color('#6e5844') },
      uSunDir: sunDirectionUniform,
      uCloudTime: cloudShadowTimeUniform,
      uCloudSeed: cloudLayoutSeedUniform,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPos = world.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uBase;
      uniform vec3 uShade;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      #include <fog_pars_fragment>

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
        #include <fog_fragment>
      }
    `,
  }));

  const meadowMaterial = useMemo(() => {
    // Steep facets put the eye on their underside. Front-face culling then
    // punches holes along those edges and the hill behind shows through.
    const mat = new MeshLambertMaterial({
      vertexColors: true,
      side: DoubleSide,
    });
    applyCloudShadows(mat);
    const withClouds = mat.onBeforeCompile?.bind(mat);
    mat.onBeforeCompile = (shader, renderer) => {
      withClouds?.(shader, renderer);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          'varying vec3 vCloudWorldPos;',
          /* glsl */ `varying vec3 vCloudWorldPos;
float tlHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float tlNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(tlHash(i), tlHash(i + vec2(1.0, 0.0)), u.x),
    mix(tlHash(i + vec2(0.0, 1.0)), tlHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}`,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
{
  float green = diffuseColor.g - max(diffuseColor.r, diffuseColor.b);
  float crest = smoothstep(-0.02, -0.12, green);
  vec2 xz = vCloudWorldPos.xz;
  vec2 down = normalize(vec2(0.72, 0.69));
  vec2 across = vec2(-down.y, down.x);
  float along = dot(xz, down);
  float side = dot(xz, across);
  float run = tlNoise(vec2(side * 0.0055, along * 0.00062) + 3.1);
  float rib = tlNoise(vec2(side * 0.012, along * 0.00125) - 1.4);
  diffuseColor.rgb *= mix(1.0, mix(0.9, 1.06, run), crest * 0.32);
  diffuseColor.rgb *= mix(1.0, mix(0.88, 1.1, rib), crest * crest * 0.28);
}`,
        );
    };
    mat.customProgramCacheKey = () =>
      'thinLensMeadowGround-streaks-v5-cloud-v40';
    mat.needsUpdate = true;
    return mat;
  }, []);

  return (
    <group
      position={[0, GROUND_Y, 0]}
    >
      <mesh
        geometry={terrainGeometry}
        material={meadowMaterial}
        receiveShadow
        dispose={null}
        userData={{ sunOcclusionTerrain: true }}
      />
      <mesh
        geometry={slabGeometry}
        material={dirtMaterial}
        receiveShadow
      />
    </group>
  );
}

/**
 * Infinite lawn (reference-style): fixed {@link GRASS_INSTANCE_COUNT} slots wrap
 * around the walker in the vertex shader — density does not scale with lawn area.
 */
const GRASS_PATCH_SIZE = 760;
const GRASS_PATCH_HALF = GRASS_PATCH_SIZE * 0.5;
const GRASS_INSTANCE_BUFFER = 72_000;
/** Drawn instances — lower on iso bench (second canvas in the playground). */
const GRASS_DRAW_BENCH = 44_000;
const GRASS_DRAW_SENSOR = 58_000;
/** ~0.35–0.45 m at tree scale — meadow lawn, not reed height. */
const GRASS_BLADE_HEIGHT = TREE_DISPLAY_HEIGHT * (0.38 / 10);
const GRASS_BLADE_BASE_WIDTH = GRASS_BLADE_HEIGHT * 0.14;
/** Soft clamp on instance Y scale after clump × jitter. */
const GRASS_SCALE_MIN = 0.48;
const GRASS_SCALE_MAX = 1.22;
/** Widen cards in XZ so blades stay above sub-pixel at eye height. */
const GRASS_WIDTH_FROM_HEIGHT = 0.72;
const GRASS_EMBED = 0.38;

function grassHash(i: number): number {
  const n = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Crossed tapered cards (X profile). A single card goes invisible edge-on in
 * the isometric bench; the cross keeps coverage from every yaw.
 */
function createGrassBladeGeometry(
  height = GRASS_BLADE_HEIGHT,
  baseWidth = GRASS_BLADE_BASE_WIDTH,
  segments = 5,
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

/** Player-centered patch — slots wrap in the vertex shader (reference-style). */
function GrassField({
  exposure,
  bench,
  cameraView,
}: {
  exposure: number;
  /** Iso bench needs a lift; live view must not wash out under aperture gain. */
  bench: boolean;
  cameraView: ThinLensCameraView;
}) {
  const [maps, setMaps] = useState<GrassFieldTextures | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadGrassFieldTextures().then((next) => {
      if (!cancelled) setMaps(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!maps) return null;

  return (
    <GrassBlades
      exposure={exposure}
      bench={bench}
      cameraView={cameraView}
      maps={maps}
    />
  );
}

function GrassBlades({
  exposure,
  bench,
  cameraView,
  maps,
}: {
  exposure: number;
  bench: boolean;
  cameraView: ThinLensCameraView;
  maps: GrassFieldTextures;
}) {
  const { heightMap, bladeVarietyMap, noiseMap } = maps;

  const material = useStableShaderMaterial(() => {
    const mat = new ShaderMaterial({
      side: DoubleSide,
      transparent: false,
      depthWrite: true,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -0.35,
      polygonOffsetUnits: -1,
      uniforms: {
        uTime: { value: 0 },
        uGain: { value: 1 },
        uSunDir: sunDirectionUniform,
        uCloudTime: cloudShadowTimeUniform,
        uCloudSeed: cloudLayoutSeedUniform,
        uHeightMap: { value: heightMap },
        uBladeVariety: { value: bladeVarietyMap },
        uNoiseTexture: { value: noiseMap },
        uWindDirection: { value: 0.85 },
        uWindSpeed: { value: 0.009 },
        uHeightNoiseFrequency: { value: 2.8 },
        uHeightNoiseAmplitude: { value: 0.26 },
        uMaxBendAngle: { value: 0.14 },
        uPlayerXZ: { value: new Vector3() },
        uPatchSize: { value: GRASS_PATCH_SIZE },
        uPatchHalf: { value: GRASS_PATCH_HALF },
        uGroundY: { value: GROUND_Y },
      },
      vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWindDirection;
      uniform float uWindSpeed;
      uniform float uHeightNoiseFrequency;
      uniform float uHeightNoiseAmplitude;
      uniform float uMaxBendAngle;
      uniform sampler2D uHeightMap;
      uniform sampler2D uBladeVariety;
      uniform sampler2D uNoiseTexture;
      uniform vec3 uPlayerXZ;
      uniform float uPatchSize;
      uniform float uPatchHalf;
      uniform float uGroundY;

      attribute vec4 aBladeSeed;

      varying float vH;
      varying float vBladeShade;
      varying float vDepthLayer;
      varying float vPatchFade;
      varying float vWidth;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vTint;

      #include <fog_pars_vertex>

      ${THIN_LENS_GRASS_TEXTURE_GLSL}

      const float GRASS_SCALE_MIN = ${GRASS_SCALE_MIN};
      const float GRASS_SCALE_MAX = ${GRASS_SCALE_MAX};
      const float GRASS_EMBED = ${GRASS_EMBED};

      vec3 grassBladeColor(float variety) {
        vec3 straw = vec3(0.52, 0.40, 0.24);
        vec3 olive = vec3(0.34, 0.42, 0.26);
        vec3 lush = vec3(0.20, 0.46, 0.26);
        float t = clamp(variety, 0.0, 1.0);
        vec3 c = t < 0.5
          ? mix(straw, olive, t * 2.0)
          : mix(olive, lush, (t - 0.5) * 2.0);
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        return mix(vec3(l), c, 1.28);
      }

      mat3 grassRotate3d(vec3 axis, float angle) {
        axis = normalize(axis);
        float s = sin(angle);
        float c = cos(angle);
        float oc = 1.0 - c;
        return mat3(
          oc * axis.x * axis.x + c,
          oc * axis.x * axis.y - axis.z * s,
          oc * axis.z * axis.x + axis.y * s,
          oc * axis.x * axis.y + axis.z * s,
          oc * axis.y * axis.y + c,
          oc * axis.y * axis.z - axis.x * s,
          oc * axis.z * axis.x - axis.y * s,
          oc * axis.y * axis.z + axis.x * s,
          oc * axis.z * axis.z + c
        );
      }

      void main() {
        vH = uv.y;
        vec2 slotXZ = instanceMatrix[3].xz;

        float relX = mod(slotXZ.x - uPlayerXZ.x + uPatchHalf, uPatchSize) - uPatchHalf;
        float relZ = mod(slotXZ.y - uPlayerXZ.z + uPatchHalf, uPatchSize) - uPatchHalf;
        vec2 worldXZ = uPlayerXZ.xz + vec2(relX, relZ);

        float alive = 1.0;
        if (abs(worldXZ.x) > THIN_LENS_GRASS_HALF || abs(worldXZ.y) > THIN_LENS_GRASS_HALF) {
          alive = 0.0;
        }

        float patchRing = max(abs(relX), abs(relZ)) / uPatchHalf;
        float patchFade = 1.0 - smoothstep(0.55, 0.98, patchRing);
        float lawnRing = max(abs(worldXZ.x), abs(worldXZ.y)) / THIN_LENS_GRASS_HALF;
        patchFade *= 1.0 - smoothstep(0.82, 1.0, lawnRing);
        vPatchFade = patchFade;

        vec2 clumpCell = floor(worldXZ * 0.38);
        vec3 clumpNoise = texture2D(uNoiseTexture, clumpCell * 0.0042).rgb;
        float clump = clumpNoise.r * 0.62 + clumpNoise.g * 0.38;
        float edgeDensity = smoothstep(0.7, 0.98, patchRing) * 0.26;
        if (aBladeSeed.x > 0.56 + clump * 0.4 + edgeDensity) {
          alive = 0.0;
        }

        vec4 heightSample = grassHeightBilinear(worldXZ);
        float terrainY = heightSample.r;
        float alpine = smoothstep(110.0, 230.0, terrainY);
        if (aBladeSeed.x > mix(1.02, 0.1, alpine)) {
          alive = 0.0;
        }

        if (alive < 0.5) {
          vPatchFade = 0.0;
          vH = 0.0;
          vBladeShade = 1.0;
          vDepthLayer = 0.0;
          vWidth = 0.0;
          vWorldNormal = vec3(0.0, 1.0, 0.0);
          vWorldPos = vec3(0.0);
          vTint = vec3(0.0);
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        float colorField = grassBladeVariety(worldXZ);
        vTint = grassBladeColor(colorField);
        float h0Early = aBladeSeed.y;
        float h1Early = aBladeSeed.z;
        float h2Early = aBladeSeed.w;
        vBladeShade = 0.94 + h1Early * 0.12;
        vTint *= 0.96 + h2Early * 0.08;
        vDepthLayer = h2Early;
        vWidth = 1.0 - abs(uv.x - 0.5) * 1.7;

        vec3 heightNoise = texture2D(
          uNoiseTexture,
          worldXZ * 0.0022 * uHeightNoiseFrequency
        ).rgb;
        float heightMacro = texture2D(uNoiseTexture, worldXZ * 0.00055).r;
        float heightModifier = (heightNoise.r + heightNoise.g + heightNoise.b)
          * (1.0 / 3.0) * uHeightNoiseAmplitude;
        heightModifier += (heightMacro - 0.5) * 0.22;

        float h0 = h0Early;
        float h1 = h1Early;
        float h2 = h2Early;
        float bladeT = h0 * 0.55 + pow(h1, 1.35) * 0.45;
        float bladeJitter = 0.72 + h2 * 0.56;
        float span = GRASS_SCALE_MAX - GRASS_SCALE_MIN;
        float sy = clamp(
          (GRASS_SCALE_MIN + bladeT * span * bladeJitter * (0.82 + heightModifier))
            * mix(0.72, 1.0, patchFade)
            * mix(1.0, 0.5, alpine),
          GRASS_SCALE_MIN * 0.35,
          GRASS_SCALE_MAX
        );

        float h = vH;
        vec3 p = position;
        float widthMul = (0.84 + h1 * 0.36) * ${GRASS_WIDTH_FROM_HEIGHT};
        p = vec3(p.x * sy * widthMul, p.y * sy, p.z * sy * widthMul);

        float widthT = smoothstep(0.42, 0.98, h);
        p.xz *= mix(0.72, 1.0, widthT);

        float leanT = clamp((sy - GRASS_SCALE_MIN) / (GRASS_SCALE_MAX - GRASS_SCALE_MIN), 0.0, 1.0);
        float curveAmt = (0.22 + h2 * 0.78) * (0.45 + leanT * 0.75);
        float curveSign = h0 > 0.5 ? 1.0 : -1.0;
        float bendT = h * h * (0.5 + h * 0.58);
        float lenMul = mix(0.42, 1.0, clamp((sy - 0.42) / 1.05, 0.0, 1.0));
        float bend = curveAmt * lenMul;
        p.x += curveSign * bendT * bend * 1.08;
        p.z += curveSign * bendT * bendT * bend * 0.4;
        p.y -= bendT * bendT * bend * 0.14;

        vec3 surfN = normalize(vec3(heightSample.g, 1.0, heightSample.b));
        vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), surfN, 0.94));
        float yaw = (h0 * 0.37 + h1 * 0.63) * 6.2831853;
        vec3 east = vec3(1.0, 0.0, 0.0);
        vec3 tangent = normalize(cross(up, east));
        if (dot(tangent, tangent) < 0.01) {
          tangent = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
        }
        vec3 bitangent = normalize(cross(up, tangent));
        float cy = cos(yaw);
        float syw = sin(yaw);
        tangent = normalize(tangent * cy + bitangent * syw);
        bitangent = normalize(cross(up, tangent));
        float slope = 1.0 - clamp(surfN.y, 0.0, 1.0);
        vec3 downHill = normalize(vec3(-surfN.x, 0.0, -surfN.z) + vec3(0.001));
        float faceAlong = dot(tangent, downHill);
        float lean = (0.14 + h2 * 0.34) * (0.42 + leanT * 0.95) * (0.38 + slope * 2.4);
        lean += faceAlong * 0.14 * slope;
        float cl = cos(lean);
        float sl = sin(lean);
        vec3 upLean = normalize(up * cl + bitangent * sl);
        vec3 bitLean = normalize(cross(upLean, tangent));
        mat3 basis = mat3(tangent, upLean, bitLean);

        vec3 worldBase = vec3(worldXZ.x, uGroundY + terrainY, worldXZ.y);
        worldBase -= up * (GRASS_EMBED + sy * 0.28);

        vec3 worldOffset = basis * p;

        float cw = cos(uWindDirection);
        float swv = sin(uWindDirection);
        vec2 windDrift = vec2(cw, swv) * uTime * uWindSpeed;
        vec2 windUv = worldXZ * 0.00026 + windDrift;
        float windMain = texture2D(uNoiseTexture, windUv).r;
        float windGust = texture2D(uNoiseTexture, worldXZ * 0.00011 + windDrift * 0.35).g;
        float windT = windMain * 0.78 + windGust * 0.22;
        float gust = 0.84 + 0.16 * sin(uTime * 0.38 + dot(worldXZ, vec2(0.0016, 0.0021)));

        vec3 windHoriz = normalize(vec3(cw, 0.0, swv));
        vec3 windAxis = normalize(cross(up, windHoriz));
        if (dot(windAxis, windAxis) < 0.0001) {
          windAxis = tangent;
        }
        float bendWeight = 0.55 + h2 * 0.45;
        float angle = (windT - 0.5) * 2.0 * uMaxBendAngle * bendWeight * gust;
        vec3 fromBase = grassRotate3d(windAxis, angle) * worldOffset;

        vec3 world = worldBase + fromBase;
        vWorldPos = world;
        vWorldNormal = normalize(basis * normal);

        vec4 mvPosition = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
      fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uSunDir;
      uniform float uGain;
      varying float vH;
      varying float vBladeShade;
      varying float vDepthLayer;
      varying float vPatchFade;
      varying float vWidth;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vTint;

      #include <fog_pars_fragment>

      ${CLOUD_SHADOW_GLSL}

      void main() {
        float t = smoothstep(0.0, 1.0, vH);
        vec3 col = sRGBTransferEOTF(vec4(vTint, 1.0)).rgb;
        col *= mix(0.9, 1.1, pow(t, 0.85));
        col *= vBladeShade;
        col *= mix(0.82, 1.0, smoothstep(0.0, 0.38, t));

        vec3 n = normalize(vWorldNormal);
        vec3 sunD = normalize(uSunDir);
        float ndl = abs(dot(n, sunD));
        float sun = 0.48 + ndl * 0.44;
        sun = mix(sun, sun + 0.08, t);

        float edge = mix(0.92, 1.0, clamp(vWidth, 0.0, 1.0));
        col *= mix(1.0, edge, smoothstep(0.25, 0.9, t) * 0.45);

        float stack = 0.94 + vDepthLayer * 0.12;
        col *= mix(1.0, stack, smoothstep(0.35, 0.95, t) * 0.35);

        float cloudSh = thinLensCloudShadow(vWorldPos.xz, uCloudTime);
        cloudSh = mix(cloudSh, 1.0, 0.28);
        col *= sun * uGain * cloudSh;

        col *= mix(0.9, 1.0, vPatchFade);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    });
    return mat;
  });

  useLayoutEffect(() => {
    /**
     * Scene lights already scale with aperture on the sensor view. Grass is
     * unlit, so only take a fraction of that swing, then bias per view so
     * blades sit next to the Lambert meadow in both canvases.
     */
    const exposureSoft = 0.78 + 0.18 * Math.max(0.5, Math.min(1.35, exposure));
    const viewBias = bench ? 1.02 : 1.08;
    material.uniforms.uGain!.value = exposureSoft * viewBias;
  }, [bench, exposure, material]);

  const grassMesh = useMemo(() => {
    const geometry = createGrassBladeGeometry();
    const drawCount = bench ? GRASS_DRAW_BENCH : GRASS_DRAW_SENSOR;
    const seeds = new Float32Array(GRASS_INSTANCE_BUFFER * 4);
    for (let i = 0; i < GRASS_INSTANCE_BUFFER; i += 1) {
      seeds[i * 4] = grassHash(i * 5 + 9);
      seeds[i * 4 + 1] = grassHash(i * 23 + 31);
      seeds[i * 4 + 2] = grassHash(i * 29 + 37);
      seeds[i * 4 + 3] = grassHash(i * 59 + 61);
    }
    geometry.setAttribute('aBladeSeed', new InstancedBufferAttribute(seeds, 4));
    const mesh = new InstancedMesh(geometry, material, GRASS_INSTANCE_BUFFER);
    mesh.count = drawCount;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    /** Blades are not solid sun blockers for the lens-flare occlusion ray. */
    mesh.userData.skipSunOcclusion = true;
    /**
     * The constructor already writes an identity per slot. Only the
     * translation changes, so skip a second 72k matrix copy.
     */
    const matrices = mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < GRASS_INSTANCE_BUFFER; i += 1) {
      const o = i * 16;
      matrices[o + 12] = (grassHash(i * 3 + 1) - 0.5) * GRASS_PATCH_SIZE;
      matrices[o + 14] = (grassHash(i * 3 + 2) - 0.5) * GRASS_PATCH_SIZE;
    }
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  }, [material, bench]);

  const scene = useThree((state) => state.scene);

  useFrame(() => {
    material.uniforms.uTime!.value = cloudShadowTimeUniform.value;
    const sun = sunDirectionUniform.value;
    material.uniforms.uWindDirection!.value = Math.atan2(sun.z, sun.x) + 0.35;
    const player = material.uniforms.uPlayerXZ!.value as Vector3;
    player.set(cameraView.barrelFrontX, 0, cameraView.lateralZ);
  });

  useEffect(() => {
    const fullDraw = bench ? GRASS_DRAW_BENCH : GRASS_DRAW_SENSOR;
    /**
     * Blade placement lives in the grass shader. The AO normal pass swaps in
     * MeshNormalMaterial and would draw every card in the wrong place.
     */
    const previousBefore = scene.onBeforeRender;
    const previousAfter = scene.onAfterRender;
    scene.onBeforeRender = function onBeforeRender(renderer, renderedScene, camera, geometry, mat, group) {
      previousBefore.call(scene, renderer, renderedScene, camera, geometry, mat, group);
      const override = renderedScene.overrideMaterial;
      if (!override) return;
      /**
       * The AO normal pass swaps in MeshNormalMaterial. That material has
       * fog enabled but no fog uniforms, and the grass shader is what places
       * the blades, so both have to step aside for this pass only.
       */
      (override as Material & { fog: boolean }).fog = false;
      grassMesh.userData.thinLensFullCount = grassMesh.count;
      grassMesh.count = 0;
    };
    scene.onAfterRender = function onAfterRender(renderer, renderedScene, camera, geometry, mat, group) {
      if (renderedScene.overrideMaterial && grassMesh.count === 0) {
        const full = grassMesh.userData.thinLensFullCount;
        grassMesh.count = typeof full === 'number' ? full : fullDraw;
      }
      previousAfter.call(scene, renderer, renderedScene, camera, geometry, mat, group);
    };
    return () => {
      scene.onBeforeRender = previousBefore;
      scene.onAfterRender = previousAfter;
      grassMesh.count = fullDraw;
    };
  }, [grassMesh, scene, bench]);

  return (
    <primitive
      object={grassMesh}
    />
  );
}

/** Fill / ambient / hemi follow the sun wave so live view darkens with the sky. */
function SkyFillLights({
  exposure,
  fillScale = 1,
}: {
  exposure: number;
  fillScale?: number;
}) {
  const ambientRef = useRef<AmbientLight>(null);
  const fillRef = useRef<DirectionalLight>(null);
  const hemiRef = useRef<HemisphereLight>(null);

  useFrame(() => {
    const amb = ambientRef.current;
    if (amb) amb.intensity = 0.5 * exposure * fillScale;
    const fill = fillRef.current;
    if (fill) fill.intensity = 0.3 * exposure * fillScale;
    const hemi = hemiRef.current;
    if (hemi) hemi.intensity = 0.5 * exposure * fillScale;
  });

  return (
    <>
      <ambientLight
        ref={ambientRef}
        intensity={0.5 * exposure * fillScale}
        color="#cdd8e6"
      />
      <directionalLight
        ref={fillRef}
        position={[-280, 220, -360]}
        intensity={0.3 * exposure * fillScale}
        color="#aebed0"
      />
      <hemisphereLight
        ref={hemiRef}
        args={['#dce6f2', '#5c6554', 0.5 * exposure * fillScale]}
      />
    </>
  );
}

const _shadowCamForward = new Vector3();

/**
 * Iso bench: fit the shadow map to the ground you can see, plus enough
 * margin for a tree just off-screen to cast into frame. Shallow tilt
 * stretches the footprint; the clamp keeps a horizon view from emptying
 * the map.
 */
function benchShadowExtent(camera: ThreeOrthographicCamera): number {
  const zoom = Math.max(camera.zoom, 1e-3);
  const halfW = Math.abs(camera.right - camera.left) / (2 * zoom);
  const halfH = Math.abs(camera.top - camera.bottom) / (2 * zoom);
  camera.getWorldDirection(_shadowCamForward);
  const down = Math.max(0.28, Math.abs(_shadowCamForward.y));
  const groundReach = Math.max(halfW, halfH / down);
  const casterMargin = WORLD_UNITS_PER_METER * 14;
  return clamp(groundReach * 1.22 + casterMargin, 480, 2200);
}

/** Key sunlight — direction follows the sky sun wave; frustum tracks the look area. */
function SunLight({
  intensity,
  aimX,
  aimZ,
  bench,
  focalLength,
}: {
  intensity: number;
  aimX: number;
  aimZ: number;
  bench: boolean;
  focalLength: number;
}) {
  const lightRef = useRef<DirectionalLight>(null);
  const viewCamera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const lastShadowKey = useRef('');
  const flSpan = FOCAL_LENGTH_LIMITS.max - FOCAL_LENGTH_LIMITS.min;
  const flT = flSpan > 1e-3
    ? clamp((focalLength - FOCAL_LENGTH_LIMITS.min) / flSpan, 0, 1)
    : 0;
  /**
   * Live view keeps the ortho on the ground around the camera so the map
   * is not spent on empty distance. Depth is fitted to that window so a
   * few centimetres of bias is enough to stop acne without lifting the
   * contact off the stump.
   */
  const liveExtent = clamp(1180 - flT * 460, 680, 1180);
  const mapSize = 2048;
  const shadowRadius = bench ? 0.7 : 1.15;
  const shadowStrength = bench ? 0.62 : 0.84;
  /** Along-light slop before the contact shadow starts. ~2.5 cm. */
  const contactSlop = 0.22;

  useFrame(() => {
    const light = lightRef.current;
    if (!light) return;
    if (light.parent && light.target.parent !== light.parent) {
      light.parent.add(light.target);
    }
    const shadowExtent = bench && viewCamera instanceof ThreeOrthographicCamera
      ? benchShadowExtent(viewCamera)
      : liveExtent;
    /** Bench centres on the subject. Live view looks just ahead on the ground. */
    const lookDepth = bench ? 0 : 180 + shadowExtent * 0.15;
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
    const horiz = Math.hypot(sun.x, sun.z) || 0.75;
    const crown = (TREE_DISPLAY_HEIGHT + 560) * Math.max(sun.y, 0.2);
    const depthHalf = shadowExtent * horiz + crown;
    cam.near = Math.max(10, dist - depthHalf);
    cam.far = dist + depthHalf + 80;
    cam.left = -shadowExtent;
    cam.right = shadowExtent;
    cam.top = shadowExtent;
    cam.bottom = -shadowExtent;
    cam.updateProjectionMatrix();
    const span = Math.max(cam.far - cam.near, 1);
    light.shadow.bias = -contactSlop / span;
    light.shadow.normalBias = 0.05;
    light.shadow.radius = shadowRadius;
    const shadowKey = `${focusX.toFixed(2)}:${aimZ.toFixed(2)}:${shadowExtent.toFixed(2)}:${intensity.toFixed(3)}`;
    if (shadowKey !== lastShadowKey.current) {
      lastShadowKey.current = shadowKey;
      gl.shadowMap.needsUpdate = true;
    }
  });

  return (
    <directionalLight
      ref={lightRef}
      castShadow
      intensity={intensity}
      color="#fff1d6"
      shadow-mapSize={[mapSize, mapSize]}
      shadow-bias={-0.0001}
      shadow-normalBias={0.05}
      shadow-radius={shadowRadius}
      shadow-intensity={shadowStrength}
      shadow-camera-left={-liveExtent}
      shadow-camera-right={liveExtent}
      shadow-camera-top={liveExtent}
      shadow-camera-bottom={-liveExtent}
    />
  );
}

function skyDomeFragmentShader(bench: boolean): string {
  const fragOutput = bench ? SHADER_SRGB_FRAG_OUTPUT : SHADER_SENSOR_LINEAR_FRAG_OUTPUT;
  return /* glsl */ `
      precision highp float;
      uniform float uExposure;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uCameraPos;
      uniform float uGroundY;
      varying float vElev;
      varying vec3 vWorldPos;

      ${CLOUD_SHADOW_GLSL}

      void main() {
        vec3 d = normalize(vWorldPos - uCameraPos);
        vec3 sun = normalize(uSunDir);
        float day = clamp(sun.y * 1.55, 0.0, 1.0);
        vec3 zenith = mix(vec3(0.28, 0.36, 0.58), vec3(0.46, 0.68, 0.96), day);
        vec3 horizon = mix(vec3(0.86, 0.52, 0.34), vec3(0.78, 0.86, 0.96), day);
        float t = smoothstep(0.0, 0.72, vElev);
        vec3 col = mix(horizon, zenith, t);
        float lowSky = smoothstep(0.0, 0.42, vElev);
        col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, mix(0.82, 1.0, lowSky));

        float mu = max(dot(d, sun), 0.0);
        vec3 sunWarm = mix(vec3(1.0, 0.78, 0.48), vec3(1.0, 0.98, 0.94), day);
        float diskW = max(fwidth(mu) * 6.0, 0.00018);
        float disk = smoothstep(0.99952 - diskW, 0.99952, mu);
        float glow = pow(mu, 36.0);
        float sunL = disk * 2.35 + glow * 0.55;
        col += sunL * sunWarm;
        float mie = pow(mu, 6.0) * (1.0 - disk);
        col += mix(vec3(1.0, 0.48, 0.22), vec3(0.62, 0.78, 1.0), day) * mie * 0.22 * lowSky;

        vec4 clouds = thinLensCloudSkyMarch(uCameraPos, d, sun, uTime);
        col = mix(col, clouds.rgb, clouds.a);
        col *= uExposure;

${fragOutput}
      }
    `;
}

/**
 * Sky dome — StillTravelling-style 3D fBm clouds (tdSXzD) + simple blue gradient.
 */
function SkyDome({ exposure, bench }: { exposure: number; bench: boolean }) {
  const exposureClamped = Math.max(0.74, Math.min(1.45, exposure));

  const shaderMaterial = useStableShaderMaterial(() => new ShaderMaterial({
    fog: false,
    side: BackSide,
    toneMapped: bench,
    depthWrite: true,
    depthTest: true,
    uniforms: {
      uExposure: { value: 1 },
      uTime: cloudShadowTimeUniform,
      uSunDir: sunDirectionUniform,
      uCloudSeed: cloudLayoutSeedUniform,
      uCameraPos: { value: new Vector3() },
      uGroundY: { value: GROUND_Y },
    },
    vertexShader: /* glsl */ `
      varying float vElev;
      varying vec3 vWorldPos;
      void main() {
        vec3 n = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vElev = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w - 1e-4;
      }
    `,
    fragmentShader: skyDomeFragmentShader(bench),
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
      userData={{ skipFocusPick: true }}
    />
  );
}

function ShadowTreeSync({
  trees,
}: {
  trees: readonly ThinLensTreeView[];
}) {
  const gl = useThree((state) => state.gl);
  const key = trees.map((tree) => `${tree.id}:${tree.worldX}:${tree.lateralZ}`).join('|');
  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, key]);
  return null;
}

/** Advances the shared cloud clock for sky + shadows. */
function CloudShadowClock() {
  useFrame(() => {
    ensureCloudLayoutSeed();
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
  const sunKey = (isBench ? 2.35 : 2.05) * lightIntensity;
  const aimQuat = usePlaygroundAimQuat(camera.yaw, camera.pitch);

  return (
    <group
      ref={rootRef}
    >
      <CloudShadowClock />
      <SkyFillLights
        exposure={lightIntensity}
        fillScale={isBench ? 1 : 1.4}
      />
      <SunLight
        intensity={sunKey}
        aimX={camera.barrelFrontX}
        aimZ={camera.lateralZ}
        bench={isBench}
        focalLength={focalLength}
      />
      <ShadowTreeSync
        trees={trees}
      />
      <SkyDome
        bench={isBench}
        exposure={lightIntensity}
      />
      <Ground />
      <GrassField
        exposure={lightIntensity}
        bench={isBench}
        cameraView={camera}
      />
      <ForestTrees
        interactiveTrees={trees}
      />
      {trees.map((tree) => (
        <Suspense
          key={tree.id}
          fallback={null}
        >
          <TreeMesh3D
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
        </Suspense>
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
