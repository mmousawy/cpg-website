import { routes } from '@/config/routes';

import { getLearnLessonBySlug } from '..';

import type { LearnInteractiveId } from './registry';
import { learnInteractiveIds } from './registry';

export type LearnInteractiveScreenshot = {
  src: string;
  alt: string;
};

export type LearnInteractiveCatalogEntry = {
  id: LearnInteractiveId;
  title: string;
  summary: string;
  /** Parent lesson when the lab also appears in a slide deck. */
  lessonSlug?: string;
  screenshot: LearnInteractiveScreenshot;
  /**
   * When true, the lab stays reachable at its URL but Learn listings show
   * it as Soon and do not link to it.
   */
  comingSoon?: boolean;
};

/** Overview card for the interactive hub (`/learn/interactives`). */
export const learnInteractivesHubCard: LearnInteractiveScreenshot = {
  src: '/learn/screenshots/card.webp',
  alt: 'Collage of photography learn interactives',
};

export const learnInteractiveCatalog: LearnInteractiveCatalogEntry[] = [
  {
    id: 'camera-anatomy',
    title: 'Camera part atlas',
    summary:
      'Tap numbered callouts on front, back, and bottom views to learn what each control is called.',
    lessonSlug: 'whats-on-your-camera',
    screenshot: {
      src: '/learn/screenshots/camera-anatomy-placeholder.svg',
      alt: 'Placeholder preview for the Camera part atlas lab',
    },
  },
  {
    id: 'exposure-triangle',
    title: 'Exposure triangle playground',
    summary:
      'Adjust aperture, shutter speed, and ISO together and see how brightness and trade-offs change in the scene.',
    lessonSlug: 'exposure',
    screenshot: {
      src: '/learn/screenshots/exposure-triangle-placeholder.svg',
      alt: 'Placeholder preview for the Exposure triangle playground lab',
    },
  },
  {
    id: 'field-camera',
    title: 'Field camera',
    summary:
      'Walk a meadow in first person through a live viewfinder — aperture, shutter, ISO, and focus — or switch to a third-person optical bench with the sensor tucked in the corner.',
    screenshot: {
      src: '/learn/screenshots/field-camera-placeholder.svg',
      alt: 'Placeholder preview for the Field camera lab',
    },
    comingSoon: true,
  },
];

/** Learn hub — broad definition of interactive labs. */
export const learnInteractivesOutlineSummary =
  'Diagrams and simulators with controls you can adjust in the browser.';

const catalogById = new Map(
  learnInteractiveCatalog.map((entry) => [entry.id, entry]),
);

export function getLearnInteractiveEntry(
  id: LearnInteractiveId,
): LearnInteractiveCatalogEntry | undefined {
  return catalogById.get(id);
}

export function learnInteractivesHubPath(): string {
  return `${routes.learn.url}/interactives`;
}

export function learnInteractivePath(id: LearnInteractiveId): string {
  return `${learnInteractivesHubPath()}/${id}`;
}

export function isLearnInteractiveLabOutlineItem(item: { path?: string }): boolean {
  return item.path?.startsWith(`${learnInteractivesHubPath()}/`) ?? false;
}

export function learnInteractiveIdFromPath(pathname: string): LearnInteractiveId | null {
  const prefix = `${learnInteractivesHubPath()}/`;
  if (!pathname.startsWith(prefix)) {
    return null;
  }
  const id = pathname.slice(prefix.length).split('/')[0];
  return learnInteractiveIds.includes(id as LearnInteractiveId)
    ? (id as LearnInteractiveId)
    : null;
}

export function lessonTitleForInteractive(entry: LearnInteractiveCatalogEntry): string | null {
  if (!entry.lessonSlug) return null;
  return getLearnLessonBySlug(entry.lessonSlug)?.title ?? entry.lessonSlug;
}
