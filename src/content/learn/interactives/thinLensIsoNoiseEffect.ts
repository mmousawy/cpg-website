import { createEffectComponent } from '@react-three/postprocessing';
import { BlendFunction, Effect } from 'postprocessing';
import { Uniform, Vector2 } from 'three';

/**
 * RGB sensor grain on display-referred pixels (after ACES).
 * One colored speckle per screen pixel: strong in shadows, faint on sky/sun.
 * Runs after tone mapping so dark linear HDR values are not drowned by additive noise.
 */
const ISO_NOISE_FRAGMENT = /* glsl */ `
uniform float uOpacity;
uniform float uChroma;
uniform float uTime;
uniform vec2 uResolution;

// Hash without sin — the old sine hash drew diagonal waves across the frame.
float tlIsoHash(vec2 p, float seed) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + seed);
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  if (uOpacity <= 0.0001) {
    outputColor = inputColor;
    return;
  }

  vec2 res = max(uResolution, vec2(1.0));
  vec2 px = floor(uv * res);
  float seed = fract(uTime * 0.37);
  vec3 rgb = vec3(
    tlIsoHash(px, seed),
    tlIsoHash(px + vec2(19.19, 47.13), seed + 0.17),
    tlIsoHash(px + vec2(73.31, 11.17), seed + 0.41)
  );
  float lumaNoise = tlIsoHash(px + vec2(3.7, 91.2), seed + 0.63);
  vec3 grain = mix(vec3(lumaNoise), rgb, clamp(uChroma, 0.0, 1.0)) * 2.0 - 1.0;

  vec3 src = max(inputColor.rgb, vec3(0.0));
  float y = dot(src, vec3(0.2126, 0.7152, 0.0722));
  float darkWeight = mix(1.0, 0.07, smoothstep(0.10, 0.78, y));

  // Ease harder at low ISO so 200/400 stay quiet; high ISO still reads.
  float amp = pow(clamp(uOpacity, 0.0, 1.0), 1.45) * 0.045;
  vec3 col = clamp(src + grain * amp * darkWeight, 0.0, 1.0);
  outputColor = vec4(col, inputColor.a);
}
`;

export class ThinLensIsoNoiseEffect extends Effect {
  constructor() {
    super('ThinLensIsoNoiseEffect', ISO_NOISE_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ['uOpacity', new Uniform(0)],
        ['uChroma', new Uniform(0.9)],
        ['uTime', new Uniform(0)],
        ['uResolution', new Uniform(new Vector2(1, 1))],
      ]),
    });
  }

  update(_renderer: unknown, _inputBuffer: unknown, deltaTime: number): void {
    const time = this.uniforms.get('uTime');
    if (time) time.value += deltaTime;
  }

  /** Named apart from `opacity` so the composer does not mix grain via blendMode. */
  set grainOpacity(value: number) {
    const uniform = this.uniforms.get('uOpacity');
    if (uniform) uniform.value = value;
  }

  get grainOpacity(): number {
    return this.uniforms.get('uOpacity')?.value ?? 0;
  }

  set grainChroma(value: number) {
    const uniform = this.uniforms.get('uChroma');
    if (uniform) uniform.value = value;
  }

  get grainChroma(): number {
    return this.uniforms.get('uChroma')?.value ?? 0;
  }

  setResolution(width: number, height: number): void {
    const uniform = this.uniforms.get('uResolution');
    if (uniform?.value instanceof Vector2) {
      uniform.value.set(width, height);
    }
  }
}

export const ThinLensIsoNoise = createEffectComponent(ThinLensIsoNoiseEffect);
