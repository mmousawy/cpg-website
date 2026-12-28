'use client';

import { useCallback, useEffect, useId, useMemo, useState } from 'react';

import {
  focusPlaneFromClickTarget,
  LAYER_COUNT,
  layerBlursForFocus,
  type LearnFocusPlane,
} from '@/lib/learn/focusPlane';

import {
  WATERFALL_VARIANT,
  type WaterfallVariant,
} from '@/lib/learn/shutterMotionBlur';

import { layeredPhotoSceneColors as sceneColors } from './layeredPhotoSceneColors';
import { LayeredSceneDefs, LayeredSceneLayers } from './layeredSceneContent';
import { useAnimatedNumbers } from './useAnimatedNumbers';

export type LearnFocusMark = {
  x: number;
  y: number;
  phase: 'white' | 'green' | 'red' | 'hidden';
};

/** Focus box in viewBox units. Stroke stays 4 CSS pixels via non-scaling-stroke. */
export const FOCUS_MARK_SIZE = 32;
export const FOCUS_MARK_STROKE = 4;
export const FOCUS_MARK_GREEN_MS = 200;
export const FOCUS_MARK_HIDE_MS = 1400;

export type LayeredPhotoSceneProps = {
  /** 0 = shallow depth of field (strong layer blur), 1 = everything sharp */
  focusDepth: number;
  focusPlane: LearnFocusPlane;
  onFocusPlaneChange: (plane: LearnFocusPlane) => 'rejected' | 'accepted' | 'wait';
  /** Bumps after exposure has finished moving, so the focus square can start. */
  focusReveal?: number;
  onFocusMarkChange?: (mark: LearnFocusMark) => void;
  /** Horizontal motion blur on birds (slow shutter → higher). */
  birdMotionBlurX?: number;
  /** Slight horizontal smear on clouds at long exposures. */
  cloudMotionBlurX?: number;
  /** Radial sway on grass, trees, and the person, pivoting at the base. */
  foliageSwayDeg?: number;
  /** Drawn waterfall look for the current shutter band. */
  waterfallVariant?: WaterfallVariant;
  /** Uniform softness (e.g. diffraction at f/11+). */
  diffractionBlur?: number;
};

export function FocusSquare({ mark }: { mark: LearnFocusMark }) {
  if (mark.phase === 'hidden') return null;
  return (
    <svg
      viewBox="0 0 800 500"
      className="pointer-events-none absolute inset-0 z-[15] h-full w-full"
      aria-hidden
    >
      <rect
        data-focus-mark={mark.phase}
        x={mark.x - FOCUS_MARK_SIZE / 2}
        y={mark.y - FOCUS_MARK_SIZE / 2}
        width={FOCUS_MARK_SIZE}
        height={FOCUS_MARK_SIZE}
        fill="none"
        stroke={
          mark.phase === 'red'
            ? sceneColors.focusMarkFailed
            : mark.phase === 'green'
              ? sceneColors.focusMarkLocked
              : sceneColors.focusMark
        }
        strokeWidth={FOCUS_MARK_STROKE}
        vectorEffect="non-scaling-stroke"
        style={{ filter: `drop-shadow(1px 1px 0 ${sceneColors.focusMarkShadow})` }}
      />
    </svg>
  );
}

/** Default sits on the foreground figure (initial focus plane). */
const DEFAULT_FOCUS_POINT = { x: 380, y: 350 };

function clientToSvg(svg: SVGSVGElement, clientX: number, clientY: number) {
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  return point.matrixTransform(matrix.inverse());
}

export default function LayeredPhotoScene({
  focusDepth,
  focusPlane,
  onFocusPlaneChange,
  onFocusMarkChange,
  focusReveal = 0,
  birdMotionBlurX = 0,
  cloudMotionBlurX = 0,
  foliageSwayDeg = 0,
  waterfallVariant = WATERFALL_VARIANT.textured,
  diffractionBlur = 0,
}: LayeredPhotoSceneProps) {
  const uid = useId().replace(/:/g, '');
  const blurIds = useMemo(
    () => Array.from({ length: LAYER_COUNT }, (_, i) => `learn-scene-blur-${uid}-${i}`),
    [uid],
  );

  const blurs = useMemo(
    () => layerBlursForFocus(focusPlane, focusDepth, diffractionBlur),
    [diffractionBlur, focusDepth, focusPlane],
  );
  const animatedBlurs = useAnimatedNumbers(blurs);
  const [animatedBirdBlur] = useAnimatedNumbers([birdMotionBlurX]);
  const [animatedCloudBlur] = useAnimatedNumbers([cloudMotionBlurX]);
  const [animatedFoliageSway] = useAnimatedNumbers([foliageSwayDeg]);
  const [focusMark, setFocusMark] = useState({ ...DEFAULT_FOCUS_POINT, id: 0, rejected: false, holdWhite: false });
  const [focusMarkPhase, setFocusMarkPhase] = useState<'white' | 'green' | 'red' | 'hidden'>('hidden');

  useEffect(() => {
    if (focusMark.id === 0) return;
    setFocusMarkPhase('white');
    if (focusMark.holdWhite) return;
    const showResult = window.setTimeout(() => {
      setFocusMarkPhase(focusMark.rejected ? 'red' : 'green');
    }, FOCUS_MARK_GREEN_MS);
    const hide = window.setTimeout(() => setFocusMarkPhase('hidden'), FOCUS_MARK_HIDE_MS);
    return () => {
      window.clearTimeout(showResult);
      window.clearTimeout(hide);
    };
  }, [focusMark.id, focusMark.rejected, focusMark.holdWhite]);

  useEffect(() => {
    onFocusMarkChange?.({ x: focusMark.x, y: focusMark.y, phase: focusMarkPhase });
  }, [focusMark.x, focusMark.y, focusMarkPhase, onFocusMarkChange]);

  useEffect(() => {
    if (focusReveal === 0) return;
    setFocusMarkPhase('green');
    const hide = window.setTimeout(() => setFocusMarkPhase('hidden'), FOCUS_MARK_HIDE_MS);
    return () => window.clearTimeout(hide);
  }, [focusReveal]);

  const handleSceneClick = useCallback(
    (event: React.MouseEvent<SVGSVGElement>) => {
      const plane = focusPlaneFromClickTarget(event.target as Element);
      if (!plane) return;
      const result = onFocusPlaneChange(plane);
      const local = clientToSvg(event.currentTarget, event.clientX, event.clientY);
      const point = { x: local?.x ?? 0, y: local?.y ?? 0 };
      setFocusMark((current) => ({
        x: point.x,
        y: point.y,
        id: current.id + 1,
        rejected: result === 'rejected',
        holdWhite: result === 'wait',
      }));
    },
    [onFocusPlaneChange],
  );

  const layerFilters = useMemo(
    () => animatedBlurs.map((std, i) => (std > 0.01 ? `url(#${blurIds[i]})` : undefined)),
    [animatedBlurs, blurIds],
  );

  const birdMotionFilterId = `learn-bird-motion-${uid}`;
  const cloudMotionFilterId = `learn-cloud-motion-${uid}`;

  return (
    <svg
      viewBox="0 0 800 500"
      role="img"
      aria-label="Layered landscape with a person in the foreground and a waterfall on the right, illustrating exposure and depth of field"
      className="h-full w-full cursor-pointer"
      onClick={handleSceneClick}
    >
      <defs>
        {animatedBlurs.map((stdDev, i) => (
          <filter
            key={blurIds[i]}
            id={blurIds[i]}
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
          >
            <feGaussianBlur
              stdDeviation={stdDev}
            />
          </filter>
        ))}
        <filter
          id={birdMotionFilterId}
          x="-120%"
          y="-50%"
          width="340%"
          height="200%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur
            stdDeviation={`${animatedBirdBlur} ${Math.min(2.2, animatedBirdBlur * 0.12)}`}
          />
        </filter>
        <filter
          id={cloudMotionFilterId}
          x="-40%"
          y="-30%"
          width="180%"
          height="160%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur
            stdDeviation={`${animatedCloudBlur} ${Math.min(1.1, animatedCloudBlur * 0.18)}`}
          />
        </filter>
        <LayeredSceneDefs
          uid={uid}
        />
      </defs>

      <LayeredSceneLayers
        uid={uid}
        layerFilters={layerFilters}
        birdMotionFilter={animatedBirdBlur > 0.08 ? `url(#${birdMotionFilterId})` : undefined}
        cloudMotionFilter={animatedCloudBlur > 0.08 ? `url(#${cloudMotionFilterId})` : undefined}
        foliageSwayDeg={animatedFoliageSway}
        waterfallVariant={waterfallVariant}
        interactivePlanes
      />
    </svg>
  );
}
