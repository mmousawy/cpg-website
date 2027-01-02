// @ts-nocheck
/**
 * WebGPU RenderPipeline for the thin-lens live-view panel.
 * @see https://threejs.org/examples/webgpu_postprocessing_dof.html
 */

import type { Camera, Scene } from 'three';
import { NoToneMapping, RenderPipeline } from 'three/webgpu';
import {
  pass,
  uniform,
} from 'three/tsl';

import {
  DOF_FULL_COC_MM,
  DOF_SENSOR_HEIGHT_MM,
  DOF_SHARP_COC_MM,
  SENSOR_BOKEH_CAP_PX,
  metersPerSceneUnit,
} from './thinLensDofShared';
import {
  ThinLensDepthOfFieldNode,
  thinLensDof,
} from './thinLensThinLensDofNode';

export type SensorWebGPUPipeline = {
  renderPipeline: RenderPipeline;
  dofNode: ThinLensDepthOfFieldNode;
  dispose: () => void;
  updateOptics: (optics: {
    focalLengthMm: number;
    fNumber: number;
    focusMeters: number;
    viewportHeightPx: number;
    worldFocusDistance: number;
  }) => void;
  render: () => void;
};

export function createSensorRenderPipeline(
  /** WebGPURenderer instance from R3F `gl`. */
  renderer: ConstructorParameters<typeof RenderPipeline>[0],
  scene: Scene,
  camera: Camera,
): SensorWebGPUPipeline {
  /** Avoid stacking tone maps on top of the scene lighting grade. */
  renderer.toneMapping = NoToneMapping;

  const renderPipeline = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const scenePassColor = scenePass.getTextureNode();
  const scenePassViewZ = scenePass.getViewZNode();

  const focusDistanceU = uniform(1);
  const focalLengthDummyU = uniform(1);
  const bokehScaleU = uniform(SENSOR_BOKEH_CAP_PX);

  const dofNode = thinLensDof(
    scenePassColor,
    scenePassViewZ,
    focusDistanceU,
    focalLengthDummyU,
    bokehScaleU,
  );

  dofNode.metersPerScene.value = metersPerSceneUnit();
  dofNode.sensorHeightMm.value = DOF_SENSOR_HEIGHT_MM;
  dofNode.cocSharpMm.value = DOF_SHARP_COC_MM;
  dofNode.cocFullMm.value = DOF_FULL_COC_MM;

  /** DoF only — aperture exposure is already applied in ThinLensWorld lights. */
  renderPipeline.outputNode = dofNode;
  renderPipeline.needsUpdate = true;

  return {
    renderPipeline,
    dofNode,
    render: () => {
      renderPipeline.render();
    },
    updateOptics: ({
      focalLengthMm,
      fNumber,
      focusMeters,
      viewportHeightPx,
      worldFocusDistance,
    }) => {
      dofNode.focalLengthMm.value = focalLengthMm;
      dofNode.apertureN.value = fNumber;
      dofNode.focusMeters.value = focusMeters;
      dofNode.viewportHeight.value = viewportHeightPx;
      dofNode.cocFullMm.value = DOF_FULL_COC_MM;
      bokehScaleU.value = SENSOR_BOKEH_CAP_PX;
      focusDistanceU.value = worldFocusDistance;
    },
    dispose: () => {
      dofNode.dispose();
      renderPipeline.dispose();
    },
  };
}
