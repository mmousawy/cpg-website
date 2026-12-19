import type { LearnOutlineSection } from '@/content/learn/outline';

export type LearnOutlineSectionsProps = {
  activeSlug?: string | null;
  pathname?: string;
  /** Compact sidebar vs overview in the main pane */
  variant?: 'sidebar' | 'overview';
  onNavigate?: () => void;
  /** Fires with the lesson slug as soon as a live topic is clicked (before navigation). */
  onTopicChosen?: (slug: string) => void;
};

export type OutlineItemListProps = {
  section: LearnOutlineSection;
  activeSlug: string | null;
  pathname: string;
  onNavigate?: () => void;
  onTopicChosen?: (slug: string) => void;
};
