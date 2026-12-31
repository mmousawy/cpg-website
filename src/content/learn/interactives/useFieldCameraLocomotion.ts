'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type WheelEvent as ReactWheelEvent,
} from 'react';

import { isPhotoSwipeOpen } from '@/utils/photoswipe';

import {
  CAMERA_HOVER_CROUCH,
  CAMERA_HOVER_DEFAULT,
  CAMERA_HOVER_MAX,
  CAMERA_HOVER_MIN,
  CAMERA_PITCH_MAX,
  CAMERA_PITCH_MIN,
  APERTURE_F_STOPS,
  FOCAL_LENGTH_LIMITS,
  FOCUS_SLIDER_INFINITY_T,
  WORLD_UNITS_PER_METER,
  clamp,
  clampCameraPivot,
  focusSliderTFromMeters,
  metersFromFocusSliderT,
  minFocusMeters,
} from './thinLensSceneShared';
import {
  FIELD_CAMERA_PLAYER_RADIUS,
  resolveFieldCameraXZ,
  type FieldCameraCollider,
} from './fieldCameraCollision';
import {
  FIELD_ISO_STOPS,
  FIELD_SHUTTER_LABELS,
} from './fieldCameraExposure';
import { focalLengthZoomStepMm } from './useAnimatedFocalLength';

export type FieldCameraExposureAdjustMode = 'shutter' | 'aperture' | 'iso' | null;

const LOOK_SENSITIVITY = 0.0024;
/**
 * How strongly look slows as focal length grows. 1 = match FOV (1/f);
 * lower keeps more of the wide-angle feel when zoomed in.
 */
const LOOK_ZOOM_DAMP = 0.7;
/** Walk / sprint — kept snappy for the meadow (≈ 11 m/s and 20 m/s). */
const MOVE_SPEED = WORLD_UNITS_PER_METER * 11;
const MOVE_SPEED_FAST = WORLD_UNITS_PER_METER * 20;
/** Raise / lower rate (≈ 3 m/s). */
const HOVER_SPEED = WORLD_UNITS_PER_METER * 3;
/** Grounded stance change — ease-out in time (quick leave, soft settle). */
const CROUCH_DOWN_DURATION_S = 0.19;
const STAND_UP_DURATION_S = 0.17;
/** ~0.85 m apex at {@link GRAVITY}. */
const JUMP_VELOCITY = WORLD_UNITS_PER_METER * 7.1;
const GRAVITY = WORLD_UNITS_PER_METER * 28;
const GROUND_CONTACT_EPS = WORLD_UNITS_PER_METER * 0.03;
const STICK_RADIUS_PX = 52;
/**
 * Wheel → fractional zoom steps (see {@link focalLengthZoomStepMm}).
 * Scaled so one mouse notch ≈ one step; trackpads accumulate finely.
 */
const ZOOM_WHEEL_STEPS_PER_DELTA = 0.008;
const ZOOM_WHEEL_MAX_STEPS = 1.25;
/** Vertical drag (px) per full f-stop step on the exposure ladder. */
const APERTURE_DRAG_PX_PER_STOP = 36;
/** Vertical drag (px) across the finite focus slider range (before ∞). */
const FOCUS_DRAG_PX_FOR_FULL_TRAVEL = 240;
/** Left click without this much movement recenters auto-focus instead of dragging. */
const LEFT_CLICK_FOCUS_TAP_PX = 8;
/** Min ms between exposure index steps (blocks multi-fire per wheel notch). */
const EXPOSURE_WHEEL_STEP_GAP_MS = 140;

function lookSensitivityForFocalLength(focalLength: number) {
  const ref = FOCAL_LENGTH_LIMITS.min;
  const fl = Math.max(focalLength, ref);
  return LOOK_SENSITIVITY * ((ref / fl) ** LOOK_ZOOM_DAMP);
}

type KeyState = {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  raise: boolean;
  lower: boolean;
  fast: boolean;
  crouch: boolean;
};

function emptyKeys(): KeyState {
  return {
    forward: false,
    back: false,
    left: false,
    right: false,
    raise: false,
    lower: false,
    fast: false,
    crouch: false,
  };
}

function groundedFloorHover(crouch: boolean) {
  return crouch ? CAMERA_HOVER_CROUCH : CAMERA_HOVER_DEFAULT;
}

type StanceTween = {
  from: number;
  to: number;
  elapsed: number;
  duration: number;
};

function easeOutCubic(t: number) {
  const u = 1 - t;
  return 1 - u * u * u;
}

function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
    return true;
  }
  return target.isContentEditable;
}

function eventTargetInSurface(
  surface: HTMLElement | null,
  target: EventTarget | null,
) {
  if (!surface || !(target instanceof Node)) return false;
  return surface.contains(target);
}

export type FieldCameraStickVisual = {
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
} | null;

export type UseFieldCameraLocomotionArgs = {
  enabled: boolean;
  surfaceRef: RefObject<HTMLElement | null>;
  /** Barrel-front walk pivot — independent of focal length zoom. */
  barrelFrontX: number;
  cameraLateralZ: number;
  cameraYaw: number;
  cameraPitch: number;
  cameraHoverY: number;
  focalLength: number;
  walkColliders: readonly FieldCameraCollider[];
  onCameraPivotMove: (barrelFrontX: number, lateralZ: number) => void;
  onCameraAimChange: (yaw: number, pitch: number, roll?: number) => void;
  onCameraHoverChange: (hoverY: number) => void;
  onFocalLengthNudge: (deltaMm: number) => void;
  apertureIndex: number;
  onApertureIndexChange: (index: number) => void;
  shutterIndex: number;
  onShutterIndexChange: (index: number) => void;
  isoIndex: number;
  onIsoIndexChange: (index: number) => void;
  focusMeters: number | null;
  onFocusMetersChange: (meters: number | null) => void;
  /** Center crosshair auto-focus (short left click when manual drag did not move). */
  onCenterAutoFocus?: () => void;
  /** Right click while pointer-locked (shutter). */
  onShutter?: () => void;
};

export function useFieldCameraLocomotion({
  enabled,
  surfaceRef,
  barrelFrontX,
  cameraLateralZ,
  cameraYaw,
  cameraPitch,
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
}: UseFieldCameraLocomotionArgs) {
  const [stickVisual, setStickVisual] = useState<FieldCameraStickVisual>(null);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [exposureAdjustMode, setExposureAdjustMode] = useState<FieldCameraExposureAdjustMode>(null);
  const stickOriginRef = useRef({ x: 0, y: 0 });
  const collidersRef = useRef(walkColliders);
  collidersRef.current = walkColliders;

  const poseRef = useRef({
    barrelFrontX,
    lateralZ: cameraLateralZ,
    yaw: cameraYaw,
    pitch: cameraPitch,
    hoverY: cameraHoverY,
    focalLength,
  });

  const prevEnabledRef = useRef(enabled);
  useEffect(() => {
    const entering = enabled && !prevEnabledRef.current;
    if (entering || !enabled) {
      poseRef.current.barrelFrontX = barrelFrontX;
      poseRef.current.lateralZ = cameraLateralZ;
    }
    prevEnabledRef.current = enabled;
  }, [enabled, barrelFrontX, cameraLateralZ]);

  useEffect(() => {
    poseRef.current.yaw = cameraYaw;
    poseRef.current.pitch = cameraPitch;
  }, [cameraYaw, cameraPitch]);

  useEffect(() => {
    poseRef.current.hoverY = cameraHoverY;
  }, [cameraHoverY]);

  useEffect(() => {
    poseRef.current.focalLength = focalLength;
  }, [focalLength]);

  const onAimRef = useRef(onCameraAimChange);
  onAimRef.current = onCameraAimChange;
  const onPivotMoveRef = useRef(onCameraPivotMove);
  onPivotMoveRef.current = onCameraPivotMove;
  const onZoomNudgeRef = useRef(onFocalLengthNudge);
  onZoomNudgeRef.current = onFocalLengthNudge;
  const apertureIndexRef = useRef(apertureIndex);
  apertureIndexRef.current = apertureIndex;
  const onApertureIndexChangeRef = useRef(onApertureIndexChange);
  onApertureIndexChangeRef.current = onApertureIndexChange;
  const onShutterIndexChangeRef = useRef(onShutterIndexChange);
  onShutterIndexChangeRef.current = onShutterIndexChange;
  const shutterIndexRef = useRef(shutterIndex);
  shutterIndexRef.current = shutterIndex;
  const onIsoIndexChangeRef = useRef(onIsoIndexChange);
  onIsoIndexChangeRef.current = onIsoIndexChange;
  const isoIndexRef = useRef(isoIndex);
  isoIndexRef.current = isoIndex;
  const exposureAdjustModeRef = useRef<FieldCameraExposureAdjustMode>(null);
  const exposureKeysHeldRef = useRef({
    shutter: false,
    aperture: false,
    iso: false,
  });
  const exposureWheelGateRef = useRef({ lastStepAt: 0, direction: 0 as -1 | 0 | 1 });
  const exposureWheelPendingRef = useRef<{
    rafId: number;
    direction: -1 | 1 | null;
  }>({ rafId: 0, direction: null });

  useEffect(() => {
    exposureAdjustModeRef.current = exposureAdjustMode;
  }, [exposureAdjustMode]);
  const focusMetersRef = useRef(focusMeters);
  focusMetersRef.current = focusMeters;
  const onFocusMetersChangeRef = useRef(onFocusMetersChange);
  onFocusMetersChangeRef.current = onFocusMetersChange;
  const onCenterAutoFocusRef = useRef(onCenterAutoFocus);
  onCenterAutoFocusRef.current = onCenterAutoFocus;
  const onShutterRef = useRef(onShutter);
  onShutterRef.current = onShutter;

  const keysRef = useRef<KeyState>(emptyKeys());
  const verticalVelocityRef = useRef(0);
  const stanceTweenRef = useRef<StanceTween | null>(null);

  const advanceGroundedStanceHeight = useCallback((
    hoverY: number,
    targetY: number,
    dt: number,
  ) => {
    if (Math.abs(hoverY - targetY) <= GROUND_CONTACT_EPS * 0.25) {
      stanceTweenRef.current = null;
      return targetY;
    }
    let tween = stanceTweenRef.current;
    if (!tween || tween.to !== targetY) {
      tween = {
        from: hoverY,
        to: targetY,
        elapsed: 0,
        duration: targetY < hoverY ? CROUCH_DOWN_DURATION_S : STAND_UP_DURATION_S,
      };
      stanceTweenRef.current = tween;
    }
    tween.elapsed += dt;
    const t = clamp(tween.elapsed / tween.duration, 0, 1);
    if (t >= 1) {
      stanceTweenRef.current = null;
      return targetY;
    }
    return tween.from + (tween.to - tween.from) * easeOutCubic(t);
  }, []);
  const stickRef = useRef({ active: false, x: 0, y: 0, pointerId: -1 });
  /** Touch / pen look drag (desktop uses pointer lock instead). */
  const lookRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
  } | null>(null);
  const apertureDragRef = useRef({
    active: false,
    /** Signed pixels not yet converted to a stop step. */
    accum: 0,
    lastClientY: 0,
  });
  const focusDragRef = useRef({
    active: false,
    startSliderT: 0,
    startClientY: 0,
    totalMovement: 0,
    lockedMovementAccum: 0,
  });
  /** Primary-button press before we know click (look / AF) vs drag (focus). */
  const leftPressRef = useRef({
    pending: false,
    startX: 0,
    startY: 0,
    dragging: false,
    wasLockedOnDown: false,
    /** Sum of movement deltas — clientX/Y freeze under pointer lock. */
    pendingMove: 0,
  });

  const applyLookDelta = useCallback((dx: number, dy: number) => {
    const pose = poseRef.current;
    const sens = lookSensitivityForFocalLength(pose.focalLength);
    const nextYaw = pose.yaw + dx * sens;
    const nextPitch = clamp(
      pose.pitch - dy * sens,
      CAMERA_PITCH_MIN,
      CAMERA_PITCH_MAX,
    );
    poseRef.current = { ...pose, yaw: nextYaw, pitch: nextPitch };
    onAimRef.current(nextYaw, nextPitch);
  }, []);

  const applyZoomDelta = useCallback((deltaY: number) => {
    if (deltaY === 0) return;
    const fl = poseRef.current.focalLength;
    const stepMm = focalLengthZoomStepMm(fl);
    const notches = clamp(
      -deltaY * ZOOM_WHEEL_STEPS_PER_DELTA,
      -ZOOM_WHEEL_MAX_STEPS,
      ZOOM_WHEEL_MAX_STEPS,
    );
    onZoomNudgeRef.current(notches * stepMm);
  }, []);

  const stepExposureIndex = useCallback((direction: -1 | 1) => {
    const mode = exposureAdjustModeRef.current;
    if (mode === 'shutter') {
      const max = FIELD_SHUTTER_LABELS.length - 1;
      /** Wheel-up (`direction` -1) lengthens shutter time. */
      const next = clamp(shutterIndexRef.current - direction, 0, max);
      if (next !== shutterIndexRef.current) {
        shutterIndexRef.current = next;
        onShutterIndexChangeRef.current(next);
      }
      return;
    }
    if (mode === 'aperture') {
      const max = APERTURE_F_STOPS.length - 1;
      const next = clamp(apertureIndexRef.current + direction, 0, max);
      if (next !== apertureIndexRef.current) {
        apertureIndexRef.current = next;
        onApertureIndexChangeRef.current(next);
      }
      return;
    }
    if (mode === 'iso') {
      const max = FIELD_ISO_STOPS.length - 1;
      /** Wheel-up (`direction` -1) raises ISO. */
      const next = clamp(isoIndexRef.current - direction, 0, max);
      if (next !== isoIndexRef.current) {
        isoIndexRef.current = next;
        onIsoIndexChangeRef.current(next);
      }
    }
  }, []);

  const flushExposureWheelStep = useCallback(() => {
    const pending = exposureWheelPendingRef.current;
    pending.rafId = 0;
    const direction = pending.direction;
    pending.direction = null;
    if (!direction || !exposureAdjustModeRef.current) return;

    const now = performance.now();
    const gate = exposureWheelGateRef.current;
    if (
      now - gate.lastStepAt < EXPOSURE_WHEEL_STEP_GAP_MS
      && gate.direction === direction
    ) {
      return;
    }
    gate.lastStepAt = now;
    gate.direction = direction;
    stepExposureIndex(direction);
  }, [stepExposureIndex]);

  const queueExposureWheelStep = useCallback((direction: -1 | 1) => {
    const pending = exposureWheelPendingRef.current;
    pending.direction = direction;
    if (pending.rafId !== 0) return;
    pending.rafId = requestAnimationFrame(() => {
      flushExposureWheelStep();
    });
  }, [flushExposureWheelStep]);

  const applyWheelEvent = useCallback((event: WheelEvent) => {
    const { deltaY } = event;
    if (deltaY === 0) return;
    if (exposureAdjustModeRef.current) {
      const direction: -1 | 1 = deltaY > 0 ? 1 : -1;
      queueExposureWheelStep(direction);
      return;
    }
    applyZoomDelta(deltaY);
  }, [applyZoomDelta, queueExposureWheelStep]);

  const applyApertureDragDelta = useCallback((deltaY: number) => {
    if (deltaY === 0) return;
    const drag = apertureDragRef.current;
    drag.accum += deltaY;
    const maxIndex = APERTURE_F_STOPS.length - 1;
    while (drag.accum >= APERTURE_DRAG_PX_PER_STOP) {
      drag.accum -= APERTURE_DRAG_PX_PER_STOP;
      const next = Math.min(maxIndex, apertureIndexRef.current + 1);
      if (next !== apertureIndexRef.current) {
        apertureIndexRef.current = next;
        onApertureIndexChangeRef.current(next);
      }
    }
    while (drag.accum <= -APERTURE_DRAG_PX_PER_STOP) {
      drag.accum += APERTURE_DRAG_PX_PER_STOP;
      const next = Math.max(0, apertureIndexRef.current - 1);
      if (next !== apertureIndexRef.current) {
        apertureIndexRef.current = next;
        onApertureIndexChangeRef.current(next);
      }
    }
  }, []);

  const beginApertureDrag = useCallback((clientY: number) => {
    apertureDragRef.current = {
      active: true,
      accum: 0,
      lastClientY: clientY,
    };
  }, []);

  const endApertureDrag = useCallback(() => {
    if (!apertureDragRef.current.active) return;
    apertureDragRef.current = {
      active: false,
      accum: 0,
      lastClientY: 0,
    };
  }, []);

  const beginFocusDrag = useCallback((clientY: number) => {
    const minM = minFocusMeters(poseRef.current.focalLength);
    const startSliderT = focusSliderTFromMeters(focusMetersRef.current, minM);
    focusDragRef.current = {
      active: true,
      startSliderT,
      startClientY: clientY,
      totalMovement: 0,
      lockedMovementAccum: 0,
    };
  }, []);

  const applyFocusDragOffset = useCallback((totalDy: number) => {
    const minM = minFocusMeters(poseRef.current.focalLength);
    const drag = focusDragRef.current;
    const deltaT = (-totalDy / FOCUS_DRAG_PX_FOR_FULL_TRAVEL) * FOCUS_SLIDER_INFINITY_T;
    const nextT = clamp(drag.startSliderT + deltaT, 0, 1);
    onFocusMetersChangeRef.current(metersFromFocusSliderT(nextT, minM));
  }, []);

  const endFocusDrag = useCallback(() => {
    if (!focusDragRef.current.active) return;
    focusDragRef.current = {
      active: false,
      startSliderT: 0,
      startClientY: 0,
      totalMovement: 0,
      lockedMovementAccum: 0,
    };
  }, []);

  const applyPivotMove = useCallback((
    dx: number,
    dz: number,
  ) => {
    const pose = poseRef.current;
    const resolved = resolveFieldCameraXZ(
      pose.barrelFrontX,
      pose.lateralZ,
      dx,
      dz,
      collidersRef.current,
      FIELD_CAMERA_PLAYER_RADIUS,
    );
    const next = clampCameraPivot(resolved.x, resolved.z, pose.focalLength);
    poseRef.current = {
      ...pose,
      barrelFrontX: next.barrelFrontX,
      lateralZ: next.lateralZ,
    };
    onPivotMoveRef.current(next.barrelFrontX, next.lateralZ);
  }, []);

  useEffect(() => {
    if (!enabled) {
      keysRef.current = emptyKeys();
      verticalVelocityRef.current = 0;
      stanceTweenRef.current = null;
      stickRef.current = { active: false, x: 0, y: 0, pointerId: -1 };
      lookRef.current = null;
      apertureDragRef.current = {
        active: false,
        accum: 0,
        lastClientY: 0,
      };
      endFocusDrag();
      leftPressRef.current = {
        pending: false,
        startX: 0,
        startY: 0,
        dragging: false,
        wasLockedOnDown: false,
        pendingMove: 0,
      };
      setStickVisual(null);
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        document.exitPointerLock();
      }
      setPointerLocked(false);
      exposureAdjustModeRef.current = null;
      setExposureAdjustMode(null);
      exposureKeysHeldRef.current = { shutter: false, aperture: false, iso: false };
      const exposureWheelPending = exposureWheelPendingRef.current;
      if (exposureWheelPending.rafId !== 0) {
        cancelAnimationFrame(exposureWheelPending.rafId);
      }
      exposureWheelPending.rafId = 0;
      exposureWheelPending.direction = null;
      exposureWheelGateRef.current = { lastStepAt: 0, direction: 0 };
      return;
    }

    const syncExposureAdjustModeFromHeldKeys = () => {
      const held = exposureKeysHeldRef.current;
      const next: FieldCameraExposureAdjustMode = held.iso
        ? 'iso'
        : held.aperture
          ? 'aperture'
          : held.shutter
            ? 'shutter'
            : null;
      exposureAdjustModeRef.current = next;
      setExposureAdjustMode(next);
    };

    const sceneLocked = () => {
      const el = surfaceRef.current;
      return Boolean(el && document.pointerLockElement === el);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!sceneLocked()) return;
      if (isEditableTarget(event.target) || isPhotoSwipeOpen()) return;
      const key = event.key.toLowerCase();
      if (!event.repeat && (key === '1' || key === '2' || key === '3')) {
        const held = exposureKeysHeldRef.current;
        if (key === '1') held.shutter = true;
        else if (key === '2') held.aperture = true;
        else held.iso = true;
        syncExposureAdjustModeFromHeldKeys();
        event.preventDefault();
        return;
      }
      const keys = keysRef.current;
      let handled = true;
      if (key === 'w' || key === 'arrowup') keys.forward = true;
      else if (key === 's' || key === 'arrowdown') keys.back = true;
      else if (key === 'a' || key === 'arrowleft') keys.left = true;
      else if (key === 'd' || key === 'arrowright') keys.right = true;
      else if (key === 'q') keys.raise = true;
      else if (key === 'e') keys.lower = true;
      else if (key === 'shift') keys.fast = true;
      else if (key === 'c') keys.crouch = true;
      else if (key === 'control') keys.crouch = true;
      else if (event.code === 'Space') {
        if (!event.repeat) {
          const pose = poseRef.current;
          const floorY = groundedFloorHover(keys.crouch);
          if (
            pose.hoverY <= floorY + GROUND_CONTACT_EPS
            && verticalVelocityRef.current <= 0
          ) {
            verticalVelocityRef.current = JUMP_VELOCITY;
          }
        }
        handled = true;
      } else handled = false;
      if (handled) event.preventDefault();
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === '1' || key === '2' || key === '3') {
        const held = exposureKeysHeldRef.current;
        if (key === '1') held.shutter = false;
        else if (key === '2') held.aperture = false;
        else held.iso = false;
        syncExposureAdjustModeFromHeldKeys();
      }
      const keys = keysRef.current;
      if (key === 'w' || key === 'arrowup') keys.forward = false;
      else if (key === 's' || key === 'arrowdown') keys.back = false;
      else if (key === 'a' || key === 'arrowleft') keys.left = false;
      else if (key === 'd' || key === 'arrowright') keys.right = false;
      else if (key === 'q') keys.raise = false;
      else if (key === 'e') keys.lower = false;
      else if (key === 'shift') keys.fast = false;
      else if (key === 'c') keys.crouch = false;
      else if (key === 'control') keys.crouch = false;
    };

    const onBlur = () => {
      keysRef.current = emptyKeys();
      exposureKeysHeldRef.current = { shutter: false, aperture: false, iso: false };
      exposureAdjustModeRef.current = null;
      setExposureAdjustMode(null);
      verticalVelocityRef.current = 0;
      stanceTweenRef.current = null;
      endApertureDrag();
      endFocusDrag();
      leftPressRef.current = {
        pending: false,
        startX: 0,
        startY: 0,
        dragging: false,
        wasLockedOnDown: false,
        pendingMove: 0,
      };
    };

    const onPointerLockChange = () => {
      const el = surfaceRef.current;
      const locked = Boolean(el && document.pointerLockElement === el);
      setPointerLocked(locked);
      if (locked) return;
      keysRef.current = emptyKeys();
      exposureKeysHeldRef.current = { shutter: false, aperture: false, iso: false };
      exposureAdjustModeRef.current = null;
      setExposureAdjustMode(null);
    };

    const requestSurfacePointerLock = () => {
      const el = surfaceRef.current;
      if (!el || document.pointerLockElement === el) return;
      const lock = el.requestPointerLock();
      if (lock && typeof lock.catch === 'function') {
        void lock.catch(() => undefined);
      }
    };

    const onDocumentMouseMove = (event: MouseEvent) => {
      const el = surfaceRef.current;
      const locked = Boolean(el && document.pointerLockElement === el);
      const middleHeld = (event.buttons & 4) !== 0;
      const leftHeld = (event.buttons & 1) !== 0;
      const apertureDrag = apertureDragRef.current;
      const focusDrag = focusDragRef.current;
      const leftPress = leftPressRef.current;

      if (leftPress.pending && !leftPress.dragging && leftHeld) {
        if (event.movementX !== 0 || event.movementY !== 0) {
          leftPress.pendingMove += Math.hypot(event.movementX, event.movementY);
        }
        const clientMove = Math.hypot(
          event.clientX - leftPress.startX,
          event.clientY - leftPress.startY,
        );
        if (
          Math.max(leftPress.pendingMove, clientMove) >= LEFT_CLICK_FOCUS_TAP_PX
        ) {
          leftPress.dragging = true;
          beginFocusDrag(leftPress.startY);
        }
      }

      if (focusDrag.active && leftHeld) {
        if (locked) {
          focusDrag.lockedMovementAccum += event.movementY;
          applyFocusDragOffset(focusDrag.lockedMovementAccum);
        } else {
          const totalDy = event.clientY - focusDrag.startClientY;
          focusDrag.totalMovement = Math.max(focusDrag.totalMovement, Math.abs(totalDy));
          applyFocusDragOffset(totalDy);
        }
        return;
      }

      if (focusDrag.active && !leftHeld) {
        endFocusDrag();
      }

      if (apertureDrag.active && middleHeld) {
        if (locked) {
          applyApertureDragDelta(event.movementY);
        } else {
          const dy = event.clientY - apertureDrag.lastClientY;
          apertureDrag.lastClientY = event.clientY;
          applyApertureDragDelta(dy);
        }
        return;
      }

      if (apertureDrag.active && !middleHeld) {
        endApertureDrag();
      }

      if (!el || !locked || leftPress.pending || focusDrag.active) return;
      applyLookDelta(event.movementX, event.movementY);
    };

    const onLockedWheel = (event: WheelEvent) => {
      const el = surfaceRef.current;
      if (!el || document.pointerLockElement !== el) return;
      event.preventDefault();
      applyWheelEvent(event);
    };

    const onContextMenu = (event: MouseEvent) => {
      const el = surfaceRef.current;
      if (!eventTargetInSurface(el, event.target)) return;
      event.preventDefault();
    };

    const onAuxClick = (event: MouseEvent) => {
      const el = surfaceRef.current;
      if (!eventTargetInSurface(el, event.target)) return;
      if (event.button === 1) event.preventDefault();
    };

    // Capture before the browser’s middle-click autoscroll (esp. on Windows).
    const onMiddleMouseDown = (event: MouseEvent) => {
      if (event.button !== 1) return;
      const el = surfaceRef.current;
      if (!eventTargetInSurface(el, event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      beginApertureDrag(event.clientY);
    };

    const onMiddleMouseUp = (event: MouseEvent) => {
      if (event.button !== 1) return;
      endApertureDrag();
    };

    const onLeftMouseDown = (event: MouseEvent) => {
      if (event.button !== 0) return;
      const el = surfaceRef.current;
      if (!eventTargetInSurface(el, event.target)) return;
      const wasLockedOnDown = document.pointerLockElement === el;
      leftPressRef.current = {
        pending: true,
        startX: event.clientX,
        startY: event.clientY,
        dragging: false,
        wasLockedOnDown,
        pendingMove: 0,
      };
    };

    const onLeftMouseUp = (event: MouseEvent) => {
      if (event.button !== 0) return;
      const leftPress = leftPressRef.current;
      if (leftPress.pending && !leftPress.dragging) {
        if (leftPress.wasLockedOnDown) {
          onCenterAutoFocusRef.current?.();
        } else {
          requestSurfacePointerLock();
        }
      }
      if (focusDragRef.current.active) {
        endFocusDrag();
      }
      leftPressRef.current = {
        pending: false,
        startX: 0,
        startY: 0,
        dragging: false,
        wasLockedOnDown: false,
        pendingMove: 0,
      };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('mousemove', onDocumentMouseMove);
    document.addEventListener('wheel', onLockedWheel, { passive: false });
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('auxclick', onAuxClick, true);
    document.addEventListener('mousedown', onMiddleMouseDown, true);
    document.addEventListener('mousedown', onLeftMouseDown, true);
    document.addEventListener('mouseup', onMiddleMouseUp);
    document.addEventListener('mouseup', onLeftMouseUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('mousemove', onDocumentMouseMove);
      document.removeEventListener('wheel', onLockedWheel);
      document.removeEventListener('contextmenu', onContextMenu, true);
      document.removeEventListener('auxclick', onAuxClick, true);
      document.removeEventListener('mousedown', onMiddleMouseDown, true);
      document.removeEventListener('mousedown', onLeftMouseDown, true);
      document.removeEventListener('mouseup', onMiddleMouseUp);
      document.removeEventListener('mouseup', onLeftMouseUp);
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    };
  }, [
    applyApertureDragDelta,
    applyFocusDragOffset,
    applyLookDelta,
    applyWheelEvent,
    beginApertureDrag,
    beginFocusDrag,
    enabled,
    endApertureDrag,
    endFocusDrag,
    surfaceRef,
  ]);

  useEffect(() => {
    if (!enabled) return;

    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const pose = poseRef.current;
      const keys = keysRef.current;
      const stick = stickRef.current;

      const cosYaw = Math.cos(pose.yaw);
      const sinYaw = Math.sin(pose.yaw);
      const forwardX = -cosYaw;
      const forwardZ = -sinYaw;
      const rightX = sinYaw;
      const rightZ = -cosYaw;

      let moveX = 0;
      let moveZ = 0;
      if (keys.forward) {
        moveX += forwardX;
        moveZ += forwardZ;
      }
      if (keys.back) {
        moveX -= forwardX;
        moveZ -= forwardZ;
      }
      if (keys.left) {
        moveX -= rightX;
        moveZ -= rightZ;
      }
      if (keys.right) {
        moveX += rightX;
        moveZ += rightZ;
      }
      if (stick.active) {
        moveX += forwardX * -stick.y + rightX * stick.x;
        moveZ += forwardZ * -stick.y + rightZ * stick.x;
      }

      const len = Math.hypot(moveX, moveZ);
      if (len > 1e-4) {
        const speed = (keys.fast ? MOVE_SPEED_FAST : MOVE_SPEED) * dt;
        applyPivotMove((moveX / len) * speed, (moveZ / len) * speed);
      }

      const manualHeight = keys.raise || keys.lower;
      if (manualHeight) {
        verticalVelocityRef.current = 0;
        stanceTweenRef.current = null;
        const dir = (keys.raise ? 1 : 0) + (keys.lower ? -1 : 0);
        if (dir !== 0) {
          const nextHover = clamp(
            pose.hoverY + dir * HOVER_SPEED * dt,
            CAMERA_HOVER_MIN,
            CAMERA_HOVER_MAX,
          );
          poseRef.current = { ...poseRef.current, hoverY: nextHover };
          onCameraHoverChange(nextHover);
        }
      } else {
        const stanceY = groundedFloorHover(keys.crouch);
        let hoverY = pose.hoverY;
        let vy = verticalVelocityRef.current;
        const jumpedAboveStance = hoverY > CAMERA_HOVER_DEFAULT + GROUND_CONTACT_EPS;
        const airborne = Math.abs(vy) > 1e-6 || jumpedAboveStance;

        if (airborne) {
          stanceTweenRef.current = null;
          vy -= GRAVITY * dt;
          hoverY += vy * dt;
          if (hoverY <= stanceY && vy <= 0) {
            hoverY = stanceY;
            vy = 0;
          }
        } else {
          vy = 0;
          hoverY = advanceGroundedStanceHeight(hoverY, stanceY, dt);
        }

        verticalVelocityRef.current = vy;
        if (Math.abs(hoverY - pose.hoverY) > 1e-5) {
          poseRef.current = { ...poseRef.current, hoverY };
          onCameraHoverChange(hoverY);
        }
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [advanceGroundedStanceHeight, applyPivotMove, enabled, onCameraHoverChange]);

  const onSurfacePointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (!enabled) return;
    if (isPhotoSwipeOpen()) return;
    const el = surfaceRef.current;
    if (!el) return;
    if (event.pointerType === 'mouse') {
      if (document.pointerLockElement === el && event.button === 2) {
        event.preventDefault();
        event.stopPropagation();
        onShutterRef.current?.();
      }
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;
    const isTouch = event.pointerType === 'touch' || event.pointerType === 'pen';

    if (isTouch && localX < rect.width * 0.5) {
      event.preventDefault();
      event.stopPropagation();
      el.setPointerCapture(event.pointerId);
      stickOriginRef.current = { x: localX, y: localY };
      stickRef.current = {
        active: true,
        x: 0,
        y: 0,
        pointerId: event.pointerId,
      };
      setStickVisual({
        originX: localX,
        originY: localY,
        knobX: localX,
        knobY: localY,
      });
      return;
    }

    if (isTouch) {
      event.preventDefault();
      event.stopPropagation();
      el.setPointerCapture(event.pointerId);
      lookRef.current = {
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
      };
      return;
    }

  }, [enabled, surfaceRef]);

  const onSurfacePointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (!enabled) return;
    const el = surfaceRef.current;
    if (!el) return;

    const stick = stickRef.current;
    if (stick.active && stick.pointerId === event.pointerId) {
      const rect = el.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      const localY = event.clientY - rect.top;
      const originX = stickOriginRef.current.x;
      const originY = stickOriginRef.current.y;
      const dx = localX - originX;
      const dy = localY - originY;
      const len = Math.hypot(dx, dy);
      const scale = len > STICK_RADIUS_PX ? STICK_RADIUS_PX / len : 1;
      const knx = originX + dx * scale;
      const kny = originY + dy * scale;
      stick.x = (dx * scale) / STICK_RADIUS_PX;
      stick.y = (dy * scale) / STICK_RADIUS_PX;
      setStickVisual({
        originX,
        originY,
        knobX: knx,
        knobY: kny,
      });
      return;
    }

    const look = lookRef.current;
    if (!look || look.pointerId !== event.pointerId) return;
    const dx = event.clientX - look.lastX;
    const dy = event.clientY - look.lastY;
    look.lastX = event.clientX;
    look.lastY = event.clientY;
    applyLookDelta(dx, dy);
  }, [applyLookDelta, enabled, surfaceRef]);

  const endSurfacePointer = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const el = surfaceRef.current;
    const stick = stickRef.current;
    if (stick.active && stick.pointerId === event.pointerId) {
      stickRef.current = { active: false, x: 0, y: 0, pointerId: -1 };
      setStickVisual(null);
    }
    if (lookRef.current?.pointerId === event.pointerId) {
      lookRef.current = null;
    }
    if (el?.hasPointerCapture(event.pointerId)) {
      el.releasePointerCapture(event.pointerId);
    }
  }, [surfaceRef]);

  const onSurfaceWheel = useCallback((event: ReactWheelEvent<HTMLElement>) => {
    if (!enabled) return;
    event.preventDefault();
    event.stopPropagation();
    applyWheelEvent(event.nativeEvent);
  }, [applyWheelEvent, enabled]);

  return {
    stickVisual,
    stickRadius: STICK_RADIUS_PX,
    pointerLocked,
    exposureAdjustMode,
    surfaceHandlers: {
      onPointerDown: onSurfacePointerDown,
      onPointerMove: onSurfacePointerMove,
      onPointerUp: endSurfacePointer,
      onPointerCancel: endSurfacePointer,
      onWheel: onSurfaceWheel,
    },
  };
}
