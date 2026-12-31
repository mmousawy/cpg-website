'use client';

/**
 * WebGL live-view DoF fallback when WebGPU is unavailable.
 * Owns the postprocessing DepthOfFieldEffect patches + thin-lens CoC shader.
 */

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  BrightnessContrast,
  DepthOfField,
  EffectComposer,
  SMAA,
} from '@react-three/postprocessing';
import { Suspense, useMemo, useRef, useState } from 'react';
import { type DepthOfFieldEffect } from 'postprocessing';
import {
  PCFShadowMap,
  PerspectiveCamera as ThreePerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';

import ThinLensAtmosphericFogPass from './ThinLensAtmosphericFogPass';
import {
  FOG_SKY_MASK_END,
  FOG_SKY_MASK_START,
} from './thinLensAtmosphericFogEffect';
import { ThinLensAmbientOcclusion } from './ThinLensAmbientOcclusion';
import ThinLensWorld from './ThinLensWorld';
import { THIN_LENS_GL_PROPS } from './ThinLensWebGLSupport';
import { apertureBrightnessMultiplier } from './thinLensMath';
import {
  DOF_COC_MAGNITUDE_CAP,
  DOF_SENSOR_HEIGHT_MM,
  DOF_SOFT_COC_MM,
  SENSOR_BOKEH_CAP_PX,
  SENSOR_CLIP_FAR,
  focusMetersFromSceneDistance,
  metersPerSceneUnit,
  sensorExposureGrade,
  worldFocusDistanceFromMeters,
} from './thinLensDofShared';
import {
  clamp,
  playgroundLookDirection,
  sensorVerticalFovDegrees,
  type ThinLensCameraView,
  type ThinLensTreeView,
} from './thinLensSceneShared';

const _lookDir = new Vector3();
const _frontLocal = new Vector3();
const _aimQuat = new Quaternion();
const _bankQuat = new Quaternion();
const _negX = new Vector3(-1, 0, 0);

const THIN_LENS_COC_MARKER = 'thinLensCocPhysicsV3SkySharp';
const BOKEH_BASE_SAMPLES = 128;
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
  fragmentShader: string;
  needsUpdate: boolean;
  cocBuffer: unknown;
};

type DofPasses = DepthOfFieldEffect & {
  renderTargetCoCBlurred: { texture: unknown };
  bokehNearBasePass: { fullscreenMaterial: DofBokehMaterial };
  bokehFarBasePass: { fullscreenMaterial: DofBokehMaterial };
  bokehNearFillPass: { fullscreenMaterial: DofBokehMaterial };
  bokehFarFillPass: { fullscreenMaterial: DofBokehMaterial };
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

function bokehSampleWeightAssign(cocChannel: 'r' | 'g'): string {
  /** Soft CoC gate — hard reject leaves silhouette ridges in far blur. */
  return `sCoC=texture2D(cocBuffer,uv).${cocChannel}*scale;w=smoothstep(coc-2.0,coc+0.75,sCoC);w=max(w,0.05);`;
}

/** Keep taps on-screen — edge wrap from huge far CoC looks like sparkle. */
const CLAMP_UV = 'uv=clamp(uv,vec2(0.001),vec2(0.999));';

function buildBokehBaseShader(cocChannel: 'r' | 'g'): string {
  const baseLoops = BOKEH_BASE_SAMPLES / 2;
  const weight = bokehSampleWeightAssign(cocChannel);
  return STOCK_BOKEH_FRAGMENT
    .replace(
      'if(coc==0.0){gl_FragColor=texture2D(inputBuffer,vUv);}else{',
      'if(coc<0.5){gl_FragColor=texture2D(inputBuffer,vUv);}else{',
    )
    .replace(
      'vec4 acc=vec4(0.0);for(int i=0;i<32;++i){vec4 kernel=kernel64[i];vec2 uv=step*kernel.xy+vUv;acc+=texture2D(inputBuffer,uv);uv=step*kernel.zw+vUv;acc+=texture2D(inputBuffer,uv);}gl_FragColor=acc/64.0;',
      `vec4 acc=vec4(0.0);float wSum=0.0;float sCoC=0.0;float w=0.0;for(int i=0;i<${baseLoops};++i){vec4 kernel=kernel64[i];vec2 uv=step*kernel.xy+vUv;${CLAMP_UV}vec4 s=texture2D(inputBuffer,uv);${weight}acc+=s*w;wSum+=w;uv=step*kernel.zw+vUv;${CLAMP_UV}s=texture2D(inputBuffer,uv);${weight}acc+=s*w;wSum+=w;}gl_FragColor=acc/max(wSum,1.0e-3);`,
    )
    .replace(
      'uniform vec4 kernel64[32];',
      `uniform vec4 kernel64[${baseLoops}];`,
    );
}

function buildBokehFillShader(cocChannel: 'r' | 'g'): string {
  const fillLoops = BOKEH_FILL_SAMPLES / 2;
  const weight = bokehSampleWeightAssign(cocChannel);
  /**
   * Soft highlight fill — avoid hard max ridges on distant foliage; mix
   * gently so specular discs remain without sharp sample edges.
   */
  return STOCK_BOKEH_FRAGMENT
    .replace(
      'if(coc==0.0){gl_FragColor=texture2D(inputBuffer,vUv);}else{',
      'if(coc<0.5){gl_FragColor=texture2D(inputBuffer,vUv);}else{',
    )
    .replace(
      'for(int i=0;i<8;++i){vec4 kernel=kernel16[i];vec2 uv=step*kernel.xy+vUv;maxValue=max(texture2D(inputBuffer,uv),maxValue);uv=step*kernel.zw+vUv;maxValue=max(texture2D(inputBuffer,uv),maxValue);}',
      `float sCoC=0.0;float w=0.0;for(int i=0;i<${fillLoops};++i){vec4 kernel=kernel16[i];vec2 uv=step*kernel.xy+vUv;${CLAMP_UV}${weight}if(w>0.55){maxValue=mix(maxValue,max(texture2D(inputBuffer,uv),maxValue),0.28*w);}uv=step*kernel.zw+vUv;${CLAMP_UV}${weight}if(w>0.55){maxValue=mix(maxValue,max(texture2D(inputBuffer,uv),maxValue),0.28*w);}}`,
    )
    .replace(
      'uniform vec4 kernel16[8];',
      `uniform vec4 kernel16[${fillLoops}];`,
    );
}

function upgradeDofBokehQuality(effect: DepthOfFieldEffect, fNumber: number) {
  const morph = bokehIrisMorph(fNumber);
  if (dofBokehUpgraded.has(effect)) {
    const prev = dofBokehIrisMorph.get(effect);
    if (prev === undefined || Math.abs(prev - morph) > 1e-4) {
      applyIrisKernels(effect, morph);
    }
    return;
  }
  dofBokehUpgraded.add(effect);

  const dof = effect as DofPasses;
  const nearBase = dof.bokehNearBasePass.fullscreenMaterial;
  const farBase = dof.bokehFarBasePass.fullscreenMaterial;
  const nearFill = dof.bokehNearFillPass.fullscreenMaterial;
  const farFill = dof.bokehFarFillPass.fullscreenMaterial;
  /**
   * Far gather and the far blend stay on the unblurred CoC. Blurring that
   * map smears the ground's defocus onto the upper part of each blade, so
   * tips look softer than the base even when lens distance barely changes.
   * Near still uses the blurred CoC so close bokeh can spill forward.
   */
  nearBase.fragmentShader = buildBokehBaseShader('r');
  farBase.fragmentShader = buildBokehBaseShader('g');
  nearFill.fragmentShader = buildBokehFillShader('r');
  farFill.fragmentShader = buildBokehFillShader('g');
  nearBase.needsUpdate = true;
  farBase.needsUpdate = true;
  nearFill.needsUpdate = true;
  farFill.needsUpdate = true;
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
/** Soft ceiling only (usually 1.0) — do not flatten far-field growth. */
float magnitude=min(raw,max(cocMagnitudeCap,0.05));
float skyMask=smoothstep(${FOG_SKY_MASK_START}.0,${FOG_SKY_MASK_END}.0,length(viewPosition));
magnitude*=(1.0-skyMask);
float signedDistance=s-sf;
gl_FragColor.rg=magnitude*vec2(step(signedDistance,0.0),step(0.0,signedDistance));
}`;

function SensorCameraRig({
  cameraView,
  focalLength,
}: {
  cameraView: ThinLensCameraView;
  focalLength: number;
}) {
  useFrame(({ camera, size }) => {
    if (!(camera instanceof ThreePerspectiveCamera)) return;
    playgroundLookDirection(cameraView.yaw, cameraView.pitch, _lookDir);
    _aimQuat.setFromUnitVectors(_negX, _lookDir);
    if (cameraView.roll !== 0) {
      _aimQuat.premultiply(_bankQuat.setFromAxisAngle(_lookDir, cameraView.roll));
    }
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
    if (cameraView.roll !== 0) {
      camera.rotateOnWorldAxis(_lookDir, cameraView.roll);
    }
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
  const { size } = useThree();
  const dofRef = useRef<DepthOfFieldEffect>(null);

  const focusMeters = useMemo(
    () => focusMetersFromSceneDistance(focusDistance),
    [focusDistance],
  );
  const worldFocusDistance = useMemo(
    () => worldFocusDistanceFromMeters(focusMeters),
    [focusMeters],
  );

  useFrame(() => {
    const effect = dofRef.current;
    if (!effect) return;
    upgradeDofBokehQuality(effect, fNumber);

    const mat = effect.circleOfConfusionMaterial;
    if (!mat?.fragmentShader) return;

    if (!mat.fragmentShader.includes(THIN_LENS_COC_MARKER)) {
      if (!mat.uniforms.focalLengthMm) {
        mat.uniforms.focalLengthMm = { value: focalLength };
        mat.uniforms.apertureN = { value: fNumber };
        mat.uniforms.metersPerScene = { value: metersPerSceneUnit() };
        mat.uniforms.sensorHeightMm = { value: DOF_SENSOR_HEIGHT_MM };
        mat.uniforms.viewportHeight = { value: size.height };
        mat.uniforms.cocSoftMm = { value: DOF_SOFT_COC_MM };
        mat.uniforms.cocMagnitudeCap = { value: DOF_COC_MAGNITUDE_CAP };
      }
      mat.fragmentShader = THIN_LENS_COC_FRAGMENT;
      mat.needsUpdate = true;
    }

    const uniforms = mat.uniforms;
    if (!uniforms.focalLengthMm) return;
    uniforms.focalLengthMm.value = focalLength;
    uniforms.apertureN.value = fNumber;
    uniforms.focusDistance.value = worldFocusDistance;
    uniforms.metersPerScene.value = metersPerSceneUnit();
    uniforms.sensorHeightMm.value = DOF_SENSOR_HEIGHT_MM;
    uniforms.viewportHeight.value = size.height;
    uniforms.cocSoftMm.value = DOF_SOFT_COC_MM;
    uniforms.cocMagnitudeCap.value = DOF_COC_MAGNITUDE_CAP;
    mat.focusDistance = worldFocusDistance;
  });

  const { brightnessOffset, contrast } = sensorExposureGrade(brightness);

  return (
    <EffectComposer
      multisampling={8}
      enableNormalPass
    >
      <ThinLensAtmosphericFogPass
        bench={false}
      />
      <ThinLensAmbientOcclusion />
      <SMAA />
      <DepthOfField
        ref={dofRef}
        focusDistance={worldFocusDistance}
        focusRange={0}
        bokehScale={SENSOR_BOKEH_CAP_PX}
        resolutionScale={1}
      />
      <BrightnessContrast
        brightness={brightnessOffset}
        contrast={contrast}
      />
    </EffectComposer>
  );
}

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

export type ThinLensSensorWebGLProps = {
  trees: readonly ThinLensTreeView[];
  cameraView: ThinLensCameraView;
  focalLength: number;
  fNumber: number;
  focusDistance: number | null;
};

function SensorWebGLScene({
  trees,
  cameraView,
  focalLength,
  fNumber,
  focusDistance,
}: ThinLensSensorWebGLProps) {
  const brightness = apertureBrightnessMultiplier(fNumber);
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
          exposureBrightness={brightness}
        />
      </Suspense>
      <DeferredSensorEffects
        focusDistance={focusDistance}
        focalLength={focalLength}
        fNumber={fNumber}
        brightness={brightness}
      />
    </>
  );
}

export default function ThinLensSensorWebGLFallback(props: ThinLensSensorWebGLProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      gl={THIN_LENS_GL_PROPS}
      camera={{ fov: 40, near: 2, far: SENSOR_CLIP_FAR, position: [0, 0, 5] }}
      style={{ width: '100%', height: '100%' }}
      onCreated={({ gl }) => {
        gl.setClearColor('#51697c', 1);
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = PCFShadowMap;
      }}
    >
      <SensorWebGLScene
        {...props}
      />
    </Canvas>
  );
}
