import { createEffectComponent } from '@react-three/postprocessing';
import { BlendFunction, Effect } from 'postprocessing';
import { Uniform } from 'three';

import { fieldCameraShutterFlashState } from './fieldCameraShutterFlashState';

/** Shutter exposure dip in linear HDR. ACES and the display-referred flare follow. */
const SHUTTER_DIM_FRAGMENT = /* glsl */ `
uniform float uDim;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 col = inputColor.rgb;

  if (uDim > 0.001) {
    float shade = mix(1.0, 0.0, clamp(uDim, 0.0, 1.0));
    col *= shade;
  }

  outputColor = vec4(col, inputColor.a);
}
`;

export class ThinLensShutterDimEffect extends Effect {
  constructor() {
    super('ThinLensShutterDimEffect', SHUTTER_DIM_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ['uDim', new Uniform(0)],
      ]),
    });
  }

  update(): void {
    const dim = this.uniforms.get('uDim');
    if (dim) dim.value = fieldCameraShutterFlashState.dim;
  }
}

export const ThinLensShutterDim = createEffectComponent(ThinLensShutterDimEffect);
