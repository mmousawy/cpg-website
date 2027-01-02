import { useGLTF } from '@react-three/drei';

import { loadGrassFieldTextures } from './thinLensGrassTextures';
import { warmMeadowColorTextures } from './thinLensMeadowTextures';
import { TREE_MODEL_URLS } from './thinLensTreeModels';

export type FieldCameraLoadProgress = {
  /** 0–1 through the asset + CPU warmup phase. */
  progress: number;
  label: string;
};

type ProgressListener = (progress: FieldCameraLoadProgress) => void;

let assetsPromise: Promise<void> | null = null;
let lastProgress: FieldCameraLoadProgress = {
  progress: 0,
  label: 'Loading meadow',
};
const progressListeners = new Set<ProgressListener>();

function yieldToPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        setTimeout(resolve, 0);
      });
      return;
    }
    setTimeout(resolve, 0);
  });
}

function reportProgress(progress: number, label: string) {
  lastProgress = {
    progress: Math.max(lastProgress.progress, Math.min(1, progress)),
    label,
  };
  for (const listener of progressListeners) listener(lastProgress);
}

export function subscribeFieldCameraLoadProgress(
  listener: ProgressListener,
): () => void {
  progressListeners.add(listener);
  listener(lastProgress);
  return () => {
    progressListeners.delete(listener);
  };
}

export function getFieldCameraLoadProgress(): FieldCameraLoadProgress {
  return lastProgress;
}

async function warmModelCache(
  url: string,
  onDone: () => void,
) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url}`);
  }
  await response.arrayBuffer();
  useGLTF.preload(url);
  onDone();
}

async function runPreload(): Promise<void> {
  reportProgress(0.02, 'Loading meadow maps');

  let modelsDone = 0;
  const modelCount = TREE_MODEL_URLS.length;

  await Promise.all([
    loadGrassFieldTextures((fraction) => {
      reportProgress(0.04 + fraction * 0.46, 'Loading meadow maps');
    }),
    ...TREE_MODEL_URLS.map((url) => warmModelCache(url, () => {
      modelsDone += 1;
      reportProgress(
        0.5 + (modelsDone / modelCount) * 0.16,
        'Loading trees and rocks',
      );
    })),
  ]);

  reportProgress(0.68, 'Preparing meadow textures');
  await yieldToPaint();
  warmMeadowColorTextures();

  reportProgress(0.76, 'Preparing terrain');
  await yieldToPaint();
  const { warmThinLensWorldGeometry } = await import('./ThinLensWorld');
  warmThinLensWorldGeometry();

  reportProgress(0.88, 'Preparing terrain');
  await yieldToPaint();
  reportProgress(1, 'Building scene');
}

/** Grass maps + forest GLBs. Shared by first-person and third-person canvases. */
export function preloadFieldCameraAssets(): Promise<void> {
  if (!assetsPromise) {
    lastProgress = { progress: 0, label: 'Loading meadow' };
    assetsPromise = runPreload().catch((error) => {
      assetsPromise = null;
      lastProgress = { progress: 0, label: 'Loading meadow' };
      throw error;
    });
  }
  return assetsPromise;
}
