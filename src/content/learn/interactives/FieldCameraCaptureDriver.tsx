'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { Vector2 } from 'three';

import {
  completeFieldCameraCaptureRequest,
  copySensorCanvas,
  getFieldCameraCaptureRequest,
} from './fieldCameraCapture';
import { setFieldCameraCaptureBoostDpr } from './fieldCameraSensorRuntime';

const AWAIT_DPR_MAX_FRAMES = 90;
const SETTLE_FRAMES = 3;

/**
 * One 2× DPR render (4× pixels). DPR is raised through the Canvas `dpr` prop
 * ({@link setFieldCameraCaptureBoostDpr}) so R3F does not immediately reset it.
 */
export default function FieldCameraCaptureDriver() {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const viewportDpr = useThree((state) => state.viewport.dpr);
  const viewportDprRef = useRef(viewportDpr);
  viewportDprRef.current = viewportDpr;
  const logicalSizeScratch = useRef(new Vector2());

  useFrame(() => {
    const request = getFieldCameraCaptureRequest();
    if (!request) return;

    const canvas = gl.domElement;

    if (request.phase === 'pending') {
      request.baseDpr = viewportDprRef.current;
      request.expectedDpr = request.baseDpr * request.supersample;
      gl.getSize(logicalSizeScratch.current);
      request.logicalWidth = logicalSizeScratch.current.x;
      request.logicalHeight = logicalSizeScratch.current.y;
      request.targetWidth = canvas.width;
      request.targetHeight = canvas.height;
      if (request.targetWidth < 1 || request.targetHeight < 1) {
        setFieldCameraCaptureBoostDpr(null);
        completeFieldCameraCaptureRequest(null);
        return;
      }
      setFieldCameraCaptureBoostDpr(request.expectedDpr);
      invalidate();
      request.phase = 'awaitingDpr';
      request.framesLeft = AWAIT_DPR_MAX_FRAMES;
      return;
    }

    if (request.phase === 'awaitingDpr') {
      const wantW = request.targetWidth * request.supersample;
      const wantH = request.targetHeight * request.supersample;
      const dprReady = viewportDprRef.current >= request.expectedDpr - 0.02;
      const bufferReady = canvas.width >= wantW - 2 && canvas.height >= wantH - 2;
      if (dprReady && bufferReady) {
        request.phase = 'settle';
        request.framesLeft = SETTLE_FRAMES;
        invalidate();
        return;
      }
      request.framesLeft -= 1;
      if (request.framesLeft <= 0) {
        setFieldCameraCaptureBoostDpr(null);
        completeFieldCameraCaptureRequest(null);
        return;
      }
      invalidate();
      return;
    }

    if (request.phase === 'settle') {
      if (request.framesLeft > 0) {
        request.framesLeft -= 1;
        invalidate();
        return;
      }

      const hiRes = copySensorCanvas(canvas);
      setFieldCameraCaptureBoostDpr(null);
      invalidate();
      completeFieldCameraCaptureRequest(hiRes);
    }
  }, 2);

  return null;
}
