'use client';

import { useEffect, useRef, useState } from 'react';

import { layeredPhotoSceneColors as sceneColors } from './layeredPhotoSceneColors';
import { FOCUS_MARK_GREEN_MS, FOCUS_MARK_STROKE } from './LayeredPhotoScene';
import type { FieldCameraExposureAdjustMode } from './useFieldCameraLocomotion';
import { formatFocusMeters } from './thinLensSceneShared';

export type FieldCameraAfPick = {
  /** 0–1 of viewfinder width. */
  x: number;
  /** 0–1 of viewfinder height. */
  y: number;
  /** True when a usable subject or the sky was hit. */
  locked: boolean;
  /** Bumps on every auto-focus so the square can retrigger. */
  id: number;
};

type FocusMarkPhase = 'white' | 'green' | 'red' | 'hidden';

/** Hide exposure readouts this long after they last changed. */
const EXPOSURE_OSD_HIDE_MS = 1000;
/** Field-camera AF square clears sooner than the exposure-triangle mark. */
const VIEWFINDER_AF_HIDE_MS = 900;
const PLUS_ARM_PX = 20;
const PLUS_THICK_PX = 2;
const PLUS_OPACITY = 0.7;
/** Larger than the exposure-triangle mark so it reads on the live meadow. */
const VIEWFINDER_FOCUS_MARK_SIZE = 52;
const FOCUS_MARK_OPACITY = 0.72;
/** Gap between the pill stack and the top edge of the AF square. */
const EXPOSURE_OSD_GAP_PX = 6;
const EXPOSURE_OSD_PILL_GAP_PX = 4;
/** Even hairline so all four sides keep the same weight. */
const OSD_SHADOW =
  'drop-shadow(0 0 0.5px rgb(0 0 0 / 0.85)) drop-shadow(0 0 0.5px rgb(255 255 255 / 0.35))';

type FieldCameraViewfinderOverlayProps = {
  focalLength: number;
  /** Current f-number (e.g. 5.6) — shown in the OSD when aperture changes. */
  apertureFNumber: number;
  focusMeters: number | null;
  shutterLabel: string;
  iso: number;
  exposureAdjustMode: FieldCameraExposureAdjustMode;
  afPick: FieldCameraAfPick | null;
  focusSettled: boolean;
};

function ViewfinderOsdPill({ children }: { children: string }) {
  return (
    <span
      className="whitespace-nowrap rounded-full bg-black/50 px-2.5 py-0.5 text-center text-[13px] font-medium tabular-nums tracking-wide text-white/95"
      style={{
        fontFamily: 'var(--font-roboto), Roboto, ui-sans-serif, sans-serif',
      }}
    >
      {children}
    </span>
  );
}

function snap(value: number) {
  return Math.round(value);
}

function focusMetersOsdLabel(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) {
    return '∞';
  }
  return formatFocusMeters(meters);
}

export default function FieldCameraViewfinderOverlay({
  focalLength,
  apertureFNumber,
  focusMeters,
  shutterLabel,
  iso,
  exposureAdjustMode,
  afPick,
  focusSettled,
}: FieldCameraViewfinderOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [showFocalLength, setShowFocalLength] = useState(false);
  const [showAperture, setShowAperture] = useState(false);
  const [showFocusDistance, setShowFocusDistance] = useState(false);
  const [showShutter, setShowShutter] = useState(false);
  const [showIso, setShowIso] = useState(false);
  const lastFocalLengthRef = useRef<number | null>(null);
  const lastApertureRef = useRef<number | null>(null);
  const lastFocusMetersRef = useRef<number | null | undefined>(undefined);
  const lastShutterLabelRef = useRef<string | null>(null);
  const lastIsoRef = useRef<number | null>(null);
  const [focusPhase, setFocusPhase] = useState<FocusMarkPhase>('hidden');
  const awaitingGreenPickIdRef = useRef<number | null>(null);

  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const previous = lastFocalLengthRef.current;
    lastFocalLengthRef.current = focalLength;
    if (previous === null || previous === focalLength) return;
    setShowFocalLength(true);
    const hide = window.setTimeout(() => setShowFocalLength(false), EXPOSURE_OSD_HIDE_MS);
    return () => window.clearTimeout(hide);
  }, [focalLength]);

  useEffect(() => {
    const previous = lastApertureRef.current;
    lastApertureRef.current = apertureFNumber;
    if (previous === null || previous === apertureFNumber) return;
    setShowAperture(true);
    const hide = window.setTimeout(() => setShowAperture(false), EXPOSURE_OSD_HIDE_MS);
    return () => window.clearTimeout(hide);
  }, [apertureFNumber]);

  useEffect(() => {
    const previous = lastFocusMetersRef.current;
    lastFocusMetersRef.current = focusMeters;
    if (previous === undefined) return;
    if (previous === focusMeters) return;
    setShowFocusDistance(true);
    const hide = window.setTimeout(() => setShowFocusDistance(false), EXPOSURE_OSD_HIDE_MS);
    return () => window.clearTimeout(hide);
  }, [focusMeters]);

  useEffect(() => {
    const previous = lastShutterLabelRef.current;
    lastShutterLabelRef.current = shutterLabel;
    if (previous === null || previous === shutterLabel) return;
    setShowShutter(true);
    const hide = window.setTimeout(() => setShowShutter(false), EXPOSURE_OSD_HIDE_MS);
    return () => window.clearTimeout(hide);
  }, [shutterLabel]);

  useEffect(() => {
    const previous = lastIsoRef.current;
    lastIsoRef.current = iso;
    if (previous === null || previous === iso) return;
    setShowIso(true);
    const hide = window.setTimeout(() => setShowIso(false), EXPOSURE_OSD_HIDE_MS);
    return () => window.clearTimeout(hide);
  }, [iso]);

  const showShutterOsd = showShutter || exposureAdjustMode === 'shutter';
  const showApertureOsd = showAperture || exposureAdjustMode === 'aperture';
  const showIsoOsd = showIso || exposureAdjustMode === 'iso';

  useEffect(() => {
    if (!afPick || afPick.id === 0) return;
    setFocusPhase('white');
    if (!afPick.locked) {
      awaitingGreenPickIdRef.current = null;
      const showRed = window.setTimeout(() => {
        setFocusPhase('red');
      }, FOCUS_MARK_GREEN_MS);
      const hide = window.setTimeout(() => setFocusPhase('hidden'), VIEWFINDER_AF_HIDE_MS);
      return () => {
        window.clearTimeout(showRed);
        window.clearTimeout(hide);
      };
    }
    awaitingGreenPickIdRef.current = afPick.id;
    return undefined;
  }, [afPick]);

  useEffect(() => {
    const awaitingId = awaitingGreenPickIdRef.current;
    if (awaitingId === null || !focusSettled || !afPick || afPick.id !== awaitingId) {
      return;
    }
    awaitingGreenPickIdRef.current = null;
    setFocusPhase('green');
    const hide = window.setTimeout(() => setFocusPhase('hidden'), VIEWFINDER_AF_HIDE_MS);
    return () => window.clearTimeout(hide);
  }, [afPick, focusSettled]);

  const squareStroke =
    focusPhase === 'red'
      ? sceneColors.focusMarkFailed
      : focusPhase === 'green'
        ? sceneColors.focusMarkLocked
        : sceneColors.focusMark;

  const cx = snap(size.w / 2);
  const cy = snap(size.h / 2);
  const plusHalf = PLUS_ARM_PX / 2;
  const plusHalfThick = PLUS_THICK_PX / 2;
  const markHalf = VIEWFINDER_FOCUS_MARK_SIZE / 2;
  const markCx = afPick ? snap(afPick.x * size.w) : 0;
  const markCy = afPick ? snap(afPick.y * size.h) : 0;
  const afSquareVisible = Boolean(afPick && focusPhase !== 'hidden');
  const osdAnchorX = afSquareVisible ? markCx : cx;
  const osdAnchorY = afSquareVisible ? markCy : cy;
  const osdStackBottom = osdAnchorY - markHalf - EXPOSURE_OSD_GAP_PX;
  const showViewfinderOsd = showFocalLength
    || showApertureOsd
    || showFocusDistance
    || showShutterOsd
    || showIsoOsd;

  return (
    <div
      ref={overlayRef}
      className="pointer-events-none absolute inset-0 z-[12]"
      aria-hidden
    >
      {size.w > 0 && size.h > 0 ? (
        <svg
          className="absolute left-0 top-0"
          viewBox={`0 0 ${size.w} ${size.h}`}
          width={size.w}
          height={size.h}
        >
          <g
            opacity={PLUS_OPACITY}
            style={{ filter: OSD_SHADOW }}
            shapeRendering="crispEdges"
          >
            <rect
              x={cx - plusHalfThick}
              y={cy - plusHalf}
              width={PLUS_THICK_PX}
              height={PLUS_ARM_PX}
              fill="#ffffff"
            />
            <rect
              x={cx - plusHalf}
              y={cy - plusHalfThick}
              width={PLUS_ARM_PX}
              height={PLUS_THICK_PX}
              fill="#ffffff"
            />
          </g>
          {afPick && focusPhase !== 'hidden' ? (
            <g
              data-focus-mark={focusPhase}
              opacity={FOCUS_MARK_OPACITY}
              style={{ filter: OSD_SHADOW }}
              shapeRendering="crispEdges"
            >
              <rect
                x={markCx - markHalf}
                y={markCy - markHalf}
                width={VIEWFINDER_FOCUS_MARK_SIZE}
                height={FOCUS_MARK_STROKE}
                fill={squareStroke}
              />
              <rect
                x={markCx - markHalf}
                y={markCy + markHalf - FOCUS_MARK_STROKE}
                width={VIEWFINDER_FOCUS_MARK_SIZE}
                height={FOCUS_MARK_STROKE}
                fill={squareStroke}
              />
              <rect
                x={markCx - markHalf}
                y={markCy - markHalf}
                width={FOCUS_MARK_STROKE}
                height={VIEWFINDER_FOCUS_MARK_SIZE}
                fill={squareStroke}
              />
              <rect
                x={markCx + markHalf - FOCUS_MARK_STROKE}
                y={markCy - markHalf}
                width={FOCUS_MARK_STROKE}
                height={VIEWFINDER_FOCUS_MARK_SIZE}
                fill={squareStroke}
              />
            </g>
          ) : null}
        </svg>
      ) : null}
      {showViewfinderOsd ? (
        <div
          className="absolute flex flex-col-reverse items-center"
          style={{
            left: osdAnchorX,
            top: osdStackBottom,
            transform: 'translate(-50%, -100%)',
            gap: EXPOSURE_OSD_PILL_GAP_PX,
          }}
        >
          {showFocalLength ? (
            <ViewfinderOsdPill>
              {`${Math.round(focalLength)}mm`}
            </ViewfinderOsdPill>
          ) : null}
          {showApertureOsd ? (
            <ViewfinderOsdPill>
              {`f/${apertureFNumber}`}
            </ViewfinderOsdPill>
          ) : null}
          {showShutterOsd ? (
            <ViewfinderOsdPill>
              {shutterLabel}
            </ViewfinderOsdPill>
          ) : null}
          {showIsoOsd ? (
            <ViewfinderOsdPill>
              {`ISO ${iso}`}
            </ViewfinderOsdPill>
          ) : null}
          {showFocusDistance ? (
            <ViewfinderOsdPill>
              {focusMetersOsdLabel(focusMeters)}
            </ViewfinderOsdPill>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
