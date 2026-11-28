import { learnInteractivesHubCard } from './interactives/catalog';

export type LearnOutlineItem = {
  title: string;
  /** Lesson presenter path segment under `/learn`. */
  slug?: string;
  /** Full in-app path when not a lesson (e.g. interactive hub). */
  path?: string;
  /** Overview card blurb when not taken from a lesson summary. */
  summary?: string;
  /** Preview image for overview cards (`/learn` main pane). */
  imageSrc?: string;
  imageAlt?: string;
};

export type LearnOutlineSection = {
  title: string;
  items: LearnOutlineItem[];
};

export const learnOutline: LearnOutlineSection[] = [
  {
    title: 'Interactive labs',
    items: [
      {
        title: 'All interactives',
        path: '/learn/interactives',
        summary:
          'Hands-on diagrams and simulators from the lessons, each on its own page.',
        imageSrc: learnInteractivesHubCard.src,
        imageAlt: learnInteractivesHubCard.alt,
      },
    ],
  },
  {
    title: 'Camera basics',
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
    items: [
      { title: 'The exposure triangle', slug: 'exposure' },
      { title: 'Focus and depth of field' },
      { title: 'Composition' },
      { title: 'Light and color' },
    ],
  },
  {
    title: 'In the field',
    items: [
      { title: 'Lenses and focal length' },
      { title: 'Metering' },
      { title: 'White balance' },
    ],
  },
  {
    title: 'After the shutter',
    items: [
      { title: 'Reading a histogram' },
      { title: 'Raw and JPEG' },
      { title: 'A first edit' },
    ],
  },
];
