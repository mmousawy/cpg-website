'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { learnLessonSlugFromPath } from '@/lib/learn/lessonPath';
import { clampSlideIndex, parseSlideHash } from '@/lib/learn/navigation';

function slideIndexFromHash(slideCount: number): number {
  const parsed = parseSlideHash(window.location.hash);
  return clampSlideIndex(parsed ?? 0, slideCount);
}

function isLessonOnPage(lessonSlug: string | null, pathname: string): boolean {
  if (lessonSlug === null) {
    return true;
  }
  return learnLessonSlugFromPath(pathname) === lessonSlug;
}

function readSlideIndex(slideCount: number, lessonSlug: string | null, pathname: string): number | null {
  if (!isLessonOnPage(lessonSlug, pathname)) {
    return null;
  }
  if (typeof window === 'undefined') {
    return clampSlideIndex(0, slideCount);
  }
  return slideIndexFromHash(slideCount);
}

/** Keeps slide index in sync with `#slide-N` when the current URL is that lesson. */
export function useLearnSlideIndex(slideCount: number, lessonSlug: string | null = null): number | null {
  const pathname = usePathname();
  const [index, setIndex] = useState<number | null>(() =>
    readSlideIndex(slideCount, lessonSlug, pathname),
  );
  const prevSlugRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    const onPage = isLessonOnPage(lessonSlug, pathname);
    const slugChanged =
      lessonSlug !== null
      && prevSlugRef.current !== null
      && prevSlugRef.current !== lessonSlug;
    prevSlugRef.current = lessonSlug;

    if (slugChanged) {
      setIndex(onPage ? slideIndexFromHash(slideCount) : null);
      return;
    }

    setIndex(onPage ? slideIndexFromHash(slideCount) : null);
  }, [lessonSlug, slideCount, pathname]);

  useEffect(() => {
    const sync = () => {
      setIndex(readSlideIndex(slideCount, lessonSlug, pathname));
    };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, [slideCount, lessonSlug, pathname]);

  return index;
}
