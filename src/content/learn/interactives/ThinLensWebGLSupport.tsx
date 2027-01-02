'use client';

/** Shared WebGL context attributes for the thin-lens R3F Canvas. */
export const THIN_LENS_GL_PROPS = {
  antialias: false,
  alpha: true,
  depth: true,
  stencil: false,
  powerPreference: 'default' as const,
  failIfMajorPerformanceCaveat: false,
};

/** Sensor live view — keep the last frame so the shutter can copy it. */
export const THIN_LENS_SENSOR_GL_PROPS = {
  ...THIN_LENS_GL_PROPS,
  preserveDrawingBuffer: true,
};

/** Bench has no post stack — MSAA cleans up thin grass / FOV edges. */
export const THIN_LENS_BENCH_GL_PROPS = {
  ...THIN_LENS_GL_PROPS,
  antialias: true,
};
