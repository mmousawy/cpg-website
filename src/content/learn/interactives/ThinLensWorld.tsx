'use client';

/**
 * Three.js materials, uniforms, and InstancedMesh visibility are mutated each
 * frame by design — React Compiler’s immutability lint does not apply here.
 */
/* eslint-disable react-hooks/immutability */

import { useGLTF } from '@react-three/drei';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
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
  UniformsLib,
  UniformsUtils,
  Vector3,
  type Group,
  type Object3D,
} from 'three';

import {
  CLOUD_SHADOW_GLSL,
  applyCloudShadows,
  cloudLayoutSeedUniform,
  cloudShadowTimeUniform,
  ensureCloudLayoutSeed,
  getCloudShadowMapUniform,
  sunDayFactorUniform,
  sunDirectionUniform,
  thinLensSunDirection,
} from './thinLensCloudShadows';

import {
  grassBendAngleUniform,
  grassWindSpeedUniform,
  thinLensWindHeading,
  tickThinLensWind,
} from './thinLensTreeWind';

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
import {
  GRASS_FADE_START,
  GRASS_SCREEN_MARGIN,
  grassViewRadiusScene,
  grassWrapHalfScene,
} from './thinLensGrassPlacement';
import { THIN_LENS_GRASS_TEXTURE_GLSL } from './thinLensGrassShaderChunks';
import { THIN_LENS_MEADOW_GROUND_SAMPLE_GLSL } from './thinLensMeadowGroundSample';
import {
  loadGrassFieldTextures,
  type GrassFieldTextures,
} from './thinLensGrassTextures';
import {
  getCloudShadowTexture,
  getGrassAlbedoTexture,
  getMeadowGroundAlbedoTexture,
} from './thinLensMeadowTextures';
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
  FAR_RADIAL_SEGMENTS,
  getTerrainMeshHeightTextures,
  NEAR_GROUND_SEGMENTS,
  RANGE_RADIAL_SEGMENTS,
  terrainMeshPointAt,
  THIN_LENS_TERRAIN_MESH_GLSL,
} from './thinLensTerrainMesh';
import {
  FIELD_FOREST_SCATTER_COUNT,
  FIELD_FOREST_SCATTER_SEED,
  TREE_MODEL_URLS,
  buildRandomForestPoses,
  isSwayingForestTree,
  modelUrlForTreeId,
  type ForestTreePose,
  type TreeModelUrl,
} from './thinLensTreeModels';
import {
  cloneMeshMaterials,
  setObjectBenchHighlight,
  stepBenchHighlightAmount,
} from './thinLensBenchHighlight';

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
  /** Shared meadow scatter (bench drags update this in the parent). */
  forestPoses?: readonly ForestTreePose[];
  /** Bench third-person: prop key, tree id, or `camera`. */
  interactionHighlight?: string | null;
  onPropPointerOver?: (id: string) => void;
  onPropPointerOut?: (id: string) => void;
  onPropPointerDown?: (id: string, event: ThreeEvent<PointerEvent>) => void;
  /** Fires once grass maps and forest GLBs are in the scene. */
  onContentReady?: () => void;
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
    cloneMeshMaterials(clone);
    clone.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
    });
    return clone;
  }, [castShadow, height, scene, url]);
}

/** Fade the bench hover glow on a mounted object (see thinLensBenchHighlight). */
function useBenchObjectHighlight(
  rootRef: RefObject<Object3D | null>,
  highlighted: boolean,
  enabled: boolean,
) {
  const amountRef = useRef(0);
  useFrame((_, delta) => {
    const root = rootRef.current;
    if (!root || !enabled) return;
    const next = stepBenchHighlightAmount(amountRef.current, highlighted, delta);
    if (next === amountRef.current) return;
    amountRef.current = next;
    setObjectBenchHighlight(root, next);
  });
  useLayoutEffect(() => {
    if (enabled) return;
    const root = rootRef.current;
    amountRef.current = 0;
    if (root) setObjectBenchHighlight(root, 0);
  }, [enabled, rootRef]);
}

function GlbTree({
  url,
  worldX,
  worldY,
  lateralZ,
  height,
  rotationY = 0,
  interactive = false,
  highlighted = false,
  castShadow = true,
  /** Rocks / shrubs / snags stay planted; only trees sway. */
  sway = true,
  rootRef,
  onPointerDown,
  onPointerOver,
  onPointerOut,
}: {
  url: TreeModelUrl;
  worldX: number;
  worldY: number;
  lateralZ: number;
  height: number;
  rotationY?: number;
  interactive?: boolean;
  highlighted?: boolean;
  castShadow?: boolean;
  sway?: boolean;
  rootRef?: (group: Group | null) => void;
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
  onPointerOver?: (event: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (event: ThreeEvent<PointerEvent>) => void;
}) {
  const clone = useScaledTreeClone(url, height, castShadow);
  const highlightAmountRef = useRef(0);
  const rootLocalRef = useRef<Group | null>(null);
  const swayRef = useRef<Group>(null);
  const phase = worldX * 0.031 + lateralZ * 0.027;
  const elapsedRef = useRef(0);

  useFrame((_, delta) => {
    if (interactive) {
      const next = stepBenchHighlightAmount(
        highlightAmountRef.current,
        highlighted,
        delta,
      );
      if (next !== highlightAmountRef.current) {
        highlightAmountRef.current = next;
        setObjectBenchHighlight(clone, next);
      }
    } else if (highlightAmountRef.current !== 0) {
      highlightAmountRef.current = 0;
      setObjectBenchHighlight(clone, 0);
    }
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
      onPointerOver={interactive ? onPointerOver : undefined}
      onPointerOut={interactive ? onPointerOut : undefined}
    >
      <group
        ref={swayRef}
      >
        <primitive
          object={clone}
        />
      </group>
      {interactive ? (
        <>
          <mesh
            position={[0, height / 2, 0]}
            visible={false}
            userData={{ skipFocusPick: true }}
          >
            <cylinderGeometry
              args={[22, 22, height, 8]}
            />
            <meshBasicMaterial />
          </mesh>
        </>
      ) : null}
    </group>
  );
}

function TreeMesh3D({
  tree,
  interactive,
  highlighted,
  onPointerDown,
  onPointerOver,
  onPointerOut,
}: {
  tree: ThinLensTreeView;
  interactive: boolean;
  highlighted?: boolean;
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
  onPointerOver?: (event: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (event: ThreeEvent<PointerEvent>) => void;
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
      highlighted={highlighted}
      sway={false}
      onPointerDown={onPointerDown}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
    />
  );
}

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
  forestPoses: forestPosesProp,
  benchInteractive,
  interactionHighlight,
  onPropPointerDown,
  onPropPointerOver,
  onPropPointerOut,
}: {
  interactiveTrees: readonly ThinLensTreeView[];
  forestPoses?: readonly ForestTreePose[];
  benchInteractive?: boolean;
  interactionHighlight?: string | null;
  onPropPointerDown?: (id: string, event: ThreeEvent<PointerEvent>) => void;
  onPropPointerOver?: (id: string) => void;
  onPropPointerOut?: (id: string) => void;
}) {
  const posesInternal = useMemo(
    () => buildRandomForestPoses({
      seed: FIELD_FOREST_SCATTER_SEED,
      count: FIELD_FOREST_SCATTER_COUNT,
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
  const poses = forestPosesProp ?? posesInternal;

  const posesByUrl = useMemo(() => {
    const grouped = new Map<TreeModelUrl, ForestTreePose[]>();
    for (const url of TREE_MODEL_URLS) grouped.set(url, []);
    for (const pose of poses) {
      grouped.get(pose.url)?.push(pose);
    }
    return grouped;
  }, [poses]);

  if (benchInteractive && onPropPointerDown) {
    return (
      <group>
        {poses.map((pose) => (
          <Suspense
            key={pose.key}
            fallback={null}
          >
            <GlbTree
              url={pose.url}
              worldX={pose.worldX}
              worldY={pose.worldY}
              lateralZ={pose.lateralZ}
              height={pose.height}
              rotationY={pose.rotationY}
              interactive
              highlighted={interactionHighlight === pose.key}
              sway={isSwayingForestTree(pose.url)}
              onPointerDown={(event) => {
                event.stopPropagation();
                onPropPointerDown(pose.key, event);
              }}
              onPointerOver={(event) => {
                event.stopPropagation();
                onPropPointerOver?.(pose.key);
              }}
              onPointerOut={(event) => {
                event.stopPropagation();
                onPropPointerOut?.(pose.key);
              }}
            />
          </Suspense>
        ))}
      </group>
    );
  }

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
 * Aim quaternion: local −X (barrel look) → playground yaw/pitch, then roll
 * around the look axis. Geometry for the body + frustum is authored in that
 * local frame.
 */
function usePlaygroundAimQuat(yaw: number, pitch: number, roll: number) {
  return useMemo(() => {
    const look = new Vector3();
    playgroundLookDirection(yaw, pitch, look);
    const aim = new Quaternion().setFromUnitVectors(new Vector3(-1, 0, 0), look);
    if (roll !== 0) {
      aim.premultiply(new Quaternion().setFromAxisAngle(look, roll));
    }
    return aim;
  }, [pitch, roll, yaw]);
}

function CameraBody({
  camera,
  interactive,
  highlighted,
  onPointerDown,
  onPointerOver,
  onPointerOut,
  hideForSensor,
}: {
  camera: ThinLensCameraView;
  interactive: boolean;
  highlighted?: boolean;
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
  onPointerOver?: (event: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (event: ThreeEvent<PointerEvent>) => void;
  hideForSensor: boolean;
}) {
  const bodyGroupRef = useRef<Group>(null);
  useBenchObjectHighlight(
    bodyGroupRef,
    highlighted ?? false,
    interactive && !hideForSensor,
  );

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
      ref={bodyGroupRef}
      userData={{ skipBenchAimPick: true }}
      onPointerDown={interactive ? onPointerDown : undefined}
      onPointerOver={interactive ? onPointerOver : undefined}
      onPointerOut={interactive ? onPointerOut : undefined}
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
    <group
      userData={{ skipBenchAimPick: true }}
    >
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
        const { x, z } = terrainMeshPointAt(half, edge, segments);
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

/**
 * Slope lighting from the live sun, scaled against a flat lawn so gentle
 * meadow rolls and lee faces actually read. Open ground stays near 1.
 */
const THIN_LENS_HILL_SHADE_GLSL = /* glsl */ `
float thinLensHillShade(vec3 n, vec3 sun) {
  n = normalize(n);
  if (n.y < 0.0) n = -n;
  sun = normalize(sun);
  float ndl = clamp(dot(n, sun), 0.0, 1.0);
  float lawn = max(sun.y, 0.2);
  float rel = ndl / lawn;
  float shade = mix(1.0, rel, 0.72);
  float steep = clamp(1.0 - n.y, 0.0, 1.0);
  float lee = clamp(1.0 - rel, 0.0, 1.0);
  shade *= mix(1.0, 0.82, lee * smoothstep(0.02, 0.22, steep));
  return clamp(shade, 0.58, 1.18);
}
`;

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
      uGroundAlbedo: { value: getMeadowGroundAlbedoTexture() },
      uSunDir: sunDirectionUniform,
      uCloudTime: cloudShadowTimeUniform,
      uCloudSeed: cloudLayoutSeedUniform,
      uCloudMap: getCloudShadowMapUniform(),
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
      uniform sampler2D uGroundAlbedo;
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
        vec3 gen = texture2D(uGroundAlbedo, vWorldPos.xz * 0.008 + faceUV * 0.04).rgb;
        float genLuma = dot(gen, vec3(0.299, 0.587, 0.114));
        float fleck = hash21(floor(faceUV * 14.0 + faceId));
        vec3 col = mix(uBase, uShade, blot * 0.28 + (1.0 - genLuma) * 0.18);
        col *= 0.94 + 0.10 * fleck;
        col *= 0.92 + genLuma * 0.16;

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
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
varying vec3 vHillWorldNormal;`,
        )
        .replace(
          '#include <defaultnormal_vertex>',
          /* glsl */ `#include <defaultnormal_vertex>
vHillWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          'varying vec3 vCloudWorldPos;',
          /* glsl */ `varying vec3 vCloudWorldPos;
varying vec3 vHillWorldNormal;
uniform sampler2D uGroundAlbedo;
uniform vec3 uSunDir;
${THIN_LENS_MEADOW_GROUND_SAMPLE_GLSL}
${THIN_LENS_HILL_SHADE_GLSL}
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
  vec3 gen = thinLensMeadowGroundAlbedo(xz);
  float meadowAmt = 1.0 - crest * 0.88;
  diffuseColor.rgb = mix(diffuseColor.rgb, gen, 0.58 * meadowAmt);
  diffuseColor.rgb *= thinLensHillShade(vHillWorldNormal, uSunDir);
}`,
        );
      shader.uniforms.uGroundAlbedo = { value: getMeadowGroundAlbedoTexture() };
      shader.uniforms.uSunDir = sunDirectionUniform;
      shader.uniforms.uCloudMap = getCloudShadowMapUniform();
    };
    mat.customProgramCacheKey = () =>
      'thinLensMeadowGround-gen-v10-bit-more-blur';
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
 * GPU-placed lawn. Instance hashes stay on the mesh; the vertex shader wraps
 * blades around the player in world space and culls anything off screen.
 * Zoom lengthens radius without tying blade positions to camera tilt or yaw.
 */
const GRASS_INSTANCE_BUFFER = 96_000;
const GRASS_DRAW_SENSOR = 96_000;
/** ~0.35–0.45 m at tree scale — meadow lawn, not reed height. */
const GRASS_BLADE_HEIGHT = TREE_DISPLAY_HEIGHT * (0.38 / 10);
const GRASS_BLADE_BASE_WIDTH = GRASS_BLADE_HEIGHT * 0.14;
/** Soft clamp on instance Y scale after clump × jitter. */
const GRASS_SCALE_MIN = 0.48;
const GRASS_SCALE_MAX = 1.22;
/** Base card width vs height; fragment mask owns the needle silhouette. */
const GRASS_WIDTH_FROM_HEIGHT = 0.72;
/** Extra card width so the fragment AA fringe is not clipped by the mesh. */
const GRASS_CARD_PAD = 1.38;
const GRASS_EMBED = 0.22;
/** Keep distant cards from collapsing into sparkling 1px stairs. */
const GRASS_MIN_BLADE_PX = 2.64;

function grassHash(i: number): number {
  const n = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Crossed padded cards (X profile). A single card goes invisible edge-on in
 * the isometric bench; the cross keeps coverage from every yaw. The fragment
 * shader tapers each card into a blade so silhouettes can antialias.
 */
function createGrassBladeGeometry(
  height = GRASS_BLADE_HEIGHT,
  baseWidth = GRASS_BLADE_BASE_WIDTH,
  segments = 5,
): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = (baseWidth * 0.5) * GRASS_CARD_PAD;

  const pushCard = (axis: 'x' | 'z') => {
    const base = positions.length / 3;
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const y = t * height;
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

/** Player-centered radius; only cells in the current camera frustum are drawn. */
function GrassField({
  exposure,
  cameraView,
  focalLength,
}: {
  exposure: number;
  cameraView: ThinLensCameraView;
  focalLength: number;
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
      cameraView={cameraView}
      focalLength={focalLength}
      maps={maps}
    />
  );
}

function GrassBlades({
  exposure,
  cameraView,
  focalLength,
  maps,
}: {
  exposure: number;
  cameraView: ThinLensCameraView;
  focalLength: number;
  maps: GrassFieldTextures;
}) {
  const { heightMap, bladeVarietyMap, noiseMap } = maps;
  const meshHeights = getTerrainMeshHeightTextures();
  const cameraViewRef = useRef(cameraView);
  useLayoutEffect(() => {
    cameraViewRef.current = cameraView;
  }, [cameraView]);

  const material = useStableShaderMaterial(() => {
    const mat = new ShaderMaterial({
      side: DoubleSide,
      transparent: false,
      depthWrite: true,
      alphaToCoverage: false,
      fog: true,
      /** Lights uniform block so the renderer wires shadow maps in. */
      lights: true,
      polygonOffset: true,
      polygonOffsetFactor: -0.35,
      polygonOffsetUnits: -1,
      uniforms: {
        ...UniformsUtils.clone(UniformsLib.lights),
        uTime: { value: 0 },
        uGain: { value: 1 },
        uSunDir: sunDirectionUniform,
        uCloudTime: cloudShadowTimeUniform,
        uCloudSeed: cloudLayoutSeedUniform,
        uCloudMap: getCloudShadowMapUniform(),
        uHeightMap: { value: heightMap },
        uValleyHeightMap: { value: meshHeights.valleyHeightMap },
        uRangeRingHeightMap: { value: meshHeights.rangeRingHeightMap },
        uFarRingHeightMap: { value: meshHeights.farRingHeightMap },
        uBladeVariety: { value: bladeVarietyMap },
        uNoiseTexture: { value: noiseMap },
        uGrassAlbedo: { value: getGrassAlbedoTexture() },
        uGroundAlbedo: { value: getMeadowGroundAlbedoTexture() },
        uWindDirection: { value: 0.85 },
        uWindSpeed: grassWindSpeedUniform,
        uHeightNoiseFrequency: { value: 2.8 },
        uHeightNoiseAmplitude: { value: 0.26 },
        uMaxBendAngle: grassBendAngleUniform,
        uPlayerXZ: { value: new Vector3() },
        uGrassRadius: { value: grassViewRadiusScene(focalLength) },
        uWrapHalf: { value: grassWrapHalfScene() },
        uGroundY: { value: GROUND_Y },
        uViewportHeight: { value: 1 },
        uMinBladePx: { value: GRASS_MIN_BLADE_PX },
        uGrassPass: { value: 0 },
      },
      vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWindDirection;
      uniform float uWindSpeed;
      uniform float uHeightNoiseFrequency;
      uniform float uHeightNoiseAmplitude;
      uniform float uMaxBendAngle;
      uniform sampler2D uHeightMap;
      uniform sampler2D uValleyHeightMap;
      uniform sampler2D uRangeRingHeightMap;
      uniform sampler2D uFarRingHeightMap;
      uniform sampler2D uBladeVariety;
      uniform sampler2D uNoiseTexture;
      uniform vec3 uPlayerXZ;
      uniform float uGrassRadius;
      uniform float uWrapHalf;
      uniform float uGroundY;
      uniform float uViewportHeight;
      uniform float uMinBladePx;

      varying float vH;
      varying float vBladeShade;
      varying float vDepthLayer;
      varying float vPatchFade;
      varying float vWidth;
      varying float vCardPad;
      varying vec2 vBladeUv;
      varying vec3 vWorldNormal;
      varying vec3 vTerrainNormal;
      varying vec3 vWorldPos;
      varying vec3 vTint;

      #include <fog_pars_vertex>
      #include <shadowmap_pars_vertex>

      ${THIN_LENS_GRASS_TEXTURE_GLSL}
      ${THIN_LENS_TERRAIN_MESH_GLSL}

      const float GRASS_SCALE_MIN = ${GRASS_SCALE_MIN};
      const float GRASS_SCALE_MAX = ${GRASS_SCALE_MAX};
      const float GRASS_EMBED = ${GRASS_EMBED};

      float grassHash21(vec2 p) {
        vec2 q = floor(p + 0.5);
        vec3 p3 = fract(vec3(q.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      vec2 grassWrapWorldXZ(vec2 slotXZ, vec2 playerXZ, float wrapSize) {
        vec2 tile = floor((playerXZ - slotXZ) / wrapSize + 0.5);
        return slotXZ + tile * wrapSize;
      }

      vec4 grassWorldSeed(vec2 xz) {
        vec2 cell = floor(xz * 8.0);
        return vec4(
          grassHash21(cell),
          grassHash21(cell + vec2(17.0, 9.0)),
          grassHash21(cell + vec2(3.0, 29.0)),
          grassHash21(cell + vec2(41.0, 13.0))
        );
      }

      bool grassPointInView(vec3 worldPos) {
        vec4 clip = projectionMatrix * (viewMatrix * vec4(worldPos, 1.0));
        if (clip.w <= 1.0e-5) return false;
        vec3 ndc = clip.xyz / clip.w;
        if (ndc.z < -1.15 || ndc.z > 1.15) return false;
        float margin = ${GRASS_SCREEN_MARGIN.toFixed(2)};
        return abs(ndc.x) <= margin && abs(ndc.y) <= margin;
      }

      void main() {
        vH = uv.y;
        vec2 hash = instanceMatrix[3].xz;
        float wrapHalf = uWrapHalf;
        float wrapSize = max(wrapHalf * 2.0, 1.0);
        vec2 slotXZ = (hash - 0.5) * wrapSize;
        vec2 worldXZ = grassWrapWorldXZ(slotXZ, uPlayerXZ.xz, wrapSize);
        vec4 bladeSeed = grassWorldSeed(worldXZ);

        float alive = 1.0;
        if (abs(worldXZ.x) > THIN_LENS_GRASS_HALF || abs(worldXZ.y) > THIN_LENS_GRASS_HALF) {
          alive = 0.0;
        }

        vec2 rel = worldXZ - uPlayerXZ.xz;
        float horizDist = length(rel);
        float patchRing = horizDist / max(uGrassRadius, 1.0);
        float edgeFade =
          1.0 - smoothstep(${GRASS_FADE_START.toFixed(2)}, 0.97, patchRing);
        float lawnRing = max(abs(worldXZ.x), abs(worldXZ.y)) / THIN_LENS_GRASS_HALF;
        edgeFade *= 1.0 - smoothstep(0.78, 1.0, lawnRing);

        vec4 meshSample = thinLensTerrainMeshSample(worldXZ);
        vTerrainNormal = meshSample.yzw;
        float terrainY = meshSample.x;
        vec3 rootPos = vec3(worldXZ.x, uGroundY + terrainY, worldXZ.y);
        vec3 tipPos = rootPos + vec3(
          0.0,
          ${GRASS_BLADE_HEIGHT.toFixed(4)} * GRASS_SCALE_MAX,
          0.0
        );
        if (!grassPointInView(rootPos) && !grassPointInView(tipPos)) {
          alive = 0.0;
        }
        float alpine = smoothstep(95.0, 245.0, terrainY);
        edgeFade *= 1.0 - alpine * 0.82;

        /** Smooth radial fade; clump noise only lightly raggeds the edge. */
        vec2 clumpCell = floor(worldXZ * 0.38);
        vec3 clumpNoise = texture2D(uNoiseTexture, clumpCell * 0.0042).rgb;
        float clump = clumpNoise.r * 0.62 + clumpNoise.g * 0.38;
        float ragged = clamp(
          edgeFade + (clump - 0.5) * 0.05 * (1.0 - edgeFade),
          0.0,
          1.0
        );
        float densFade = clamp(
          edgeFade * (1.0 - smoothstep(0.92, 1.0, clump)),
          0.0,
          1.0
        );
        vPatchFade = ragged;
        if (densFade < 0.015) {
          alive = 0.0;
        }
        if (bladeSeed.x > mix(1.02, 0.16, alpine)) {
          alive = 0.0;
        }

        if (alive < 0.5) {
          vPatchFade = 0.0;
          vH = 0.0;
          vBladeShade = 1.0;
          vDepthLayer = 0.0;
          vWidth = 0.0;
          vCardPad = 1.0;
          vBladeUv = vec2(0.0);
          vWorldNormal = vec3(0.0, 1.0, 0.0);
          vTerrainNormal = vec3(0.0, 1.0, 0.0);
          vWorldPos = vec3(0.0);
          vTint = vec3(0.0);
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        float colorField = mix(0.48, grassBladeVariety(worldXZ), 0.28);
        vTint = vec3(colorField);
        float h0Early = bladeSeed.y;
        float h1Early = bladeSeed.z;
        float h2Early = bladeSeed.w;
        vBladeShade = 0.98 + h1Early * 0.04;
        vDepthLayer = h2Early;
        vBladeUv = uv;
        vCardPad = ${GRASS_CARD_PAD};
        vWidth = 1.0 - abs(uv.x - 0.5) * 2.0;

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
        float distScale = mix(0.90, 1.0, smoothstep(0.0, 0.55, densFade));
        float sy = clamp(
          (GRASS_SCALE_MIN + bladeT * span * bladeJitter * (0.82 + heightModifier))
            * mix(0.92, 1.0, smoothstep(0.08, 0.72, densFade))
            * distScale
            * mix(1.0, 0.42, alpine),
          GRASS_SCALE_MIN * 0.08,
          GRASS_SCALE_MAX
        );

        float h = vH;
        vec3 p = position;
        float widthMul = (0.84 + h1 * 0.36) * ${GRASS_WIDTH_FROM_HEIGHT}
          * mix(0.90, 1.0, densFade);
        p = vec3(p.x * sy * widthMul, p.y * sy, p.z * sy * widthMul);

        float leanT = clamp((sy - GRASS_SCALE_MIN) / (GRASS_SCALE_MAX - GRASS_SCALE_MIN), 0.0, 1.0);
        float curveAmt = (0.22 + h2 * 0.78) * (0.45 + leanT * 0.75);
        float curveSign = h0 > 0.5 ? 1.0 : -1.0;
        float bendT = h * h * (0.5 + h * 0.58);
        float lenMul = mix(0.42, 1.0, clamp((sy - 0.42) / 1.05, 0.0, 1.0));
        float bend = curveAmt * lenMul;
        p.x += curveSign * bendT * bend * 1.08;
        p.z += curveSign * bendT * bendT * bend * 0.4;
        p.y -= bendT * bendT * bend * 0.14;

        vec3 surfN = normalize(meshSample.yzw);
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
        vec2 windMeters = worldXZ / ${WORLD_UNITS_PER_METER.toFixed(4)};
        float phase = windMeters.x * 0.35 + windMeters.y * 0.25;
        float gust = sin(uTime * 1.6 + phase) * 0.35
          + sin(uTime * 3.1 + phase * 2.1) * 0.12;
        float sideGust = cos(uTime * 1.2 + phase * 0.8) * 0.18;
        vec2 windDrift = vec2(cw, swv) * uTime * uWindSpeed;
        float windT = texture2D(uNoiseTexture, worldXZ * 0.00026 + windDrift).r;
        gust *= 0.82 + 0.18 * windT;
        sideGust *= 0.82 + 0.18 * windT;

        float windBend = h * h;
        float bladeH = ${GRASS_BLADE_HEIGHT.toFixed(4)} * sy;
        vec2 windDir = vec2(cw, swv);
        vec2 sideDir = vec2(-swv, cw);
        vec2 swayXZ = (windDir * gust + sideDir * sideGust) * windBend * bladeH * uMaxBendAngle;
        vec3 fromBase = worldOffset;
        fromBase.x += swayXZ.x;
        fromBase.z += swayXZ.y;
        fromBase.y -= length(swayXZ) * 0.12 * h;

        vec3 world = worldBase + fromBase;
        vec4 mvPosition = viewMatrix * vec4(world, 1.0);
        vec4 clipPosition = projectionMatrix * mvPosition;
        float clipW = max(abs(clipPosition.w), 1.0e-4);
        float worldPerPx = (2.0 * clipW)
          / max(uViewportHeight * projectionMatrix[1][1], 1.0e-4);
        float bladeWorldW = ${GRASS_BLADE_BASE_WIDTH} * sy * widthMul;
        float bladePx = bladeWorldW / max(worldPerPx, 1.0e-5);
        float widen = max(1.0, uMinBladePx / max(bladePx, 1.0e-3));
        widen = mix(1.0, widen, max(densFade, 0.78));
        if (widen > 1.0) {
          vec3 widened = worldBase + fromBase * vec3(widen, 1.0, widen);
          world = mix(world, widened, 0.92);
          mvPosition = viewMatrix * vec4(world, 1.0);
        }
        vWorldPos = world;
        vWorldNormal = normalize(basis * normal);
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(world, 1.0);
        #endif

        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
      fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uSunDir;
      uniform float uGain;
      uniform float uGrassPass;
      uniform sampler2D uGrassAlbedo;
      uniform sampler2D uGroundAlbedo;
      varying float vH;
      varying float vBladeShade;
      varying float vDepthLayer;
      varying float vPatchFade;
      varying float vWidth;
      varying float vCardPad;
      varying vec2 vBladeUv;
      varying vec3 vWorldNormal;
      varying vec3 vTerrainNormal;
      varying vec3 vWorldPos;
      varying vec3 vTint;

      #include <fog_pars_fragment>
      #include <common>
      /** getShadowMask() reads this; the renderer binds it per-draw. */
      uniform bool receiveShadow;
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>

      ${CLOUD_SHADOW_GLSL}
      ${THIN_LENS_MEADOW_GROUND_SAMPLE_GLSL}
      ${THIN_LENS_HILL_SHADE_GLSL}

      void main() {
        float t = smoothstep(0.0, 1.0, vH);
        float across = abs(vBladeUv.x - 0.5) * 2.0;
        float profile = mix(1.0, 0.05, pow(clamp(vH, 0.0, 1.0), 1.12));
        float edge = profile / max(vCardPad, 1.0);
        float sdf = edge - across;
        float aa = max(fwidth(sdf), 1.0e-4);
        float coverage = smoothstep(-aa, aa, sdf);
        coverage *= 1.0 - smoothstep(0.93, 1.0, vH);
        coverage *= smoothstep(0.0, 0.96, vPatchFade);
        if (coverage < 0.02) discard;

        /**
         * Blade albedo follows the same meadow sample as the ground. Height
         * only lifts a desaturated tip so the lawn color stays on the shaft.
         */
        vec3 groundAlbedo = thinLensMeadowGroundAlbedo(vWorldPos.xz);
        vec3 grainGen = sRGBTransferEOTF(
          vec4(texture2D(uGrassAlbedo, vWorldPos.xz * 0.047 + vec2(0.29, 0.13)).rgb, 1.0)
        ).rgb;
        float grainL = dot(grainGen, vec3(0.299, 0.587, 0.114));
        grainGen = mix(vec3(grainL), grainGen, 0.32);
        vec3 tipAlbedo = mix(groundAlbedo, grainGen, 0.10);
        float tipL = dot(tipAlbedo, vec3(0.299, 0.587, 0.114));
        tipAlbedo = mix(vec3(tipL), tipAlbedo, 0.58);
        tipAlbedo *= mix(0.98, 1.05, clamp(vTint.x, 0.0, 1.0));
        vec3 albedo = mix(groundAlbedo, tipAlbedo, smoothstep(0.10, 1.0, t));
        albedo *= mix(0.94, 1.0, t);
        albedo *= vBladeShade;

        vec3 n = normalize(vWorldNormal);
        vec3 sunD = normalize(uSunDir);
        // Grass → camera. Ortho bench rays are parallel, so use camera back.
        vec3 viewDir = isOrthographic
          ? normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]))
          : normalize(cameraPosition - vWorldPos);
        float ndl = abs(dot(n, sunD));
        float sun = 0.50 + ndl * 0.22;

        float bladeEdge = mix(0.92, 1.0, clamp(vWidth, 0.0, 1.0));
        albedo *= mix(1.0, bladeEdge, smoothstep(0.25, 0.9, t) * 0.28);

        float stack = 0.96 + vDepthLayer * 0.06;
        albedo *= mix(1.0, stack, smoothstep(0.35, 0.95, t) * 0.22);

        float cloudSh = thinLensCloudShadow(vWorldPos.xz, uCloudTime);
        cloudSh = mix(cloudSh, 1.0, 0.08);
        /** Tree shadow map; fill-lit lawn stays readable in shade. */
        float worldSh = mix(getShadowMask(), 1.0, 0.54);
        float hillShade = thinLensHillShade(vTerrainNormal, sunD);
        float groundLight = 0.92 + 0.18 * clamp(sunD.y, 0.0, 1.0);
        vec3 col = albedo * sun * uGain * cloudSh * worldSh * groundLight * hillShade;

        float towardSun = clamp(dot(-viewDir, sunD), 0.0, 1.0);
        float sunGate = smoothstep(0.12, 0.78, towardSun);
        sunGate *= sunGate;
        float nearSpec = smoothstep(0.18, 0.82, vPatchFade);

        vec3 transLight = sunD + n * 0.35;
        float transLen = length(transLight);
        transLight = transLen > 1.0e-4 ? transLight / transLen : sunD;
        float sssAlign = clamp(dot(-viewDir, transLight), 0.0, 1.0);
        float sss = pow(sssAlign, 2.4) * mix(0.32, 1.0, sunGate);
        float thin = mix(0.28, 1.0, t) * mix(0.55, 1.0, 1.0 - clamp(vWidth, 0.0, 1.0));
        sss *= thin * cloudSh * worldSh * nearSpec;
        col += col * vec3(1.02, 1.03, 0.96) * sss * 0.08;

        vec3 meadowGround = groundAlbedo * groundLight * uGain * mix(0.76, 1.0, cloudSh) * worldSh * hillShade;
        float toGround = 1.0 - smoothstep(0.04, 0.94, vPatchFade);
        col = mix(col, meadowGround, toGround * 0.72);

        /**
         * Pass 0 writes the solid core so CoC depth matches the blade.
         * Pass 1 soft-alphas the fringe for live-view AA without MSAA.
         */
        if (uGrassPass < 0.5) {
          if (coverage < 0.5) discard;
          gl_FragColor = vec4(col, 1.0);
        } else {
          if (coverage >= 0.5) discard;
          gl_FragColor = vec4(col * coverage, coverage);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    });
    return mat;
  });

  const fringeMaterial = useMemo(() => {
    const fringe = new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      alphaToCoverage: false,
      fog: true,
      lights: true,
      polygonOffset: true,
      polygonOffsetFactor: -0.35,
      polygonOffsetUnits: -1,
      vertexShader: material.vertexShader,
      fragmentShader: material.fragmentShader,
      uniforms: {
        ...material.uniforms,
        uGrassPass: { value: 1 },
      },
    });
    return fringe;
  }, [material]);

  useLayoutEffect(() => {
    /**
     * Scene lights already scale with aperture on the sensor view. Grass is
     * unlit, so only take a fraction of that swing, then bias per view so
     * blades sit next to the Lambert meadow in both canvases.
     */
    const exposureSoft = 0.78 + 0.18 * Math.max(0.5, Math.min(1.35, exposure));
    material.uniforms.uGain!.value = exposureSoft;
  }, [exposure, material]);

  const grassMeshes = useMemo(() => {
    const geometry = createGrassBladeGeometry();
    const drawCount = GRASS_DRAW_SENSOR;
    const makeMesh = (mat: ShaderMaterial, renderOrder: number) => {
      const mesh = new InstancedMesh(geometry, mat, GRASS_INSTANCE_BUFFER);
      mesh.count = drawCount;
      mesh.frustumCulled = false;
      mesh.renderOrder = renderOrder;
      /** Blades are not solid sun blockers for the lens-flare occlusion ray. */
      mesh.userData.skipSunOcclusion = true;
      /** Blades darken under tree shadows but never cast them. */
      mesh.receiveShadow = true;
      const matrices = mesh.instanceMatrix.array as Float32Array;
      for (let i = 0; i < GRASS_INSTANCE_BUFFER; i += 1) {
        const o = i * 16;
        matrices[o] = 1;
        matrices[o + 5] = 1;
        matrices[o + 10] = 1;
        matrices[o + 15] = 1;
        matrices[o + 12] = grassHash(i * 3 + 1);
        matrices[o + 14] = grassHash(i * 3 + 2);
      }
      mesh.instanceMatrix.needsUpdate = true;
      return mesh;
    };

    const core = makeMesh(material, 2);
    const fringe = makeMesh(fringeMaterial, 3);
    fringe.instanceMatrix = core.instanceMatrix;
    return { core, fringe };
  }, [material, fringeMaterial]);

  const scene = useThree((state) => state.scene);
  const viewportHeight = useThree((state) => state.size.height * state.viewport.dpr);
  const grassRadius = grassViewRadiusScene(focalLength);
  const grassDrawCap = GRASS_DRAW_SENSOR;

  useFrame(() => {
    material.uniforms.uTime!.value = cloudShadowTimeUniform.value;
    material.uniforms.uViewportHeight!.value = Math.max(1, viewportHeight);
    material.uniforms.uGrassRadius!.value = grassRadius;
    material.uniforms.uWrapHalf!.value = grassWrapHalfScene();
    material.uniforms.uWindDirection!.value = thinLensWindHeading();
    const player = material.uniforms.uPlayerXZ!.value as Vector3;
    const view = cameraViewRef.current;
    player.set(view.barrelFrontX, 0, view.lateralZ);
  });

  useEffect(() => {
    const fullDraw = grassDrawCap;
    /**
     * Blade placement lives in the grass shader. The AO normal pass swaps in
     * MeshNormalMaterial and would draw every card in the wrong place.
     */
    const previousBefore = scene.onBeforeRender;
    const previousAfter = scene.onAfterRender;
    const meshes = [grassMeshes.core, grassMeshes.fringe];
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
      for (const mesh of meshes) {
        mesh.userData.thinLensFullCount = mesh.count;
        mesh.count = 0;
      }
    };
    scene.onAfterRender = function onAfterRender(renderer, renderedScene, camera, geometry, mat, group) {
      if (renderedScene.overrideMaterial) {
        for (const mesh of meshes) {
          if (mesh.count !== 0) continue;
          const full = mesh.userData.thinLensFullCount;
          mesh.count = typeof full === 'number' ? full : fullDraw;
        }
      }
      previousAfter.call(scene, renderer, renderedScene, camera, geometry, mat, group);
    };
    return () => {
      scene.onBeforeRender = previousBefore;
      scene.onAfterRender = previousAfter;
      for (const mesh of meshes) mesh.count = fullDraw;
    };
  }, [grassMeshes, scene, grassDrawCap]);

  return (
    <>
      <primitive
        object={grassMeshes.core}
      />
      <primitive
        object={grassMeshes.fringe}
      />
    </>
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
const _shadowLook = new Vector3();
const _shadowSnapX = new Vector3();
const _shadowSnapY = new Vector3();
const _shadowSnapOrigin = new Vector3();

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

/**
 * Keep the ortho on whole shadow texels so walking does not crawl the
 * contact edges across the meadow.
 */
function snapDirectionalShadow(light: DirectionalLight, mapSize: number) {
  const cam = light.shadow.camera;
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
  cam.updateMatrixWorld();
  _shadowSnapX.setFromMatrixColumn(cam.matrixWorld, 0);
  _shadowSnapY.setFromMatrixColumn(cam.matrixWorld, 1);
  _shadowSnapOrigin.setFromMatrixPosition(cam.matrixWorld);
  const texelX = (cam.right - cam.left) / mapSize;
  const texelY = (cam.top - cam.bottom) / mapSize;
  const dx = _shadowSnapOrigin.dot(_shadowSnapX);
  const dy = _shadowSnapOrigin.dot(_shadowSnapY);
  const ox = Math.round(dx / texelX) * texelX - dx;
  const oy = Math.round(dy / texelY) * texelY - dy;
  light.position.addScaledVector(_shadowSnapX, ox).addScaledVector(_shadowSnapY, oy);
  light.target.position.addScaledVector(_shadowSnapX, ox).addScaledVector(_shadowSnapY, oy);
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
}

/** Key sunlight — direction follows the sky sun wave; frustum tracks the look area. */
function SunLight({
  intensity,
  aimX,
  aimZ,
  aimYaw,
  bench,
  focalLength,
}: {
  intensity: number;
  aimX: number;
  aimZ: number;
  aimYaw: number;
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
   * Live view keeps the ortho on the ground in front of the lens so each
   * texel stays small. Zoom tightens the window with the narrower crop.
   */
  const liveExtent = WORLD_UNITS_PER_METER * (38 + (1 - flT) * 22);
  const liveLookDepth = WORLD_UNITS_PER_METER * (14 + (1 - flT) * 18);
  const mapSize = 4096;
  const shadowRadius = bench ? 2.4 : 3.4;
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
    let focusX = aimX;
    let focusZ = aimZ;
    if (!bench) {
      playgroundLookDirection(aimYaw, 0, _shadowLook);
      focusX += _shadowLook.x * liveLookDepth;
      focusZ += _shadowLook.z * liveLookDepth;
    }
    const sun = sunDirectionUniform.value;
    const dist = 2400;
    light.intensity = intensity;
    light.color.set('#fff1d6');
    light.position.set(
      focusX + sun.x * dist,
      GROUND_Y + sun.y * dist,
      focusZ + sun.z * dist,
    );
    light.target.position.set(focusX, GROUND_Y, focusZ);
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
    snapDirectionalShadow(light, mapSize);
    const span = Math.max(cam.far - cam.near, 1);
    light.shadow.bias = -contactSlop / span;
    light.shadow.normalBias = 0.04;
    light.shadow.radius = shadowRadius;
    const snappedX = light.target.position.x;
    const snappedZ = light.target.position.z;
    const shadowKey = `${snappedX.toFixed(3)}:${snappedZ.toFixed(3)}:${shadowExtent.toFixed(2)}:${intensity.toFixed(3)}`;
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
      shadow-normalBias={0.04}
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
      uniform mat4 uInvProjection;
      uniform mat4 uCameraWorld;
      varying float vElev;
      varying vec4 vClipPos;

      ${CLOUD_SHADOW_GLSL}

      void main() {
        // Per-pixel camera ray from clip space. Interpolated sky-sphere
        // directions facet the wide-angle sun into a plus at mesh junctions.
        vec2 ndc = vClipPos.xy / max(vClipPos.w, 1e-6);
        vec4 nearH = uInvProjection * vec4(ndc, -1.0, 1.0);
        vec4 farH = uInvProjection * vec4(ndc, 1.0, 1.0);
        vec3 dView = normalize(farH.xyz / farH.w - nearH.xyz / nearH.w);
        vec3 d = normalize(mat3(uCameraWorld) * dView);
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
        float sunAng = acos(clamp(mu, 0.0, 1.0));
        // Angular disk with isotropic pixel AA. fwidth(mu) is screen-axis
        // aligned, so a wide 16 mm fade turns the disk into a rounded square.
        float pixelAng = max(length(dFdx(d)), length(dFdy(d)));
        float diskAa = max(pixelAng * 1.35, 0.0007);
        float disk = 1.0 - smoothstep(0.03225 - diskAa, 0.03225 + diskAa, sunAng);
        // Angular aureole + long skirt: scales with zoom and is hidden by trees.
        float aureole = exp(-sunAng * sunAng / (2.0 * 0.072 * 0.072));
        float skirt = exp(-sunAng * 3.8);
        float halo = aureole * 0.36 + skirt * 0.12;
        col += disk * 1.22 * sunWarm;
        col += halo * sunWarm;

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
      uCloudMap: getCloudShadowMapUniform(),
      uCameraPos: { value: new Vector3() },
      uGroundY: { value: GROUND_Y },
      uInvProjection: { value: new Matrix4() },
      uCameraWorld: { value: new Matrix4() },
    },
    vertexShader: /* glsl */ `
      varying float vElev;
      varying vec4 vClipPos;
      void main() {
        vec3 n = normalize(position);
        vElev = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w - 1e-4;
        vClipPos = gl_Position;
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
    camera.updateMatrixWorld();
    const invProjection = shaderMaterial.uniforms.uInvProjection;
    if (invProjection?.value instanceof Matrix4) {
      invProjection.value.copy(camera.projectionMatrixInverse);
    }
    const cameraWorld = shaderMaterial.uniforms.uCameraWorld;
    if (cameraWorld?.value instanceof Matrix4) {
      cameraWorld.value.copy(camera.matrixWorld);
    }
  });

  return (
    <mesh
      geometry={geometry}
      material={shaderMaterial}
      position={[0, GROUND_Y, 0]}
      frustumCulled={false}
      renderOrder={-1000}
      userData={{ skipFocusPick: true, skyDome: true }}
    />
  );
}

function ShadowTreeSync({
  trees,
  forestPoses,
  camera,
}: {
  trees: readonly ThinLensTreeView[];
  forestPoses?: readonly ForestTreePose[];
  camera: ThinLensCameraView;
}) {
  const gl = useThree((state) => state.gl);
  const treeKey = trees.map((tree) => `${tree.id}:${tree.worldX}:${tree.lateralZ}`).join('|');
  const forestKey = forestPoses
    ?.map((pose) => `${pose.key}:${pose.worldX}:${pose.lateralZ}`)
    .join('|') ?? '';
  const cameraKey = `${camera.sensorX}:${camera.lateralZ}:${camera.worldY}`;
  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [cameraKey, forestKey, gl, treeKey]);
  return null;
}

/** Advances the shared cloud clock for sky + shadows. */
function CloudShadowClock() {
  useFrame(() => {
    ensureCloudLayoutSeed();
    cloudShadowTimeUniform.value = performance.now() * 0.001;
    thinLensSunDirection(0, sunDirectionUniform.value);
    sunDayFactorUniform.value = 1;
    tickThinLensWind();
  });
  return null;
}

/** Build the meadow height maps and grass textures before the first canvas frame. */
export function warmThinLensWorldGeometry() {
  getTerrainMeshHeightTextures();
  getMeadowGroundAlbedoTexture();
  getGrassAlbedoTexture();
  getCloudShadowTexture();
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
  forestPoses,
  interactionHighlight,
  onPropPointerOver,
  onPropPointerOut,
  onPropPointerDown,
  onContentReady,
}: ThinLensWorldProps) {
  const rootRef = useRef<Group>(null);
  const isBench = mode === 'bench';
  const lightIntensity = Math.max(0.05, exposureBrightness);
  const sunKey = (isBench ? 2.35 : 2.05) * lightIntensity;
  const aimQuat = usePlaygroundAimQuat(camera.yaw, camera.pitch, camera.roll);
  /** Assets preload before mount, so the scene counts as ready on first frame. */
  useEffect(() => {
    onContentReady?.();
  }, [onContentReady]);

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
        aimYaw={camera.yaw}
        bench={isBench}
        focalLength={focalLength}
      />
      <ShadowTreeSync
        trees={trees}
        forestPoses={forestPoses}
        camera={camera}
      />
      <SkyDome
        bench={isBench}
        exposure={lightIntensity}
      />
      <Ground />
      {!isBench ? (
        <GrassField
          exposure={lightIntensity}
          cameraView={camera}
          focalLength={focalLength}
        />
      ) : null}
      <ForestTrees
        interactiveTrees={trees}
        forestPoses={forestPoses}
        benchInteractive={isBench}
        interactionHighlight={interactionHighlight}
        onPropPointerDown={onPropPointerDown}
        onPropPointerOver={onPropPointerOver}
        onPropPointerOut={onPropPointerOut}
      />
      {trees.map((tree) => (
        <Suspense
          key={tree.id}
          fallback={null}
        >
          <TreeMesh3D
            tree={tree}
            interactive={isBench}
            highlighted={interactionHighlight === tree.id}
            onPointerDown={
              onPropPointerDown
                ? (event) => {
                  event.stopPropagation();
                  onPropPointerDown(tree.id, event);
                }
                : onTreePointerDown
                  ? (event) => {
                    event.stopPropagation();
                    onTreePointerDown(tree.id, event);
                  }
                  : undefined
            }
            onPointerOver={
              onPropPointerOver
                ? (event) => {
                  event.stopPropagation();
                  onPropPointerOver(tree.id);
                }
                : undefined
            }
            onPointerOut={
              onPropPointerOut
                ? (event) => {
                  event.stopPropagation();
                  onPropPointerOut(tree.id);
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
          highlighted={interactionHighlight === 'camera'}
          hideForSensor={!isBench}
          onPointerDown={
            onCameraPointerDown
              ? (event) => {
                event.stopPropagation();
                onCameraPointerDown(event);
              }
              : undefined
          }
          onPointerOver={
            onPropPointerOver
              ? (event) => {
                event.stopPropagation();
                onPropPointerOver('camera');
              }
              : undefined
          }
          onPointerOut={
            onPropPointerOut
              ? (event) => {
                event.stopPropagation();
                onPropPointerOut('camera');
              }
              : undefined
          }
        />
      </group>
    </group>
  );
}
