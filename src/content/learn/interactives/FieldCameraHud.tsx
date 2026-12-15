'use client';

import type { ReactNode } from 'react';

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

function Readout({
  label,
  value,
  onDec,
  onInc,
  decDisabled,
  incDisabled,
}: {
  label: string;
  value: string;
  onDec: () => void;
  onInc: () => void;
  decDisabled?: boolean;
  incDisabled?: boolean;
}) {
  return (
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
        title={label}
        className="min-w-[2.5rem] px-0.5 text-center transition-colors hover:text-white"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!incDisabled) onInc();
          else onDec();
        }}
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
  /** Which letterbox bar to render (first-person layout). */
  slot?: 'top' | 'bottom';
  /** Optional control nestled in the top letterbox (e.g. view toggle). */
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
  slot = 'bottom',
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

  if (variant === 'strip') {
    return (
      <div
        className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-center gap-x-4 gap-y-1 bg-black px-3 py-2"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <Readout
          label="Aperture"
          value={`f/${apertureFNumber}`}
          onDec={() => onApertureIndexChange(Math.max(0, apertureIndex - 1))}
          onInc={() => onApertureIndexChange(Math.min(APERTURE_F_STOPS.length - 1, apertureIndex + 1))}
          decDisabled={apertureIndex <= 0}
          incDisabled={apertureIndex >= APERTURE_F_STOPS.length - 1}
        />
        <Readout
          label="Shutter"
          value={shutterLabel}
          onDec={() => onShutterIndexChange(Math.max(0, shutterIndex - 1))}
          onInc={() => onShutterIndexChange(Math.min(FIELD_SHUTTER_LABELS.length - 1, shutterIndex + 1))}
          decDisabled={shutterIndex <= 0}
          incDisabled={shutterIndex >= FIELD_SHUTTER_LABELS.length - 1}
        />
        <Readout
          label="ISO"
          value={`ISO${iso}`}
          onDec={() => onIsoIndexChange(Math.max(0, isoIndex - 1))}
          onInc={() => onIsoIndexChange(Math.min(FIELD_ISO_STOPS.length - 1, isoIndex + 1))}
          decDisabled={isoIndex <= 0}
          incDisabled={isoIndex >= FIELD_ISO_STOPS.length - 1}
        />
        <Readout
          label="Focal length"
          value={`${Math.round(focalLength)}mm`}
          onDec={() => nudgeOrSetFocal(-1)}
          onInc={() => nudgeOrSetFocal(1)}
          decDisabled={focalLength <= FOCAL_LENGTH_LIMITS.min}
          incDisabled={focalLength >= FOCAL_LENGTH_LIMITS.max}
        />
        <div
          className="flex min-w-[7rem] items-center gap-2"
        >
          <span
            className="shrink-0 font-mono text-[11px] tabular-nums text-white/90 sm:text-xs"
          >
            {formatFocusMeters(focusMeters)}
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.001}
            value={focusT}
            aria-label="Focus distance"
            aria-valuetext={formatFocusMeters(focusMeters)}
            className="h-1 w-full min-w-[4rem] accent-white"
            onPointerDown={(event) => event.stopPropagation()}
            onChange={(event) => {
              onFocusMetersChange(
                metersFromFocusSliderT(Number(event.target.value), closestFocusM),
              );
            }}
          />
        </div>
      </div>
    );
  }

  if (slot === 'top') {
    return (
      <div
        className="pointer-events-auto z-20 flex w-full shrink-0 items-center gap-x-3 bg-black px-2 py-1.5"
        onPointerDown={(event) => event.stopPropagation()}
      >
        {leading}
        <div
          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1"
        >
          <Readout
            label="Aperture"
            value={`f/${apertureFNumber}`}
            onDec={() => onApertureIndexChange(Math.max(0, apertureIndex - 1))}
            onInc={() => onApertureIndexChange(Math.min(APERTURE_F_STOPS.length - 1, apertureIndex + 1))}
            decDisabled={apertureIndex <= 0}
            incDisabled={apertureIndex >= APERTURE_F_STOPS.length - 1}
          />
          <Readout
            label="Shutter"
            value={shutterLabel}
            onDec={() => onShutterIndexChange(Math.max(0, shutterIndex - 1))}
            onInc={() => onShutterIndexChange(Math.min(FIELD_SHUTTER_LABELS.length - 1, shutterIndex + 1))}
            decDisabled={shutterIndex <= 0}
            incDisabled={shutterIndex >= FIELD_SHUTTER_LABELS.length - 1}
          />
          <Readout
            label="ISO"
            value={`ISO${iso}`}
            onDec={() => onIsoIndexChange(Math.max(0, isoIndex - 1))}
            onInc={() => onIsoIndexChange(Math.min(FIELD_ISO_STOPS.length - 1, isoIndex + 1))}
            decDisabled={isoIndex <= 0}
            incDisabled={isoIndex >= FIELD_ISO_STOPS.length - 1}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className="pointer-events-auto z-20 flex w-full shrink-0 items-center gap-x-4 bg-black px-2 py-1.5"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <Readout
        label="Focal length"
        value={`${Math.round(focalLength)}mm`}
        onDec={() => nudgeOrSetFocal(-1)}
        onInc={() => nudgeOrSetFocal(1)}
        decDisabled={focalLength <= FOCAL_LENGTH_LIMITS.min}
        incDisabled={focalLength >= FOCAL_LENGTH_LIMITS.max}
      />
      <div
        className="flex min-w-0 flex-1 items-center gap-2"
      >
        <span
          className="shrink-0 font-mono text-[11px] tabular-nums text-white/90 sm:text-xs"
        >
          {formatFocusMeters(focusMeters)}
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.001}
          value={focusT}
          aria-label="Focus distance"
          aria-valuetext={formatFocusMeters(focusMeters)}
          className="h-1 max-w-[12rem] min-w-[5rem] flex-1 accent-white"
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => {
            onFocusMetersChange(
              metersFromFocusSliderT(Number(event.target.value), closestFocusM),
            );
          }}
        />
      </div>
    </div>
  );
}
