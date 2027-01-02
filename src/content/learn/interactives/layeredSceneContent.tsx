'use client';

import type { ReactNode } from 'react';

import type { LearnFocusPlane } from '@/lib/learn/focusPlane';
import {
  WATERFALL_VARIANT,
  type WaterfallVariant,
} from '@/lib/learn/shutterMotionBlur';

import { layeredPhotoSceneColors as sceneColors } from './layeredPhotoSceneColors';
import {
  LEARN_GULL_PAIR_HEIGHT,
  LEARN_GULL_PAIR_PATHS,
  LEARN_GULL_PAIR_WIDTH,
  LEARN_GULL_PAIR_VIEW_BOX,
} from './learnGullPath';

/** Native viewBox of the layered landscape. */
export const LAYERED_SCENE_VIEWBOX = {
  width: 800,
  height: 500,
} as const;

/** Rough person center in scene coords — fan emit / focus target. */
export const LAYERED_SCENE_SUBJECT = {
  x: 380,
  y: 350,
  /** Half-height of the person silhouette for fan emit radius. */
  halfHeight: 55,
} as const;

/** Two placements of the paired gulls (both paths from `seagulls.svg`). */
const GULL_PAIRS: { x: number; y: number; scale: number }[] = [
  { x: 128, y: 124, scale: 0.065 },
  { x: 172, y: 134, scale: 0.085 },
];

const SKY_CLOUDS: {
  body: string;
  shade?: string;
  light?: string;
  opacity?: number;
  shadeOpacity?: number;
  lightOpacity?: number;
}[] = [
  {
    body: `M36 134
      C44 124 58 114 78 118
      C90 106 112 100 132 110
      C146 100 170 102 186 114
      C206 108 228 116 230 128
      C236 138 220 146 198 148
      C160 154 108 154 70 146
      C46 142 30 142 36 134
      Z`,
    shade: `M72 136
      C104 130 148 130 188 136
      C160 146 104 148 72 136
      Z`,
    light: `M96 118
      C116 110 140 112 154 122
      C136 118 114 118 96 118
      Z`,
    opacity: 0.9,
    shadeOpacity: 0.26,
    lightOpacity: 0.5,
  },
  {
    body: `M242 144
      C246 122 258 108 278 112
      C284 90 308 68 334 80
      C342 58 378 54 400 76
      C418 64 448 70 456 90
      C478 86 496 102 488 120
      C504 130 492 148 470 150
      C428 160 352 162 300 154
      C264 150 238 154 242 144
      Z`,
    shade: `M286 140
      C326 132 378 132 428 140
      C392 152 328 154 286 140
      Z`,
    light: `M332 88
      C354 74 384 76 400 92
      C378 86 352 86 332 88
      Z`,
    shadeOpacity: 0.3,
    lightOpacity: 0.58,
  },
  {
    body: `M154 58
      C162 46 180 42 194 50
      C204 40 226 42 232 54
      C244 56 246 68 234 72
      C214 78 182 76 166 68
      C154 64 148 62 154 58
      Z`,
    shade: `M176 64
      C194 60 214 60 228 66
      C210 72 188 72 176 64
      Z`,
    opacity: 0.8,
    shadeOpacity: 0.22,
  },
  {
    body: `M312 34
      C348 26 392 24 434 30
      C462 34 488 32 514 28
      C498 40 462 44 424 42
      C376 40 338 42 312 34
      Z`,
    opacity: 0.7,
  },
  {
    body: `M548 96
      C556 86 572 80 586 86
      C596 76 616 78 624 88
      C638 90 642 102 630 106
      C610 112 576 112 560 104
      C548 100 542 100 548 96
      Z`,
    shade: `M566 100
      C584 96 606 96 620 102
      C602 108 580 108 566 100
      Z`,
    opacity: 0.86,
    shadeOpacity: 0.22,
  },
];

const GRASS_TUFT_SHAPES = [
  {
    body: `M-15 3
      C-14 -3 -13 -8 -12 -15
      C-10 -8 -8 -4 -6 -1
      C-5 -10 -3 -18 0 -26
      C2 -17 3 -8 4 -1
      C6 -8 9 -15 12 -21
      C11 -11 13 -5 15 3
      C8 5 -8 5 -15 3
      Z`,
    shade: `M-15 3
      C-8 5 8 5 15 3
      C13 -2 8 -4 3 -3
      C-2 -2 -8 -1 -12 1
      C-14 2 -15 2 -15 3
      Z`,
  },
  {
    body: `M-17 3
      C-16 -4 -15 -11 -14 -19
      C-12 -11 -10 -5 -8 -2
      C-7 -12 -5 -20 -2 -25
      C0 -16 1 -8 2 -2
      C4 -10 6 -16 8 -20
      C9 -12 10 -6 11 -2
      C13 -8 15 -12 17 -16
      C16 -8 16 -3 17 3
      C9 5 -9 5 -17 3
      Z`,
    shade: `M-17 3
      C-9 5 9 5 17 3
      C15 -2 10 -4 4 -3
      C-2 -2 -9 0 -14 1
      C-16 2 -17 2 -17 3
      Z`,
  },
  {
    body: `M-14 3
      C-13 -2 -12 -8 -10 -14
      C-8 -7 -6 -3 -4 -1
      C-2 -8 1 -15 3 -19
      C5 -12 6 -6 7 -1
      C9 -6 12 -10 14 -13
      C13 -6 13 -2 14 3
      C7 5 -7 5 -14 3
      Z`,
    shade: `M-14 3
      C-7 5 7 5 14 3
      C12 -2 7 -3 2 -2
      C-3 -1 -8 0 -12 1
      C-13 2 -14 2 -14 3
      Z`,
  },
  {
    body: `M-14 3
      C-13 -4 -11 -10 -8 -17
      C-6 -9 -4 -4 -2 -1
      C0 -12 3 -20 6 -26
      C7 -16 7 -8 7 -1
      C10 -7 14 -12 17 -16
      C15 -8 16 -3 16 3
      C8 5 -7 5 -14 3
      Z`,
    shade: `M-14 3
      C-7 5 8 5 16 3
      C14 -2 9 -4 4 -3
      C-1 -2 -7 0 -11 1
      C-13 2 -14 2 -14 3
      Z`,
  },
] as const;

const FOLIAGE_SWAY_STEPS = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1] as const;

function foliageSwayOpacity(step: number): number {
  const mag = Math.abs(step);
  if (mag < 0.01) return 0.22;
  if (mag < 0.5) return 0.16;
  if (mag < 0.85) return 0.13;
  return 0.1;
}

function swayGhostOpacity(step: number, solidCore: boolean): number {
  const mag = Math.abs(step);
  if (solidCore) {
    if (mag < 0.5) return 0.18;
    if (mag < 0.85) return 0.12;
    return 0.08;
  }
  if (mag < 0.5) return 0.22;
  if (mag < 0.85) return 0.16;
  return 0.12;
}

/** Radial motion blur: copies rotate around the planted base. */
function SwayBlur({
  pivotX,
  pivotY,
  swayDeg,
  solidCore = false,
  children,
}: {
  pivotX: number;
  pivotY: number;
  swayDeg: number;
  /** Keep the original shape readable while ghosts fan around it. */
  solidCore?: boolean;
  children: ReactNode;
}) {
  if (swayDeg < 0.12) {
    return children;
  }

  const steps = solidCore
    ? FOLIAGE_SWAY_STEPS.filter((step) => step !== 0)
    : FOLIAGE_SWAY_STEPS;

  return (
    <g>
      {steps.map((step) => (
        <g
          key={step}
          transform={`rotate(${step * swayDeg} ${pivotX} ${pivotY})`}
          opacity={solidCore ? swayGhostOpacity(step, true) : foliageSwayOpacity(step)}
        >
          {children}
        </g>
      ))}
      {solidCore ? children : null}
    </g>
  );
}

/** Cartoony grass tuft: one pointed shape rising from a shared base. */
function GrassTuft({
  x,
  y,
  scale = 1,
  variant = 0,
  flip = false,
  fill,
  shade,
  swayDeg = 0,
}: {
  x: number;
  y: number;
  scale?: number;
  variant?: 0 | 1 | 2 | 3;
  flip?: boolean;
  fill: string;
  shade: string;
  swayDeg?: number;
}) {
  const shape = GRASS_TUFT_SHAPES[variant];
  const facing = flip ? -scale : scale;
  return (
    <g
      transform={`translate(${x} ${y})`}
    >
      <SwayBlur
        pivotX={0}
        pivotY={0}
        swayDeg={swayDeg}
        solidCore
      >
        <g
          transform={`scale(${facing} ${scale})`}
        >
          <path
            d={shape.body}
            fill={fill}
          />
          <path
            d={shape.body}
            fill={shade}
            opacity="0.28"
          />
          <path
            d={shape.shade}
            fill={shade}
            opacity="0.42"
          />
        </g>
      </SwayBlur>
    </g>
  );
}

const LAKE_ROCK_SHAPES = [
  {
    body: `M-17 3
      C-19 -3 -15 -10 -8 -12
      C-3 -16 6 -15 12 -11
      C18 -8 19 1 15 5
      C9 9 -9 8 -17 3
      Z`,
    shade: `M-17 3
      C-8 8 8 8 14 5
      C10 2 2 1 -6 2
      C-12 3 -16 3 -17 3
      Z`,
    light: `M-10 -6
      C-6 -10 2 -11 7 -8
      C2 -8 -4 -7 -10 -6
      Z`,
  },
  {
    body: `M-12 3
      C-15 -5 -12 -14 -4 -17
      C3 -19 12 -14 14 -6
      C15 1 12 6 6 7
      C-2 8 -11 6 -12 3
      Z`,
    shade: `M-12 3
      C-7 7 8 7 13 -3
      C8 1 2 2 -4 2
      C-9 2 -12 3 -12 3
      Z`,
    light: `M-6 -9
      C-2 -14 5 -14 8 -10
      C3 -11 -2 -10 -6 -9
      Z`,
  },
  {
    body: `M-18 3
      C-20 -2 -16 -8 -9 -8
      C-6 -14 2 -16 8 -11
      C13 -13 19 -7 18 1
      C18 6 10 9 1 8
      C-9 8 -18 7 -18 3
      Z`,
    shade: `M-18 3
      C-10 8 8 8 18 2
      C12 4 4 4 -4 4
      C-12 4 -17 3 -18 3
      Z`,
    light: `M-11 -4
      C-7 -8 1 -9 6 -6
      C1 -6 -5 -5 -11 -4
      Z`,
  },
  {
    body: `M-10 2
      C-11 -4 -6 -9 1 -9
      C7 -9 11 -4 10 2
      C9 6 4 7 -1 7
      C-6 7 -10 5 -10 2
      Z`,
    shade: `M-10 2
      C-6 7 4 7 10 2
      C6 4 1 4 -4 4
      C-8 4 -10 3 -10 2
      Z`,
    light: `M-5 -4
      C-2 -7 4 -7 6 -4
      C2 -5 -1 -5 -5 -4
      Z`,
  },
] as const;

/** Cartoony shoreline rock with a darker base and a small top light. */
function LakeRock({
  x,
  y,
  scale = 1,
  variant = 0,
  flip = false,
}: {
  x: number;
  y: number;
  scale?: number;
  variant?: 0 | 1 | 2 | 3;
  flip?: boolean;
}) {
  const shape = LAKE_ROCK_SHAPES[variant];
  const facing = flip ? -scale : scale;
  return (
    <g
      transform={`translate(${x} ${y}) scale(${facing} ${scale})`}
    >
      <path
        d={shape.body}
        fill={sceneColors.lakeRock}
      />
      <path
        d={shape.shade}
        fill={sceneColors.lakeRockShade}
        opacity="0.45"
      />
      <path
        d={shape.light}
        fill={sceneColors.lakeRockLight}
        opacity="0.7"
      />
    </g>
  );
}

const WATERFALL_SHEET_CHOPPY =
  'M711 257 Q726 252 740 257 Q756 251 772 256 Q786 251 800 250 L800 344 Q794 350 788 360 Q780 368 772 362 Q764 370 756 376 Q746 368 738 376 Q728 368 718 376 Q708 370 700 376 Q694 368 689 367 Q700 340 704 312 Q708 282 711 257 Z';

const WATERFALL_SHEET_SMEARED =
  'M711 257 Q728 254 746 256 Q772 252 800 250 L800 348 Q792 356 786 368 Q776 376 768 368 Q760 362 754 374 Q744 382 736 370 Q728 362 720 374 Q710 382 702 370 Q696 362 689 367 Q700 340 704 312 Q708 282 711 257 Z';

const WATERFALL_SHEET =
  'M711 257 Q731 259 749 256 Q773 254 800 250 L800 350 Q790 357 785 371 Q776 378 767 370 Q760 363 755 374 Q745 384 736 372 Q728 363 720 374 Q709 382 701 371 Q696 362 689 367 Q700 342 704 315 Q708 284 711 257 Z';

function WaterfallPool({
  uid,
  ripple,
  milky = 0,
}: {
  uid: string;
  ripple: number;
  milky?: number;
}) {
  return (
    <>
      <ellipse
        cx="716"
        cy="381"
        rx="91"
        ry="17"
        fill={sceneColors.waterfallPoolShadow}
        opacity="0.34"
      />
      <ellipse
        cx="716"
        cy="378"
        rx="91"
        ry="16"
        fill={`url(#learn-waterfall-pool-${uid})`}
      />
      {milky > 0 ? (
        <ellipse
          cx="716"
          cy="376"
          rx="78"
          ry="12"
          fill={sceneColors.waterfallSheet.foam}
          opacity={milky}
        />
      ) : null}
      {ripple > 0 ? (
        <path
          d="M651 378 Q675 368 699 376 T748 376 Q777 372 793 380"
          fill="none"
          stroke={sceneColors.waterfallPoolRipple}
          strokeWidth="3"
          opacity={ripple}
        />
      ) : null}
    </>
  );
}

function foamBlobPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  lean: number,
) {
  const left = cx - rx;
  const right = cx + rx;
  const top = cy - ry;
  const belly = cy + ry * 0.38;
  return `M${left} ${cy + 1}
    Q${cx - rx * 0.62} ${top + ry * 0.18} ${cx + lean} ${top}
    Q${cx + rx * 0.58} ${top + ry * 0.22} ${right} ${cy}
    Q${cx + rx * 0.42} ${belly} ${cx + lean * 0.4} ${belly - 1}
    Q${cx - rx * 0.48} ${belly + 1.2} ${left} ${cy + 1}
    Z`;
}

/** Soft foam puffs sitting on the pool, used on slower shutters. */
function WaterfallSurfaceFoam({
  size,
}: {
  size: 'soft' | 'medium' | 'full' | 'veil';
}) {
  const mounds =
    size === 'soft'
      ? [
        { cx: 697, cy: 376, rx: 12, ry: 10, lean: -1.5, opacity: 0.52 },
        { cx: 718, cy: 378, rx: 18, ry: 14, lean: 2, opacity: 0.62 },
        { cx: 742, cy: 375, rx: 10, ry: 8, lean: -1, opacity: 0.48 },
        { cx: 760, cy: 377, rx: 15, ry: 12, lean: 1.2, opacity: 0.58 },
        { cx: 779, cy: 376, rx: 9, ry: 7, lean: -0.6, opacity: 0.46 },
      ]
      : size === 'medium'
        ? [
          { cx: 692, cy: 377, rx: 14, ry: 12, lean: -2, opacity: 0.54 },
          { cx: 711, cy: 378, rx: 20, ry: 16, lean: 1.5, opacity: 0.64 },
          { cx: 733, cy: 376, rx: 11, ry: 9, lean: -1, opacity: 0.5 },
          { cx: 750, cy: 378, rx: 17, ry: 14, lean: 2.2, opacity: 0.6 },
          { cx: 771, cy: 377, rx: 13, ry: 11, lean: -1.4, opacity: 0.56 },
          { cx: 788, cy: 375, rx: 9, ry: 7, lean: 0.8, opacity: 0.48 },
        ]
        : size === 'full'
          ? [
            { cx: 689, cy: 377, rx: 16, ry: 13, lean: -2.2, opacity: 0.56 },
            { cx: 708, cy: 379, rx: 22, ry: 17, lean: 1.8, opacity: 0.66 },
            { cx: 731, cy: 376, rx: 12, ry: 10, lean: -1.2, opacity: 0.5 },
            { cx: 748, cy: 378, rx: 19, ry: 15, lean: 2.4, opacity: 0.62 },
            { cx: 770, cy: 378, rx: 15, ry: 13, lean: -1.6, opacity: 0.58 },
            { cx: 788, cy: 376, rx: 10, ry: 8, lean: 1, opacity: 0.48 },
          ]
          : [
            { cx: 687, cy: 378, rx: 17, ry: 14, lean: -2.4, opacity: 0.58 },
            { cx: 707, cy: 379, rx: 24, ry: 19, lean: 2, opacity: 0.68 },
            { cx: 730, cy: 376, rx: 13, ry: 11, lean: -1.4, opacity: 0.52 },
            { cx: 747, cy: 379, rx: 21, ry: 17, lean: 2.6, opacity: 0.64 },
            { cx: 771, cy: 378, rx: 16, ry: 14, lean: -1.8, opacity: 0.6 },
            { cx: 789, cy: 376, rx: 11, ry: 9, lean: 1.1, opacity: 0.5 },
          ];

  return (
    <g>
      {mounds.map((mound) => (
        <path
          key={`${mound.cx}-${mound.cy}-${mound.rx}`}
          d={foamBlobPath(
            mound.cx,
            mound.cy,
            mound.rx,
            mound.ry,
            mound.lean,
          )}
          fill={sceneColors.waterfallSheet.foam}
          opacity={mound.opacity}
        />
      ))}
    </g>
  );
}

/** Drawn waterfall looks for each shutter band. Cliff stays outside this group. */
function WaterfallWater({
  uid,
  variant,
}: {
  uid: string;
  variant: WaterfallVariant;
}) {
  const clipId = `learn-waterfall-clip-${uid}`;
  const sheet =
    variant === WATERFALL_VARIANT.frozen ||
      variant === WATERFALL_VARIANT.textured
      ? WATERFALL_SHEET_CHOPPY
      : variant === WATERFALL_VARIANT.shortStreaks ||
        variant === WATERFALL_VARIANT.silk
        ? WATERFALL_SHEET_SMEARED
        : WATERFALL_SHEET;

  return (
    <g
      data-waterfall-variant={variant}
    >
      <clipPath
        id={clipId}
      >
        <path
          d={sheet}
        />
      </clipPath>

      {variant === WATERFALL_VARIANT.frozen ? (
        <>
          <WaterfallPool
            uid={uid}
            ripple={0.78}
          />
          <path
            d={sheet}
            fill={`url(#learn-waterfall-sheet-${uid})`}
          />
          <g
            clipPath={`url(#${clipId})`}
          >
            <path
              d="M710 266 Q728 256 746 266 Q764 276 782 266 Q792 260 800 265 L800 275 Q792 270 782 276 Q764 286 746 276 Q728 266 710 276 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.68"
            />
            <path
              d="M708 282 Q722 273 736 282 Q748 290 762 281 L768 289 Q752 298 736 290 Q722 281 708 290 Z"
              fill={sceneColors.waterfallRibbonBright}
              opacity="0.88"
            />
            <path
              d="M748 279 Q764 270 780 280 Q790 286 800 280 L800 290 Q790 296 780 289 Q764 279 748 288 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.64"
            />
            <path
              d="M704 298 Q724 287 744 298 Q758 307 772 297 Q786 288 800 296 L800 306 Q786 298 772 307 Q758 317 744 308 Q724 297 704 308 Z"
              fill={sceneColors.waterfallRibbonBright}
              opacity="0.9"
            />
            <path
              d="M700 314 Q714 305 728 314 Q740 322 754 313 L760 322 Q744 331 728 323 Q714 314 700 323 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.66"
            />
            <path
              d="M742 312 Q758 303 774 313 Q788 321 800 313 L800 323 Q788 331 774 322 Q758 312 742 322 Z"
              fill={sceneColors.waterfallRibbonBright}
              opacity="0.86"
            />
            <path
              d="M696 330 Q716 319 736 330 Q752 340 768 329 Q784 319 800 328 L800 338 Q784 329 768 339 Q752 350 736 340 Q716 329 696 340 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.64"
            />
            <path
              d="M692 346 Q710 336 728 346 Q742 354 756 345 L762 354 Q746 363 728 355 Q710 345 692 355 Z"
              fill={sceneColors.waterfallRibbonBright}
              opacity="0.86"
            />
            <path
              d="M744 344 Q760 334 776 344 Q788 352 800 345 L800 355 Q788 362 776 354 Q760 344 744 354 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.6"
            />
            <path
              d="M711 265 Q729 256 747 265 Q765 274 783 265 Q793 260 799 264"
              fill="none"
              stroke={sceneColors.waterfallStreak}
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.92"
            />
            <path
              d="M709 281 Q723 273 737 281 Q749 288 763 280 M750 278 Q766 270 782 279 Q792 285 799 279"
              fill="none"
              stroke={sceneColors.waterfallStreak}
              strokeWidth="2.3"
              strokeLinecap="round"
              opacity="0.9"
            />
            <path
              d="M705 297 Q725 287 745 297 Q759 306 773 296 Q787 288 799 295"
              fill="none"
              stroke={sceneColors.waterfallStreakSoft}
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.88"
            />
            <path
              d="M701 313 Q715 305 729 313 Q741 320 755 312 M744 311 Q760 303 776 312 Q788 319 799 312"
              fill="none"
              stroke={sceneColors.waterfallStreak}
              strokeWidth="2.3"
              strokeLinecap="round"
              opacity="0.88"
            />
            <path
              d="M697 329 Q717 319 737 329 Q753 338 769 328 Q785 319 799 327"
              fill="none"
              stroke={sceneColors.waterfallStreakSoft}
              strokeWidth="2.1"
              strokeLinecap="round"
              opacity="0.86"
            />
            <path
              d="M693 345 Q711 336 729 345 Q743 353 757 344 M746 343 Q762 334 778 343 Q790 350 799 344"
              fill="none"
              stroke={sceneColors.waterfallStreak}
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.84"
            />
          </g>
          <path
            d="M690 371 Q700 360 710 370 Q720 358 730 370 Q740 356 752 370 Q762 359 774 371 Q784 363 794 373"
            fill="none"
            stroke={sceneColors.waterfallSplash}
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.95"
          />
          <path
            d="M698 364 L694 352 M710 362 L706 348 M768 364 L776 350 M782 366 L790 352"
            fill="none"
            stroke={sceneColors.waterfallSplashSoft}
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.8"
          />
          <circle
            cx="694"
            cy="348"
            r="2.2"
            fill={sceneColors.waterfallSplashDot}
          />
          <circle
            cx="707"
            cy="338"
            r="1.7"
            fill={sceneColors.waterfallSplashDot}
          />
          <circle
            cx="724"
            cy="286"
            r="1.5"
            fill={sceneColors.waterfallSplashDot}
          />
          <circle
            cx="758"
            cy="304"
            r="1.4"
            fill={sceneColors.waterfallSplashDot}
          />
          <circle
            cx="779"
            cy="338"
            r="2"
            fill={sceneColors.waterfallSplashDot}
          />
          <circle
            cx="791"
            cy="351"
            r="1.6"
            fill={sceneColors.waterfallSplashDot}
          />
        </>
      ) : null}

      {variant === WATERFALL_VARIANT.textured ? (
        <>
          <WaterfallPool
            uid={uid}
            ripple={0.7}
          />
          <path
            d={sheet}
            fill={`url(#learn-waterfall-sheet-${uid})`}
          />
          <g
            clipPath={`url(#${clipId})`}
          >
            <path
              d="M710 267 Q728 256 746 268 Q764 279 782 267 Q792 260 800 266 L800 279 Q792 272 782 280 Q764 292 746 280 Q728 268 710 280 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.62"
            />
            <path
              d="M708 284 Q722 273 736 285 Q748 295 762 283 L768 294 Q752 305 736 294 Q722 282 708 294 Z"
              fill={sceneColors.waterfallRibbonBright}
              opacity="0.84"
            />
            <path
              d="M748 281 Q764 270 780 283 Q790 291 800 283 L800 296 Q790 304 780 294 Q764 281 748 293 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.58"
            />
            <path
              d="M704 301 Q724 288 744 302 Q758 313 772 300 Q786 289 800 299 L800 313 Q786 302 772 314 Q758 326 744 314 Q724 300 704 314 Z"
              fill={sceneColors.waterfallRibbonBright}
              opacity="0.84"
            />
            <path
              d="M700 318 Q714 307 728 319 Q740 329 754 317 L760 328 Q744 339 728 328 Q714 316 700 328 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.58"
            />
            <path
              d="M742 316 Q758 305 774 318 Q788 327 800 318 L800 331 Q788 340 774 329 Q758 316 742 329 Z"
              fill={sceneColors.waterfallRibbonBright}
              opacity="0.8"
            />
            <path
              d="M696 335 Q716 322 736 336 Q752 348 768 334 Q784 322 800 333 L800 347 Q784 335 768 348 Q752 361 736 348 Q716 334 696 348 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.56"
            />
            <path
              d="M711 266 Q729 256 747 267 Q765 277 783 266 Q793 260 799 265"
              fill="none"
              stroke={sceneColors.waterfallStreak}
              strokeWidth="2.3"
              strokeLinecap="round"
              opacity="0.84"
            />
            <path
              d="M709 283 Q723 273 737 284 Q749 293 763 282 M750 280 Q766 270 782 282 Q792 290 799 282"
              fill="none"
              stroke={sceneColors.waterfallStreak}
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.8"
            />
            <path
              d="M705 300 Q725 288 745 301 Q759 312 773 299 Q787 289 799 298"
              fill="none"
              stroke={sceneColors.waterfallStreakSoft}
              strokeWidth="2.1"
              strokeLinecap="round"
              opacity="0.8"
            />
            <path
              d="M701 317 Q715 307 729 318 Q741 327 755 316 M744 315 Q760 305 776 317 Q788 325 799 317"
              fill="none"
              stroke={sceneColors.waterfallStreak}
              strokeWidth="2.1"
              strokeLinecap="round"
              opacity="0.76"
            />
            <path
              d="M724 276 Q720 286 726 292 M752 274 Q746 286 754 294 M780 272 Q774 284 782 290 M714 312 Q708 324 716 330 M744 310 Q738 322 746 328 M774 308 Q768 320 776 326"
              fill="none"
              stroke={sceneColors.waterfallStreakSoft}
              strokeWidth="1.7"
              strokeLinecap="round"
              opacity="0.5"
            />
          </g>
          <path
            d="M690 371 Q700 361 710 370 Q720 359 730 370 Q740 357 752 370 Q762 360 774 371 Q784 364 794 373"
            fill="none"
            stroke={sceneColors.waterfallSplash}
            strokeWidth="3.6"
            strokeLinecap="round"
            opacity="0.88"
          />
          <path
            d="M700 364 L696 353 M712 362 L708 348 M768 364 L775 351"
            fill="none"
            stroke={sceneColors.waterfallSplashSoft}
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.7"
          />
          <circle
            cx="696"
            cy="351"
            r="2"
            fill={sceneColors.waterfallSplashDot}
          />
          <circle
            cx="707"
            cy="343"
            r="1.6"
            fill={sceneColors.waterfallSplashDot}
          />
          <circle
            cx="780"
            cy="342"
            r="1.8"
            fill={sceneColors.waterfallSplashDot}
          />
        </>
      ) : null}

      {variant === WATERFALL_VARIANT.shortStreaks ? (
        <>
          <WaterfallPool
            uid={uid}
            ripple={0.48}
          />
          <path
            d={sheet}
            fill={`url(#learn-waterfall-sheet-${uid})`}
          />
          <g
            clipPath={`url(#${clipId})`}
          >
            <path
              d="M710 270 Q728 260 746 272 Q762 282 778 270 Q790 262 800 268 L800 292 Q790 284 778 294 Q762 304 746 292 Q728 280 710 292 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.48"
            />
            <path
              d="M704 304 Q724 292 744 306 Q762 318 778 304 Q790 294 800 300 L800 326 Q790 318 778 330 Q762 342 744 328 Q724 314 704 328 Z"
              fill={sceneColors.waterfallRibbonBright}
              opacity="0.74"
            />
            <path
              d="M698 338 Q718 326 738 340 Q756 352 774 338 Q788 328 800 334 L800 356 Q788 348 774 360 Q756 372 738 358 Q718 344 698 358 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.5"
            />
            <path
              d="M712 268 Q730 258 748 270 Q764 280 780 268 Q792 260 800 266"
              fill="none"
              stroke={sceneColors.waterfallStreak}
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.58"
            />
            <path
              d="M706 302 Q726 290 746 304 Q764 316 780 302 Q792 292 800 298"
              fill="none"
              stroke={sceneColors.waterfallStreakSoft}
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.52"
            />
            <path
              d="M726 270 Q720 292 728 312 M748 268 Q742 294 750 316 M772 266 Q766 292 774 314 M716 318 Q708 340 718 358 M742 316 Q736 340 744 360 M768 314 Q762 338 770 356"
              fill="none"
              stroke={sceneColors.waterfallStreak}
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.7"
            />
            <path
              d="M736 274 Q732 298 738 320 M758 296 Q754 318 760 338"
              fill="none"
              stroke={sceneColors.waterfallStreakSoft}
              strokeWidth="1.8"
              strokeLinecap="round"
              opacity="0.55"
            />
          </g>
          <path
            d="M692 373 L706 364 L720 372 L734 362 L748 372 L762 364 L776 372 L790 366"
            fill="none"
            stroke={sceneColors.waterfallSplash}
            strokeWidth="3.2"
            strokeLinecap="round"
            opacity="0.7"
          />
          <circle
            cx="704"
            cy="356"
            r="1.6"
            fill={sceneColors.waterfallSplashDot}
            opacity="0.7"
          />
          <circle
            cx="778"
            cy="350"
            r="1.5"
            fill={sceneColors.waterfallSplashDot}
            opacity="0.65"
          />
        </>
      ) : null}

      {variant === WATERFALL_VARIANT.silk ? (
        <>
          <WaterfallPool
            uid={uid}
            ripple={0.28}
            milky={0.12}
          />
          <path
            d={sheet}
            fill={`url(#learn-waterfall-sheet-${uid})`}
          />
          <path
            d="M718 258 Q710 308 708 344 Q706 368 696 376 Q710 382 722 368 Q734 336 736 304 Q738 272 736 257 Z"
            fill={sceneColors.waterfallRibbonBright}
            opacity="0.72"
          />
          <path
            d="M742 256 Q734 308 736 342 Q738 368 728 376 Q740 382 750 368 Q762 334 758 300 Q756 270 760 255 Z"
            fill={sceneColors.waterfallSheet.foam}
            opacity="0.7"
          />
          <path
            d="M768 254 Q758 304 764 340 Q770 368 756 376 Q770 382 780 366 Q794 330 786 296 Q782 268 790 252 Z"
            fill={sceneColors.waterfallRibbonBright}
            opacity="0.78"
          />
          <g
            clipPath={`url(#${clipId})`}
          >
            <path
              d="M712 286 Q730 278 748 288 Q766 296 784 286 Q792 282 800 286"
              fill="none"
              stroke={sceneColors.waterfallStreakSoft}
              strokeWidth="1.8"
              strokeLinecap="round"
              opacity="0.46"
            />
            <path
              d="M706 324 Q726 316 746 326 Q766 334 786 324 Q794 320 800 324"
              fill="none"
              stroke={sceneColors.waterfallStreakSoft}
              strokeWidth="1.7"
              strokeLinecap="round"
              opacity="0.4"
            />
            <path
              d="M700 356 Q720 348 740 358 Q760 366 780 356 Q790 352 798 356"
              fill="none"
              stroke={sceneColors.waterfallSplash}
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.42"
            />
          </g>
          <path
            d="M726 260 Q718 312 722 358 M748 258 Q740 314 744 362 M770 256 Q762 312 766 360 M792 254 Q784 308 788 354"
            fill="none"
            stroke={sceneColors.waterfallStreak}
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.78"
          />
          <path
            d="M736 264 Q730 316 734 358 M758 262 Q752 314 756 356 M780 260 Q774 310 778 352"
            fill="none"
            stroke={sceneColors.waterfallStreakSoft}
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.7"
          />
          <WaterfallSurfaceFoam
            size="soft"
          />
        </>
      ) : null}

      {variant === WATERFALL_VARIANT.foamStreaks ? (
        <>
          <WaterfallPool
            uid={uid}
            ripple={0.16}
            milky={0.16}
          />
          <path
            d={sheet}
            fill={`url(#learn-waterfall-sheet-${uid})`}
          />
          <path
            d="M716 257 Q706 312 704 350 Q702 372 692 378 Q708 384 724 368 Q738 332 740 298 Q742 268 736 256 Z"
            fill={sceneColors.waterfallSheet.bright}
            opacity="0.38"
          />
          <path
            d="M744 255 Q734 312 736 348 Q738 372 726 378 Q742 384 754 368 Q768 330 764 294 Q762 266 766 254 Z"
            fill={sceneColors.waterfallRibbonBright}
            opacity="0.48"
          />
          <path
            d="M772 253 Q760 308 766 346 Q772 372 758 378 Q774 384 786 366 Q798 326 792 290 Q788 264 796 250 Z"
            fill={sceneColors.waterfallSheet.bright}
            opacity="0.42"
          />
          <path
            d="M724 258 Q714 322 718 370 M746 256 Q736 322 740 372 M768 254 Q758 320 762 370 M790 252 Q780 316 784 364"
            fill="none"
            stroke={sceneColors.waterfallStreakSoft}
            strokeWidth="3.4"
            strokeLinecap="round"
            opacity="0.55"
          />
          <path
            d="M734 262 Q726 324 730 368 M756 260 Q748 322 752 368 M778 258 Q770 318 774 362"
            fill="none"
            stroke={sceneColors.waterfallSheet.bright}
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.4"
          />
          <WaterfallSurfaceFoam
            size="medium"
          />
        </>
      ) : null}

      {variant === WATERFALL_VARIANT.smooth ? (
        <>
          <WaterfallPool
            uid={uid}
            ripple={0}
            milky={0.18}
          />
          <path
            d={sheet}
            fill={`url(#learn-waterfall-sheet-${uid})`}
          />
          <path
            d="M714 256 Q702 316 700 354 Q698 376 688 380 Q708 386 726 368 Q742 328 744 292 Q746 264 736 255 Z"
            fill={sceneColors.waterfallSheet.bright}
            opacity="0.4"
          />
          <path
            d="M746 254 Q732 316 734 352 Q736 376 722 380 Q742 386 758 366 Q774 326 770 288 Q768 262 772 253 Z"
            fill={sceneColors.waterfallRibbonBright}
            opacity="0.5"
          />
          <path
            d="M776 252 Q760 310 766 350 Q772 376 756 380 Q778 386 790 364 Q802 322 798 286 L800 250 Z"
            fill={sceneColors.waterfallSheet.bright}
            opacity="0.44"
          />
          <path
            d="M722 256 Q708 326 712 374 M748 254 Q734 326 738 376 M774 252 Q760 322 764 372 M794 250 Q782 318 786 366"
            fill="none"
            stroke={sceneColors.waterfallStreakSoft}
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.48"
          />
          <path
            d="M736 258 Q724 326 728 372 M762 256 Q750 322 754 370"
            fill="none"
            stroke={sceneColors.waterfallSheet.bright}
            strokeWidth="2.6"
            strokeLinecap="round"
            opacity="0.36"
          />
          <WaterfallSurfaceFoam
            size="full"
          />
        </>
      ) : null}

      {variant === WATERFALL_VARIANT.whiteVeil ? (
        <>
          <WaterfallPool
            uid={uid}
            ripple={0}
            milky={0.2}
          />
          <path
            d={sheet}
            fill={`url(#learn-waterfall-sheet-${uid})`}
          />
          <path
            d="M712 256 Q696 320 694 358 Q692 378 684 382 Q706 388 728 368 Q746 324 748 286 Q750 260 734 254 Z"
            fill={sceneColors.waterfallSheet.bright}
            opacity="0.42"
          />
          <path
            d="M750 253 Q730 318 732 356 Q734 378 718 382 Q744 388 764 366 Q784 322 780 280 Q778 256 784 251 Z"
            fill={sceneColors.waterfallRibbonBright}
            opacity="0.46"
          />
          <path
            d="M782 251 Q762 312 768 352 Q774 378 758 382 Q782 388 794 362 L800 250 Z"
            fill={sceneColors.waterfallSheet.bright}
            opacity="0.4"
          />
          <path
            d="M726 256 Q708 330 712 376 M756 254 Q738 328 742 378 M786 252 Q770 324 774 370"
            fill="none"
            stroke={sceneColors.waterfallStreakSoft}
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.38"
          />
          <WaterfallSurfaceFoam
            size="veil"
          />
        </>
      ) : null}
    </g>
  );
}

/** Gradients + gull symbol shared by flat and perspective renderings. */
export function LayeredSceneDefs({ uid }: { uid: string }) {
  return (
    <>
      <linearGradient
        id={`learn-sky-${uid}`}
        x1="0"
        y1="0"
        x2="0"
        y2="1"
      >
        <stop
          offset="0%"
          stopColor={sceneColors.sky.top}
        />
        <stop
          offset="55%"
          stopColor={sceneColors.sky.middle}
        />
        <stop
          offset="100%"
          stopColor={sceneColors.sky.horizon}
        />
      </linearGradient>
      <linearGradient
        id={`learn-sky-haze-${uid}`}
        x1="0"
        y1="0"
        x2="0"
        y2="1"
      >
        <stop
          offset="0%"
          stopColor={sceneColors.sky.haze}
          stopOpacity={0}
        />
        <stop
          offset="55%"
          stopColor={sceneColors.sky.haze}
          stopOpacity={0.28}
        />
        <stop
          offset="100%"
          stopColor={sceneColors.sky.horizon}
          stopOpacity={0.55}
        />
      </linearGradient>
      <radialGradient
        id={`learn-cloud-${uid}`}
        cx="42%"
        cy="38%"
        r="68%"
      >
        <stop
          offset="0%"
          stopColor={sceneColors.cloudLight}
        />
        <stop
          offset="62%"
          stopColor={sceneColors.cloud}
        />
        <stop
          offset="100%"
          stopColor={sceneColors.cloudShade}
        />
      </radialGradient>
      <radialGradient
        id={`learn-sun-glow-${uid}`}
        cx="50%"
        cy="50%"
        r="50%"
      >
        <stop
          offset="0%"
          stopColor={sceneColors.sunCore}
        />
        <stop
          offset="12%"
          stopColor={sceneColors.sun}
        />
        <stop
          offset="100%"
          stopColor={sceneColors.sun}
          stopOpacity={0}
        />
      </radialGradient>
      <linearGradient
        id={`learn-waterfall-sheet-${uid}`}
        x1="0"
        y1="0"
        x2="1"
        y2="0"
      >
        <stop
          offset="0"
          stopColor={sceneColors.waterfallSheet.edge}
        />
        <stop
          offset="0.22"
          stopColor={sceneColors.waterfallSheet.bright}
        />
        <stop
          offset="0.48"
          stopColor={sceneColors.waterfallSheet.mid}
        />
        <stop
          offset="0.72"
          stopColor={sceneColors.waterfallSheet.foam}
        />
        <stop
          offset="1"
          stopColor={sceneColors.waterfallSheet.deep}
        />
      </linearGradient>
      <linearGradient
        id={`learn-waterfall-pool-${uid}`}
        x1="0"
        y1="0"
        x2="0"
        y2="1"
      >
        <stop
          offset="0"
          stopColor={sceneColors.waterfallPool.top}
        />
        <stop
          offset="1"
          stopColor={sceneColors.waterfallPool.bottom}
        />
      </linearGradient>
      <symbol
        id={`learn-gull-pair-${uid}`}
        viewBox={LEARN_GULL_PAIR_VIEW_BOX}
        overflow="visible"
      >
        {LEARN_GULL_PAIR_PATHS.map((d, i) => (
          <path
            key={i}
            d={d}
          />
        ))}
      </symbol>
    </>
  );
}

export type LayeredSceneLayersProps = {
  uid: string;
  /** Per-layer CSS/SVG filter values, or undefined to skip. Length 6. */
  layerFilters?: readonly (string | undefined)[];
  birdMotionFilter?: string;
  cloudMotionFilter?: string;
  foliageSwayDeg?: number;
  waterfallVariant?: WaterfallVariant;
  /** When false, omit data-learn-focus-plane (static preview). */
  interactivePlanes?: boolean;
};

function planeAttr(
  interactive: boolean,
  plane: LearnFocusPlane,
): { 'data-learn-focus-plane'?: LearnFocusPlane } {
  return interactive ? { 'data-learn-focus-plane': plane } : {};
}

export type LayeredSceneLayerProps = {
  uid: string;
  index: number;
  filter?: string;
  birdMotionFilter?: string;
  cloudMotionFilter?: string;
  foliageSwayDeg?: number;
  waterfallVariant?: WaterfallVariant;
  interactivePlanes?: boolean;
};

/** One depth group by LAYER_PLANES index (0 = sky … 5 = foreground). */
export function LayeredSceneLayer({
  uid,
  index,
  filter,
  birdMotionFilter,
  cloudMotionFilter,
  foliageSwayDeg = 0,
  waterfallVariant = WATERFALL_VARIANT.textured,
  interactivePlanes = true,
}: LayeredSceneLayerProps) {
  switch (index) {
    case 0:
      return (
        <g
          {...planeAttr(interactivePlanes, 'far')}
          filter={filter}
        >
          <rect
            x="0"
            y="0"
            width="800"
            height="280"
            fill={`url(#learn-sky-${uid})`}
          />
          <rect
            x="0"
            y="168"
            width="800"
            height="120"
            fill={`url(#learn-sky-haze-${uid})`}
          />
          <g
            {...planeAttr(interactivePlanes, 'far')}
            filter={cloudMotionFilter}
          >
            {SKY_CLOUDS.map((cloud) => (
              <g
                key={cloud.body.slice(0, 24)}
              >
                <path
                  d={cloud.body}
                  fill={`url(#learn-cloud-${uid})`}
                  opacity={cloud.opacity}
                />
                {cloud.shade ? (
                  <path
                    d={cloud.shade}
                    fill={sceneColors.cloudShade}
                    opacity={cloud.shadeOpacity ?? 0.24}
                  />
                ) : null}
                {cloud.light ? (
                  <path
                    d={cloud.light}
                    fill={sceneColors.cloudLight}
                    opacity={cloud.lightOpacity ?? 0.5}
                  />
                ) : null}
              </g>
            ))}
          </g>
          <ellipse
            cx="520"
            cy="110"
            rx="300"
            ry="78"
            fill={`url(#learn-sun-glow-${uid})`}
          />
          <circle
            cx="520"
            cy="110"
            r="14"
            fill={sceneColors.sunCore}
          />
        </g>
      );
    case 1:
      return (
        <g
          {...planeAttr(interactivePlanes, 'far')}
          filter={filter}
        >
          <path
            d="M0 198
              C36 186 78 190 120 204
              C150 196 178 228 216 236
              C254 244 288 212 330 186
              C360 168 394 168 426 186
              C458 204 494 214 530 208
              C570 202 606 176 648 182
              C690 188 726 204 762 198
              C780 194 792 200 800 206
              L800 328
              L0 328
              Z"
            fill={sceneColors.ground.far}
          />
          <path
            d="M0 198
              C36 186 78 190 120 204
              C150 196 178 228 216 236
              C254 244 288 212 330 186
              C360 168 394 168 426 186
              C458 204 494 214 530 208
              C570 202 606 176 648 182
              C690 188 726 204 762 198
              C780 194 792 200 800 206
              L800 222
              C760 214 724 206 686 210
              C640 216 604 232 560 228
              C516 224 478 206 436 200
              C392 194 356 214 318 228
              C276 244 236 248 196 240
              C150 230 112 204 72 196
              C42 190 18 192 0 198
              Z"
            fill={sceneColors.groundLight.far}
            opacity="0.45"
          />
          <path
            d="M0 292
              C80 278 160 286 240 294
              C340 304 430 286 520 280
              C620 274 720 286 800 292
              L800 328
              L0 328
              Z"
            fill={sceneColors.groundShade.far}
            opacity="0.35"
          />
        </g>
      );
    case 2:
      return (
        <g
          {...planeAttr(interactivePlanes, 'distant')}
          filter={filter}
          transform="translate(0 -20)"
        >
          <path
            d="M0 292
              C42 284 86 274 130 268
              C166 248 198 236 230 248
              C264 262 294 286 334 292
              C370 298 400 262 440 244
              C480 226 520 228 554 244
              C588 260 620 268 656 258
              C696 248 738 268 774 286
              C788 294 796 298 800 302
              L800 420
              L0 420
              Z"
            fill={sceneColors.ground.distant}
          />
          <path
            d="M0 292
              C42 284 86 274 130 268
              C166 248 198 236 230 248
              C264 262 294 286 334 292
              C370 298 400 262 440 244
              C480 226 520 228 554 244
              C588 260 620 268 656 258
              C696 248 738 268 774 286
              C788 294 796 298 800 302
              L800 316
              C748 300 700 286 652 292
              C608 298 572 278 528 268
              C486 258 448 276 408 292
              C366 310 322 312 280 300
              C230 286 188 262 140 278
              C86 286 42 290 0 292
              Z"
            fill={sceneColors.groundLight.distant}
            opacity="0.38"
          />
          <path
            d="M0 360
              C90 348 180 356 270 364
              C370 374 470 352 570 348
              C660 344 740 356 800 362
              L800 420
              L0 420
              Z"
            fill={sceneColors.groundShade.distant}
            opacity="0.32"
          />
          <SwayBlur
            pivotX={214}
            pivotY={274}
            swayDeg={foliageSwayDeg}
            solidCore
          >
            <g>
              <path
                d="M214 214
                  C206 228 198 242 196 252
                  C204 248 210 250 214 246
                  C218 250 224 248 232 252
                  C230 242 222 228 214 214
                  Z"
                fill={sceneColors.distantTrees}
              />
              <path
                d="M214 236
                  C204 250 198 262 196 270
                  C206 266 212 268 214 264
                  C216 268 222 266 232 270
                  C230 262 224 250 214 236
                  Z"
                fill={sceneColors.distantTreesShade}
              />
              <path
                d="M211 262
                  C211 268 212 272 214 274
                  C216 272 217 268 217 262
                  Z"
                fill={sceneColors.distantTrunks}
              />
            </g>
          </SwayBlur>
          <SwayBlur
            pivotX={508}
            pivotY={268}
            swayDeg={foliageSwayDeg}
            solidCore
          >
            <g>
              <path
                d="M508 196
                  C498 214 488 232 486 244
                  C496 238 504 242 508 236
                  C512 242 520 238 530 244
                  C528 232 518 214 508 196
                  Z"
                fill={sceneColors.distantTrees}
              />
              <path
                d="M508 222
                  C496 238 490 252 488 262
                  C498 256 504 260 508 254
                  C512 260 518 256 528 262
                  C526 252 520 238 508 222
                  Z"
                fill={sceneColors.distantTreesShade}
              />
              <path
                d="M504 252
                  C504 260 505 266 508 268
                  C511 266 512 260 512 252
                  Z"
                fill={sceneColors.distantTrunks}
              />
            </g>
          </SwayBlur>
          <SwayBlur
            pivotX={670}
            pivotY={286}
            swayDeg={foliageSwayDeg}
            solidCore
          >
            <g>
              <path
                d="M670 234
                  C662 246 656 258 654 268
                  C662 264 667 266 670 262
                  C673 266 678 264 686 268
                  C684 258 678 246 670 234
                  Z"
                fill={sceneColors.distantTrees}
              />
              <path
                d="M670 252
                  C660 264 656 274 654 282
                  C662 278 667 280 670 276
                  C673 280 678 278 686 282
                  C684 274 680 264 670 252
                  Z"
                fill={sceneColors.distantTreesShade}
              />
              <path
                d="M667 274
                  C667 280 668 284 670 286
                  C672 284 673 280 673 274
                  Z"
                fill={sceneColors.distantTrunks}
              />
            </g>
          </SwayBlur>
        </g>
      );
    case 3:
      return (
        <g
          {...planeAttr(interactivePlanes, 'mid')}
          filter={filter}
        >
          <path
            d="M0 286
              C58 280 112 274 176 272
              C228 266 276 292 334 300
              C390 308 436 268 490 254
              C544 240 596 262 650 278
              C704 294 750 276 800 268
              L800 420
              L0 420
              Z"
            fill={sceneColors.ground.mid}
          />
          <path
            d="M0 286
              C58 280 112 274 176 272
              C228 266 276 292 334 300
              C390 308 436 268 490 254
              C544 240 596 262 650 278
              C704 294 750 276 800 268
              L800 282
              C748 290 700 300 650 292
              C598 284 552 262 500 268
              C448 274 404 304 350 310
              C292 316 240 292 186 286
              C120 278 58 282 0 286
              Z"
            fill={sceneColors.groundLight.mid}
            opacity="0.34"
          />
          <path
            d="M0 348
              C110 338 220 346 330 354
              C450 364 560 344 670 340
              C730 338 770 344 800 348
              L800 420
              L0 420
              Z"
            fill={sceneColors.groundShade.mid}
            opacity="0.3"
          />
          <ellipse
            cx="148"
            cy="318"
            rx="58"
            ry="8"
            fill={sceneColors.cottageShadow}
            opacity="0.18"
          />
          <path
            d="M112 258
              L184 258
              L184 316
              C184 318 182 320 178 320
              L118 320
              C114 320 112 318 112 316
              Z"
            fill={sceneColors.cottageWall}
          />
          <path
            d="M147 224
              C128 236 104 252 86 266
              L112 262
              L184 262
              L208 266
              C190 252 166 236 147 224
              Z"
            fill={sceneColors.cottageRoof}
          />
          <path
            d="M147 224
              C166 236 190 252 208 266
              L184 262
              L147 262
              Z"
            fill={sceneColors.cottageRoofShade}
            opacity="0.55"
          />
          <SwayBlur
            pivotX={566}
            pivotY={326}
            swayDeg={foliageSwayDeg}
            solidCore
          >
            <g>
              <path
                d="M562 278
                  C560 292 558 308 556 324
                  C562 326 570 326 576 324
                  C574 308 572 292 570 278
                  Z"
                fill={sceneColors.midTrunk}
              />
              <path
                d="M546 270
                  C532 264 526 250 532 238
                  C524 226 536 212 552 214
                  C556 202 576 200 586 212
                  C602 208 616 222 612 236
                  C624 246 618 264 604 270
                  C596 282 574 286 560 278
                  C550 280 544 276 546 270
                  Z"
                fill={sceneColors.midTreeShade}
              />
              <path
                d="M550 264
                  C538 258 534 246 540 234
                  C534 222 548 212 560 216
                  C566 206 586 208 592 220
                  C606 220 612 234 604 246
                  C612 256 602 268 588 268
                  C578 276 560 274 550 264
                  Z"
                fill={sceneColors.midTree}
              />
              <path
                d="M558 236
                  C566 226 580 226 586 236
                  C578 232 566 232 558 236
                  Z"
                fill={sceneColors.midTreeLight}
                opacity="0.7"
              />
            </g>
          </SwayBlur>
          <g
            {...planeAttr(interactivePlanes, 'mid')}
            fill={sceneColors.birds}
          >
            {GULL_PAIRS.map((pair) => (
              <use
                key={`${pair.x}-${pair.y}-${pair.scale}`}
                href={`#learn-gull-pair-${uid}`}
                x={pair.x}
                y={pair.y}
                width={LEARN_GULL_PAIR_WIDTH * pair.scale}
                height={LEARN_GULL_PAIR_HEIGHT * pair.scale}
                filter={birdMotionFilter}
              />
            ))}
          </g>
        </g>
      );
    case 4:
      return (
        <g
          {...planeAttr(interactivePlanes, 'near')}
          filter={filter}
        >
          <path
            d="M0 328
              C78 324 138 326 208 336
              C278 344 328 352 398 346
              C468 340 528 328 588 334
              C624 338 646 328 660 312
              C672 298 678 286 690 274
              C700 264 714 256 732 252
              L800 246
              L800 440
              L0 440
              Z"
            fill={sceneColors.ground.near}
          />
          <path
            d="M0 328
              C78 324 138 326 208 336
              C278 344 328 352 398 346
              C468 340 528 328 588 334
              C624 338 646 328 660 312
              C672 298 678 286 690 274
              C700 264 714 256 732 252
              L800 246
              L800 262
              C748 268 712 278 686 296
              C664 312 636 332 600 340
              C548 350 488 338 430 354
              C368 356 300 358 240 344
              C176 338 110 330 52 328
              C28 328 12 328 0 328
              Z"
            fill={sceneColors.groundLight.near}
            opacity="0.32"
          />
          <path
            d="M0 392
              C120 380 240 390 360 396
              C490 402 620 388 800 384
              L800 440
              L0 440
              Z"
            fill={sceneColors.groundShade.near}
            opacity="0.28"
          />
          <SwayBlur
            pivotX={220}
            pivotY={370}
            swayDeg={foliageSwayDeg}
            solidCore
          >
            <g>
              <path
                d="M168 338
                  C176 322 198 314 220 320
                  C236 312 258 320 262 334
                  C274 338 276 352 262 358
                  C246 366 214 368 190 360
                  C172 356 162 348 168 338
                  Z"
                fill={sceneColors.nearBushes}
              />
              <path
                d="M214 346
                  C224 334 244 332 258 340
                  C270 336 284 344 282 356
                  C288 364 278 372 264 372
                  C248 376 226 372 216 362
                  C210 356 210 350 214 346
                  Z"
                fill={sceneColors.nearBushesShade}
              />
              <path
                d="M188 332
                  C200 324 216 326 224 334
                  C214 332 200 332 188 332
                  Z"
                fill={sceneColors.nearBushesLight}
                opacity="0.55"
              />
            </g>
          </SwayBlur>
          <path
            d="M646 348
              C650 322 656 298 668 278
              C676 264 686 252 700 242
              C716 232 738 226 762 224
              C778 222 790 220 800 218
              L800 392
              C768 396 734 398 704 394
              C676 390 656 376 650 358
              C646 352 644 350 646 348
              Z"
            fill={sceneColors.waterfallCliff}
          />
          <path
            d="M646 348
              C650 322 656 298 668 278
              C676 264 686 252 700 242
              C690 258 682 278 678 300
              C674 324 672 348 676 368
              C678 380 684 390 694 394
              C672 390 654 374 648 356
              C646 352 644 350 646 348
              Z"
            fill={sceneColors.waterfallCliffShade}
          />
          <path
            d="M700 242
              C716 232 738 226 762 224
              C778 222 790 220 800 218
              L800 246
              C772 250 744 254 720 260
              C708 262 700 254 700 242
              Z"
            fill={sceneColors.waterfallCliffLip}
          />
          <path
            d="M638 368
              C648 354 664 350 678 358
              C668 366 652 372 638 368
              Z"
            fill={sceneColors.ground.near}
          />
          <SwayBlur
            pivotX={678}
            pivotY={380}
            swayDeg={foliageSwayDeg}
            solidCore
          >
            <path
              d="M652 376
                C668 366 690 370 704 380
                C688 378 668 380 652 376
                Z"
              fill={sceneColors.nearBushes}
              opacity="0.85"
            />
          </SwayBlur>
          <g>
            <GrassTuft
              x={52}
              y={332}
              scale={0.58}
              variant={1}
              fill={sceneColors.ground.near}
              shade={sceneColors.groundShade.near}
              swayDeg={foliageSwayDeg}
            />
            <GrassTuft
              x={128}
              y={330}
              scale={0.64}
              variant={0}
              flip
              fill={sceneColors.ground.near}
              shade={sceneColors.groundShade.near}
              swayDeg={foliageSwayDeg}
            />
            <GrassTuft
              x={314}
              y={352}
              scale={0.56}
              variant={2}
              fill={sceneColors.ground.near}
              shade={sceneColors.groundShade.near}
              swayDeg={foliageSwayDeg}
            />
            <GrassTuft
              x={544}
              y={338}
              scale={0.6}
              variant={3}
              flip
              fill={sceneColors.ground.near}
              shade={sceneColors.groundShade.near}
              swayDeg={foliageSwayDeg}
            />
          </g>
          <WaterfallWater
            uid={uid}
            variant={waterfallVariant}
          />
          <g>
            <LakeRock
              x={626}
              y={376}
              scale={0.92}
              variant={1}
            />
            <LakeRock
              x={644}
              y={388}
              scale={0.58}
              variant={3}
              flip
            />
            <LakeRock
              x={658}
              y={372}
              scale={0.7}
              variant={2}
            />
            <LakeRock
              x={678}
              y={393}
              scale={1.05}
              variant={0}
            />
            <LakeRock
              x={718}
              y={396}
              scale={0.68}
              variant={3}
              flip
            />
            <LakeRock
              x={746}
              y={394}
              scale={0.98}
              variant={2}
              flip
            />
            <LakeRock
              x={776}
              y={385}
              scale={0.8}
              variant={1}
            />
          </g>
        </g>
      );
    case 5:
      return (
        <g
          {...planeAttr(interactivePlanes, 'foreground')}
          filter={filter}
        >
          <path
            d="M0 368
              C86 370 168 374 258 388
              C348 404 428 392 508 384
              C556 380 592 392 628 404
              C668 416 730 414 800 406
              L800 500
              L0 500
              Z"
            fill={sceneColors.ground.foreground}
          />
          <path
            d="M0 368
              C86 370 168 374 258 388
              C348 404 428 392 508 384
              C556 380 592 392 628 404
              C668 416 730 414 800 406
              L800 420
              C730 426 668 424 628 416
              C588 408 548 400 508 398
              C428 406 348 418 258 408
              C168 396 86 386 0 368
              Z"
            fill={sceneColors.groundShade.foreground}
            opacity="0.28"
          />
          <g>
            <GrassTuft
              x={48}
              y={374}
              scale={0.92}
              variant={0}
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
              swayDeg={foliageSwayDeg}
            />
            <GrassTuft
              x={180}
              y={380}
              scale={0.98}
              variant={3}
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
              swayDeg={foliageSwayDeg}
            />
            <GrassTuft
              x={288}
              y={402}
              scale={0.86}
              variant={2}
              flip
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
              swayDeg={foliageSwayDeg}
            />
            <GrassTuft
              x={472}
              y={392}
              scale={0.94}
              variant={1}
              flip
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
              swayDeg={foliageSwayDeg}
            />
            <GrassTuft
              x={124}
              y={456}
              scale={1.02}
              variant={1}
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
              swayDeg={foliageSwayDeg}
            />
            <GrassTuft
              x={620}
              y={460}
              scale={0.88}
              variant={0}
              flip
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
              swayDeg={foliageSwayDeg}
            />
          </g>
          <g
            transform="translate(330 260) scale(1.25)"
            fill={sceneColors.person}
            {...planeAttr(interactivePlanes, 'foreground')}
          >
            <ellipse
              cx="40"
              cy="138"
              rx="36"
              ry="9"
              fill={sceneColors.personShadow}
              filter="blur(1px)"
            />
            <SwayBlur
              pivotX={40}
              pivotY={138}
              swayDeg={foliageSwayDeg}
              solidCore
            >
              <path
                d="M40 6
                  C30 6 22 14 22 25
                  C22 32 26 38 32 40
                  C25 42 20 48 20 58
                  L24 94
                  L18 138
                  H32
                  L36 104
                  H44
                  L48 138
                  H62
                  L56 94
                  L60 58
                  C60 48 55 42 48 40
                  C54 38 58 32 58 25
                  C58 14 50 6 40 6
                  Z"
              />
            </SwayBlur>
          </g>
        </g>
      );
    default:
      return null;
  }
}

/**
 * The six depth groups (back → front) matching LAYER_PLANES.
 * Renders into the native 800×500 scene space.
 */
export function LayeredSceneLayers({
  uid,
  layerFilters = [],
  birdMotionFilter,
  cloudMotionFilter,
  foliageSwayDeg,
  waterfallVariant,
  interactivePlanes = true,
}: LayeredSceneLayersProps) {
  return (
    <g>
      {Array.from({ length: 6 }, (_, i) => (
        <LayeredSceneLayer
          key={i}
          uid={uid}
          index={i}
          filter={layerFilters[i]}
          birdMotionFilter={birdMotionFilter}
          cloudMotionFilter={cloudMotionFilter}
          foliageSwayDeg={foliageSwayDeg}
          waterfallVariant={waterfallVariant}
          interactivePlanes={interactivePlanes}
        />
      ))}
    </g>
  );
}
