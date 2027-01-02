import { describe, expect, it } from 'vitest';

import {
  getDefaultLearnSidebarWidth,
  LEARN_SIDEBAR_COLLAPSE_BELOW_PX,
  LEARN_SIDEBAR_MAX_PX,
} from './sidebarLayout';

describe('getDefaultLearnSidebarWidth', () => {
  it('returns 256 on large breakpoints', () => {
    vi.stubGlobal('window', {
      matchMedia: (query: string) => ({
        matches: query.includes('1024'),
      }),
    });
    expect(getDefaultLearnSidebarWidth()).toBe(256);
    vi.unstubAllGlobals();
  });

  it('returns 224 below large breakpoints', () => {
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
    });
    expect(getDefaultLearnSidebarWidth()).toBe(224);
    vi.unstubAllGlobals();
  });
});

describe('sidebar layout constants', () => {
  it('uses a 200px collapse threshold', () => {
    expect(LEARN_SIDEBAR_COLLAPSE_BELOW_PX).toBe(200);
  });

  it('caps max width', () => {
    expect(LEARN_SIDEBAR_MAX_PX).toBeGreaterThan(256);
  });
});
