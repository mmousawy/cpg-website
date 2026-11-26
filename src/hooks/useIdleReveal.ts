'use client';

import { useHasHover } from '@/hooks/useHasHover';
import { useMounted } from '@/hooks/useMounted';
import { getScrollTop, subscribeScrollContainer } from '@/utils/scrollContainer';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

const DEFAULT_PROMINENT_MS = 2000;
const SCROLL_HIDE_PX = 24;
/** Ignore scroll-hide right after a tap so a tiny pan does not dismiss chrome. */
const SCROLL_HIDE_GRACE_MS = 400;

export type IdleRevealOptions = {
  /** Phase after `routeKey` changes on touch-first devices. */
  touchRoutePhase?: 'hidden' | 'prominent';
  prominentMs?: number;
};

function isProtectedIdleRevealTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return !!(
    target.closest('[data-member-hover-card]')
    || target.closest('[data-photo-stage-chrome]')
    || target.closest('[data-photo-filmstrip]')
  );
}

function isPointerOverTarget(el: HTMLElement | null, node: EventTarget | null): boolean {
  if (!el || !(node instanceof Node)) return false;
  return el === node || el.contains(node);
}

/**
 * Full → hidden overlay; pointer activity on `target` brings it back briefly.
 * Hover keeps it visible while the pointer is over the photo. A press outside
 * `target` hides immediately (except member hover cards / stage chrome / filmstrip).
 */
export function useIdleReveal(
  targetRef: RefObject<HTMLElement | null>,
  routeKey: string,
  options: IdleRevealOptions = {},
) {
  const hasHover = useHasHover();
  const mounted = useMounted();
  const prominentMs = options.prominentMs ?? DEFAULT_PROMINENT_MS;
  const touchRoutePhase = options.touchRoutePhase ?? 'hidden';
  const [phase, setPhase] = useState<'prominent' | 'hidden'>('prominent');
  const [pillHover, setPillHover] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerInsideRef = useRef(false);
  const lastActivityRef = useRef(0);
  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  const [prevHasHover, setPrevHasHover] = useState(hasHover);
  const [prevTouchRoutePhase, setPrevTouchRoutePhase] = useState(touchRoutePhase);
  const [prevProminentMs, setPrevProminentMs] = useState(prominentMs);
  const [didApplyClientPhase, setDidApplyClientPhase] = useState(false);

  if (
    mounted && (
      !didApplyClientPhase
      || routeKey !== prevRouteKey
      || hasHover !== prevHasHover
      || touchRoutePhase !== prevTouchRoutePhase
      || prominentMs !== prevProminentMs
    )
  ) {
    setDidApplyClientPhase(true);
    setPrevRouteKey(routeKey);
    setPrevHasHover(hasHover);
    setPrevTouchRoutePhase(touchRoutePhase);
    setPrevProminentMs(prominentMs);
    if (hasHover) {
      setPhase('prominent');
    } else {
      setPillHover(false);
      setPhase(touchRoutePhase === 'prominent' ? 'prominent' : 'hidden');
    }
  }

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hideNow = useCallback(() => {
    clearTimer();
    pointerInsideRef.current = false;
    setPillHover(false);
    setPhase('hidden');
  }, [clearTimer]);

  const isHoveringTarget = useCallback(() => {
    if (!hasHover) return false;
    if (pointerInsideRef.current) return true;
    return !!targetRef.current?.matches(':hover');
  }, [hasHover, targetRef]);

  const scheduleHide = useCallback(() => {
    clearTimer();
    if (isHoveringTarget()) return;
    timerRef.current = setTimeout(() => {
      if (isHoveringTarget()) return;
      setPhase('hidden');
    }, prominentMs);
  }, [clearTimer, isHoveringTarget, prominentMs]);

  useEffect(() => {
    if (!mounted) return;
    if (isHoveringTarget()) {
      pointerInsideRef.current = true;
      setPhase('prominent');
      clearTimer();
      return clearTimer;
    }
    if (hasHover || touchRoutePhase === 'prominent') {
      scheduleHide();
    } else {
      clearTimer();
    }
    return clearTimer;
  }, [
    mounted,
    routeKey,
    hasHover,
    touchRoutePhase,
    scheduleHide,
    clearTimer,
    isHoveringTarget,
  ]);

  useEffect(() => {
    let lastPulse = 0;
    const onActivity = () => {
      const now = Date.now();
      lastActivityRef.current = now;
      if (now - lastPulse < 120) return;
      lastPulse = now;
      setPhase('prominent');
      scheduleHide();
    };

    const enterTarget = () => {
      pointerInsideRef.current = true;
      lastActivityRef.current = Date.now();
      setPhase('prominent');
      if (hasHover) {
        clearTimer();
        return;
      }
      scheduleHide();
    };

    const leaveTarget = (relatedTarget: EventTarget | null) => {
      const el = targetRef.current;
      if (el && relatedTarget instanceof Node && el.contains(relatedTarget)) return;
      if (isProtectedIdleRevealTarget(relatedTarget)) return;
      pointerInsideRef.current = false;
      scheduleHide();
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!isPointerOverTarget(targetRef.current, event.target)) return;
      onActivity();
    };

    const onPointerDownInside = (event: PointerEvent) => {
      if (event.button !== 0) return;
      if (!isPointerOverTarget(targetRef.current, event.target)) return;
      pointerInsideRef.current = true;
      onActivity();
    };

    const onTouchStart = (event: TouchEvent) => {
      if (!isPointerOverTarget(targetRef.current, event.target)) return;
      pointerInsideRef.current = true;
      onActivity();
    };

    const onPointerOver = (event: PointerEvent) => {
      if (!isPointerOverTarget(targetRef.current, event.target)) return;
      if (pointerInsideRef.current) {
        if (hasHover) clearTimer();
        return;
      }
      enterTarget();
    };

    const onPointerOut = (event: PointerEvent) => {
      const el = targetRef.current;
      if (!el || !pointerInsideRef.current) return;
      if (isPointerOverTarget(el, event.relatedTarget)) return;
      leaveTarget(event.relatedTarget);
    };

    const hovered = targetRef.current;
    if (hasHover && hovered?.matches(':hover')) {
      enterTarget();
    }

    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    document.addEventListener('pointerdown', onPointerDownInside, true);
    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointerout', onPointerOut, true);
    return () => {
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('touchstart', onTouchStart, true);
      document.removeEventListener('pointerdown', onPointerDownInside, true);
      document.removeEventListener('pointerover', onPointerOver, true);
      document.removeEventListener('pointerout', onPointerOut, true);
    };
  }, [scheduleHide, clearTimer, targetRef, routeKey, hasHover]);

  useEffect(() => {
    return subscribeScrollContainer(() => {
      if (Date.now() - lastActivityRef.current < SCROLL_HIDE_GRACE_MS) return;
      if (isHoveringTarget()) return;
      if (getScrollTop() > SCROLL_HIDE_PX) {
        hideNow();
      }
    });
  }, [hideNow, isHoveringTarget]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const el = targetRef.current;
      if (!el) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (el.contains(target)) return;
      if (isProtectedIdleRevealTarget(target)) return;
      hideNow();
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [hideNow, routeKey, targetRef]);

  const opacity = pillHover || phase === 'prominent' ? 1 : 0;

  return {
    opacity,
    pointerEvents: phase === 'hidden' && !pillHover ? ('none' as const) : ('auto' as const),
    hide: hideNow,
    onPillEnter: () => setPillHover(true),
    onPillLeave: () => setPillHover(false),
  };
}
