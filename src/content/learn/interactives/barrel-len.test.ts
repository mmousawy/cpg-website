import { describe, it, expect } from 'vitest';
import { zoomBarrelLength, zoomGroupSeparation } from './thinLensMath';

describe('barrel length', () => {
  it('starts short and does not extend across the bench at tele', () => {
    const wide = zoomBarrelLength(16);
    const tele = zoomBarrelLength(300);
    expect(wide).toBeLessThan(35);
    expect(tele).toBeLessThan(55);
    expect(tele).toBeGreaterThan(wide);
    expect(zoomGroupSeparation(300) - zoomGroupSeparation(16)).toBeLessThan(30);
  });
});
