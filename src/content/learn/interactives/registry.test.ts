import { describe, expect, it } from 'vitest';

import { learnInteractiveCatalog } from './catalog';
import {
  isLearnInteractiveId,
  learnInteractiveIds,
  learnInteractives,
} from './registry';

describe('learn interactives registry', () => {
  it('maps every id to a component', () => {
    for (const id of learnInteractiveIds) {
      expect(isLearnInteractiveId(id)).toBe(true);
      expect(learnInteractives[id]).toBeDefined();
    }
  });

  it('rejects unknown ids', () => {
    expect(isLearnInteractiveId('not-real')).toBe(false);
  });

  it('lists every registry id in the public catalog', () => {
    const catalogIds = learnInteractiveCatalog.map((entry) => entry.id).sort();
    expect(catalogIds).toEqual([...learnInteractiveIds].sort());
  });

  it('marks unfinished labs as coming soon', () => {
    expect(learnInteractiveCatalog.find((entry) => entry.id === 'thin-lens-rays')?.comingSoon)
      .toBe(true);
  });

  it('declares a screenshot for each catalog entry', () => {
    for (const entry of learnInteractiveCatalog) {
      expect(entry.screenshot.src).toMatch(/^\/learn\/screenshots\/.+\.(svg|webp|png|jpe?g)$/i);
      expect(entry.screenshot.alt.length).toBeGreaterThan(0);
    }
  });
});
