import { describe, expect, it } from 'vitest';

import {
  findLearnOutlineSectionForPath,
  isLearnInteractiveLeafPath,
} from './outlineSections';

describe('findLearnOutlineSectionForPath', () => {
  it('finds Interactive Labs for a lab path', () => {
    const section = findLearnOutlineSectionForPath('/learn/interactives/camera-anatomy');
    expect(section?.title).toBe('Interactive Labs');
  });

  it('finds Camera basics for a lesson path', () => {
    const section = findLearnOutlineSectionForPath('/learn/physics-of-cameras');
    expect(section?.title).toBe('Camera basics');
  });
});

describe('isLearnInteractiveLeafPath', () => {
  it('is true for lab URLs', () => {
    expect(isLearnInteractiveLeafPath('/learn/interactives/camera-anatomy')).toBe(true);
  });

  it('is false for the hub', () => {
    expect(isLearnInteractiveLeafPath('/learn/interactives')).toBe(false);
  });
});
