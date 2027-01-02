export const LEARN_SIDEBAR_COLLAPSE_BELOW_PX = 200;
export const LEARN_SIDEBAR_MAX_PX = 420;
export const LEARN_SIDEBAR_STORAGE_KEY = 'cpg-learn-sidebar-v1';

export function getDefaultLearnSidebarWidth(): number {
  if (typeof window === 'undefined') {
    return 256;
  }
  return window.matchMedia('(min-width: 1024px)').matches ? 256 : 224;
}

export type LearnSidebarLayoutState = {
  collapsed: boolean;
  width: number;
};

export function readLearnSidebarLayout(): LearnSidebarLayoutState | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(LEARN_SIDEBAR_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<LearnSidebarLayoutState>;
    if (typeof parsed.collapsed !== 'boolean' || typeof parsed.width !== 'number') {
      return null;
    }
    const width = Math.min(
      LEARN_SIDEBAR_MAX_PX,
      Math.max(LEARN_SIDEBAR_COLLAPSE_BELOW_PX, parsed.width),
    );
    return { collapsed: parsed.collapsed, width };
  } catch {
    return null;
  }
}

export function writeLearnSidebarLayout(state: LearnSidebarLayoutState): void {
  try {
    window.localStorage.setItem(LEARN_SIDEBAR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // quota, private mode, etc.
  }
}
