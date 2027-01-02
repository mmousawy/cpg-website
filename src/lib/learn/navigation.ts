export function clampSlideIndex(index: number, slideCount: number): number {
  if (slideCount <= 0) return 0;
  return Math.max(0, Math.min(index, slideCount - 1));
}

export function parseSlideHash(hash: string): number | null {
  const trimmed = hash.trim();
  const normalized = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  const match = /^slide-(\d+)$/.exec(normalized);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

export function slideHash(index: number): string {
  return `#slide-${index}`;
}

export function learnSlideHref(slug: string, index: number, learnBaseUrl: string): string {
  return `${learnBaseUrl}/${slug}${slideHash(index)}`;
}

export function isCurrentLearnLessonPath(
  pathname: string,
  slug: string,
  learnBaseUrl: string,
): boolean {
  const lessonPath = `${learnBaseUrl}/${slug}`;
  return pathname === lessonPath || pathname === `${lessonPath}/`;
}

/** Sets lesson slide hash and always fires `hashchange` (keeps presenter in sync). */
export function applyLearnSlideHash(href: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (current !== href) {
    window.history.replaceState(null, '', href);
  }
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function navigateToLearnSlide({
  slug,
  index,
  learnBaseUrl,
  pathname,
  push,
}: {
  slug: string;
  index: number;
  learnBaseUrl: string;
  pathname: string;
  push: (href: string) => void;
}): void {
  const href = learnSlideHref(slug, index, learnBaseUrl);
  if (isCurrentLearnLessonPath(pathname, slug, learnBaseUrl)) {
    applyLearnSlideHash(href);
    return;
  }
  push(href);
}

export function nextSlideIndex(current: number, slideCount: number): number {
  return clampSlideIndex(current + 1, slideCount);
}

export function previousSlideIndex(current: number, slideCount: number): number {
  return clampSlideIndex(current - 1, slideCount);
}
