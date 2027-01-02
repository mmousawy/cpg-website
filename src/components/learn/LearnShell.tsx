'use client';

import clsx from 'clsx';
import { usePathname } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type TransitionEvent as ReactTransitionEvent,
} from 'react';

import { routes } from '@/config/routes';
import {
  getDefaultLearnSidebarWidth,
  LEARN_SIDEBAR_COLLAPSE_BELOW_PX,
  LEARN_SIDEBAR_MAX_PX,
  readLearnSidebarLayout,
  writeLearnSidebarLayout,
  type LearnSidebarLayoutState,
} from '@/lib/learn/sidebarLayout';
import { learnLessonSlugFromPath } from '@/lib/learn/lessonPath';

import PanelLeftOpenIcon from 'public/icons/panel-left-open.svg';

import LearnSidebarChrome from './LearnSidebarChrome';
import LearnMobileOutlineSheet, {
  type LearnMobileOutlineView,
} from './LearnMobileOutlineSheet';
import LearnSidebar from './LearnSidebar';
import { LearnTopicsContext } from './LearnTopicsContext';

type LearnShellProps = {
  children: ReactNode;
};

const SIDEBAR_WIDTH_MS = 300;

function initialSidebarLayout(): LearnSidebarLayoutState {
  return {
    collapsed: false,
    width: getDefaultLearnSidebarWidth(),
  };
}

export default function LearnShell({ children }: LearnShellProps) {
  const pathname = usePathname();
  const activeLessonSlug = learnLessonSlugFromPath(pathname);
  const onLearnOverview = pathname === routes.learn.url;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileView, setMobileView] = useState<LearnMobileOutlineView>('topics');

  /** Lesson slug for sidebar heading / slide nav before navigation finishes. */
  const [panelSlug, setPanelSlug] = useState<string | null>(activeLessonSlug);
  const [sidebarLayout, setSidebarLayout] = useState(initialSidebarLayout);
  const [sidebarDragging, setSidebarDragging] = useState(false);
  /** Visible clip width while dragging or animating collapse; content keeps layout width. */
  const [sidebarClipWidth, setSidebarClipWidth] = useState<number | null>(null);
  const sidebarDragRef = useRef<{
    startX: number;
    startLayoutWidth: number;
    layoutWidth: number;
  } | null>(null);
  const sidebarClipRef = useRef<number | null>(null);
  const sidebarCollapsePendingRef = useRef(false);
  const sidebarLayoutHydratedRef = useRef(false);

  useEffect(() => {
    const stored = readLearnSidebarLayout();
    if (stored) {
      setSidebarLayout(stored);
    }
    sidebarLayoutHydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!sidebarLayoutHydratedRef.current) {
      return;
    }
    writeLearnSidebarLayout(sidebarLayout);
  }, [sidebarLayout]);

  const commitSidebarCollapse = useCallback(() => {
    if (!sidebarCollapsePendingRef.current) {
      return;
    }
    sidebarCollapsePendingRef.current = false;
    setSidebarClipWidth(null);
    setSidebarLayout({
      collapsed: true,
      width: getDefaultLearnSidebarWidth(),
    });
  }, []);

  const startSidebarCollapseAnimation = useCallback((fromWidth: number) => {
    sidebarCollapsePendingRef.current = true;
    setSidebarClipWidth(fromWidth);
    window.requestAnimationFrame(() => {
      setSidebarClipWidth(0);
    });
    window.setTimeout(() => {
      if (!sidebarCollapsePendingRef.current) {
        return;
      }
      commitSidebarCollapse();
    }, SIDEBAR_WIDTH_MS + 50);
  }, [commitSidebarCollapse]);

  const collapseSidebar = useCallback(() => {
    if (sidebarLayout.collapsed) {
      return;
    }
    startSidebarCollapseAnimation(sidebarLayout.width);
  }, [sidebarLayout.collapsed, sidebarLayout.width, startSidebarCollapseAnimation]);

  const expandSidebar = useCallback(() => {
    sidebarCollapsePendingRef.current = false;
    setSidebarClipWidth(null);
    setSidebarLayout({
      collapsed: false,
      width: getDefaultLearnSidebarWidth(),
    });
  }, []);

  const handleSidebarShellTransitionEnd = useCallback(
    (event: ReactTransitionEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget || event.propertyName !== 'width') {
        return;
      }
      if (!sidebarCollapsePendingRef.current) {
        return;
      }
      commitSidebarCollapse();
    },
    [commitSidebarCollapse],
  );

  const onSidebarResizePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (sidebarLayout.collapsed) {
        return;
      }
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      sidebarDragRef.current = {
        startX: event.clientX,
        startLayoutWidth: sidebarLayout.width,
        layoutWidth: sidebarLayout.width,
      };
      sidebarClipRef.current = sidebarLayout.width;
      setSidebarClipWidth(sidebarLayout.width);
      setSidebarDragging(true);
    },
    [sidebarLayout.collapsed, sidebarLayout.width],
  );

  const onSidebarResizePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!sidebarDragRef.current) {
      return;
    }
    const delta = event.clientX - sidebarDragRef.current.startX;
    const next = Math.min(
      LEARN_SIDEBAR_MAX_PX,
      Math.max(0, sidebarDragRef.current.startLayoutWidth + delta),
    );
    if (next > sidebarDragRef.current.layoutWidth) {
      sidebarDragRef.current.layoutWidth = next;
      setSidebarLayout((prev) => ({
        ...prev,
        collapsed: false,
        width: next,
      }));
    }
    sidebarClipRef.current = next;
    setSidebarClipWidth(next);
  }, []);

  const finishSidebarResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!sidebarDragRef.current) {
        return;
      }
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      sidebarDragRef.current = null;
      setSidebarDragging(false);

      const finalWidth = sidebarClipRef.current ?? sidebarLayout.width;

      if (finalWidth < LEARN_SIDEBAR_COLLAPSE_BELOW_PX) {
        startSidebarCollapseAnimation(finalWidth);
        return;
      }

      const committedWidth = Math.min(
        LEARN_SIDEBAR_MAX_PX,
        Math.max(LEARN_SIDEBAR_COLLAPSE_BELOW_PX, finalWidth),
      );
      sidebarClipRef.current = null;
      setSidebarClipWidth(null);
      setSidebarLayout({
        collapsed: false,
        width: committedWidth,
      });
    },
    [sidebarLayout.width, startSidebarCollapseAnimation],
  );

  useEffect(() => {
    setPanelSlug(activeLessonSlug);
  }, [activeLessonSlug]);

  const openMenu = useCallback(() => {
    setMobileView(activeLessonSlug ? 'pages' : 'topics');
    setMobileOpen(true);
  }, [activeLessonSlug]);

  const closeMobile = useCallback(() => {
    setMobileOpen(false);
  }, []);

  const openLessonPanel = useCallback((slug: string) => {
    setPanelSlug(slug);
  }, []);

  const topicsValue = useMemo(() => ({ openMenu }), [openMenu]);

  const sidebarActiveLessonSlug = panelSlug ?? activeLessonSlug;

  const sidebarContentWidth = sidebarLayout.width;
  const sidebarShellWidth = sidebarLayout.collapsed
    ? 0
    : (sidebarClipWidth ?? sidebarLayout.width);

  return (
    <LearnTopicsContext.Provider
      value={topicsValue}
    >
      <div
        className="learn-shell flex h-full min-h-0 w-full flex-1 flex-col sm:flex-row"
      >
        <div
          className={clsx(
            'relative z-10 hidden shrink-0 overflow-hidden sm:block',
            sidebarShellWidth > 0 && 'border-r border-border-color',
            !sidebarDragging && 'transition-[width] duration-300 ease-in-out motion-reduce:transition-none',
          )}
          style={{ width: sidebarShellWidth }}
          onTransitionEnd={handleSidebarShellTransitionEnd}
        >
          <aside
            className="absolute top-0 bottom-0 left-0 flex flex-col overflow-hidden bg-background-light"
            style={{ width: sidebarContentWidth }}
            aria-hidden={sidebarLayout.collapsed}
            inert={sidebarLayout.collapsed ? true : undefined}
          >
            {!sidebarLayout.collapsed ? (
              <LearnSidebarChrome
                onLearnOverview={onLearnOverview}
                onCollapse={collapseSidebar}
              />
            ) : null}
            <div
              className="min-h-0 flex-1 overflow-y-auto px-3 py-3"
              aria-hidden={sidebarLayout.collapsed}
            >
              <LearnSidebar
                activeLessonSlug={sidebarActiveLessonSlug}
                onTopicChosen={openLessonPanel}
              />
            </div>
          </aside>

        </div>

        {!sidebarLayout.collapsed && sidebarShellWidth > 0 ? (
          <div
            className="relative z-30 hidden w-0 shrink-0 self-stretch sm:block"
          >
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize learn sidebar"
              aria-valuemin={LEARN_SIDEBAR_COLLAPSE_BELOW_PX}
              aria-valuemax={LEARN_SIDEBAR_MAX_PX}
              aria-valuenow={Math.round(sidebarShellWidth)}
              tabIndex={-1}
              onPointerDown={onSidebarResizePointerDown}
              onPointerMove={onSidebarResizePointerMove}
              onPointerUp={finishSidebarResize}
              onPointerCancel={finishSidebarResize}
              className={clsx(
                'absolute top-0 left-1/2 h-full w-5 -translate-x-1/2 cursor-col-resize touch-none',
                'after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2',
                'after:bg-transparent after:transition-colors hover:after:bg-border-color-strong',
                sidebarDragging && 'after:bg-border-color-strong',
              )}
            />
          </div>
        ) : null}

        <div
          className="relative z-0 flex min-h-0 min-w-0 flex-1 flex-col sm:overflow-hidden"
        >
          {sidebarLayout.collapsed ? (
            <button
              type="button"
              onClick={expandSidebar}
              className={clsx(
                'absolute top-3 left-3 z-20 hidden items-center justify-center rounded-lg sm:flex',
                'size-10 border border-border-color bg-background-light text-foreground/80 shadow-sm',
                'transition-colors hover:bg-background-medium hover:text-foreground',
              )}
              aria-label="Expand learn sidebar"
            >
              <PanelLeftOpenIcon
                className="size-5 shrink-0 fill-current"
                aria-hidden
              />
            </button>
          ) : null}
          {children}
        </div>
      </div>

      <div
        className="sm:hidden"
      >
        <LearnMobileOutlineSheet
          open={mobileOpen}
          view={mobileView}
          lessonSlug={panelSlug ?? activeLessonSlug}
          onClose={closeMobile}
          onViewChange={setMobileView}
          onTopicChosen={openLessonPanel}
        />
      </div>
    </LearnTopicsContext.Provider>
  );
}
