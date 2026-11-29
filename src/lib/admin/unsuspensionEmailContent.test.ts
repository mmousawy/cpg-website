import { describe, expect, it } from 'vitest';

import { getUnsuspensionEmailGuidance } from './unsuspensionEmailContent';

describe('getUnsuspensionEmailGuidance', () => {
  it('includes known reason and tailored guidance', () => {
    const result = getUnsuspensionEmailGuidance('Advertising a website');
    expect(result.reasonLabel).toBe('Advertising a website');
    expect(result.guidanceLines[0]).toContain('photography');
  });

  it('falls back to generic guidance when reason is missing', () => {
    const result = getUnsuspensionEmailGuidance(null);
    expect(result.reasonLabel).toBeNull();
    expect(result.guidanceLines.length).toBeGreaterThan(0);
  });

  it('covers admin preset reasons', () => {
    const result = getUnsuspensionEmailGuidance('Harassment or bullying');
    expect(result.guidanceLines[0]).toContain('respect');
  });
});
