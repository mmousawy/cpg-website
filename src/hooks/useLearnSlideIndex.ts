'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { clampSlideIndex, parseSlideHash } from '@/lib/learn/navigation';

function slideIndexFromHash(slideCount: number): number {
  const parsed = parseSlideHash(window.location.hash);
  return clampSlideIndex(parsed ?? 0, slideCount);
}

/** Keeps slide index in sync with `#slide-N` on the current URL. */
export function useLearnSlideIndex(slideCount: number, lessonSlug: string | null = null): number {
  const [index, setIndex] = useState(0);
  const prevSlugRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    const slugChanged =
      lessonSlug !== null
      && prevSlugRef.current !== null
      && prevSlugRef.current !== lessonSlug;
    prevSlugRef.current = lessonSlug;

    if (slugChanged) {
      setIndex(0);
      return;
    }

    setIndex(slideIndexFromHash(slideCount));
  }, [lessonSlug, slideCount]);

  useEffect(() => {
    const sync = () => setIndex(slideIndexFromHash(slideCount));
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, [slideCount]);

  return index;
}
