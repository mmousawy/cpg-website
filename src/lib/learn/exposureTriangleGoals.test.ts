import { describe, expect, it } from 'vitest';

import { exposureChecklistForGoal } from './exposureTriangleGoals';

const neutralHint = 'Near a neutral baseline';

const baseBalanced = {
  exposureHint: neutralHint,
  fIndex: 2,
  shutterSec: 1 / 1000,
  iso: 200,
  focusPlane: 'foreground' as const,
};

describe('exposureChecklistForGoal', () => {
  it('balanced goal keeps birds, ISO, and diffraction rows', () => {
    const rows = exposureChecklistForGoal('balanced', baseBalanced);
    expect(rows.map((r) => r.id)).toEqual([
      'highlights',
      'shadows',
      'neutral',
      'birds-sharp',
      'iso-clean',
      'no-diffraction',
    ]);
    expect(rows.every((r) => r.ok)).toBe(true);
  });

  it('shallow-dof requires wide aperture and foreground focus', () => {
    const ok = exposureChecklistForGoal('shallow-dof', {
      ...baseBalanced,
      fIndex: 2,
      focusPlane: 'foreground',
    });
    expect(ok.find((r) => r.id === 'soft-background')?.ok).toBe(true);

    const wrongPlane = exposureChecklistForGoal('shallow-dof', {
      ...baseBalanced,
      fIndex: 0,
      focusPlane: 'far',
    });
    expect(wrongPlane.find((r) => r.id === 'soft-background')?.ok).toBe(false);
  });

  it('waterfall-silk requires a slow shutter', () => {
    const fast = exposureChecklistForGoal('waterfall-silk', {
      ...baseBalanced,
      shutterSec: 1 / 500,
    });
    expect(fast.find((r) => r.id === 'long-shutter')?.ok).toBe(false);

    const slow = exposureChecklistForGoal('waterfall-silk', {
      ...baseBalanced,
      shutterSec: 1 / 15,
    });
    expect(slow.find((r) => r.id === 'long-shutter')?.ok).toBe(true);
  });
});
