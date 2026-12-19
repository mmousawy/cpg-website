'use client';

import type { LearnFocusPlane } from '@/lib/learn/focusPlane';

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

/** Cartoony grass tuft: one pointed shape rising from a shared base. */
function GrassTuft({
  x,
  y,
  scale = 1,
  variant = 0,
  flip = false,
  fill,
  shade,
}: {
  x: number;
  y: number;
  scale?: number;
  variant?: 0 | 1 | 2 | 3;
  flip?: boolean;
  fill: string;
  shade: string;
}) {
  const shape = GRASS_TUFT_SHAPES[variant];
  const facing = flip ? -scale : scale;
  return (
    <g
      transform={`translate(${x} ${y}) scale(${facing} ${scale})`}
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
  waterfallMotionFilter?: string;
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
  waterfallMotionFilter?: string;
  interactivePlanes?: boolean;
};

/** One depth group by LAYER_PLANES index (0 = sky … 5 = foreground). */
export function LayeredSceneLayer({
  uid,
  index,
  filter,
  birdMotionFilter,
  waterfallMotionFilter,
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
          >
            <path
              d="M214 132
                C222 112 246 100 272 106
                C286 88 322 82 346 98
                C368 90 396 102 394 122
                C412 128 410 146 388 150
                C356 158 308 156 274 150
                C242 146 214 146 214 132
                Z"
              fill={`url(#learn-cloud-${uid})`}
            />
            <path
              d="M248 138
                C268 132 304 130 338 136
                C318 146 276 148 248 138
                Z"
              fill={sceneColors.cloudShade}
              opacity="0.28"
            />
            <path
              d="M286 108
                C304 98 328 100 340 112
                C324 108 304 110 286 108
                Z"
              fill={sceneColors.cloudLight}
              opacity="0.55"
            />
            <path
              d="M78 118
                C86 104 104 96 122 102
                C132 90 156 88 168 100
                C184 96 198 108 192 120
                C202 126 196 138 180 140
                C156 146 118 144 96 138
                C80 134 72 126 78 118
                Z"
              fill={`url(#learn-cloud-${uid})`}
              opacity="0.88"
            />
            <path
              d="M108 128
                C124 124 148 124 166 128
                C150 136 124 136 108 128
                Z"
              fill={sceneColors.cloudShade}
              opacity="0.24"
            />
            <path
              d="M448 72
                C456 60 472 54 486 60
                C494 50 514 50 522 60
                C536 58 548 68 542 78
                C550 84 544 94 530 96
                C510 100 480 98 462 92
                C450 88 442 80 448 72
                Z"
              fill={`url(#learn-cloud-${uid})`}
              opacity="0.82"
            />
            <path
              d="M472 84
                C486 80 506 80 520 84
                C506 90 484 90 472 84
                Z"
              fill={sceneColors.cloudShade}
              opacity="0.22"
            />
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
            d="M704 248
              C726 240 754 236 800 230
              L800 256
              C768 262 740 258 716 264
              C706 266 702 256 704 248
              Z"
            fill={sceneColors.waterfallRockLip}
          />
          <path
            d="M710 248
              C734 242 760 240 800 234"
            fill="none"
            stroke={sceneColors.waterfallRockLipHighlight}
            strokeWidth="3"
            opacity="0.8"
          />
          <path
            d="M638 368
              C648 354 664 350 678 358
              C668 366 652 372 638 368
              Z"
            fill={sceneColors.ground.near}
          />
          <path
            d="M652 376
              C668 366 690 370 704 380
              C688 378 668 380 652 376
              Z"
            fill={sceneColors.nearBushes}
            opacity="0.85"
          />
          <g>
            <GrassTuft
              x={52}
              y={332}
              scale={0.58}
              variant={1}
              fill={sceneColors.ground.near}
              shade={sceneColors.groundShade.near}
            />
            <GrassTuft
              x={128}
              y={330}
              scale={0.64}
              variant={0}
              flip
              fill={sceneColors.ground.near}
              shade={sceneColors.groundShade.near}
            />
            <GrassTuft
              x={314}
              y={352}
              scale={0.56}
              variant={2}
              fill={sceneColors.ground.near}
              shade={sceneColors.groundShade.near}
            />
            <GrassTuft
              x={544}
              y={338}
              scale={0.6}
              variant={3}
              flip
              fill={sceneColors.ground.near}
              shade={sceneColors.groundShade.near}
            />
          </g>
          <g
            filter={waterfallMotionFilter}
          >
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
            <path
              d="M651 378 Q675 368 699 376 T748 376 Q777 372 793 380"
              fill="none"
              stroke={sceneColors.waterfallPoolRipple}
              strokeWidth="3"
              opacity="0.7"
            />
            <path
              d="M711 257 Q731 259 749 256 Q773 254 800 250 L800 350 Q790 357 785 371 Q776 378 767 370 Q760 363 755 374 Q745 384 736 372 Q728 363 720 374 Q709 382 701 371 Q696 362 689 367 Q700 342 704 315 Q708 284 711 257 Z"
              fill={`url(#learn-waterfall-sheet-${uid})`}
            />
            <path
              d="M722 261 Q718 295 715 321 Q713 347 702 367 Q711 374 718 365 Q726 341 727 316 Q729 286 734 260 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.7"
            />
            <path
              d="M737 259 Q733 293 735 320 Q737 347 727 369 Q735 378 742 368 Q751 338 747 311 Q745 283 752 258 Z"
              fill={sceneColors.waterfallRibbonBright}
              opacity="0.9"
            />
            <path
              d="M757 257 Q752 285 758 314 Q763 341 750 369 Q759 379 766 367 Q779 338 770 307 Q765 280 777 253 Z"
              fill={sceneColors.waterfallRibbonShade}
              opacity="0.72"
            />
            <path
              d="M785 254 Q777 283 785 310 Q793 338 779 365 Q788 371 794 360 L800 340 L800 251 Z"
              fill={sceneColors.waterfallRibbonBright}
              opacity="0.86"
            />
            <path
              d="M730 266 Q726 291 729 310 M744 270 Q741 295 744 318 M765 265 Q761 291 766 313 M790 263 Q785 288 791 307"
              fill="none"
              stroke={sceneColors.waterfallStreak}
              strokeWidth="2.5"
              strokeLinecap="round"
              opacity="0.78"
            />
            <path
              d="M716 319 Q716 343 706 360 M752 322 Q756 346 746 362 M779 317 Q786 342 775 359"
              fill="none"
              stroke={sceneColors.waterfallStreakSoft}
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.9"
            />
            <path
              d="M688 372 Q697 359 704 370 Q710 357 719 370 Q728 355 737 371 Q747 359 755 371 Q765 357 775 371 Q784 362 793 375"
              fill="none"
              stroke={sceneColors.waterfallSplash}
              strokeWidth="4"
              strokeLinecap="round"
              opacity="0.95"
            />
            <path
              d="M699 365 Q694 355 699 350 M710 363 Q706 350 712 344 M767 365 Q775 352 771 345 M782 366 Q791 354 788 347"
              fill="none"
              stroke={sceneColors.waterfallSplashSoft}
              strokeWidth="2.5"
              strokeLinecap="round"
              opacity="0.8"
            />
            <circle
              cx="695"
              cy="350"
              r="2.2"
              fill={sceneColors.waterfallSplashDot}
            />
            <circle
              cx="706"
              cy="341"
              r="1.7"
              fill={sceneColors.waterfallSplashDot}
            />
            <circle
              cx="779"
              cy="340"
              r="2"
              fill={sceneColors.waterfallSplashDot}
            />
            <circle
              cx="791"
              cy="351"
              r="1.6"
              fill={sceneColors.waterfallSplashDot}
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
            />
            <GrassTuft
              x={180}
              y={380}
              scale={0.98}
              variant={3}
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
            />
            <GrassTuft
              x={288}
              y={402}
              scale={0.86}
              variant={2}
              flip
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
            />
            <GrassTuft
              x={472}
              y={392}
              scale={0.94}
              variant={1}
              flip
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
            />
            <GrassTuft
              x={124}
              y={456}
              scale={1.02}
              variant={1}
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
            />
            <GrassTuft
              x={620}
              y={460}
              scale={0.88}
              variant={0}
              flip
              fill={sceneColors.ground.foreground}
              shade={sceneColors.groundShade.foreground}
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
  waterfallMotionFilter,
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
          waterfallMotionFilter={waterfallMotionFilter}
          interactivePlanes={interactivePlanes}
        />
      ))}
    </g>
  );
}
