'use client';

import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';

import { fieldCameraSensorRuntime } from './fieldCameraSensorRuntime';

export default function FieldCameraSensorInvalidateBridge() {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    fieldCameraSensorRuntime.invalidate = invalidate;
    return () => {
      fieldCameraSensorRuntime.invalidate = null;
    };
  }, [invalidate]);

  return null;
}
