import { describe, expect, it } from 'vitest';

import { routes } from '@/config/routes';

import { getLearnSidebarTopicHeading } from './outlineBreadcrumbs';

describe('getLearnSidebarTopicHeading', () => {
  it('returns empty on learn overview', () => {
    expect(getLearnSidebarTopicHeading(routes.learn.url, null)).toEqual({});
  });

  it('uses section title as topic on section landing', () => {
    expect(getLearnSidebarTopicHeading('/learn/camera-basics', null)).toEqual({
      topic: { label: 'Camera basics' },
    });
  });

  it('stacks section and topic on lesson route', () => {
    expect(
      getLearnSidebarTopicHeading('/learn/physics-of-cameras', null),
    ).toEqual({
      section: { label: 'Camera basics', href: '/learn/camera-basics' },
      topic: { label: 'The physics of cameras' },
    });
  });

  it('uses lessonSlug before navigation catches up', () => {
    expect(
      getLearnSidebarTopicHeading(routes.learn.url, 'physics-of-cameras'),
    ).toEqual({
      section: { label: 'Camera basics', href: '/learn/camera-basics' },
      topic: { label: 'The physics of cameras' },
    });
  });

  it('returns interactive lab heading', () => {
    expect(
      getLearnSidebarTopicHeading('/learn/interactives/camera-anatomy', null),
    ).toEqual({
      section: { label: 'Interactive Labs', href: '/learn/interactives' },
      topic: { label: 'Camera part atlas' },
    });
  });
});
