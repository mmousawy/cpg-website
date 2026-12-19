import { describe, expect, it } from 'vitest';

import { learnOutline } from '@/content/learn/outline';

import { learnOutlineSectionContainsActive } from './outlineActive';

describe('learnOutlineSectionContainsActive', () => {
  it('matches lesson slugs and interactive paths', () => {
    const basics = learnOutline.find((section) => section.title === 'Camera basics');
    expect(basics).toBeDefined();
    expect(learnOutlineSectionContainsActive(basics!, 'whats-on-your-camera', '/learn/whats-on-your-camera'))
      .toBe(true);
    expect(learnOutlineSectionContainsActive(basics!, 'exposure', '/learn/exposure')).toBe(false);

    const labs = learnOutline.find((section) => section.title === 'Interactive Labs');
    expect(labs).toBeDefined();
    expect(learnOutlineSectionContainsActive(labs!, null, '/learn/interactives/thin-lens-rays'))
      .toBe(true);
  });
});
