'use client';

import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { EffectComposer } from '@react-three/postprocessing';
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  OrthographicCamera as ThreeOrthographicCamera,
  PCFShadowMap,
  Plane,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
} from 'three';

import { useMatchMedia } from '@/hooks/useMatchMedia';
import { isPhotoSwipeOpen } from '@/utils/photoswipe';

import type { FieldCameraCollider } from './fieldCameraCollision';
import {
  FIELD_ISO_STOPS,
  FIELD_SHUTTER_LABELS,
  FIELD_SHUTTER_SECONDS,
} from './fieldCameraExposure';
import {
  encodeFieldCameraJpeg,
  requestSupersampledSensorCapture,
  waitAnimationFrames,
  type FieldCameraPhoto,
} from './fieldCameraCapture';
import FieldCameraControlsHint from './FieldCameraControlsHint';
import FieldCameraFilmstrip from './FieldCameraFilmstrip';
import FieldCameraHud from './FieldCameraHud';
import FieldCameraLoadingOverlay from './FieldCameraLoadingOverlay';
import FieldCameraShutterOverlay from './FieldCameraShutterOverlay';
import {
  fieldCameraShutterEffectMs,
  fieldCameraShutterExposureHoldMs,
  fieldCameraShutterFlashState,
} from './fieldCameraShutterFlashState';
import FieldCameraViewfinderOverlay, {
  type FieldCameraAfPick,
} from './FieldCameraViewfinderOverlay';
import { ThinLensAmbientOcclusion } from './ThinLensAmbientOcclusion';
import {
  getFieldCameraLoadProgress,
  preloadFieldCameraAssets,
  subscribeFieldCameraLoadProgress,
} from './thinLensFieldCameraAssets';
import ThinLensWorld from './ThinLensWorld';
import ThinLensSensorCanvas from './ThinLensSensorCanvas';
import { THIN_LENS_BENCH_GL_PROPS } from './ThinLensWebGLSupport';
import { useFieldCameraLocomotion } from './useFieldCameraLocomotion';
import type { ForestTreePose } from './thinLensTreeModels';
import {
  BENCH_ORTHO_ZOOM,
  CAMERA_HOVER_DEFAULT,
  CAMERA_HOVER_MAX,
  CAMERA_HOVER_MIN,
  CAMERA_HOVER_STEP,
  CAMERA_PITCH_MAX,
  CAMERA_PITCH_MIN,
  CAMERA_PITCH_STEP,
  CAMERA_YAW_STEP,
  FOCUS_SLIDER_FAR_METERS,
  GROUND_Y,
  LAWN_MESH_HALF,
  MIN_FOCUS_METERS,
  SENSOR_PANEL_ASPECT,
  TREE_CENTER_Y,
  VIEW_ZOOM_MAX,
  VIEW_ZOOM_MIN,
  clamp,
  playgroundAimFromDirection,
  playgroundLookDirection,
  sceneToMeters,
  type ThinLensCameraView,
  type ThinLensTreeView,
  type TreeId,
} from './thinLensSceneShared';
import { OUTLINE_CHILD_KEY } from './thinLensBenchHighlight';
import type { IsoNoiseGrainLayer } from '@/lib/learn/isoNoise';

/** Iso pan stay-inside — look target stays over the meadow lip. */
const BENCH_PAN_LIMIT = LAWN_MESH_HALF;

/** Classic isometric look direction (elevated, looking toward −x/−z). */
const ISO_DEFAULT_YAW = Math.atan2(1, 1);
const ISO_DEFAULT_TILT = Math.atan2(0.82, Math.hypot(1, 1));
const ISO_TILT_MIN = (8 * Math.PI) / 180;
const ISO_TILT_MAX = (80 * Math.PI) / 180;
const ISO_LOOK_Y_DEFAULT = TREE_CENTER_Y;
const ISO_DISTANCE = 900;
const ISO_YAW_STEP = (4 * Math.PI) / 180;
const ISO_TILT_STEP = (3 * Math.PI) / 180;
const CAMERA_AIM_TRANSITION_MS = 480;
const LEFT_CLICK_AIM_PX = 6;
const ORBIT_YAW_PER_PX = 0.005;
const ORBIT_TILT_PER_PX = 0.004;
const HOLD_REPEAT_MS = 40;
const HOLD_DELAY_MS = 280;

/**
 * Sky sphere clears the grid corners (see ThinLensWorld). Ortho can pan to a
 * grid corner, so the far plane must clear the opposite sky.
 */
const BENCH_CLIP_NEAR = -9000;
const BENCH_CLIP_FAR = 32000;

export type FieldCameraViewMode = 'first' | 'third';

export type ThinLensDualCanvasProps = {
  summaryId: string;
  trees: readonly ThinLensTreeView[];
  camera: ThinLensCameraView;
  focalLength: number;
  fNumber: number;
  focusDistance: number | null;
  exposureBrightness: number;
  isoGrain: IsoNoiseGrainLayer;
  viewMode: FieldCameraViewMode;
  onViewModeChange: (mode: FieldCameraViewMode) => void;
  onTreeMove: (id: TreeId, worldX: number, lateralZ: number) => void;
  forestPoses: readonly ForestTreePose[];
  onForestMove: (key: string, worldX: number, lateralZ: number) => void;
  onCameraMove: (sensorX: number, lateralZ: number) => void;
  /** First-person walk — barrel-front pivot, zoom-independent. */
  onCameraPivotMove: (barrelFrontX: number, lateralZ: number) => void;
  /** Optical-axis height above local terrain. */
  cameraHoverY: number;
  onCameraHoverChange: (hoverY: number) => void;
  onCameraAimChange: (yaw: number, pitch: number, roll?: number) => void;
  apertureIndex: number;
  onApertureIndexChange: (index: number) => void;
  shutterIndex: number;
  onShutterIndexChange: (index: number) => void;
  isoIndex: number;
  onIsoIndexChange: (index: number) => void;
  onFocalLengthChange: (mm: number) => void;
  /** Wheel zoom nudges the animated focal-length target. */
  onFocalLengthNudge: (deltaMm: number) => void;
  focusMeters: number | null;
  /** True once the eased focus rack has caught the target. */
  focusSettled: boolean;
  onFocusMetersChange: (meters: number | null) => void;
  /** Trunk / prop cylinders for first-person walk collision. */
  walkColliders: readonly FieldCameraCollider[];
};

type DragKind = 'pan' | 'cameraPosition' | 'orbit' | 'aimClick' | string;

function isBenchPropDragKind(kind: DragKind): boolean {
  return kind !== 'pan'
    && kind !== 'cameraPosition'
    && kind !== 'orbit'
    && kind !== 'aimClick';
}

type ActiveDrag = {
  kind: DragKind;
  pointerId: number;
  grabHit: Vector3;
  grabPivotX?: number;
  grabCameraZ?: number;
  grabTreeX?: number;
  grabTreeZ?: number;
  grabPanX: number;
  grabPanZ: number;
  lastClientX: number;
  lastClientY: number;
  grabClientX: number;
  grabClientY: number;
  /**
   * Camera snapshot at pointer-down. Unproject with this for the whole drag so
   * pan updates do not feed back into the next hit (which causes jitter).
   */
  frozenCamera: ThreeOrthographicCamera;
};

const groundPlane = new Plane(new Vector3(0, 1, 0), -GROUND_Y);
const _ndc = new Vector2();
const _hit = new Vector3();
const _raycaster = new Raycaster();
const _lookTarget = new Vector3();
const _isoDir = new Vector3();
const _aimLook = new Vector3();
const _aimLens = new Vector3();
const _aimDir = new Vector3();
const _aimFromLook = new Vector3();
const _aimToLook = new Vector3();
const _aimSlerpLook = new Vector3();
const _barrelLookAxis = new Vector3(-1, 0, 0);
const _aimQuatFrom = new Quaternion();
const _aimQuatTo = new Quaternion();
const _aimQuatMix = new Quaternion();

function objectSkipsBenchAimPick(object: {
  userData?: Record<string, unknown>;
  parent: unknown;
} | null): boolean {
  let obj = object;
  while (obj) {
    if (
      obj.userData?.skipFocusPick
      || obj.userData?.skipBenchAimPick
      || obj.userData?.[OUTLINE_CHILD_KEY]
    ) {
      return true;
    }
    obj = obj.parent as typeof obj;
  }
  return false;
}

function fieldCameraLensPosition(
  camera: ThinLensCameraView,
  yaw: number,
  pitch: number,
  out: Vector3,
) {
  playgroundLookDirection(yaw, pitch, _aimLook);
  const along = camera.frontLensX - camera.barrelFrontX;
  return out.set(
    camera.barrelFrontX - _aimLook.x * along,
    camera.worldY - _aimLook.y * along,
    camera.lateralZ - _aimLook.z * along,
  );
}

function isoDirection(yaw: number, tilt: number, out: Vector3) {
  const cosTilt = Math.cos(tilt);
  return out.set(
    Math.cos(yaw) * cosTilt,
    Math.sin(tilt),
    Math.sin(yaw) * cosTilt,
  );
}

function shortestAngleDelta(from: number, to: number) {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

function freezeOrthoCamera(camera: ThreeOrthographicCamera) {
  const frozen = camera.clone();
  frozen.copy(camera);
  frozen.matrixWorld.copy(camera.matrixWorld);
  frozen.projectionMatrix.copy(camera.projectionMatrix);
  frozen.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  frozen.matrixWorldInverse.copy(camera.matrixWorldInverse);
  return frozen;
}

function hitPlaneAtClient(
  clientX: number,
  clientY: number,
  plane: Plane,
  cam: ThreeOrthographicCamera,
  el: HTMLElement,
) {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  _raycaster.setFromCamera(_ndc, cam);
  const ok = _raycaster.ray.intersectPlane(plane, _hit);
  return ok ? _hit.clone() : null;
}

function BenchCameraRig({
  panX,
  panZ,
  viewScale,
  lookY,
  yaw,
  tilt,
}: {
  panX: number;
  panZ: number;
  viewScale: number;
  lookY: number;
  yaw: number;
  tilt: number;
}) {
  useFrame(({ camera, size }) => {
    if (!(camera instanceof ThreeOrthographicCamera)) return;
    _lookTarget.set(panX, lookY, panZ);
    isoDirection(yaw, tilt, _isoDir);
    camera.position.copy(_lookTarget).addScaledVector(_isoDir, ISO_DISTANCE);
    camera.up.set(0, 1, 0);
    camera.lookAt(_lookTarget);
    camera.zoom = BENCH_ORTHO_ZOOM * viewScale;
    const aspect = size.width / Math.max(size.height, 1);
    const halfH = 220;
    camera.left = -halfH * aspect;
    camera.right = halfH * aspect;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.near = BENCH_CLIP_NEAR;
    camera.far = BENCH_CLIP_FAR;
    camera.updateProjectionMatrix();
  });

  return null;
}

function useHoldRepeat(onStep: () => void) {
  const onStepRef = useRef(onStep);
  const delayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    onStepRef.current = onStep;
  }, [onStep]);

  const clearHold = useCallback(() => {
    if (delayRef.current !== null) {
      clearTimeout(delayRef.current);
      delayRef.current = null;
    }
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  useEffect(() => clearHold, [clearHold]);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onStepRef.current();
    clearHold();
    delayRef.current = setTimeout(() => {
      intervalRef.current = setInterval(() => {
        onStepRef.current();
      }, HOLD_REPEAT_MS);
    }, HOLD_DELAY_MS);
  }, [clearHold]);

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    clearHold();
  }, [clearHold]);

  return {
    onPointerDown,
    onPointerUp,
    onPointerCancel: onPointerUp,
    onPointerLeave: clearHold,
  };
}

function ViewControlButton({
  label,
  onStep,
  children,
}: {
  label: string;
  onStep: () => void;
  children: ReactNode;
}) {
  const hold = useHoldRepeat(onStep);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="flex h-9 w-9 items-center justify-center rounded-md bg-black/45 text-sm font-semibold text-white/90 shadow-sm backdrop-blur-sm transition-colors hover:bg-black/60 active:bg-black/70"
      {...hold}
    >
      {children}
    </button>
  );
}

function ControlPad({
  onRaise,
  onLower,
  onTurnLeft,
  onTurnRight,
  onTiltUp,
  onTiltDown,
  onReset,
  raiseLabel,
  lowerLabel,
  tiltUpLabel,
  tiltDownLabel,
  resetLabel,
  showHeight = true,
}: {
  onRaise?: () => void;
  onLower?: () => void;
  onTurnLeft: () => void;
  onTurnRight: () => void;
  onTiltUp: () => void;
  onTiltDown: () => void;
  onReset: () => void;
  raiseLabel?: string;
  lowerLabel?: string;
  tiltUpLabel: string;
  tiltDownLabel: string;
  resetLabel: string;
  showHeight?: boolean;
}) {
  return (
    <div
      className="flex flex-col gap-1.5"
    >
      {showHeight && onRaise && onLower && raiseLabel && lowerLabel && (
        <div
          className="flex gap-1.5"
        >
          <ViewControlButton
            label={raiseLabel}
            onStep={onRaise}
          >
            ↑
          </ViewControlButton>
          <ViewControlButton
            label={lowerLabel}
            onStep={onLower}
          >
            ↓
          </ViewControlButton>
        </div>
      )}
      <div
        className="flex gap-1.5"
      >
        <ViewControlButton
          label="Turn left"
          onStep={onTurnLeft}
        >
          ↺
        </ViewControlButton>
        <ViewControlButton
          label="Turn right"
          onStep={onTurnRight}
        >
          ↻
        </ViewControlButton>
      </div>
      <div
        className="flex gap-1.5"
      >
        <ViewControlButton
          label={tiltUpLabel}
          onStep={onTiltUp}
        >
          ↗
        </ViewControlButton>
        <ViewControlButton
          label={tiltDownLabel}
          onStep={onTiltDown}
        >
          ↘
        </ViewControlButton>
      </div>
      <button
        type="button"
        aria-label={resetLabel}
        title={resetLabel}
        className="flex h-9 w-[4.75rem] items-center justify-center rounded-md bg-black/45 text-[11px] font-semibold tracking-wide text-white/90 shadow-sm backdrop-blur-sm transition-colors hover:bg-black/60 active:bg-black/70"
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onReset();
        }}
      >
        Reset
      </button>
    </div>
  );
}

/** Playground camera — height / yaw / pitch / roll (drives the live view). */
function PlaygroundCameraControls({
  onRaise,
  onLower,
  onTurnLeft,
  onTurnRight,
  onTiltUp,
  onTiltDown,
  onReset,
  className = 'bottom-2 left-2',
}: {
  onRaise: () => void;
  onLower: () => void;
  onTurnLeft: () => void;
  onTurnRight: () => void;
  onTiltUp: () => void;
  onTiltDown: () => void;
  onReset: () => void;
  className?: string;
}) {
  return (
    <div
      className={`pointer-events-auto absolute z-20 flex flex-col gap-1 ${className}`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <p
        className="px-0.5 text-[10px] font-semibold tracking-wide text-white/70"
      >
        Camera
      </p>
      <ControlPad
        onRaise={onRaise}
        onLower={onLower}
        onTurnLeft={onTurnLeft}
        onTurnRight={onTurnRight}
        onTiltUp={onTiltUp}
        onTiltDown={onTiltDown}
        onReset={onReset}
        raiseLabel="Raise camera"
        lowerLabel="Lower camera"
        tiltUpLabel="Tilt camera up"
        tiltDownLabel="Tilt camera down"
        resetLabel="Reset camera aim"
      />
    </div>
  );
}

/** Optional isometric bench-view orbit — collapsed by default. */
function BenchViewPanel({
  open,
  onToggle,
  onTurnLeft,
  onTurnRight,
  onSteeper,
  onShallower,
  onReset,
  className = 'bottom-2 right-2',
}: {
  open: boolean;
  onToggle: () => void;
  onTurnLeft: () => void;
  onTurnRight: () => void;
  onSteeper: () => void;
  onShallower: () => void;
  onReset: () => void;
  className?: string;
}) {
  return (
    <div
      className={`pointer-events-auto absolute z-20 flex flex-col items-end gap-1.5 ${className}`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {open && (
        <div
          className="rounded-lg bg-black/40 p-2 shadow-sm backdrop-blur-sm"
        >
          <p
            className="mb-1.5 px-0.5 text-[10px] font-semibold tracking-wide text-white/70"
          >
            Bench view
          </p>
          <ControlPad
            showHeight={false}
            onTurnLeft={onTurnLeft}
            onTurnRight={onTurnRight}
            onTiltUp={onSteeper}
            onTiltDown={onShallower}
            onReset={onReset}
            tiltUpLabel="Tilt steeper"
            tiltDownLabel="Tilt shallower"
            resetLabel="Reset view angle"
          />
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? 'Hide bench view controls' : 'Show bench view controls'}
        title={open ? 'Hide bench view' : 'Bench view'}
        className="flex h-9 items-center justify-center rounded-md bg-black/45 px-3 text-[11px] font-semibold tracking-wide text-white/90 shadow-sm backdrop-blur-sm transition-colors hover:bg-black/60 active:bg-black/70"
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onToggle();
        }}
      >
        {open ? 'Close view' : 'Bench view'}
      </button>
    </div>
  );
}

function BenchScene({
  trees,
  forestPoses,
  cameraView,
  focalLength,
  fNumber,
  focusDistance,
  panX,
  panZ,
  viewScale,
  lookY,
  yaw,
  tilt,
  onTreeMove,
  onForestMove,
  onCameraPivotMove,
  onCameraAimChange,
  onFocusMetersChange,
  setPan,
  setViewScale,
  onOrbit,
  eventRoot,
  interactive,
  onReady,
  onLoadProgress,
  onCursorChange,
}: {
  trees: readonly ThinLensTreeView[];
  forestPoses: readonly ForestTreePose[];
  cameraView: ThinLensCameraView;
  focalLength: number;
  fNumber: number;
  focusDistance: number | null;
  panX: number;
  panZ: number;
  viewScale: number;
  lookY: number;
  yaw: number;
  tilt: number;
  onTreeMove: (id: TreeId, worldX: number, lateralZ: number) => void;
  onForestMove: (key: string, worldX: number, lateralZ: number) => void;
  onCameraPivotMove: (barrelFrontX: number, lateralZ: number) => void;
  onCameraAimChange: (yaw: number, pitch: number, roll?: number) => void;
  onFocusMetersChange: (meters: number | null) => void;
  setPan: (x: number, z: number) => void;
  setViewScale: (scale: number) => void;
  onOrbit: (yaw: number, tilt: number) => void;
  eventRoot: RefObject<HTMLElement | null>;
  interactive: boolean;
  onReady?: () => void;
  onLoadProgress?: (progress: number, label: string) => void;
  onCursorChange?: (cursor: '' | 'grab' | 'grabbing') => void;
}) {
  const { camera, gl, scene } = useThree();
  const [worldReady, setWorldReady] = useState(false);
  const onWorldReady = useCallback(() => {
    onLoadProgress?.(0.7, 'Building scene');
    setWorldReady(true);
  }, [onLoadProgress]);
  const onReadyRef = useRef(onReady);
  const onProgressRef = useRef(onLoadProgress);
  useEffect(() => {
    onReadyRef.current = onReady;
    onProgressRef.current = onLoadProgress;
  }, [onLoadProgress, onReady]);

  useEffect(() => {
    if (!worldReady) return;
    let cancelled = false;
    const run = async () => {
      onProgressRef.current?.(0.82, 'Compiling shaders');
      try {
        await gl.compileAsync(scene, camera);
      } catch {
        // First draw still compiles anything compileAsync skipped.
      }
      await waitAnimationFrames(2);
      if (cancelled) return;
      onProgressRef.current?.(1, 'Ready');
      onReadyRef.current?.();
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [camera, gl, scene, worldReady]);
  const dragRef = useRef<ActiveDrag | null>(null);
  const [hoveredProp, setHoveredProp] = useState<string | null>(null);
  const [draggingProp, setDraggingProp] = useState<string | null>(null);
  const [benchDragging, setBenchDragging] = useState(false);
  const interactionHighlight = draggingProp ?? hoveredProp;
  const panRef = useRef({ x: panX, z: panZ });
  const scaleRef = useRef(viewScale);
  const yawRef = useRef(yaw);
  const tiltRef = useRef(tilt);
  const onOrbitRef = useRef(onOrbit);
  const cameraAimRef = useRef({
    yaw: cameraView.yaw,
    pitch: cameraView.pitch,
    roll: cameraView.roll,
  });
  const onCameraAimChangeRef = useRef(onCameraAimChange);
  const cameraViewRef = useRef(cameraView);
  const onFocusMetersChangeRef = useRef(onFocusMetersChange);
  const onCameraPivotMoveRef = useRef(onCameraPivotMove);
  const setPanRef = useRef(setPan);

  useEffect(() => {
    panRef.current = { x: panX, z: panZ };
  }, [panX, panZ]);

  useEffect(() => {
    scaleRef.current = viewScale;
  }, [viewScale]);

  useEffect(() => {
    yawRef.current = yaw;
    tiltRef.current = tilt;
  }, [tilt, yaw]);

  useEffect(() => {
    onOrbitRef.current = onOrbit;
  }, [onOrbit]);

  useEffect(() => {
    cameraAimRef.current = {
      yaw: cameraView.yaw,
      pitch: cameraView.pitch,
      roll: cameraView.roll,
    };
  }, [cameraView.pitch, cameraView.roll, cameraView.yaw]);

  useEffect(() => {
    onCameraAimChangeRef.current = onCameraAimChange;
  }, [onCameraAimChange]);

  useEffect(() => {
    cameraViewRef.current = cameraView;
  }, [cameraView]);

  useEffect(() => {
    onFocusMetersChangeRef.current = onFocusMetersChange;
  }, [onFocusMetersChange]);

  useEffect(() => {
    onCameraPivotMoveRef.current = onCameraPivotMove;
  }, [onCameraPivotMove]);

  useEffect(() => {
    setPanRef.current = setPan;
  }, [setPan]);

  const beginDrag = useCallback((
    kind: DragKind,
    event: { clientX: number; clientY: number; pointerId: number },
    plane: Plane,
    extra: Partial<ActiveDrag> = {},
  ) => {
    const el = eventRoot.current;
    if (!el || !(camera instanceof ThreeOrthographicCamera)) return;
    camera.updateMatrixWorld();
    const frozenCamera = freezeOrthoCamera(camera);
    const hit = hitPlaneAtClient(event.clientX, event.clientY, plane, frozenCamera, el);
    if (!hit && kind !== 'pan' && kind !== 'aimClick') return;
    el.setPointerCapture(event.pointerId);
    dragRef.current = {
      kind,
      pointerId: event.pointerId,
      grabHit: hit ?? new Vector3(panRef.current.x, GROUND_Y, panRef.current.z),
      grabPanX: panRef.current.x,
      grabPanZ: panRef.current.z,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      grabClientX: event.clientX,
      grabClientY: event.clientY,
      frozenCamera,
      ...extra,
    };
    setBenchDragging(true);
    if (isBenchPropDragKind(kind)) {
      setDraggingProp(kind);
    } else {
      setDraggingProp(null);
    }
  }, [camera, eventRoot]);

  const onPropPointerDown = useCallback((id: string, event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (id === 'camera') return;
    const tree = trees.find((t) => t.id === id);
    if (tree) {
      beginDrag(id, event, groundPlane, {
        grabTreeX: tree.worldX,
        grabTreeZ: tree.lateralZ,
      });
      return;
    }
    const forest = forestPoses.find((p) => p.key === id);
    if (!forest) return;
    beginDrag(id, event, groundPlane, {
      grabTreeX: forest.worldX,
      grabTreeZ: forest.lateralZ,
    });
  }, [beginDrag, forestPoses, trees]);

  const onPropPointerOver = useCallback((id: string) => {
    setHoveredProp(id);
  }, []);

  const onPropPointerOut = useCallback((id: string) => {
    setHoveredProp((current) => (current === id ? null : current));
  }, []);

  const onCameraPointerDown = useCallback((event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    beginDrag('aimClick', event, groundPlane);
  }, [beginDrag]);

  const onBackgroundPointerDown = useCallback((event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return;
    beginDrag('pan', event, groundPlane);
  }, [beginDrag]);

  useEffect(() => {
    const el = eventRoot.current;
    if (!el || !interactive) return;

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 1 && event.button !== 2) return;
      event.preventDefault();
      event.stopPropagation();
      if (!(camera instanceof ThreeOrthographicCamera)) return;
      camera.updateMatrixWorld();
      const frozenCamera = freezeOrthoCamera(camera);
      el.setPointerCapture(event.pointerId);
      if (event.button === 1) {
        const view = cameraViewRef.current;
        const hit = hitPlaneAtClient(
          event.clientX,
          event.clientY,
          groundPlane,
          frozenCamera,
          el,
        );
        if (!hit) return;
        setBenchDragging(true);
        dragRef.current = {
          kind: 'cameraPosition',
          pointerId: event.pointerId,
          grabHit: hit,
          grabPivotX: view.barrelFrontX,
          grabCameraZ: view.lateralZ,
          grabPanX: panRef.current.x,
          grabPanZ: panRef.current.z,
          lastClientX: event.clientX,
          lastClientY: event.clientY,
          grabClientX: event.clientX,
          grabClientY: event.clientY,
          frozenCamera,
        };
        return;
      }
      setBenchDragging(true);
      dragRef.current = {
        kind: 'orbit',
        pointerId: event.pointerId,
        grabHit: new Vector3(panRef.current.x, GROUND_Y, panRef.current.z),
        grabPanX: panRef.current.x,
        grabPanZ: panRef.current.z,
        lastClientX: event.clientX,
        lastClientY: event.clientY,
        grabClientX: event.clientX,
        grabClientY: event.clientY,
        frozenCamera,
      };
    };

    const aimAndFocusAtClient = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (!(camera instanceof ThreeOrthographicCamera)) return;
      camera.updateMatrixWorld();
      _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_ndc, camera);
      const hits = _raycaster.intersectObjects(scene.children, true);
      const subject = hits.find((entry) => !objectSkipsBenchAimPick(entry.object));
      const sky = subject
        ? null
        : hits.find((entry) => {
          let obj: { userData?: Record<string, unknown>; parent: unknown } | null = entry.object;
          while (obj) {
            if (obj.userData?.skyDome) return true;
            obj = obj.parent as typeof obj;
          }
          return false;
        });
      const hit = subject ?? sky;
      if (!hit) return;

      const view = cameraViewRef.current;
      const aim = cameraAimRef.current;
      fieldCameraLensPosition(view, aim.yaw, aim.pitch, _aimLens);
      _aimDir.copy(hit.point).sub(_aimLens);
      if (_aimDir.lengthSq() < 1e-8) return;
      const next = playgroundAimFromDirection(_aimDir);
      const nextPitch = clamp(next.pitch, CAMERA_PITCH_MIN, CAMERA_PITCH_MAX);
      const nextYaw = aim.yaw + shortestAngleDelta(aim.yaw, next.yaw);
      fieldCameraLensPosition(view, nextYaw, nextPitch, _aimLens);
      const meters = sceneToMeters(_aimLens.distanceTo(hit.point));
      onCameraAimChangeRef.current(nextYaw, nextPitch, 0);
      if (!subject || !Number.isFinite(meters) || meters >= FOCUS_SLIDER_FAR_METERS) {
        onFocusMetersChangeRef.current(null);
        return;
      }
      onFocusMetersChangeRef.current(Math.max(MIN_FOCUS_METERS, meters));
    };

    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;

      if (drag.kind === 'orbit') {
        const dx = event.clientX - drag.lastClientX;
        const dy = event.clientY - drag.lastClientY;
        drag.lastClientX = event.clientX;
        drag.lastClientY = event.clientY;
        const nextYaw = yawRef.current + dx * ORBIT_YAW_PER_PX;
        const nextTilt = clamp(
          tiltRef.current + dy * ORBIT_TILT_PER_PX,
          ISO_TILT_MIN,
          ISO_TILT_MAX,
        );
        yawRef.current = nextYaw;
        tiltRef.current = nextTilt;
        onOrbitRef.current(nextYaw, nextTilt);
        return;
      }

      if (drag.kind === 'aimClick') return;

      if (drag.kind === 'pan') {
        const hit = hitPlaneAtClient(
          event.clientX,
          event.clientY,
          groundPlane,
          drag.frozenCamera,
          el,
        );
        if (!hit) return;
        setPan(
          drag.grabPanX - (hit.x - drag.grabHit.x),
          drag.grabPanZ - (hit.z - drag.grabHit.z),
        );
        return;
      }

      if (drag.kind === 'cameraPosition') {
        const hit = hitPlaneAtClient(
          event.clientX,
          event.clientY,
          groundPlane,
          drag.frozenCamera,
          el,
        );
        if (!hit) return;
        const dx = hit.x - drag.grabHit.x;
        const dz = hit.z - drag.grabHit.z;
        onCameraPivotMoveRef.current(
          (drag.grabPivotX ?? 0) + dx,
          (drag.grabCameraZ ?? 0) + dz,
        );
        setPanRef.current(
          drag.grabPanX + dx,
          drag.grabPanZ + dz,
        );
        return;
      }

      const hit = hitPlaneAtClient(
        event.clientX,
        event.clientY,
        groundPlane,
        drag.frozenCamera,
        el,
      );
      if (!hit || !isBenchPropDragKind(drag.kind)) return;
      const worldX = (drag.grabTreeX ?? 0) + (hit.x - drag.grabHit.x);
      const lateralZ = (drag.grabTreeZ ?? 0) + (hit.z - drag.grabHit.z);
      if (drag.kind === 'far' || drag.kind === 'mid' || drag.kind === 'near') {
        onTreeMove(drag.kind, worldX, lateralZ);
      } else {
        onForestMove(drag.kind, worldX, lateralZ);
      }
    };

    const endDrag = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      setDraggingProp(null);
      setBenchDragging(false);
      if (el.hasPointerCapture(event.pointerId)) {
        el.releasePointerCapture(event.pointerId);
      }
      if (event.type !== 'pointerup' || event.button !== 0) return;
      const moved = Math.hypot(
        event.clientX - drag.grabClientX,
        event.clientY - drag.grabClientY,
      );
      if (moved > LEFT_CLICK_AIM_PX) return;
      if (
        drag.kind === 'pan'
        || drag.kind === 'aimClick'
        || isBenchPropDragKind(drag.kind)
      ) {
        aimAndFocusAtClient(event.clientX, event.clientY);
      }
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY > 0 ? 0.9 : 1.1;
      setViewScale(clamp(scaleRef.current * factor, VIEW_ZOOM_MIN, VIEW_ZOOM_MAX));
    };

    const onContextMenu = (event: Event) => {
      event.preventDefault();
    };

    const onAuxClick = (event: MouseEvent) => {
      if (event.button === 1) event.preventDefault();
    };

    // Capture before the browser’s middle-click autoscroll (esp. on Windows).
    const onMiddleMouseDown = (event: MouseEvent) => {
      if (event.button !== 1) return;
      event.preventDefault();
    };

    el.addEventListener('pointerdown', onPointerDown, true);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('contextmenu', onContextMenu);
    el.addEventListener('auxclick', onAuxClick);
    el.addEventListener('mousedown', onMiddleMouseDown);
    return () => {
      el.removeEventListener('pointerdown', onPointerDown, true);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', endDrag);
      el.removeEventListener('pointercancel', endDrag);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('contextmenu', onContextMenu);
      el.removeEventListener('auxclick', onAuxClick);
      el.removeEventListener('mousedown', onMiddleMouseDown);
    };
  }, [
    camera,
    cameraView.worldY,
    eventRoot,
    interactive,
    onForestMove,
    onTreeMove,
    scene,
    setViewScale,
  ]);

  useEffect(() => {
    if (!interactive) {
      onCursorChange?.('');
      return;
    }
    onCursorChange?.(
      benchDragging ? 'grabbing' : hoveredProp ? 'grab' : '',
    );
  }, [benchDragging, hoveredProp, interactive, onCursorChange]);

  return (
    <>
      <BenchCameraRig
        panX={panX}
        panZ={panZ}
        viewScale={viewScale}
        lookY={lookY}
        yaw={yaw}
        tilt={tilt}
      />
      <color
        attach="background"
        args={['#5a7388']}
      />
      <mesh
        position={[panX, GROUND_Y - 1, panZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerDown={onBackgroundPointerDown}
      >
        <planeGeometry
          args={[9000, 9000]}
        />
        <meshBasicMaterial
          transparent
          opacity={0}
          depthWrite={false}
        />
      </mesh>
      <Suspense
        fallback={null}
      >
        <ThinLensWorld
          mode="bench"
          trees={trees}
          forestPoses={forestPoses}
          camera={cameraView}
          focalLength={focalLength}
          fNumber={fNumber}
          focusDistance={focusDistance}
          interactionHighlight={interactive ? interactionHighlight : null}
          onPropPointerDown={interactive ? onPropPointerDown : undefined}
          onPropPointerOver={interactive ? onPropPointerOver : undefined}
          onPropPointerOut={interactive ? onPropPointerOut : undefined}
          onCameraPointerDown={onCameraPointerDown}
          onContentReady={onWorldReady}
        />
      </Suspense>
      <EffectComposer
        multisampling={2}
        enableNormalPass
      >
        <ThinLensAmbientOcclusion />
      </EffectComposer>
    </>
  );
}

function ViewModeToggle({
  viewMode,
  onViewModeChange,
}: {
  viewMode: FieldCameraViewMode;
  onViewModeChange: (mode: FieldCameraViewMode) => void;
}) {
  const next = viewMode === 'first' ? 'third' : 'first';
  const label = viewMode === 'first' ? 'Third person' : 'First person';
  return (
    <button
      type="button"
      className="pointer-events-auto z-30 flex h-7 shrink-0 items-center justify-center rounded-sm border border-white/25 bg-white/5 px-2 font-mono text-[10px] tracking-wide text-white/85 transition-colors hover:bg-white/10 hover:text-white"
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onViewModeChange(next);
      }}
    >
      {label}
    </button>
  );
}

function FieldCameraTouchShutter({
  onShutter,
}: {
  onShutter: () => void;
}) {
  return (
    <button
      type="button"
      aria-label="Take photo"
      className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex size-12 -translate-x-1/2 items-center justify-center rounded-full border-2 border-white/85 bg-white/15 shadow-md"
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onShutter();
      }}
    >
      <span
        className="size-8 rounded-full bg-white"
      />
    </button>
  );
}

function VirtualStick({
  visual,
  radius,
}: {
  visual: { originX: number; originY: number; knobX: number; knobY: number };
  radius: number;
}) {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-20"
      aria-hidden
    >
      <div
        className="absolute rounded-full border border-white/35 bg-black/25"
        style={{
          width: radius * 2,
          height: radius * 2,
          left: visual.originX - radius,
          top: visual.originY - radius,
        }}
      />
      <div
        className="absolute rounded-full bg-white/55 shadow"
        style={{
          width: radius * 0.72,
          height: radius * 0.72,
          left: visual.knobX - radius * 0.36,
          top: visual.knobY - radius * 0.36,
        }}
      />
    </div>
  );
}

export default function ThinLensDualCanvas({
  summaryId,
  trees,
  camera,
  focalLength,
  fNumber,
  focusDistance,
  exposureBrightness,
  isoGrain,
  viewMode,
  onViewModeChange,
  onTreeMove,
  forestPoses,
  onForestMove,
  onCameraMove,
  onCameraPivotMove,
  cameraHoverY,
  onCameraHoverChange,
  onCameraAimChange,
  apertureIndex,
  onApertureIndexChange,
  shutterIndex,
  onShutterIndexChange,
  isoIndex,
  onIsoIndexChange,
  onFocalLengthChange,
  onFocalLengthNudge,
  focusMeters,
  focusSettled,
  onFocusMetersChange,
  walkColliders,
}: ThinLensDualCanvasProps) {
  const benchRef = useRef<HTMLDivElement>(null);
  const firstPersonRef = useRef<HTMLDivElement>(null);
  const [shutterSignal, setShutterSignal] = useState(0);
  const [photos, setPhotos] = useState<FieldCameraPhoto[]>([]);
  const photosRef = useRef(photos);
  const captureIndexRef = useRef(0);
  const shutterBusyRef = useRef(false);
  const coarsePointer = useMatchMedia('(pointer: coarse)');
  const desktopLayout = useMatchMedia('(min-width: 768px)');
  const [assetsReady, setAssetsReady] = useState(false);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [assetProgress, setAssetProgress] = useState(getFieldCameraLoadProgress);
  const [sceneProgress, setSceneProgress] = useState({
    progress: 0,
    label: 'Building scene',
  });
  const [sensorReady, setSensorReady] = useState(false);
  const [benchReady, setBenchReady] = useState(false);
  const [benchProgress, setBenchProgress] = useState({
    progress: 0,
    label: 'Building bench view',
  });
  const [overlayMounted, setOverlayMounted] = useState(true);
  const [benchCursor, setBenchCursor] = useState<'' | 'grab' | 'grabbing'>('');
  const onBenchCursorChange = useCallback((cursor: '' | 'grab' | 'grabbing') => {
    setBenchCursor(cursor);
  }, []);
  const [controlsHintDismissed, setControlsHintDismissed] = useState(false);
  const [afPick, setAfPick] = useState<FieldCameraAfPick | null>(null);
  const centerAutoFocusRef = useRef<(() => void) | null>(null);
  const registerCenterAutoFocus = useCallback((pickCenter: () => void) => {
    centerAutoFocusRef.current = pickCenter;
  }, []);
  const onCenterAutoFocus = useCallback(() => {
    centerAutoFocusRef.current?.();
  }, []);

  const onAutoFocusPick = useCallback((pick: { x: number; y: number; locked: boolean }) => {
    setAfPick((current) => ({
      ...pick,
      id: (current?.id ?? 0) + 1,
    }));
  }, []);

  useEffect(() => subscribeFieldCameraLoadProgress(setAssetProgress), []);

  useEffect(() => {
    let cancelled = false;
    preloadFieldCameraAssets()
      .then(() => {
        if (!cancelled) setAssetsReady(true);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setAssetError(error instanceof Error ? error.message : 'Failed to load meadow');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onSceneLoadProgress = useCallback((progress: number, label: string) => {
    setSceneProgress((current) => (
      progress >= current.progress ? { progress, label } : current
    ));
  }, []);

  const onSensorReady = useCallback(() => {
    setSensorReady(true);
    setSceneProgress({ progress: 1, label: 'Ready' });
  }, []);

  const onBenchLoadProgress = useCallback((progress: number, label: string) => {
    setBenchProgress((current) => (
      progress >= current.progress ? { progress, label } : current
    ));
  }, []);

  const onBenchReady = useCallback(() => {
    setBenchReady(true);
    setBenchProgress({ progress: 1, label: 'Ready' });
  }, []);

  const thirdPerson = viewMode === 'third';

  useLayoutEffect(() => {
    window.dispatchEvent(new Event('resize'));
  }, [viewMode]);

  /** Warm the ortho bench in the background so the first third-person switch is faster. */
  const benchMounted = assetsReady;
  const overlayDismissible = Boolean(
    assetsReady
    && !assetError
    && sensorReady
    && (!thirdPerson || benchReady),
  );
  const overlayFading = overlayMounted && overlayDismissible;

  useEffect(() => {
    if (thirdPerson && !benchReady) {
      setOverlayMounted(true);
    }
  }, [benchReady, thirdPerson]);

  useEffect(() => {
    if (!overlayFading) return;
    const hide = window.setTimeout(() => setOverlayMounted(false), 450);
    return () => window.clearTimeout(hide);
  }, [overlayFading]);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => () => {
    for (const photo of photosRef.current) {
      URL.revokeObjectURL(photo.url);
    }
  }, []);

  const onShutter = useCallback(() => {
    if (shutterBusyRef.current || overlayMounted || isPhotoSwipeOpen()) return;
    shutterBusyRef.current = true;

    const shutterSec = FIELD_SHUTTER_SECONDS[shutterIndex]
      ?? FIELD_SHUTTER_SECONDS[0];
    const exposureHoldMs = fieldCameraShutterExposureHoldMs(shutterSec);
    const shutterEffectMs = fieldCameraShutterEffectMs(exposureHoldMs);

    void (async () => {
      try {
        const copied = await requestSupersampledSensorCapture();

        fieldCameraShutterFlashState.exposureHoldMs = exposureHoldMs;
        fieldCameraShutterFlashState.startedAt = performance.now();
        setShutterSignal((n) => n + 1);

        const encodePromise = copied
          ? encodeFieldCameraJpeg(copied)
          : Promise.resolve(null);
        const [capture] = await Promise.all([
          encodePromise,
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, shutterEffectMs);
          }),
        ]);
        if (capture) {
          captureIndexRef.current += 1;
          const photo: FieldCameraPhoto = {
            ...capture,
            id: `field-camera-${captureIndexRef.current}`,
            captureIndex: captureIndexRef.current,
          };
          setPhotos((current) => [photo, ...current]);
        }
      } finally {
        shutterBusyRef.current = false;
      }
    })();
  }, [overlayMounted, shutterIndex]);

  const initialPan = useMemo(
    () => ({
      x: camera.sensorX,
      z: camera.lateralZ,
    }),
    // Seed pan once from initial layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [panX, setPanX] = useState(initialPan.x);
  const [panZ, setPanZ] = useState(initialPan.z);
  const [viewScale, setViewScale] = useState(1);
  const [viewYaw, setViewYaw] = useState(ISO_DEFAULT_YAW);
  const [viewTilt, setViewTilt] = useState(ISO_DEFAULT_TILT);
  const [benchViewOpen, setBenchViewOpen] = useState(false);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const hoverRef = useRef(cameraHoverY);
  hoverRef.current = cameraHoverY;
  const aimAnimFrameRef = useRef(0);

  const cancelCameraAimAnimation = useCallback(() => {
    if (!aimAnimFrameRef.current) return;
    cancelAnimationFrame(aimAnimFrameRef.current);
    aimAnimFrameRef.current = 0;
  }, []);

  const animateCameraAim = useCallback((yaw: number, pitch: number, roll = 0) => {
    cancelCameraAimAnimation();
    const from = {
      yaw: cameraRef.current.yaw,
      pitch: cameraRef.current.pitch,
      roll: cameraRef.current.roll,
    };
    playgroundLookDirection(from.yaw, from.pitch, _aimFromLook);
    playgroundLookDirection(yaw, pitch, _aimToLook);
    _aimQuatFrom.setFromUnitVectors(_barrelLookAxis, _aimFromLook);
    _aimQuatTo.setFromUnitVectors(_barrelLookAxis, _aimToLook);
    const rollDelta = shortestAngleDelta(from.roll, roll);
    let unwrappedYaw = from.yaw;
    const start = performance.now();
    const tick = (now: number) => {
      const t = easeOutCubic(Math.min(1, (now - start) / CAMERA_AIM_TRANSITION_MS));
      _aimQuatMix.copy(_aimQuatFrom).slerp(_aimQuatTo, t);
      _aimSlerpLook.copy(_barrelLookAxis).applyQuaternion(_aimQuatMix).normalize();
      const extracted = playgroundAimFromDirection(_aimSlerpLook);
      unwrappedYaw += shortestAngleDelta(unwrappedYaw, extracted.yaw);
      const nextPitch = clamp(extracted.pitch, CAMERA_PITCH_MIN, CAMERA_PITCH_MAX);
      const nextRoll = from.roll + rollDelta * t;
      cameraRef.current = {
        ...cameraRef.current,
        yaw: unwrappedYaw,
        pitch: nextPitch,
        roll: nextRoll,
      };
      onCameraAimChange(unwrappedYaw, nextPitch, nextRoll);
      if (t < 1) {
        aimAnimFrameRef.current = requestAnimationFrame(tick);
        return;
      }
      aimAnimFrameRef.current = 0;
    };
    aimAnimFrameRef.current = requestAnimationFrame(tick);
  }, [cancelCameraAimAnimation, onCameraAimChange]);

  useEffect(() => () => cancelCameraAimAnimation(), [cancelCameraAimAnimation]);

  useEffect(() => {
    if (viewMode !== 'third') cancelCameraAimAnimation();
  }, [cancelCameraAimAnimation, viewMode]);

  const setPan = useCallback((x: number, z: number) => {
    setPanX(clamp(x, -BENCH_PAN_LIMIT, BENCH_PAN_LIMIT));
    setPanZ(clamp(z, -BENCH_PAN_LIMIT, BENCH_PAN_LIMIT));
  }, []);

  // Frame the bench on the camera body when entering third person.
  useEffect(() => {
    if (viewMode !== 'third') return;
    setPanX(clamp(camera.sensorX, -BENCH_PAN_LIMIT, BENCH_PAN_LIMIT));
    setPanZ(clamp(camera.lateralZ, -BENCH_PAN_LIMIT, BENCH_PAN_LIMIT));
    // Only when switching into third person / when mode flips.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [viewMode]);

  const turnViewLeft = useCallback(() => {
    setViewYaw((value) => value + ISO_YAW_STEP);
  }, []);
  const turnViewRight = useCallback(() => {
    setViewYaw((value) => value - ISO_YAW_STEP);
  }, []);
  const tiltViewSteeper = useCallback(() => {
    setViewTilt((value) => clamp(value + ISO_TILT_STEP, ISO_TILT_MIN, ISO_TILT_MAX));
  }, []);
  const tiltViewShallower = useCallback(() => {
    setViewTilt((value) => clamp(value - ISO_TILT_STEP, ISO_TILT_MIN, ISO_TILT_MAX));
  }, []);
  const resetViewPose = useCallback(() => {
    setViewYaw(ISO_DEFAULT_YAW);
    setViewTilt(ISO_DEFAULT_TILT);
  }, []);
  const onBenchOrbit = useCallback((yaw: number, tilt: number) => {
    setViewYaw(yaw);
    setViewTilt(tilt);
  }, []);

  const raiseCamera = useCallback(() => {
    const next = clamp(
      hoverRef.current + CAMERA_HOVER_STEP,
      CAMERA_HOVER_MIN,
      CAMERA_HOVER_MAX,
    );
    hoverRef.current = next;
    onCameraHoverChange(next);
  }, [onCameraHoverChange]);
  const lowerCamera = useCallback(() => {
    const next = clamp(
      hoverRef.current - CAMERA_HOVER_STEP,
      CAMERA_HOVER_MIN,
      CAMERA_HOVER_MAX,
    );
    hoverRef.current = next;
    onCameraHoverChange(next);
  }, [onCameraHoverChange]);
  const turnCameraLeft = useCallback(() => {
    cancelCameraAimAnimation();
    const nextYaw = cameraRef.current.yaw - CAMERA_YAW_STEP;
    cameraRef.current = { ...cameraRef.current, yaw: nextYaw };
    onCameraAimChange(nextYaw, cameraRef.current.pitch, cameraRef.current.roll);
  }, [cancelCameraAimAnimation, onCameraAimChange]);
  const turnCameraRight = useCallback(() => {
    cancelCameraAimAnimation();
    const nextYaw = cameraRef.current.yaw + CAMERA_YAW_STEP;
    cameraRef.current = { ...cameraRef.current, yaw: nextYaw };
    onCameraAimChange(nextYaw, cameraRef.current.pitch, cameraRef.current.roll);
  }, [cancelCameraAimAnimation, onCameraAimChange]);
  const tiltCameraUp = useCallback(() => {
    cancelCameraAimAnimation();
    const nextPitch = clamp(
      cameraRef.current.pitch + CAMERA_PITCH_STEP,
      CAMERA_PITCH_MIN,
      CAMERA_PITCH_MAX,
    );
    cameraRef.current = { ...cameraRef.current, pitch: nextPitch };
    onCameraAimChange(cameraRef.current.yaw, nextPitch, cameraRef.current.roll);
  }, [cancelCameraAimAnimation, onCameraAimChange]);
  const tiltCameraDown = useCallback(() => {
    cancelCameraAimAnimation();
    const nextPitch = clamp(
      cameraRef.current.pitch - CAMERA_PITCH_STEP,
      CAMERA_PITCH_MIN,
      CAMERA_PITCH_MAX,
    );
    cameraRef.current = { ...cameraRef.current, pitch: nextPitch };
    onCameraAimChange(cameraRef.current.yaw, nextPitch, cameraRef.current.roll);
  }, [cancelCameraAimAnimation, onCameraAimChange]);
  const resetCameraAim = useCallback(() => {
    cancelCameraAimAnimation();
    hoverRef.current = CAMERA_HOVER_DEFAULT;
    cameraRef.current = { ...cameraRef.current, yaw: 0, pitch: 0, roll: 0 };
    onCameraHoverChange(CAMERA_HOVER_DEFAULT);
    onCameraAimChange(0, 0, 0);
  }, [cancelCameraAimAnimation, onCameraAimChange, onCameraHoverChange]);

  const locomotion = useFieldCameraLocomotion({
    enabled: viewMode === 'first' && !overlayMounted,
    surfaceRef: firstPersonRef,
    barrelFrontX: camera.barrelFrontX,
    cameraLateralZ: camera.lateralZ,
    cameraYaw: camera.yaw,
    cameraPitch: camera.pitch,
    cameraHoverY,
    focalLength,
    walkColliders,
    onCameraPivotMove,
    onCameraAimChange,
    onCameraHoverChange,
    onFocalLengthNudge,
    apertureIndex,
    onApertureIndexChange,
    shutterIndex,
    onShutterIndexChange,
    isoIndex,
    onIsoIndexChange,
    focusMeters,
    onFocusMetersChange,
    onCenterAutoFocus,
    onShutter,
  });

  const hudProps = {
    apertureIndex,
    onApertureIndexChange,
    shutterIndex,
    onShutterIndexChange,
    isoIndex,
    onIsoIndexChange,
    focalLength,
    onFocalLengthChange,
    onFocalLengthNudge,
    focusMeters,
    onFocusMetersChange,
  } as const;

  const overlayProgress = thirdPerson && !benchReady
    ? 0.62 + benchProgress.progress * 0.38
    : assetsReady
      ? 0.62 + sceneProgress.progress * 0.38
      : assetProgress.progress * 0.62;
  const overlayLabel = assetError
    ?? (thirdPerson && !benchReady
      ? benchProgress.label
      : assetsReady
        ? sceneProgress.label
        : assetProgress.label);
  const loadingOverlay = overlayMounted ? (
    <FieldCameraLoadingOverlay
      progress={overlayProgress}
      label={overlayLabel}
      error={assetError}
      fading={overlayFading}
      onFaded={() => setOverlayMounted(false)}
    />
  ) : null;
  const showControlsHint = !overlayMounted && !controlsHintDismissed && !thirdPerson;
  const shutterLabel = FIELD_SHUTTER_LABELS[shutterIndex] ?? FIELD_SHUTTER_LABELS[0];
  const iso = FIELD_ISO_STOPS[isoIndex] ?? FIELD_ISO_STOPS[0];
  const firstPersonWidth = desktopLayout
    ? 'min(calc(100cqw - 9.5rem), calc(100cqh * 3 / 2))'
    : 'min(calc(100cqw - 1rem), calc(100cqh * 3 / 2))';
  const showBelowFilmstrip = photos.length > 0 && !desktopLayout;
  const viewToggle = (
    <ViewModeToggle
      viewMode={viewMode}
      onViewModeChange={onViewModeChange}
    />
  );
  const stageClassName =
    'relative flex h-[min(78vh,720px)] min-h-[320px] w-full items-stretch justify-start overflow-hidden rounded-xl border border-border-color bg-black [container-type:size]';
  const sceneColumnClass = desktopLayout
    ? 'relative flex h-full min-h-0 shrink-0 flex-col bg-black'
    : 'relative flex h-full min-h-0 min-w-0 flex-1 flex-col bg-black';
  const sceneViewportClass = 'relative min-h-0 flex-1 overflow-hidden rounded-lg bg-[#14181f]';
  const sceneColumnStyle = desktopLayout ? { width: firstPersonWidth } : undefined;
  const liveSensor = assetsReady ? (
    <ThinLensSensorCanvas
      trees={trees}
      forestPoses={forestPoses}
      cameraView={camera}
      focalLength={focalLength}
      fNumber={fNumber}
      focusDistance={focusDistance}
      exposureBrightness={exposureBrightness}
      isoNoiseOpacity={isoGrain.opacity}
      isoNoiseChroma={Math.max(0.55, isoGrain.chromaStrength)}
      pointerEvents={thirdPerson ? 'none' : 'auto'}
      onAutoFocusMeters={onFocusMetersChange}
      onAutoFocusPick={onAutoFocusPick}
      disableLeftButtonAutoFocus
      registerCenterAutoFocus={registerCenterAutoFocus}
      shutterSignal={shutterSignal}
      onReady={onSensorReady}
      onLoadProgress={onSceneLoadProgress}
    />
  ) : null;

  return (
    <div
      className="flex w-full flex-col"
    >
      <div
        className={stageClassName}
        aria-labelledby={summaryId}
        data-prevent-pull-refresh=""
      >
        <div
          className="relative z-10 flex h-full w-full items-stretch justify-start gap-2 px-2 py-2"
        >
          {/**
           * Column width fits the stage; the HUD sits below the rounded
           * viewport so canvases never paint under the toolbar.
           * Desktop always leaves a right rail so the first shot does not
           * shove the live view sideways.
           */}
          <div
            className={sceneColumnClass}
            style={sceneColumnStyle}
          >
            <div
              className={sceneViewportClass}
            >
              {benchMounted && assetsReady ? (
                <div
                  ref={benchRef}
                  className={
                    thirdPerson
                      ? `absolute inset-0 ${benchCursor === 'grabbing'
                        ? 'cursor-grabbing'
                        : benchCursor === 'grab'
                          ? 'cursor-grab'
                          : ''
                      }`
                      : 'pointer-events-none invisible absolute inset-0'
                  }
                  aria-hidden={!thirdPerson}
                >
                  <Canvas
                    orthographic
                    shadows
                    frameloop={thirdPerson || !benchReady ? 'always' : 'never'}
                    dpr={[1, 1.25]}
                    gl={THIN_LENS_BENCH_GL_PROPS}
                    style={{
                      touchAction: 'none',
                      width: '100%',
                      height: '100%',
                      cursor: benchCursor || undefined,
                    }}
                    onCreated={({ gl }) => {
                      gl.setClearColor('#5a7388', 1);
                      gl.shadowMap.enabled = true;
                      gl.shadowMap.type = PCFShadowMap;
                      gl.shadowMap.autoUpdate = false;
                      gl.shadowMap.needsUpdate = true;
                    }}
                  >
                    <BenchScene
                      trees={trees}
                      forestPoses={forestPoses}
                      cameraView={camera}
                      focalLength={focalLength}
                      fNumber={fNumber}
                      focusDistance={focusDistance}
                      panX={panX}
                      panZ={panZ}
                      viewScale={viewScale}
                      lookY={ISO_LOOK_Y_DEFAULT}
                      yaw={viewYaw}
                      tilt={viewTilt}
                      onTreeMove={onTreeMove}
                      onForestMove={onForestMove}
                      onCameraPivotMove={onCameraPivotMove}
                      onCameraAimChange={animateCameraAim}
                      onFocusMetersChange={onFocusMetersChange}
                      setPan={setPan}
                      setViewScale={setViewScale}
                      onOrbit={onBenchOrbit}
                      eventRoot={benchRef}
                      interactive={thirdPerson}
                      onReady={onBenchReady}
                      onLoadProgress={onBenchLoadProgress}
                      onCursorChange={onBenchCursorChange}
                    />
                  </Canvas>
                </div>
              ) : null}
              <div
                ref={firstPersonRef}
                className={
                  thirdPerson
                    ? 'pointer-events-none absolute right-2 top-2 z-20 w-[min(34%,220px)] overflow-hidden rounded-lg border border-white/25 bg-[#14181f] shadow-lg'
                    : 'absolute inset-0 z-10 touch-none overflow-hidden rounded-lg bg-[#14181f]'
                }
                style={
                  thirdPerson
                    ? { aspectRatio: SENSOR_PANEL_ASPECT, touchAction: 'none' }
                    : { touchAction: 'none' }
                }
                {...(thirdPerson ? {} : locomotion.surfaceHandlers)}
                onPointerDown={thirdPerson ? undefined : (event) => {
                  setControlsHintDismissed(true);
                  locomotion.surfaceHandlers.onPointerDown(event);
                }}
              >
                {liveSensor}
                {thirdPerson ? (
                  <p
                    className="pointer-events-none absolute bottom-1 left-2 right-2 text-[10px] font-medium tracking-wide text-white/55"
                  >
                    Live view
                  </p>
                ) : (
                  <>
                    <FieldCameraViewfinderOverlay
                      focalLength={focalLength}
                      apertureFNumber={fNumber}
                      focusMeters={focusMeters}
                      shutterLabel={shutterLabel}
                      iso={iso}
                      exposureAdjustMode={locomotion.exposureAdjustMode}
                      afPick={afPick}
                      focusSettled={focusSettled}
                    />
                    {locomotion.stickVisual ? (
                      <VirtualStick
                        visual={locomotion.stickVisual}
                        radius={locomotion.stickRadius}
                      />
                    ) : null}
                    {coarsePointer ? (
                      <FieldCameraTouchShutter
                        onShutter={onShutter}
                      />
                    ) : null}
                    {showControlsHint ? (
                      <FieldCameraControlsHint
                        coarsePointer={coarsePointer}
                      />
                    ) : null}
                    <FieldCameraShutterOverlay
                      signal={shutterSignal}
                    />
                  </>
                )}
              </div>
              {thirdPerson ? (
                <>
                  <PlaygroundCameraControls
                    className="bottom-2 left-2"
                    onRaise={raiseCamera}
                    onLower={lowerCamera}
                    onTurnLeft={turnCameraLeft}
                    onTurnRight={turnCameraRight}
                    onTiltUp={tiltCameraUp}
                    onTiltDown={tiltCameraDown}
                    onReset={resetCameraAim}
                  />
                  <BenchViewPanel
                    className="bottom-2 right-2"
                    open={benchViewOpen}
                    onToggle={() => setBenchViewOpen((value) => !value)}
                    onTurnLeft={turnViewLeft}
                    onTurnRight={turnViewRight}
                    onSteeper={tiltViewSteeper}
                    onShallower={tiltViewShallower}
                    onReset={resetViewPose}
                  />
                </>
              ) : null}
            </div>
            <FieldCameraHud
              {...hudProps}
              leading={viewToggle}
            />
          </div>
          {desktopLayout ? (
            <div
              className="flex h-full min-w-[8rem] flex-1 flex-col"
            >
              <FieldCameraFilmstrip
                photos={photos}
                orientation="vertical"
              />
            </div>
          ) : null}
        </div>
        {loadingOverlay}
      </div>
      {showBelowFilmstrip ? (
        <FieldCameraFilmstrip
          photos={photos}
          orientation="horizontal"
        />
      ) : null}
    </div>
  );
}
