import { describe, expect, it } from 'vitest';

import { fieldCameraPhotoFilename } from './fieldCameraCapture';

describe('fieldCameraPhotoFilename', () => {
  it('pads capture index to two digits', () => {
    expect(fieldCameraPhotoFilename(1)).toBe('field-camera-01.jpg');
    expect(fieldCameraPhotoFilename(12)).toBe('field-camera-12.jpg');
  });
});
