import type { Dispatch, SetStateAction } from 'react';
import { flushSync } from 'react-dom';

/** Live sensor canvas — shutter refresh + capture DPR (Canvas prop, not setDpr). */
export const fieldCameraSensorRuntime = {
  invalidate: null as (() => void) | null,
  captureBoostDpr: null as number | null,
  applyCaptureDpr: null as Dispatch<SetStateAction<number | null>> | null,
  listeners: new Set<() => void>(),
};

export function setFieldCameraCaptureBoostDpr(dpr: number | null): void {
  fieldCameraSensorRuntime.captureBoostDpr = dpr;
  const apply = fieldCameraSensorRuntime.applyCaptureDpr;
  if (apply) {
    flushSync(() => apply(dpr));
    return;
  }
  for (const listener of fieldCameraSensorRuntime.listeners) {
    listener();
  }
}

export function subscribeFieldCameraSensorRuntime(listener: () => void): () => void {
  fieldCameraSensorRuntime.listeners.add(listener);
  return () => {
    fieldCameraSensorRuntime.listeners.delete(listener);
  };
}
