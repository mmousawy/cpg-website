'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

import {
  APERTURE_F_STOPS,
  FOCAL_LENGTH_LIMITS,
  formatFocusMeters,
  focusSliderTFromMeters,
  metersFromFocusSliderT,
  minFocusMeters,
} from './thinLensSceneShared';
import {
  FIELD_ISO_STOPS,
  FIELD_SHUTTER_LABELS,
} from './fieldCameraExposure';
import { focalLengthZoomStepMm } from './useAnimatedFocalLength';

const DRAG_THRESHOLD_PX = 4;
const VERTICAL_SLIDER_HEIGHT_PX = 120;

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

function HudField({
  label,
  value,
  t,
  onTChange,
  onDec,
  onInc,
  decDisabled,
  incDisabled,
}: {
  label: string;
  value: string;
  /** Normalized 0–1 position; 1 is the top of the vertical slider. */
  t: number;
  onTChange: (nextT: number) => void;
  onDec: () => void;
  onInc: () => void;
  decDisabled?: boolean;
  incDisabled?: boolean;
}) {
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startT: number;
    moved: boolean;
  } | null>(null);
  const onTChangeRef = useRef(onTChange);
  onTChangeRef.current = onTChange;
  const onIncRef = useRef(onInc);
  onIncRef.current = onInc;
  const onDecRef = useRef(onDec);
  onDecRef.current = onDec;
  const incDisabledRef = useRef(incDisabled);
  incDisabledRef.current = incDisabled;

  const finishDrag = useCallback((pointerId: number) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (!drag.moved && !incDisabledRef.current) onIncRef.current();
    else if (!drag.moved && incDisabledRef.current) onDecRef.current();
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.abs(dy) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      onTChangeRef.current(clamp01(drag.startT + (-dy / VERTICAL_SLIDER_HEIGHT_PX)));
    };
    const onUp = (event: PointerEvent) => {
      finishDrag(event.pointerId);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dragging, finishDrag]);

  return (
    <div
      className="relative flex flex-col items-center gap-0.5"
    >
      <span
        className="whitespace-nowrap font-mono text-[9px] uppercase tracking-[0.08em] text-white/45"
      >
        {label}
      </span>
      <div
        className="flex items-center gap-0.5 font-mono text-[11px] tabular-nums tracking-wide text-white/90 sm:text-xs"
      >
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          disabled={decDisabled}
          className="px-0.5 text-white/35 transition-colors hover:text-white disabled:opacity-20"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onDec();
          }}
        >
          ‹
        </button>
        <button
          type="button"
          aria-label={label}
          title={`${label}: drag up or down`}
          className="min-w-[2.75rem] cursor-ns-resize touch-none px-0.5 text-center transition-colors hover:text-white"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            try {
              event.currentTarget.setPointerCapture(event.pointerId);
            } catch {
              // Capture can fail if the pointer is already released.
            }
            dragRef.current = {
              pointerId: event.pointerId,
              startY: event.clientY,
              startT: t,
              moved: false,
            };
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            const dy = event.clientY - drag.startY;
            if (!drag.moved && Math.abs(dy) < DRAG_THRESHOLD_PX) return;
            drag.moved = true;
            setDragging(true);
            onTChange(clamp01(drag.startT + (-dy / VERTICAL_SLIDER_HEIGHT_PX)));
          }}
          onPointerUp={(event) => finishDrag(event.pointerId)}
          onPointerCancel={(event) => finishDrag(event.pointerId)}
        >
          {value}
        </button>
        <button
          type="button"
          aria-label={`Increase ${label}`}
          disabled={incDisabled}
          className="px-0.5 text-white/35 transition-colors hover:text-white disabled:opacity-20"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onInc();
          }}
        >
          ›
        </button>
      </div>
      {dragging ? (
        <div
          className="pointer-events-none absolute bottom-[calc(100%+0.35rem)] left-1/2 z-30 flex -translate-x-1/2 flex-col items-center"
          aria-hidden
        >
          <div
            className="relative h-[7.5rem] w-5 rounded-full border border-white/25 bg-black/75 shadow-lg"
          >
            <div
              className="absolute inset-x-1.5 bottom-2 top-2 rounded-full bg-white/15"
            />
            <div
              className="absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-white shadow"
              style={{
                bottom: `calc(0.5rem + ${clamp01(t)} * (100% - 1.25rem))`,
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export type FieldCameraHudProps = {
  apertureIndex: number;
  onApertureIndexChange: (index: number) => void;
  shutterIndex: number;
  onShutterIndexChange: (index: number) => void;
  isoIndex: number;
  onIsoIndexChange: (index: number) => void;
  focalLength: number;
  onFocalLengthChange: (mm: number) => void;
  /** When set, readout steppers nudge the animated zoom target. */
  onFocalLengthNudge?: (deltaMm: number) => void;
  focusMeters: number | null;
  onFocusMetersChange: (meters: number | null) => void;
  /** Compact strip for third-person (no letterbox). */
  variant?: 'letterbox' | 'strip';
  /** Optional control nestled in the letterbox bar (e.g. view toggle). */
  leading?: ReactNode;
};

export default function FieldCameraHud({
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
  variant = 'letterbox',
  leading,
}: FieldCameraHudProps) {
  const clampFocal = (mm: number) => (
    Math.min(FOCAL_LENGTH_LIMITS.max, Math.max(FOCAL_LENGTH_LIMITS.min, mm))
  );
  const focalStepMm = focalLengthZoomStepMm(focalLength);
  const nudgeOrSetFocal = (direction: 1 | -1) => {
    const delta = direction * focalStepMm;
    if (onFocalLengthNudge) {
      onFocalLengthNudge(delta);
      return;
    }
    onFocalLengthChange(clampFocal(focalLength + delta));
  };
  const apertureFNumber = APERTURE_F_STOPS[apertureIndex] ?? APERTURE_F_STOPS[0];
  const shutterLabel = FIELD_SHUTTER_LABELS[shutterIndex] ?? FIELD_SHUTTER_LABELS[0];
  const iso = FIELD_ISO_STOPS[isoIndex] ?? FIELD_ISO_STOPS[0];
  const closestFocusM = minFocusMeters(focalLength);
  const focusT = focusSliderTFromMeters(focusMeters, closestFocusM);
  const apertureMax = Math.max(APERTURE_F_STOPS.length - 1, 1);
  const shutterMax = Math.max(FIELD_SHUTTER_LABELS.length - 1, 1);
  const isoMax = Math.max(FIELD_ISO_STOPS.length - 1, 1);
  const focalSpan = Math.max(FOCAL_LENGTH_LIMITS.max - FOCAL_LENGTH_LIMITS.min, 1);

  const apertureField = (
    <HudField
      label="Aperture"
      value={`f/${apertureFNumber}`}
      t={apertureIndex / apertureMax}
      onTChange={(nextT) => {
        onApertureIndexChange(Math.round(nextT * apertureMax));
      }}
      onDec={() => onApertureIndexChange(Math.max(0, apertureIndex - 1))}
      onInc={() => onApertureIndexChange(Math.min(APERTURE_F_STOPS.length - 1, apertureIndex + 1))}
      decDisabled={apertureIndex <= 0}
      incDisabled={apertureIndex >= APERTURE_F_STOPS.length - 1}
    />
  );
  const shutterField = (
    <HudField
      label="Shutter"
      value={shutterLabel}
      t={shutterIndex / shutterMax}
      onTChange={(nextT) => {
        onShutterIndexChange(Math.round(nextT * shutterMax));
      }}
      onDec={() => onShutterIndexChange(Math.max(0, shutterIndex - 1))}
      onInc={() => onShutterIndexChange(Math.min(FIELD_SHUTTER_LABELS.length - 1, shutterIndex + 1))}
      decDisabled={shutterIndex <= 0}
      incDisabled={shutterIndex >= FIELD_SHUTTER_LABELS.length - 1}
    />
  );
  const isoField = (
    <HudField
      label="ISO"
      value={`ISO${iso}`}
      t={isoIndex / isoMax}
      onTChange={(nextT) => {
        onIsoIndexChange(Math.round(nextT * isoMax));
      }}
      onDec={() => onIsoIndexChange(Math.max(0, isoIndex - 1))}
      onInc={() => onIsoIndexChange(Math.min(FIELD_ISO_STOPS.length - 1, isoIndex + 1))}
      decDisabled={isoIndex <= 0}
      incDisabled={isoIndex >= FIELD_ISO_STOPS.length - 1}
    />
  );
  const focalField = (
    <HudField
      label="Focal length"
      value={`${Math.round(focalLength)}mm`}
      t={(focalLength - FOCAL_LENGTH_LIMITS.min) / focalSpan}
      onTChange={(nextT) => {
        onFocalLengthChange(clampFocal(
          FOCAL_LENGTH_LIMITS.min + nextT * focalSpan,
        ));
      }}
      onDec={() => nudgeOrSetFocal(-1)}
      onInc={() => nudgeOrSetFocal(1)}
      decDisabled={focalLength <= FOCAL_LENGTH_LIMITS.min}
      incDisabled={focalLength >= FOCAL_LENGTH_LIMITS.max}
    />
  );
  const focusField = (
    <HudField
      label="Focus"
      value={formatFocusMeters(focusMeters)}
      t={focusT}
      onTChange={(nextT) => {
        onFocusMetersChange(metersFromFocusSliderT(nextT, closestFocusM));
      }}
      onDec={() => {
        onFocusMetersChange(metersFromFocusSliderT(Math.max(0, focusT - 0.02), closestFocusM));
      }}
      onInc={() => {
        onFocusMetersChange(metersFromFocusSliderT(Math.min(1, focusT + 0.02), closestFocusM));
      }}
      decDisabled={focusT <= 0}
      incDisabled={focusT >= 1}
    />
  );

  if (variant === 'strip') {
    return (
      <div
        className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-end gap-x-3 gap-y-1 bg-black px-3 py-2"
        onPointerDown={(event) => event.stopPropagation()}
      >
        {apertureField}
        {shutterField}
        {isoField}
        {focalField}
        {focusField}
      </div>
    );
  }

  return (
    <div
      className="pointer-events-auto z-20 flex w-full shrink-0 flex-wrap items-end gap-x-3 gap-y-1.5 bg-black px-2 py-1.5"
      onPointerDown={(event) => event.stopPropagation()}
    >
      {leading ? (
        <div
          className="flex shrink-0 items-center self-center"
        >
          {leading}
        </div>
      ) : null}
      <div
        className="flex min-w-0 flex-1 flex-wrap items-end gap-x-3 gap-y-1.5"
      >
        {apertureField}
        {shutterField}
        {isoField}
        {focalField}
        {focusField}
      </div>
    </div>
  );
}
