'use client';

/**
 * Live-view sensor panel — WebGL postprocessing DoF with thin-lens CoC.
 */

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  BrightnessContrast,
  DepthOfField,
  EffectComposer,
  SMAA,
} from '@react-three/postprocessing';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { ShaderMaterial } from 'three';
import { BlendFunction, type DepthOfFieldEffect } from 'postprocessing';
import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PerspectiveCamera as ThreePerspectiveCamera,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
} from 'three';

import FieldCameraShutterFlashController from './FieldCameraShutterFlashController';
import ThinLensAtmosphericFogPass from './ThinLensAtmosphericFogPass';
import { ThinLensShutterDim } from './thinLensShutterDimEffect';
import { ThinLensLensFlareDrive } from './ThinLensSunFlarePass';
import ThinLensWorld from './ThinLensWorld';
import { THIN_LENS_GL_PROPS } from './ThinLensWebGLSupport';
import {
  fieldCameraSceneLightScale,
} from './fieldCameraExposure';
import { apertureBrightnessMultiplier } from './thinLensMath';
import {
  DOF_COC_MAGNITUDE_CAP,
  DOF_FOCUS_PLANE_DEADBAND_M,
  DOF_FOCUS_PLANE_RAMP_M,
  DOF_SENSOR_HEIGHT_MM,
  DOF_SOFT_COC_MM,
  SENSOR_BOKEH_CAP_PX,
  SENSOR_CLIP_FAR,
  metersPerSceneUnit,
  sensorExposureGrade,
} from './thinLensDofShared';
import {
  FOCUS_SLIDER_FAR_METERS,
  MIN_FOCUS_METERS,
  clamp,
  playgroundLookDirection,
  metersToScene,
  sceneToMeters,
  sensorVerticalFovDegrees,
  type ThinLensCameraView,
  type ThinLensTreeView,
} from './thinLensSceneShared';

const _lookDir = new Vector3();
const _frontLocal = new Vector3();
const _aimQuat = new Quaternion();
const _negX = new Vector3(-1, 0, 0);

/** Must stay in sync with postprocessing `length(viewPosition)` + `focusDistance`. */
const THIN_LENS_COC_MARKER = 'thinLensCocPhysicsV2Rclick';
/** Iris taps per bokeh pass (playground runs bench + sensor — keep GPU headroom). */
const BOKEH_BASE_SAMPLES = 48;
const BOKEH_FILL_SAMPLES = 32;
const BOKEH_IRIS_BLADES = 6;
const BOKEH_CIRCLE_F_NUMBER = 1.4;
const BOKEH_HEX_F_NUMBER = 5.6;
const BOKEH_IRIS_ROTATION = Math.PI / 12;

const dofBokehUpgraded = new WeakSet<DepthOfFieldEffect>();
const dofBokehIrisMorph = new WeakMap<DepthOfFieldEffect, number>();

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function bokehIrisMorph(fNumber: number): number {
  return smoothstep01(
    BOKEH_CIRCLE_F_NUMBER,
    BOKEH_HEX_F_NUMBER,
    Math.max(fNumber, BOKEH_CIRCLE_F_NUMBER),
  );
}

function irisBoundaryRadius(
  theta: number,
  blades: number,
  morph: number,
): number {
  if (morph <= 1e-4) return 1;
  const sector = (Math.PI * 2) / blades;
  const local = ((theta % sector) + sector) % sector - sector * 0.5;
  const polygon = 1 / Math.max(Math.cos(local), 1e-4);
  return 1 + morph * (polygon - 1);
}

function makeIrisBokehKernel(
  count: number,
  morph: number,
  blades = BOKEH_IRIS_BLADES,
): Float32Array {
  const pairs = Math.ceil(count / 2);
  const data = new Float32Array(pairs * 4);
  const golden = 2.39996323;
  const sqrtN = Math.sqrt(count);
  for (let i = 0; i < count; i += 1) {
    const theta = i * golden + BOKEH_IRIS_ROTATION;
    const r = (Math.sqrt(i) / sqrtN) * irisBoundaryRadius(theta, blades, morph);
    const u = r * Math.cos(theta);
    const v = r * Math.sin(theta);
    const slot = Math.floor(i / 2) * 4;
    if (i % 2 === 0) {
      data[slot] = u;
      data[slot + 1] = v;
    } else {
      data[slot + 2] = u;
      data[slot + 3] = v;
    }
  }
  return data;
}

type DofBokehMaterial = {
  uniforms: Record<string, { value: unknown }>;
  defines?: Record<string, unknown>;
  fragmentShader: string;
  needsUpdate: boolean;
  cocBuffer: unknown;
};

type DofPasses = DepthOfFieldEffect & {
  renderTargetCoC: { texture: unknown };
  renderTargetCoCBlurred: { texture: unknown };
  bokehNearBasePass: { fullscreenMaterial: DofBokehMaterial };
  bokehFarBasePass: { fullscreenMaterial: DofBokehMaterial };
  bokehNearFillPass: { fullscreenMaterial: DofBokehMaterial };
  bokehFarFillPass: { fullscreenMaterial: DofBokehMaterial };
  maskPass: { fullscreenMaterial: DofBokehMaterial };
  setFragmentShader: (shader: string) => void;
};

function applyIrisKernels(effect: DepthOfFieldEffect, morph: number) {
  const dof = effect as DofPasses;
  const kernelBase = makeIrisBokehKernel(BOKEH_BASE_SAMPLES, morph);
  const kernelFill = makeIrisBokehKernel(BOKEH_FILL_SAMPLES, morph);
  for (const pass of [dof.bokehNearBasePass, dof.bokehFarBasePass]) {
    pass.fullscreenMaterial.uniforms.kernel64.value = kernelBase;
  }
  for (const pass of [dof.bokehNearFillPass, dof.bokehFarFillPass]) {
    pass.fullscreenMaterial.uniforms.kernel16.value = kernelFill;
  }
  dofBokehIrisMorph.set(effect, morph);
}

const THIN_LENS_DOF_MARKER = 'thinLensDofExteriorV37';
const THIN_LENS_BOKEH_MARKER = 'thinLensNearExteriorV37';
const THIN_LENS_NEAR_FILL_MARKER = 'thinLensNearFillCopyV29';
const THIN_LENS_FAR_FILL_MARKER = 'thinLensFarFillCopyV29';
/** sRGB viewfinder clear (#51697c) — empty near plates read as this, not black. */
const VIEWFINDER_CLEAR_GLSL = 'vec3(0.31764706,0.41176471,0.48627451)';
const NEAR_BASE_LOOPS = BOKEH_BASE_SAMPLES / 2;

/**
 * RGB-only mix; near weights from raw CoC (not Kawase-blurred) so silhouettes
 * don't get a dark ring where blurred CoC overlaps sharp input.
 */
const THIN_LENS_DOF_COMPOSITE = `#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D nearColorBuffer;uniform mediump sampler2D farColorBuffer;
#else
uniform lowp sampler2D nearColorBuffer;uniform lowp sampler2D farColorBuffer;
#endif
uniform lowp sampler2D farCoCBuffer;uniform lowp sampler2D nearCoCBuffer;uniform float scale;void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
// ${THIN_LENS_DOF_MARKER}
vec3 colorNear=texture2D(nearColorBuffer,uv).rgb;vec3 colorFar=texture2D(farColorBuffer,uv).rgb;
vec2 cocRaw=texture2D(farCoCBuffer,uv).rg;
float farMix=smoothstep(0.018,0.38,cocRaw.g);
float nearC=max(cocRaw.r,texture2D(nearCoCBuffer,uv).r);
vec3 vfClear=${VIEWFINDER_CLEAR_GLSL};
float nearLooksClear=1.0-step(0.08,length(colorNear-vfClear));
float nearMix=smoothstep(0.006,0.24,nearC);
nearMix=nearMix*nearMix*(3.0-2.0*nearMix);
float bgPlate=(1.0-smoothstep(0.028,0.075,cocRaw.r))*(1.0-nearLooksClear);
if(bgPlate>0.5){float effPx=0.0;vec2 suv;float sR;float distPx;int si;
for(si=0;si<16;si+=1){float t=float(si)*0.39269908;float r=sqrt((float(si)+0.5)/16.0);vec2 k=vec2(cos(t),sin(t))*r;
suv=clamp(uv-texelSize*scale*k,vec2(0.001),vec2(0.999));sR=texture2D(farCoCBuffer,suv).r*scale;distPx=scale*r;
if(sR>0.32&&distPx<sR+1.05)effPx=max(effPx,sR);}
nearMix=max(nearMix,smoothstep(0.55,4.2,effPx)*bgPlate);
nearMix=max(nearMix,smoothstep(0.008,0.05,length(colorNear-inputColor.rgb))*bgPlate);}
nearMix*=1.0-nearLooksClear;
vec3 color=mix(inputColor.rgb,colorFar,farMix);
color=mix(color,colorNear,nearMix);
outputColor=vec4(color,1.0);}`;

const STOCK_BOKEH_FRAGMENT = `#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D inputBuffer;
#else
uniform lowp sampler2D inputBuffer;
#endif
#if PASS == 1
uniform vec4 kernel64[32];
#else
uniform vec4 kernel16[8];
#endif
uniform lowp sampler2D cocBuffer;uniform vec2 texelSize;uniform float scale;varying vec2 vUv;void main(){
#ifdef FOREGROUND
vec2 cocNearFar=texture2D(cocBuffer,vUv).rg*scale;float coc=cocNearFar.x;
#else
float coc=texture2D(cocBuffer,vUv).g*scale;
#endif
if(coc==0.0){gl_FragColor=texture2D(inputBuffer,vUv);}else{
#ifdef FOREGROUND
vec2 step=texelSize*max(cocNearFar.x,cocNearFar.y);
#else
vec2 step=texelSize*coc;
#endif
#if PASS == 1
vec4 acc=vec4(0.0);for(int i=0;i<32;++i){vec4 kernel=kernel64[i];vec2 uv=step*kernel.xy+vUv;acc+=texture2D(inputBuffer,uv);uv=step*kernel.zw+vUv;acc+=texture2D(inputBuffer,uv);}gl_FragColor=acc/64.0;
#else
vec4 maxValue=texture2D(inputBuffer,vUv);for(int i=0;i<8;++i){vec4 kernel=kernel16[i];vec2 uv=step*kernel.xy+vUv;maxValue=max(texture2D(inputBuffer,uv),maxValue);uv=step*kernel.zw+vUv;maxValue=max(texture2D(inputBuffer,uv),maxValue);}gl_FragColor=maxValue;
#endif
}}`;

const CLAMP_UV = 'uv=clamp(uv,vec2(0.001),vec2(0.999));';

function bokehSampleWeightAssign(
  cocChannel: 'r' | 'g',
  weightFloor = 0.04,
): string {
  const read = `sCoC=texture2D(cocBuffer,uv).${cocChannel}*scale;`;
  return `${read}w=smoothstep(coc-2.0,coc+0.75,sCoC);w=max(w,${weightFloor});`;
}

/** Fill = pass through base gather (stock max-fill = floating highlight slabs). */
const BOKEH_FILL_COPY_FRAGMENT = (marker: string) =>
  `// ${marker}
varying vec2 vUv;uniform sampler2D inputBuffer;void main(){gl_FragColor=vec4(texture2D(inputBuffer,vUv).rgb,1.0);}`;

function buildBokehBaseShader(
  cocChannel: 'r' | 'g',
  foregroundGather = cocChannel === 'r',
): string {
  const weight = bokehSampleWeightAssign(cocChannel, 0.04);
  const blendKnee = foregroundGather ? '0.12,0.95' : '0.12,2.5';
  let fragment = STOCK_BOKEH_FRAGMENT;
  if (foregroundGather) {
    fragment = fragment.replace(
      'vec2 step=texelSize*max(cocNearFar.x,cocNearFar.y);',
      'vec2 step=texelSize*cocNearFar.x;',
    );
  }
  const gatherReplaceFar = `vec4 acc=vec4(0.0);float wSum=0.0;float sCoC=0.0;float w=0.0;for(int i=0;i<${NEAR_BASE_LOOPS};++i){vec4 kernel=kernel64[i];vec2 uv=step*kernel.xy+vUv;${CLAMP_UV}vec4 s=texture2D(inputBuffer,uv);${weight}acc+=s*w;wSum+=w;uv=step*kernel.zw+vUv;${CLAMP_UV}s=texture2D(inputBuffer,uv);${weight}acc+=s*w;wSum+=w;}vec3 blurred=(acc/max(wSum,1.0e-3)).rgb;gl_FragColor=vec4(mix(sharpColor.rgb,blurred,blend),1.0);`;
  const gatherReplaceNear = `float effCoc=0.0;vec2 suv;float sNear;float distPx;float spill=0.0;float spillGate=0.0;
if(coc<1.15){for(int j=0;j<${NEAR_BASE_LOOPS};++j){vec4 k2=kernel64[j];
suv=clamp(vUv-texelSize*scale*k2.xy,vec2(0.001),vec2(0.999));sNear=texture2D(cocBuffer,suv).r*scale;distPx=scale*length(k2.xy);
if(sNear>0.32&&distPx<sNear+1.08)effCoc=max(effCoc,sNear);
suv=clamp(vUv+texelSize*scale*k2.xy,vec2(0.001),vec2(0.999));sNear=texture2D(cocBuffer,suv).r*scale;distPx=scale*length(k2.xy);
if(sNear>0.32&&distPx<sNear+1.08)effCoc=max(effCoc,sNear);
suv=clamp(vUv-texelSize*scale*k2.zw,vec2(0.001),vec2(0.999));sNear=texture2D(cocBuffer,suv).r*scale;distPx=scale*length(k2.zw);
if(sNear>0.32&&distPx<sNear+1.08)effCoc=max(effCoc,sNear);}
spillGate=max(1.2,coc+1.0);spill=(1.0-step(0.7,coc))*step(spillGate,effCoc);}
if(spill>0.5){vec2 gStep=texelSize*effCoc;vec4 acc=vec4(0.0);float wSum=0.0;float kr;float gw;vec2 uv;
for(int i=0;i<${NEAR_BASE_LOOPS};++i){vec4 kernel=kernel64[i];
uv=gStep*kernel.xy+vUv;${CLAMP_UV}kr=length(kernel.xy);gw=0.1+0.9*exp(-kr*kr*0.85);acc+=texture2D(inputBuffer,uv)*gw;wSum+=gw;
uv=gStep*kernel.zw+vUv;${CLAMP_UV}kr=length(kernel.zw);gw=0.1+0.9*exp(-kr*kr*0.85);acc+=texture2D(inputBuffer,uv)*gw;wSum+=gw;}
gl_FragColor=vec4(acc.rgb/max(wSum,1.0e-3),1.0);}
else if(coc<0.35){gl_FragColor=vec4(sharpColor.rgb,1.0);}
else{vec2 gStep=texelSize*coc;vec4 acc=vec4(0.0);float wSum=0.0;float sCoC;float w;vec2 uv;vec4 s;
for(int i=0;i<${NEAR_BASE_LOOPS};++i){vec4 kernel=kernel64[i];
uv=gStep*kernel.xy+vUv;${CLAMP_UV}s=texture2D(inputBuffer,uv);${weight}acc+=s*w;wSum+=w;
uv=gStep*kernel.zw+vUv;${CLAMP_UV}s=texture2D(inputBuffer,uv);${weight}acc+=s*w;wSum+=w;}
vec3 blurred=acc.rgb/max(wSum,1.0e-3);float blendFg=smoothstep(0.12,0.95,coc);
gl_FragColor=vec4(mix(sharpColor.rgb,blurred,blendFg),1.0);}`;
  const gatherReplace = foregroundGather
    ? gatherReplaceNear
    : gatherReplaceFar;
  const cocEntry = foregroundGather
    ? 'vec4 sharpColor=texture2D(inputBuffer,vUv);'
    : `vec4 sharpColor=texture2D(inputBuffer,vUv);float blend=smoothstep(${blendKnee},coc);if(blend<1.0e-4){gl_FragColor=vec4(sharpColor.rgb,1.0);}else{`;
  let built = fragment
    .replace(
      'void main(){',
      `void main(){// ${THIN_LENS_BOKEH_MARKER}`,
    )
    .replace(
      'if(coc==0.0){gl_FragColor=texture2D(inputBuffer,vUv);}else{',
      cocEntry,
    )
    .replace(
      'vec4 acc=vec4(0.0);for(int i=0;i<32;++i){vec4 kernel=kernel64[i];vec2 uv=step*kernel.xy+vUv;acc+=texture2D(inputBuffer,uv);uv=step*kernel.zw+vUv;acc+=texture2D(inputBuffer,uv);}gl_FragColor=acc/64.0;',
      gatherReplace,
    )
    .replace(
      'uniform vec4 kernel64[32];',
      `uniform vec4 kernel64[${NEAR_BASE_LOOPS}];`,
    );
  if (foregroundGather) {
    built = built.replace(
      `#ifdef FOREGROUND
vec2 step=texelSize*cocNearFar.x;
#else
vec2 step=texelSize*coc;
#endif
#if PASS == 1`,
      '#if PASS == 1',
    );
    built = built.replace('#endif\n}}', '#endif\n}');
  }
  return built;
}

function bindCocTexture(mat: DofBokehMaterial, texture: unknown) {
  mat.cocBuffer = texture;
  const uniform = mat.uniforms.cocBuffer;
  if (uniform) uniform.value = texture;
}

function resolveSensorFocusSceneDistance(focusDistance: number | null): number {
  if (focusDistance !== null && Number.isFinite(focusDistance)) {
    return focusDistance;
  }
  return metersToScene(500);
}

function ensureThinLensCocMaterial(
  mat: ShaderMaterial,
  {
    focalLength,
    fNumber,
    viewportHeight,
  }: {
    focalLength: number;
    fNumber: number;
    viewportHeight: number;
  },
) {
  if (!mat.fragmentShader.includes(THIN_LENS_COC_MARKER)) {
    mat.fragmentShader = THIN_LENS_COC_FRAGMENT;
    mat.needsUpdate = true;
  }
  if (!mat.uniforms.focalLengthMm) {
    mat.uniforms.focalLengthMm = { value: focalLength };
    mat.uniforms.apertureN = { value: fNumber };
    mat.uniforms.metersPerScene = { value: metersPerSceneUnit() };
    mat.uniforms.sensorHeightMm = { value: DOF_SENSOR_HEIGHT_MM };
    mat.uniforms.viewportHeight = { value: viewportHeight };
    mat.uniforms.cocSoftMm = { value: DOF_SOFT_COC_MM };
    mat.uniforms.cocMagnitudeCap = { value: DOF_COC_MAGNITUDE_CAP };
    mat.needsUpdate = true;
  }
}

function applyThinLensDofPatches(effect: DepthOfFieldEffect) {
  const dof = effect as DofPasses;
  const rawCoc = dof.renderTargetCoC.texture;
  const blurredCoc = dof.renderTargetCoCBlurred.texture;
  const nearBase = dof.bokehNearBasePass.fullscreenMaterial;
  const farBase = dof.bokehFarBasePass.fullscreenMaterial;
  const nearFill = dof.bokehNearFillPass.fullscreenMaterial;
  const farFill = dof.bokehFarFillPass.fullscreenMaterial;
  nearBase.fragmentShader = buildBokehBaseShader('r', true);
  farBase.fragmentShader = buildBokehBaseShader('g', false);
  nearFill.fragmentShader = BOKEH_FILL_COPY_FRAGMENT(THIN_LENS_NEAR_FILL_MARKER);
  farFill.fragmentShader = BOKEH_FILL_COPY_FRAGMENT(THIN_LENS_FAR_FILL_MARKER);
  nearBase.needsUpdate = true;
  farBase.needsUpdate = true;
  nearFill.needsUpdate = true;
  farFill.needsUpdate = true;
  /** Raw CoC on near passes — Kawase blur smears defocus onto silhouettes (dark rim). */
  bindCocTexture(nearBase, rawCoc);
  bindCocTexture(nearFill, rawCoc);
  bindCocTexture(farBase, rawCoc);
  bindCocTexture(farFill, rawCoc);
  const uniforms = (effect as { uniforms?: Map<string, { value: unknown }> })
    .uniforms;
  const nearCoC = uniforms?.get('nearCoCBuffer');
  const farCoC = uniforms?.get('farCoCBuffer');
  /** Blurred near CoC widens composite mix past silhouettes; raw CoC stays on bokeh taps. */
  if (nearCoC) nearCoC.value = blurredCoc;
  if (farCoC) farCoC.value = rawCoc;
  dof.setFragmentShader(THIN_LENS_DOF_COMPOSITE);
}

function upgradeDofBokehQuality(effect: DepthOfFieldEffect, fNumber: number) {
  const morph = bokehIrisMorph(fNumber);
  if (dofBokehUpgraded.has(effect)) {
    const prev = dofBokehIrisMorph.get(effect);
    if (prev === undefined || Math.abs(prev - morph) > 1e-4) {
      applyIrisKernels(effect, morph);
    }
    const current = (effect as { fragmentShader?: string }).fragmentShader ?? '';
    const dofPasses = effect as DofPasses;
    const nearShader =
      dofPasses.bokehNearBasePass.fullscreenMaterial.fragmentShader ?? '';
    const nearFillShader =
      dofPasses.bokehNearFillPass.fullscreenMaterial.fragmentShader ?? '';
    const farFillShader =
      dofPasses.bokehFarFillPass.fullscreenMaterial.fragmentShader ?? '';
    if (
      !current.includes(THIN_LENS_DOF_MARKER)
      || !nearShader.includes(THIN_LENS_BOKEH_MARKER)
      || !nearFillShader.includes(THIN_LENS_NEAR_FILL_MARKER)
      || !farFillShader.includes(THIN_LENS_FAR_FILL_MARKER)
    ) {
      applyThinLensDofPatches(effect);
    }
    return;
  }
  dofBokehUpgraded.add(effect);
  applyThinLensDofPatches(effect);
  applyIrisKernels(effect, morph);
}

const THIN_LENS_COC_FRAGMENT = `#include <common>
#include <packing>
#ifdef GL_FRAGMENT_PRECISION_HIGH
uniform highp sampler2D depthBuffer;
#else
uniform mediump sampler2D depthBuffer;
#endif
uniform mat4 projectionMatrix;
uniform mat4 projectionMatrixInverse;
uniform float cameraNear;
uniform float cameraFar;
uniform float focusDistance;
uniform float focusRange;
uniform float focalLengthMm;
uniform float apertureN;
uniform float metersPerScene;
uniform float sensorHeightMm;
uniform float viewportHeight;
uniform float cocSoftMm;
uniform float cocMagnitudeCap;
varying vec2 vUv;
float readDepth(const in vec2 uv){
#if DEPTH_PACKING == 3201
float depth=unpackRGBAToDepth(texture2D(depthBuffer,uv));
#else
float depth=texture2D(depthBuffer,uv).r;
#endif
#if defined(USE_LOGARITHMIC_DEPTH_BUFFER) || defined(LOG_DEPTH)
float d=pow(2.0,depth*log2(cameraFar+1.0))-1.0;float a=cameraFar/(cameraFar-cameraNear);float b=cameraFar*cameraNear/(cameraNear-cameraFar);depth=a+b/d;
#elif defined(USE_REVERSED_DEPTH_BUFFER)
depth=1.0-depth;
#endif
return depth;}
#ifdef PERSPECTIVE_CAMERA
#define getViewZ(depth) perspectiveDepthToViewZ(depth, cameraNear, cameraFar)
#else
#define getViewZ(depth) orthographicDepthToViewZ(depth, cameraNear, cameraFar)
#endif
vec3 getViewPosition(const in vec2 screenPosition,const in float depth,const in float viewZ){vec4 clipPosition=vec4(vec3(screenPosition,depth)*2.0-1.0,1.0);float clipW=projectionMatrix[2][3]*viewZ+projectionMatrix[3][3];clipPosition*=clipW;return(projectionMatrixInverse*clipPosition).xyz;}
vec3 getViewPosition(const in vec2 screenPosition,const in float depth){return getViewPosition(screenPosition,depth,getViewZ(depth));}
void main(){
float depth=readDepth(vUv);
vec3 viewPosition=getViewPosition(vUv,depth);
float distanceM=length(viewPosition)*metersPerScene;
float ${THIN_LENS_COC_MARKER}=1.0;
float f=max(focalLengthMm,1.0)*0.001;
float N=max(apertureN,1.2);
float s=max(distanceM,f*1.01);
float sf=max(focusDistance*metersPerScene,f*1.01);
float cocMm=((f*f)/N)*(abs(s-sf)/(s*max(sf-f,1.0e-6)))*1000.0;
float soft=max(cocSoftMm,1.0e-4);
float raw=cocMm/(cocMm+soft);
float magnitude=min(raw,cocMagnitudeCap);
float signedDistance=s-sf;
float axisM=abs(signedDistance);
float deadband=${DOF_FOCUS_PLANE_DEADBAND_M};
float rampEnd=deadband+${DOF_FOCUS_PLANE_RAMP_M};
float ramp=smoothstep(deadband,rampEnd,axisM);
ramp=ramp*ramp*(3.0-2.0*ramp);
magnitude*=ramp;
float nearSide=signedDistance<0.0?1.0:0.0;
float farSide=signedDistance>0.0?1.0:0.0;
gl_FragColor.rg=magnitude*vec2(nearSide,farSide);
}`;

function SensorCameraRig({
  cameraView,
  focalLength,
}: {
  cameraView: ThinLensCameraView;
  focalLength: number;
}) {
  useFrame(({ camera, size, gl }) => {
    if (!(camera instanceof ThreePerspectiveCamera)) return;
    gl.setClearColor('#51697c', 1);
    playgroundLookDirection(cameraView.yaw, cameraView.pitch, _lookDir);
    _aimQuat.setFromUnitVectors(_negX, _lookDir);
    // Front glass in barrel-local space, then into world via the same aim.
    _frontLocal
      .set(cameraView.frontLensX - cameraView.barrelFrontX, 0, 0)
      .applyQuaternion(_aimQuat);
    camera.position.set(
      cameraView.barrelFrontX + _frontLocal.x,
      cameraView.worldY + _frontLocal.y,
      cameraView.lateralZ + _frontLocal.z,
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(
      camera.position.x + _lookDir.x * 200,
      camera.position.y + _lookDir.y * 200,
      camera.position.z + _lookDir.z * 200,
    );
    camera.fov = sensorVerticalFovDegrees(focalLength);
    camera.aspect = size.width / Math.max(size.height, 1);
    camera.near = 2;
    camera.far = SENSOR_CLIP_FAR;
    camera.updateProjectionMatrix();
  });
  return null;
}

function SensorEffects({
  focusDistance,
  focalLength,
  fNumber,
  brightness,
}: {
  focusDistance: number | null;
  focalLength: number;
  fNumber: number;
  brightness: number;
}) {
  const { size, invalidate } = useThree();
  const dofRef = useRef<DepthOfFieldEffect>(null);

  const worldFocusDistance = resolveSensorFocusSceneDistance(focusDistance);
  const focusSceneRef = useRef(worldFocusDistance);
  focusSceneRef.current = worldFocusDistance;
  const opticsRef = useRef({
    focalLength,
    fNumber,
    viewportHeight: size.height,
  });
  opticsRef.current = { focalLength, fNumber, viewportHeight: size.height };
  const prevFocusSceneRef = useRef(worldFocusDistance);
  if (prevFocusSceneRef.current !== worldFocusDistance) {
    prevFocusSceneRef.current = worldFocusDistance;
    invalidate();
  }

  useFrame(() => {
    const effect = dofRef.current;
    if (!effect) return;
    upgradeDofBokehQuality(effect, fNumber);

    const mat = effect.circleOfConfusionMaterial;
    if (!mat?.fragmentShader) return;

    const optics = opticsRef.current;
    ensureThinLensCocMaterial(mat, optics);

    const focusScene = focusSceneRef.current;
    mat.focusDistance = focusScene;

    const uniforms = mat.uniforms;
    uniforms.focalLengthMm.value = optics.focalLength;
    uniforms.apertureN.value = optics.fNumber;
    uniforms.focusDistance.value = focusScene;
    uniforms.metersPerScene.value = metersPerSceneUnit();
    uniforms.sensorHeightMm.value = DOF_SENSOR_HEIGHT_MM;
    uniforms.viewportHeight.value = optics.viewportHeight;
    uniforms.cocSoftMm.value = DOF_SOFT_COC_MM;
    uniforms.cocMagnitudeCap.value = DOF_COC_MAGNITUDE_CAP;
  }, 1);

  const { brightnessOffset, contrast } = sensorExposureGrade(brightness);

  return (
    <>
      <ThinLensLensFlareDrive
        fNumber={fNumber}
      />
      {/* MSAA off so depth matches grass silhouettes for thin-lens CoC. */}
      <EffectComposer
        mergeMode="none"
        multisampling={0}
        enableNormalPass={false}
      >
        <ThinLensAtmosphericFogPass
          bench={false}
        />
        <SMAA />
        <DepthOfField
          ref={dofRef}
          blendFunction={BlendFunction.SRC}
          focusDistance={worldFocusDistance}
          focusRange={0}
          bokehScale={SENSOR_BOKEH_CAP_PX}
          resolutionScale={1}
        />
        <BrightnessContrast
          brightness={brightnessOffset}
          contrast={contrast}
        />
        <ThinLensShutterDim />
      </EffectComposer>
    </>
  );
}

export type ThinLensSensorCanvasProps = {
  trees: readonly ThinLensTreeView[];
  cameraView: ThinLensCameraView;
  focalLength: number;
  fNumber: number;
  focusDistance: number | null;
  /** When set, overrides aperture-only brightness for exposure triangle grading. */
  exposureBrightness?: number;
  /** Disable pointer events (e.g. third-person picture-in-picture). */
  pointerEvents?: 'auto' | 'none';
  className?: string;
  /** Tap / click the live view to focus at that subject distance. */
  onAutoFocusMeters?: (meters: number | null) => void;
  /** Left-click shutter — increment to flash dim briefly. */
  shutterSignal?: number;
};

const _focusNdc = new Vector2();
const _focusRaycaster = new Raycaster();
const TOUCH_FOCUS_TAP_PX = 12;

function SensorFocusPicker({
  enabled,
  onAutoFocusMeters,
}: {
  enabled: boolean;
  onAutoFocusMeters: (meters: number | null) => void;
}) {
  const { camera, scene, gl } = useThree();
  const onPickRef = useRef(onAutoFocusMeters);
  onPickRef.current = onAutoFocusMeters;
  const touchTapRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    leftHalf: boolean;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const el = gl.domElement;

    const pickAtNdc = (ndcX: number, ndcY: number) => {
      camera.updateMatrixWorld();
      _focusNdc.set(ndcX, ndcY);
      _focusRaycaster.setFromCamera(_focusNdc, camera);
      const hits = _focusRaycaster.intersectObjects(scene.children, true);
      const hit = hits.find((entry) => {
        let obj: { userData?: Record<string, unknown>; parent: unknown } | null = entry.object;
        while (obj) {
          if (obj.userData?.skipFocusPick) return false;
          obj = obj.parent as typeof obj;
        }
        return true;
      });
      if (!hit) {
        onPickRef.current(null);
        return;
      }
      /** Same metric as CoC `length(viewPosition)` and `cocMaterial.focusDistance`. */
      const meters = sceneToMeters(hit.distance);
      if (!Number.isFinite(meters) || meters >= FOCUS_SLIDER_FAR_METERS) {
        onPickRef.current(null);
        return;
      }
      onPickRef.current(Math.max(MIN_FOCUS_METERS, meters));
    };

    const pickAtClient = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pickAtNdc(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
    };

    const lockOwnsCanvas = () => {
      const locked = document.pointerLockElement;
      if (!locked) return false;
      return locked === el || locked.contains(el);
    };

    const onCanvasPointerDown = (event: PointerEvent) => {
      // Locked: right click refocuses (left click is shutter on the wrapper).
      if (lockOwnsCanvas()) return;

      if (event.button === 2 && event.pointerType === 'mouse') {
        event.preventDefault();
        pickAtNdc(0, 0);
        return;
      }
      if (event.button !== 0) return;

      if (event.pointerType === 'mouse') {
        pickAtClient(event.clientX, event.clientY);
        return;
      }

      const rect = el.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      touchTapRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        leftHalf: localX < rect.width * 0.5,
      };
    };

    const onDocPointerDown = (event: PointerEvent) => {
      if (event.button !== 2) return;
      if (!lockOwnsCanvas()) return;
      event.preventDefault();
      // Cursor is hidden while locked — refocus at viewfinder center.
      pickAtNdc(0, 0);
    };

    const onPointerUp = (event: PointerEvent) => {
      const tap = touchTapRef.current;
      if (!tap || tap.pointerId !== event.pointerId) return;
      touchTapRef.current = null;
      if (tap.leftHalf) return;
      const moved = Math.hypot(event.clientX - tap.x, event.clientY - tap.y);
      if (moved > TOUCH_FOCUS_TAP_PX) return;
      pickAtClient(event.clientX, event.clientY);
    };

    const onPointerCancel = (event: PointerEvent) => {
      if (touchTapRef.current?.pointerId === event.pointerId) {
        touchTapRef.current = null;
      }
    };

    el.addEventListener('pointerdown', onCanvasPointerDown);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerCancel);
    // Capture so wrapper stopPropagation cannot swallow locked clicks.
    const onContextMenu = (event: MouseEvent) => {
      if (!lockOwnsCanvas()) return;
      event.preventDefault();
    };

    document.addEventListener('pointerdown', onDocPointerDown, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    return () => {
      el.removeEventListener('pointerdown', onCanvasPointerDown);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('pointerdown', onDocPointerDown, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
    };
  }, [camera, enabled, gl, scene]);

  return null;
}

/**
 * Draw the meadow once before mounting DoF, SSAO, and SMAA.
 * Those shaders compile on first use and used to hold the viewfinder blank.
 */
function DeferredSensorEffects(props: {
  focusDistance: number | null;
  focalLength: number;
  fNumber: number;
  brightness: number;
}) {
  const [ready, setReady] = useState(false);
  const armed = useRef(false);
  useFrame(() => {
    if (armed.current) return;
    armed.current = true;
    setReady(true);
  });
  if (!ready) return null;
  return <SensorEffects
    {...props}
  />;
}

function SensorScene({
  trees,
  cameraView,
  focalLength,
  fNumber,
  focusDistance,
  exposureBrightness,
  onAutoFocusMeters,
  shutterSignal = 0,
}: ThinLensSensorCanvasProps) {
  const postExposure = exposureBrightness ?? apertureBrightnessMultiplier(fNumber);
  const sceneLightScale = fieldCameraSceneLightScale(postExposure);
  return (
    <>
      <SensorCameraRig
        cameraView={cameraView}
        focalLength={focalLength}
      />
      <color
        attach="background"
        args={['#51697c']}
      />
      <Suspense
        fallback={null}
      >
        <ThinLensWorld
          mode="sensor"
          trees={trees}
          camera={cameraView}
          focalLength={focalLength}
          fNumber={fNumber}
          focusDistance={focusDistance}
          exposureBrightness={sceneLightScale}
        />
      </Suspense>
      {onAutoFocusMeters ? (
        <SensorFocusPicker
          enabled
          onAutoFocusMeters={onAutoFocusMeters}
        />
      ) : null}
      <FieldCameraShutterFlashController
        signal={shutterSignal}
      />
      <DeferredSensorEffects
        focusDistance={focusDistance}
        focalLength={focalLength}
        fNumber={fNumber}
        brightness={postExposure}
      />
    </>
  );
}

export default function ThinLensSensorCanvas(props: ThinLensSensorCanvasProps) {
  const { pointerEvents = 'auto', className, ...sceneProps } = props;
  return (
    <Canvas
      className={className}
      shadows
      dpr={[1, 1.5]}
      gl={THIN_LENS_GL_PROPS}
      camera={{ fov: 40, near: 2, far: SENSOR_CLIP_FAR, position: [0, 0, 5] }}
      style={{ width: '100%', height: '100%', pointerEvents }}
      onCreated={({ gl }) => {
        gl.setClearColor('#51697c', 1);
        gl.toneMapping = ACESFilmicToneMapping;
        gl.toneMappingExposure = 0.9;
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = PCFShadowMap;
      }}
    >
      <SensorScene
        {...sceneProps}
      />
    </Canvas>
  );
}
