import { describe, expect, it } from 'vitest';

import {
  fieldCameraPhotoFilename,
  fieldCameraZipFilename,
} from './fieldCameraCapture';

describe('fieldCameraPhotoFilename', () => {
  it('pads capture index to two digits', () => {
    expect(fieldCameraPhotoFilename(1)).toBe('field-camera-01.jpg');
    expect(fieldCameraPhotoFilename(12)).toBe('field-camera-12.jpg');
  });
});

describe('fieldCameraZipFilename', () => {
  it('uses a local YYYYMMDD stamp', () => {
    expect(
      fieldCameraZipFilename(new Date(2026, 11, 31)),
    ).toBe('field-camera-20261231.zip');
  });
});
