import {
  learnInteractiveCatalog,
  learnInteractivesHubCard,
  learnInteractivePath,
} from './interactives/catalog';

export type LearnOutlineItem = {
  title: string;
  /** Lesson presenter path segment under `/learn`. */
  slug?: string;
  /** Full in-app path when not a lesson (e.g. interactive hub). */
  path?: string;
  /** Listed in the tree but not linked (e.g. unfinished labs). */
  comingSoon?: boolean;
  /** Overview card blurb when not taken from a lesson summary. */
  summary?: string;
  /** Preview image for overview cards (`/learn` main pane). */
  imageSrc?: string;
  imageAlt?: string;
};

export type LearnOutlineSection = {
  title: string;
  /** When set, the section title is the subpage link (not a separate child item). */
  path?: string;
  summary?: string;
  imageSrc?: string;
  imageAlt?: string;
  items: LearnOutlineItem[];
};

export const learnOutline: LearnOutlineSection[] = [
  {
    title: 'Interactive Labs',
    path: '/learn/interactives',
    summary:
      'Hands-on diagrams and simulators from the lessons, each on its own page.',
    imageSrc: learnInteractivesHubCard.src,
    imageAlt: learnInteractivesHubCard.alt,
    items: learnInteractiveCatalog.map((entry) => ({
      title: entry.title,
      path: learnInteractivePath(entry.id),
      comingSoon: entry.comingSoon,
      summary: entry.summary,
      imageSrc: entry.screenshot.src,
      imageAlt: entry.screenshot.alt,
    })),
  },
  {
    title: 'Camera basics',
    path: '/learn/camera-basics',
    summary: 'Bodies, controls, and habits before you head out with a camera.',
    items: [
      { title: "What's on your camera", slug: 'whats-on-your-camera' },
      {
        title: 'The physics of cameras',
        slug: 'physics-of-cameras',
      },
      { title: 'Holding the camera' },
    ],
  },
  {
    title: 'Photography concepts',
    path: '/learn/photography-concepts',
    summary: 'Exposure, focus, composition, and how light and color behave in a frame.',
    items: [
      { title: 'The exposure triangle', slug: 'exposure' },
      { title: 'Focus and depth of field' },
      { title: 'Composition' },
      { title: 'Light and color' },
    ],
  },
  {
    title: 'In the field',
    path: '/learn/in-the-field',
    summary: 'Lens choice, metering, and white balance when you are actually shooting.',
    items: [
      { title: 'Lenses and focal length' },
      { title: 'Metering' },
      { title: 'White balance' },
    ],
  },
  {
    title: 'After the shutter',
    path: '/learn/after-the-shutter',
    summary: 'Histograms, file types, and a gentle path into editing.',
    items: [
      { title: 'Reading a histogram' },
      { title: 'Raw and JPEG' },
      { title: 'A first edit' },
    ],
  },
];
