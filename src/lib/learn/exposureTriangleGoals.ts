import type { LearnFocusPlane } from '@/lib/learn/focusPlane';
import { SHARP_BIRDS_SHUTTER_SEC } from '@/lib/learn/shutterMotionBlur';

import { LEARN_OPTIMAL_APERTURE_INDEX } from './apertureFocus';

/** f/2.8 and wider in the learn aperture slider (indices 0–2). */
export const LEARN_WIDE_APERTURE_MAX_INDEX = 2;

/** Shutter at this speed or slower starts to smooth fast-moving water. */
export const WATERFALL_SILK_SHUTTER_SEC = 1 / 15;

export type ExposureTriangleGoalId = 'balanced' | 'shallow-dof' | 'waterfall-silk';

export type ExposureTriangleGoal = {
  id: ExposureTriangleGoalId;
  title: string;
  description: string;
};

export const EXPOSURE_TRIANGLE_GOALS: readonly ExposureTriangleGoal[] = [
  {
    id: 'balanced',
    title: 'Balanced histogram',
    description: 'Neutral brightness with highlights and shadows off the edges. Sharp birds and a practical aperture.',
  },
  {
    id: 'shallow-dof',
    title: 'Blur the background',
    description: 'Wide aperture on the foreground figure with a soft background, while exposure stays balanced.',
  },
  {
    id: 'waterfall-silk',
    title: 'Silky waterfall',
    description: 'Long shutter to smooth the waterfall on a balanced exposure.',
  },
] as const;

export type ExposureChecklistItem = {
  id: string;
  label: string;
  ok: boolean;
};

export type ExposureChecklistInput = {
  exposureHint: string;
  fIndex: number;
  shutterSec: number;
  iso: number;
  focusPlane: LearnFocusPlane;
};

function exposureTone(hint: string): 'ok' | 'warn' {
  return hint === 'Near a neutral baseline' ? 'ok' : 'warn';
}

function highlightsOk(hint: string): boolean {
  return !/white|too bright|highlights clipping/i.test(hint);
}

function shadowsOk(hint: string): boolean {
  return !/black|too dark|shadows clipping/i.test(hint);
}

function balancedExposureRows(input: ExposureChecklistInput): ExposureChecklistItem[] {
  const tone = exposureTone(input.exposureHint);
  return [
    {
      id: 'highlights',
      label: 'Highlights not clipped to white.',
      ok: highlightsOk(input.exposureHint),
    },
    {
      id: 'shadows',
      label: 'Shadows not clipped to black.',
      ok: shadowsOk(input.exposureHint),
    },
    {
      id: 'neutral',
      label: 'Near a neutral baseline.',
      ok: tone === 'ok',
    },
  ];
}

function isoClean(iso: number): boolean {
  return iso <= 800;
}

/** Checklist rows for the active creative goal. */
export function exposureChecklistForGoal(
  goal: ExposureTriangleGoalId,
  input: ExposureChecklistInput,
): ExposureChecklistItem[] {
  const shared = balancedExposureRows(input);

  if (goal === 'balanced') {
    return [
      ...shared,
      {
        id: 'birds-sharp',
        label: 'Birds sharp at 1/500 or faster.',
        ok: input.shutterSec <= SHARP_BIRDS_SHUTTER_SEC,
      },
      {
        id: 'iso-clean',
        label: 'ISO 800 or lower.',
        ok: isoClean(input.iso),
      },
      {
        id: 'no-diffraction',
        label: 'f/8 or wider without diffraction blur.',
        ok: input.fIndex <= LEARN_OPTIMAL_APERTURE_INDEX,
      },
    ];
  }

  if (goal === 'shallow-dof') {
    const wideAperture = input.fIndex <= LEARN_WIDE_APERTURE_MAX_INDEX;
    return [
      ...shared,
      {
        id: 'wide-aperture',
        label: 'f/2.8 or wider (wide open).',
        ok: wideAperture,
      },
      {
        id: 'soft-background',
        label: 'Background soft while the foreground stays sharp.',
        ok: wideAperture && input.focusPlane === 'foreground',
      },
      {
        id: 'iso-clean',
        label: 'ISO 800 or lower.',
        ok: isoClean(input.iso),
      },
    ];
  }

  return [
    ...shared,
    {
      id: 'long-shutter',
      label: 'Shutter 1/15 s or slower for silky motion.',
      ok: input.shutterSec >= WATERFALL_SILK_SHUTTER_SEC,
    },
    {
      id: 'iso-clean',
      label: 'ISO 800 or lower.',
      ok: isoClean(input.iso),
    },
  ];
}
