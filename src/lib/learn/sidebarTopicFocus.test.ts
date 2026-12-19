import { describe, expect, it } from 'vitest';

import { routes } from '@/config/routes';

import { isLearnSidebarTopicFocus } from './sidebarTopicFocus';

describe('isLearnSidebarTopicFocus', () => {
  it('is false on learn home', () => {
    expect(isLearnSidebarTopicFocus(routes.learn.url, null)).toBe(false);
  });

  it('is false on section hub', () => {
    expect(isLearnSidebarTopicFocus('/learn/camera-basics', null)).toBe(false);
  });

  it('is false on interactives hub', () => {
    expect(isLearnSidebarTopicFocus('/learn/interactives', null)).toBe(false);
  });

  it('is true on lesson routes', () => {
    expect(isLearnSidebarTopicFocus('/learn/physics-of-cameras', null)).toBe(true);
  });

  it('is true on interactive lab routes', () => {
    expect(isLearnSidebarTopicFocus('/learn/interactives/camera-anatomy', null)).toBe(true);
  });

  it('is true when lesson slug is set before navigation', () => {
    expect(isLearnSidebarTopicFocus(routes.learn.url, 'physics-of-cameras')).toBe(true);
  });
});
