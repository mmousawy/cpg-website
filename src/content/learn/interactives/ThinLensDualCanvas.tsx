'use client';

import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { EffectComposer } from '@react-three/postprocessing';
import {
  Suspense,
  useCallback,
  useEffect,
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
} from './fieldCameraExposure';
import {
  copySensorCanvas,
  encodeFieldCameraJpeg,
  waitAnimationFrames,
  type FieldCameraPhoto,
} from './fieldCameraCapture';
import FieldCameraControlsHint from './FieldCameraControlsHint';
import FieldCameraFilmstrip from './FieldCameraFilmstrip';
import FieldCameraHud from './FieldCameraHud';
import FieldCameraLoadingOverlay from './FieldCameraLoadingOverlay';
import FieldCameraShutterOverlay from './FieldCameraShutterOverlay';
import { FIELD_CAMERA_SHUTTER_EFFECT_MS } from './fieldCameraShutterFlashState';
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
  GROUND_Y,
  LAWN_MESH_HALF,
  SENSOR_PANEL_ASPECT,
  TREE_CENTER_Y,
  VIEW_ZOOM_MAX,
  VIEW_ZOOM_MIN,
  clamp,
  type ThinLensCameraView,
  type ThinLensTreeView,
  type TreeId,
} from './thinLensSceneShared';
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
  onCameraMove: (sensorX: number, lateralZ: number) => void;
  /** First-person walk — barrel-front pivot, zoom-independent. */
  onCameraPivotMove: (barrelFrontX: number, lateralZ: number) => void;
  /** Optical-axis height above local terrain. */
  cameraHoverY: number;
  onCameraHoverChange: (hoverY: number) => void;
  onCameraAimChange: (yaw: number, pitch: number) => void;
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

type DragKind = 'pan' | 'camera' | TreeId;

type ActiveDrag = {
  kind: DragKind;
  pointerId: number;
  grabHit: Vector3;
  grabSensorX?: number;
  grabCameraZ?: number;
  grabTreeX?: number;
  grabTreeZ?: number;
  grabPanX: number;
  grabPanZ: number;
  /** Frozen horizontal plane Y for camera drags (terrain must not retarget mid-drag). */
  grabPlaneY?: number;
  /**
   * Camera snapshot at pointer-down. Unproject with this for the whole drag so
   * pan updates do not feed back into the next hit (which causes jitter).
   */
  frozenCamera: ThreeOrthographicCamera;
};

const groundPlane = new Plane(new Vector3(0, 1, 0), -GROUND_Y);
const cameraDragPlane = new Plane(new Vector3(0, 1, 0), 0);
const _ndc = new Vector2();
const _hit = new Vector3();
const _raycaster = new Raycaster();
const _lookTarget = new Vector3();
const _isoDir = new Vector3();

function isoDirection(yaw: number, tilt: number, out: Vector3) {
  const cosTilt = Math.cos(tilt);
  return out.set(
    Math.cos(yaw) * cosTilt,
    Math.sin(tilt),
    Math.sin(yaw) * cosTilt,
  );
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

/** Playground camera — height / yaw / pitch (drives the live view). */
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
  onCameraMove,
  setPan,
  setViewScale,
  eventRoot,
  onReady,
  onLoadProgress,
}: {
  trees: readonly ThinLensTreeView[];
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
  onCameraMove: (sensorX: number, lateralZ: number) => void;
  setPan: (x: number, z: number) => void;
  setViewScale: (scale: number) => void;
  eventRoot: RefObject<HTMLElement | null>;
  onReady?: () => void;
  onLoadProgress?: (progress: number, label: string) => void;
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
  const panRef = useRef({ x: panX, z: panZ });
  const scaleRef = useRef(viewScale);

  useEffect(() => {
    panRef.current = { x: panX, z: panZ };
  }, [panX, panZ]);

  useEffect(() => {
    scaleRef.current = viewScale;
  }, [viewScale]);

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
    if (!hit && kind !== 'pan') return;
    el.setPointerCapture(event.pointerId);
    dragRef.current = {
      kind,
      pointerId: event.pointerId,
      grabHit: hit ?? new Vector3(panRef.current.x, GROUND_Y, panRef.current.z),
      grabPanX: panRef.current.x,
      grabPanZ: panRef.current.z,
      frozenCamera,
      ...extra,
    };
  }, [camera, eventRoot]);

  const onTreePointerDown = useCallback((id: TreeId, event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const tree = trees.find((t) => t.id === id);
    if (!tree) return;
    beginDrag(id, event, groundPlane, {
      grabTreeX: tree.worldX,
      grabTreeZ: tree.lateralZ,
    });
  }, [beginDrag, trees]);

  const onCameraPointerDown = useCallback((event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    cameraDragPlane.constant = -cameraView.worldY;
    beginDrag('camera', event, cameraDragPlane, {
      grabSensorX: cameraView.sensorX,
      grabCameraZ: cameraView.lateralZ,
      grabPlaneY: cameraView.worldY,
    });
  }, [beginDrag, cameraView.lateralZ, cameraView.sensorX, cameraView.worldY]);

  const onBackgroundPointerDown = useCallback((event: ThreeEvent<PointerEvent>) => {
    beginDrag('pan', event, groundPlane);
  }, [beginDrag]);

  useEffect(() => {
    const el = eventRoot.current;
    if (!el) return;

    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;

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

      if (drag.kind === 'camera') {
        cameraDragPlane.constant = -(drag.grabPlaneY ?? cameraView.worldY);
        const hit = hitPlaneAtClient(
          event.clientX,
          event.clientY,
          cameraDragPlane,
          drag.frozenCamera,
          el,
        );
        if (!hit) return;
        onCameraMove(
          (drag.grabSensorX ?? 0) + (hit.x - drag.grabHit.x),
          (drag.grabCameraZ ?? 0) + (hit.z - drag.grabHit.z),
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
      if (!hit) return;
      onTreeMove(
        drag.kind,
        (drag.grabTreeX ?? 0) + (hit.x - drag.grabHit.x),
        (drag.grabTreeZ ?? 0) + (hit.z - drag.grabHit.z),
      );
    };

    const endDrag = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      if (el.hasPointerCapture(event.pointerId)) {
        el.releasePointerCapture(event.pointerId);
      }
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY > 0 ? 0.9 : 1.1;
      setViewScale(clamp(scaleRef.current * factor, VIEW_ZOOM_MIN, VIEW_ZOOM_MAX));
    };

    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', endDrag);
      el.removeEventListener('pointercancel', endDrag);
      el.removeEventListener('wheel', onWheel);
    };
  }, [
    cameraView.worldY,
    eventRoot,
    onCameraMove,
    onTreeMove,
    setPan,
    setViewScale,
  ]);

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
          camera={cameraView}
          focalLength={focalLength}
          fNumber={fNumber}
          focusDistance={focusDistance}
          onTreePointerDown={onTreePointerDown}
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
  placement = 'overlay',
}: {
  viewMode: FieldCameraViewMode;
  onViewModeChange: (mode: FieldCameraViewMode) => void;
  /** `inline` sits in the letterbox bar; `overlay` floats on the bench. */
  placement?: 'overlay' | 'inline';
}) {
  const next = viewMode === 'first' ? 'third' : 'first';
  const label = viewMode === 'first' ? 'Third person' : 'First person';
  return (
    <button
      type="button"
      className={
        placement === 'inline'
          ? 'pointer-events-auto z-30 flex h-7 shrink-0 items-center justify-center rounded-sm border border-white/25 bg-white/5 px-2 font-mono text-[10px] tracking-wide text-white/85 transition-colors hover:bg-white/10 hover:text-white'
          : 'pointer-events-auto absolute left-2 top-2 z-30 flex h-8 items-center justify-center rounded-sm border border-white/20 bg-black px-2.5 font-mono text-[10px] tracking-wide text-white/80 transition-colors hover:text-white'
      }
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
  const [pipReady, setPipReady] = useState(false);
  const [overlayMounted, setOverlayMounted] = useState(true);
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
  const onBenchReady = useCallback(() => {
    setBenchReady(true);
  }, []);
  const onPipReady = useCallback(() => {
    setPipReady(true);
  }, []);

  const sceneReady = viewMode === 'first'
    ? sensorReady
    : benchReady && pipReady;
  const overlayFading = Boolean(assetsReady && !assetError && sceneReady);

  useEffect(() => {
    if (!overlayFading) return;
    const hide = window.setTimeout(() => setOverlayMounted(false), 450);
    return () => window.clearTimeout(hide);
  }, [overlayFading]);

  const handleViewModeChange = useCallback((mode: FieldCameraViewMode) => {
    setSensorReady(false);
    setBenchReady(false);
    setPipReady(false);
    setOverlayMounted(true);
    setSceneProgress({ progress: 0, label: 'Building scene' });
    onViewModeChange(mode);
  }, [onViewModeChange]);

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

    const canvas = firstPersonRef.current?.querySelector('canvas');
    const copied = canvas instanceof HTMLCanvasElement
      ? copySensorCanvas(canvas)
      : null;

    setShutterSignal((n) => n + 1);

    void (async () => {
      const encodePromise = copied
        ? encodeFieldCameraJpeg(copied)
        : Promise.resolve(null);
      try {
        const [capture] = await Promise.all([
          encodePromise,
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, FIELD_CAMERA_SHUTTER_EFFECT_MS);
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
  }, [overlayMounted]);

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
    const nextYaw = cameraRef.current.yaw + CAMERA_YAW_STEP;
    cameraRef.current = { ...cameraRef.current, yaw: nextYaw };
    onCameraAimChange(nextYaw, cameraRef.current.pitch);
  }, [onCameraAimChange]);
  const turnCameraRight = useCallback(() => {
    const nextYaw = cameraRef.current.yaw - CAMERA_YAW_STEP;
    cameraRef.current = { ...cameraRef.current, yaw: nextYaw };
    onCameraAimChange(nextYaw, cameraRef.current.pitch);
  }, [onCameraAimChange]);
  const tiltCameraUp = useCallback(() => {
    const nextPitch = clamp(
      cameraRef.current.pitch + CAMERA_PITCH_STEP,
      CAMERA_PITCH_MIN,
      CAMERA_PITCH_MAX,
    );
    cameraRef.current = { ...cameraRef.current, pitch: nextPitch };
    onCameraAimChange(cameraRef.current.yaw, nextPitch);
  }, [onCameraAimChange]);
  const tiltCameraDown = useCallback(() => {
    const nextPitch = clamp(
      cameraRef.current.pitch - CAMERA_PITCH_STEP,
      CAMERA_PITCH_MIN,
      CAMERA_PITCH_MAX,
    );
    cameraRef.current = { ...cameraRef.current, pitch: nextPitch };
    onCameraAimChange(cameraRef.current.yaw, nextPitch);
  }, [onCameraAimChange]);
  const resetCameraAim = useCallback(() => {
    hoverRef.current = CAMERA_HOVER_DEFAULT;
    cameraRef.current = { ...cameraRef.current, yaw: 0, pitch: 0 };
    onCameraHoverChange(CAMERA_HOVER_DEFAULT);
    onCameraAimChange(0, 0);
  }, [onCameraAimChange, onCameraHoverChange]);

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

  const overlayProgress = assetsReady
    ? 0.62 + sceneProgress.progress * 0.38
    : assetProgress.progress * 0.62;
  const overlayLabel = assetError
    ?? (assetsReady ? sceneProgress.label : assetProgress.label);
  const loadingOverlay = overlayMounted ? (
    <FieldCameraLoadingOverlay
      progress={overlayProgress}
      label={overlayLabel}
      error={assetError}
      fading={overlayFading}
      onFaded={() => setOverlayMounted(false)}
    />
  ) : null;
  const showControlsHint = !overlayMounted && !controlsHintDismissed;
  const shutterLabel = FIELD_SHUTTER_LABELS[shutterIndex] ?? FIELD_SHUTTER_LABELS[0];
  const iso = FIELD_ISO_STOPS[isoIndex] ?? FIELD_ISO_STOPS[0];

  if (viewMode === 'first') {
    return (
      <div
        className="flex w-full flex-col"
      >
        <div
          className="relative flex h-[min(78vh,720px)] min-h-[320px] w-full items-stretch justify-start overflow-hidden rounded-xl border border-border-color bg-black [container-type:size]"
          aria-labelledby={summaryId}
          data-prevent-pull-refresh=""
        >
          <div
            className="flex h-full w-full items-stretch justify-start md:gap-2 md:px-2"
          >
            {/**
             * Column matches the 3:2 viewfinder width so the letterbox bar
             * doesn’t spill past the live image. HUD height is reserved in
             * the width calc so the frame + bar still fit the stage.
             * Desktop always leaves a right rail so the first shot does not
             * shove the live view sideways.
             */}
            <div
              className="flex h-full max-h-full min-w-0 shrink-0 items-center"
            >
              <div
                className="flex max-h-full flex-col"
                style={{
                  width: desktopLayout
                    ? 'min(calc(100cqw - 9.5rem), calc((100cqh - 3.25rem) * 3 / 2))'
                    : 'min(100cqw, calc((100cqh - 5.75rem) * 3 / 2))',
                }}
              >
                <div
                  ref={firstPersonRef}
                  className="relative aspect-[3/2] w-full touch-none overflow-hidden bg-[#14181f]"
                  style={{ touchAction: 'none' }}
                  {...locomotion.surfaceHandlers}
                  onPointerDown={(event) => {
                    setControlsHintDismissed(true);
                    locomotion.surfaceHandlers.onPointerDown(event);
                  }}
                >
                  {assetsReady ? (
                    <ThinLensSensorCanvas
                      trees={trees}
                      cameraView={camera}
                      focalLength={focalLength}
                      fNumber={fNumber}
                      focusDistance={focusDistance}
                      exposureBrightness={exposureBrightness}
                      isoNoiseOpacity={isoGrain.opacity}
                      isoNoiseChroma={Math.max(0.85, isoGrain.chromaStrength)}
                      onAutoFocusMeters={onFocusMetersChange}
                      onAutoFocusPick={onAutoFocusPick}
                      disableLeftButtonAutoFocus
                      registerCenterAutoFocus={registerCenterAutoFocus}
                      shutterSignal={shutterSignal}
                      onReady={onSensorReady}
                      onLoadProgress={onSceneLoadProgress}
                    />
                  ) : null}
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
                </div>
                <FieldCameraHud
                  {...hudProps}
                  variant="letterbox"
                  leading={(
                    <ViewModeToggle
                      viewMode={viewMode}
                      onViewModeChange={handleViewModeChange}
                      placement="inline"
                    />
                  )}
                />
              </div>
            </div>
            {desktopLayout ? (
              <div
                className="h-full min-w-[8rem] flex-1 py-2"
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
        {!desktopLayout && photos.length > 0 ? (
          <FieldCameraFilmstrip
            photos={photos}
            orientation="horizontal"
          />
        ) : null}
      </div>
    );
  }

  return (
    <div
      className="flex w-full flex-col"
    >
      <div
        className="relative h-[min(78vh,720px)] min-h-[320px] w-full overflow-hidden rounded-xl border border-border-color bg-[#9aa3b2]"
        aria-labelledby={summaryId}
        data-prevent-pull-refresh=""
      >
        <div
          ref={benchRef}
          className="absolute inset-0"
        >
          {assetsReady ? (
            <Canvas
              orthographic
              shadows
              dpr={[1, 1.25]}
              gl={THIN_LENS_BENCH_GL_PROPS}
              style={{ touchAction: 'none', width: '100%', height: '100%' }}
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
                onCameraMove={onCameraMove}
                setPan={setPan}
                setViewScale={setViewScale}
                eventRoot={benchRef}
                onReady={onBenchReady}
                onLoadProgress={onSceneLoadProgress}
              />
            </Canvas>
          ) : null}
        </div>

        <div
          className="pointer-events-none absolute right-2 top-2 z-20 w-[min(34%,220px)] overflow-hidden rounded-lg border border-white/25 bg-[#14181f] shadow-lg"
          style={{ aspectRatio: SENSOR_PANEL_ASPECT }}
        >
          {assetsReady ? (
            <ThinLensSensorCanvas
              trees={trees}
              cameraView={camera}
              focalLength={focalLength}
              fNumber={fNumber}
              focusDistance={focusDistance}
              exposureBrightness={exposureBrightness}
              isoNoiseOpacity={isoGrain.opacity}
              isoNoiseChroma={Math.max(0.85, isoGrain.chromaStrength)}
              pointerEvents="none"
              onReady={onPipReady}
              onLoadProgress={onSceneLoadProgress}
            />
          ) : null}
          <p
            className="pointer-events-none absolute bottom-1 left-2 right-2 text-[10px] font-medium tracking-wide text-white/55"
          >
            Live view
          </p>
        </div>

        <ViewModeToggle
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
        />
        <PlaygroundCameraControls
          className="bottom-28 left-2"
          onRaise={raiseCamera}
          onLower={lowerCamera}
          onTurnLeft={turnCameraLeft}
          onTurnRight={turnCameraRight}
          onTiltUp={tiltCameraUp}
          onTiltDown={tiltCameraDown}
          onReset={resetCameraAim}
        />
        <BenchViewPanel
          className="bottom-28 right-2"
          open={benchViewOpen}
          onToggle={() => setBenchViewOpen((value) => !value)}
          onTurnLeft={turnViewLeft}
          onTurnRight={turnViewRight}
          onSteeper={tiltViewSteeper}
          onShallower={tiltViewShallower}
          onReset={resetViewPose}
        />
        <FieldCameraHud
          {...hudProps}
          variant="strip"
        />
        {loadingOverlay}
      </div>
      {photos.length > 0 ? (
        <FieldCameraFilmstrip
          photos={photos}
          orientation="horizontal"
        />
      ) : null}
    </div>
  );
}
