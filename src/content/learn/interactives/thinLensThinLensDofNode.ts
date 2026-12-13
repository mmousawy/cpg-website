
// @ts-nocheck
/**
 * Fork of three.js DepthOfFieldNode with thin-lens CoC (same formula as
 * circleOfConfusionMm / the WebGL live-view CoC shader).
 *
 * Bokeh gather (64 + 16 Vogel taps, near/far split) is unchanged from
 * three/addons/tsl/display/DepthOfFieldNode.js.
 *
 * TSL node types are intentionally loose — mirrors three's untyped addon JS.
 */

import {
  HalfFloatType,
  Node,
  NodeMaterial,
  NodeUpdateType,
  QuadMesh,
  RedFormat,
  RenderTarget,
  RendererUtils,
  Vector2,
} from 'three/webgpu';
import {
  Fn,
  context,
  convertToTexture,
  float,
  max,
  min,
  mix,
  nodeObject,
  outputStruct,
  property,
  smoothstep,
  step,
  texture,
  uniform,
  uniformArray,
  uv,
  vec3,
  vec4,
  Loop,
} from 'three/tsl';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';

import {
  DOF_FULL_COC_MM,
  DOF_SENSOR_HEIGHT_MM,
  DOF_SHARP_COC_MM,
  SENSOR_BOKEH_CAP_PX,
  metersPerSceneUnit,
} from './thinLensDofShared';

const _quadMesh = /* @__PURE__ */ new QuadMesh();
let _rendererState: ReturnType<typeof RendererUtils.resetRendererState> | undefined;

type UniformFloat = ReturnType<typeof uniform<number>>;

export class ThinLensDepthOfFieldNode extends Node {
  static get type() {
    return 'ThinLensDepthOfFieldNode';
  }

  textureNode: ReturnType<typeof convertToTexture>;
  viewZNode: ReturnType<typeof nodeObject>;
  /** Kept for API parity with stock dof(); unused by thin-lens CoC. */
  focusDistanceNode: ReturnType<typeof nodeObject>;
  /** Kept for API parity with stock dof(); unused by thin-lens CoC. */
  focalLengthNode: ReturnType<typeof nodeObject>;
  bokehScaleNode: ReturnType<typeof nodeObject>;

  focalLengthMm: UniformFloat;
  apertureN: UniformFloat;
  focusMeters: UniformFloat;
  metersPerScene: UniformFloat;
  sensorHeightMm: UniformFloat;
  viewportHeight: UniformFloat;
  cocSharpMm: UniformFloat;
  cocFullMm: UniformFloat;

  private _invSize = uniform(new Vector2());
  private _CoCRT = new RenderTarget(1, 1, {
    depthBuffer: false,
    type: HalfFloatType,
    format: RedFormat,
    count: 2,
  });
  private _CoCBlurredRT = new RenderTarget(1, 1, {
    depthBuffer: false,
    type: HalfFloatType,
    format: RedFormat,
  });
  private _blur64RT = new RenderTarget(1, 1, {
    depthBuffer: false,
    type: HalfFloatType,
  });
  private _blur16NearRT = new RenderTarget(1, 1, {
    depthBuffer: false,
    type: HalfFloatType,
  });
  private _blur16FarRT = new RenderTarget(1, 1, {
    depthBuffer: false,
    type: HalfFloatType,
  });
  private _compositeRT = new RenderTarget(1, 1, {
    depthBuffer: false,
    type: HalfFloatType,
  });

  private _CoCMaterial = new NodeMaterial();
  private _CoCBlurredMaterial = new NodeMaterial();
  private _blur64Material = new NodeMaterial();
  private _blur16Material = new NodeMaterial();
  private _compositeMaterial = new NodeMaterial();

  private _textureNode = texture(this._compositeRT.texture);
  private _CoCTextureNode = texture(this._CoCRT.texture);
  private _CoCBlurNode = gaussianBlur(this._CoCTextureNode, 1, 2);
  private _blur64TextureNode = texture(this._blur64RT.texture);
  private _blur16NearTextureNode = texture(this._blur16NearRT.texture);
  private _blur16FarTextureNode = texture(this._blur16FarRT.texture);

  updateBeforeType = NodeUpdateType.FRAME;

  constructor(
    textureNode: ReturnType<typeof convertToTexture>,
    viewZNode: ReturnType<typeof nodeObject>,
    focusDistanceNode: ReturnType<typeof nodeObject>,
    focalLengthNode: ReturnType<typeof nodeObject>,
    bokehScaleNode: ReturnType<typeof nodeObject>,
  ) {
    super('vec4');

    this.textureNode = textureNode;
    this.viewZNode = viewZNode;
    this.focusDistanceNode = focusDistanceNode;
    this.focalLengthNode = focalLengthNode;
    this.bokehScaleNode = bokehScaleNode;

    this.focalLengthMm = uniform(50);
    this.apertureN = uniform(2.8);
    this.focusMeters = uniform(5);
    this.metersPerScene = uniform(metersPerSceneUnit());
    this.sensorHeightMm = uniform(DOF_SENSOR_HEIGHT_MM);
    this.viewportHeight = uniform(480);
    this.cocSharpMm = uniform(DOF_SHARP_COC_MM);
    this.cocFullMm = uniform(DOF_FULL_COC_MM);

    this._CoCRT.textures[0]!.name = 'ThinLensDoF.NearField';
    this._CoCRT.textures[1]!.name = 'ThinLensDoF.FarField';
    this._CoCBlurredRT.texture.name = 'ThinLensDoF.NearFieldBlurred';
    this._blur64RT.texture.name = 'ThinLensDoF.Blur64';
    this._blur16NearRT.texture.name = 'ThinLensDoF.Blur16Near';
    this._blur16FarRT.texture.name = 'ThinLensDoF.Blur16Far';
    this._compositeRT.texture.name = 'ThinLensDoF.Composite';
  }

  setSize(width: number, height: number) {
    this._invSize.value.set(1 / width, 1 / height);
    this._CoCRT.setSize(width, height);
    this._compositeRT.setSize(width, height);

    const halfResX = Math.round(width / 2);
    const halfResY = Math.round(height / 2);
    this._CoCBlurredRT.setSize(halfResX, halfResY);
    this._blur64RT.setSize(halfResX, halfResY);
    this._blur16NearRT.setSize(halfResX, halfResY);
    this._blur16FarRT.setSize(halfResX, halfResY);
  }

  getTextureNode() {
    return this._textureNode;
  }

  updateBefore(frame: { renderer: Parameters<typeof RendererUtils.resetRendererState>[0] }) {
    const { renderer } = frame;
    const map = this.textureNode.value as { image: { width: number; height: number } };
    this.setSize(map.image.width, map.image.height);

    _rendererState = RendererUtils.resetRendererState(renderer, _rendererState);
    renderer.setClearColor(0x000000, 0);

    _quadMesh.material = this._CoCMaterial;
    renderer.setRenderTarget(this._CoCRT);
    _quadMesh.name = 'ThinLensDoF [ CoC ]';
    _quadMesh.render(renderer);

    this._CoCTextureNode.value = this._CoCRT.textures[0]!;
    _quadMesh.material = this._CoCBlurredMaterial;
    renderer.setRenderTarget(this._CoCBlurredRT);
    _quadMesh.name = 'ThinLensDoF [ CoC Blur ]';
    _quadMesh.render(renderer);

    this._CoCTextureNode.value = this._CoCBlurredRT.texture;
    _quadMesh.material = this._blur64Material;
    renderer.setRenderTarget(this._blur64RT);
    _quadMesh.name = 'ThinLensDoF [ Blur64 Near ]';
    _quadMesh.render(renderer);

    _quadMesh.material = this._blur16Material;
    renderer.setRenderTarget(this._blur16NearRT);
    _quadMesh.name = 'ThinLensDoF [ Blur16 Near ]';
    _quadMesh.render(renderer);

    this._CoCTextureNode.value = this._CoCRT.textures[1]!;
    _quadMesh.material = this._blur64Material;
    renderer.setRenderTarget(this._blur64RT);
    _quadMesh.name = 'ThinLensDoF [ Blur64 Far ]';
    _quadMesh.render(renderer);

    _quadMesh.material = this._blur16Material;
    renderer.setRenderTarget(this._blur16FarRT);
    _quadMesh.name = 'ThinLensDoF [ Blur16 Far ]';
    _quadMesh.render(renderer);

    _quadMesh.material = this._compositeMaterial;
    renderer.setRenderTarget(this._compositeRT);
    _quadMesh.name = 'ThinLensDoF [ Composite ]';
    _quadMesh.render(renderer);

    RendererUtils.restoreRendererState(renderer, _rendererState);
  }

  setup(builder: { getSharedContext: () => unknown }) {
    const sharedContext = context(builder.getSharedContext());
    const kernels = this._generateKernels();

    const nearField = property('float');
    const farField = property('float');
    const outputNode = outputStruct(nearField, farField);

    const CoC = Fn(() => {
      /** Positive view-space distance along the look axis (scene units → metres). */
      const distanceM = this.viewZNode.negate().mul(this.metersPerScene);
      const f = max(this.focalLengthMm, 1).mul(0.001);
      const N = max(this.apertureN, 1.2);
      const s = max(distanceM, f.mul(1.01));
      const sf = max(this.focusMeters, f.mul(1.01));
      const cocMm = f.mul(f).div(N)
        .mul(s.sub(sf).abs())
        .div(s.mul(max(sf.sub(f), 1e-6)))
        .mul(1000);

      const sharp = max(this.cocSharpMm, 1e-4);
      const full = max(this.cocFullMm, sharp.add(1e-4));
      /** Preview-sized soft map — full disk by ~DOF_FULL_COC_MM, not film→px. */
      const magnitude = smoothstep(sharp, full, cocMm);
      const signedDistance = s.sub(sf);

      nearField.assign(step(signedDistance, 0).mul(magnitude));
      farField.assign(step(0, signedDistance).mul(magnitude));
      return float(0);
    });

    this._CoCMaterial.contextNode = sharedContext;
    this._CoCMaterial.colorNode = CoC();
    this._CoCMaterial.outputNode = outputNode;
    this._CoCMaterial.needsUpdate = true;

    this._CoCBlurredMaterial.colorNode = this._CoCBlurNode;
    this._CoCBlurredMaterial.needsUpdate = true;

    const bokeh64 = uniformArray(kernels.points64);
    const blur64 = Fn(() => {
      const acc = vec3();
      const uvNode = uv();
      const coc = this._CoCTextureNode.sample(uvNode).r;
      const sampleStep = this._invSize.mul(this.bokehScaleNode).mul(coc);
      Loop(64, ({ i }) => {
        const sUV = uvNode.add(sampleStep.mul(bokeh64.element(i)));
        const tap = this.textureNode.sample(sUV);
        acc.addAssign(tap.rgb);
      });
      acc.divAssign(64);
      return vec4(acc, coc);
    });

    this._blur64Material.contextNode = sharedContext;
    this._blur64Material.fragmentNode = blur64();
    this._blur64Material.needsUpdate = true;

    const bokeh16 = uniformArray(kernels.points16);
    const blur16 = Fn(() => {
      const uvNode = uv();
      const col = this._blur64TextureNode.sample(uvNode).toVar();
      const maxVal = col.rgb;
      const coc = col.a;
      const sampleStep = this._invSize.mul(this.bokehScaleNode).mul(coc);
      Loop(16, ({ i }) => {
        const sUV = uvNode.add(sampleStep.mul(bokeh16.element(i)));
        const tap = this._blur64TextureNode.sample(sUV);
        maxVal.assign(max(tap.rgb, maxVal));
      });
      return vec4(maxVal, coc);
    });

    this._blur16Material.contextNode = sharedContext;
    this._blur16Material.fragmentNode = blur16();
    this._blur16Material.needsUpdate = true;

    const composite = Fn(() => {
      const uvNode = uv();
      const near = this._blur16NearTextureNode.sample(uvNode);
      const far = this._blur16FarTextureNode.sample(uvNode);
      const beauty = this.textureNode.sample(uvNode);
      const blendNear = min(near.a, 0.5).mul(2);
      const blendFar = min(far.a, 0.5).mul(2);
      const result = vec4(0, 0, 0, 1).toVar();
      result.rgb = mix(beauty.rgb, far.rgb, blendFar);
      result.rgb = mix(result.rgb, near.rgb, blendNear);
      return result;
    });

    this._compositeMaterial.contextNode = sharedContext;
    this._compositeMaterial.fragmentNode = composite();
    this._compositeMaterial.needsUpdate = true;

    return this._textureNode;
  }

  private _generateKernels() {
    const GOLDEN_ANGLE = 2.39996323;
    const SAMPLES = 80;
    const points64: Vector2[] = [];
    const points16: Vector2[] = [];
    let idx64 = 0;
    let idx16 = 0;
    for (let i = 0; i < SAMPLES; i += 1) {
      const theta = i * GOLDEN_ANGLE;
      const r = Math.sqrt(i) / Math.sqrt(SAMPLES);
      const p = new Vector2(r * Math.cos(theta), r * Math.sin(theta));
      if (i % 5 === 0) {
        points16[idx16] = p;
        idx16 += 1;
      } else {
        points64[idx64] = p;
        idx64 += 1;
      }
    }
    return { points16, points64 };
  }

  dispose() {
    super.dispose();
    this._CoCRT.dispose();
    this._CoCBlurredRT.dispose();
    this._blur64RT.dispose();
    this._blur16NearRT.dispose();
    this._blur16FarRT.dispose();
    this._compositeRT.dispose();
    this._CoCMaterial.dispose();
    this._CoCBlurredMaterial.dispose();
    this._blur64Material.dispose();
    this._blur16Material.dispose();
    this._compositeMaterial.dispose();
    this._CoCBlurNode.dispose();
  }
}

/**
 * TSL helper — mirrors three's `dof()` but returns {@link ThinLensDepthOfFieldNode}.
 */
export function thinLensDof(
  node: unknown,
  viewZNode: unknown,
  focusDistance: unknown = 1,
  focalLength: unknown = 1,
  bokehScale: unknown = SENSOR_BOKEH_CAP_PX,
) {
  return new ThinLensDepthOfFieldNode(
    convertToTexture(node as never),
    nodeObject(viewZNode as never),
    nodeObject(focusDistance as never),
    nodeObject(focalLength as never),
    nodeObject(bokehScale as never),
  );
}
