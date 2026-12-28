import { useGLTF } from '@react-three/drei';

import { loadGrassFieldTextures } from './thinLensGrassTextures';
import { warmMeadowColorTextures } from './thinLensMeadowTextures';
import { TREE_MODEL_URLS } from './thinLensTreeModels';

let assetsPromise: Promise<void> | null = null;

async function warmModelCache(url: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url}`);
  }
  await response.arrayBuffer();
  useGLTF.preload(url);
}

/** Grass maps + forest GLBs. Shared by first-person and third-person canvases. */
export function preloadFieldCameraAssets(): Promise<void> {
  if (!assetsPromise) {
    warmMeadowColorTextures();
    assetsPromise = Promise.all([
      loadGrassFieldTextures(),
      ...TREE_MODEL_URLS.map((url) => warmModelCache(url)),
    ]).then(() => undefined).catch((error) => {
      assetsPromise = null;
      throw error;
    });
  }
  return assetsPromise;
}
