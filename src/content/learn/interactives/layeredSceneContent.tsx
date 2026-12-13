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
  interactivePlanes?: boolean;
};

/** One depth group by LAYER_PLANES index (0 = sky … 5 = foreground). */
export function LayeredSceneLayer({
  uid,
  index,
  filter,
  birdMotionFilter,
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
          <g
            fill={sceneColors.cloud}
            {...planeAttr(interactivePlanes, 'far')}
            transform="translate(170 30)"
          >
            <ellipse
              cx="72"
              cy="86"
              rx="46"
              ry="20"
            />
            <ellipse
              cx="118"
              cy="74"
              rx="58"
              ry="26"
            />
            <ellipse
              cx="168"
              cy="82"
              rx="44"
              ry="22"
            />
            <ellipse
              cx="198"
              cy="94"
              rx="36"
              ry="17"
            />
            <ellipse
              cx="95"
              cy="98"
              rx="62"
              ry="16"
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
            d="M0 260 L120 200 L260 240 L400 170 L560 220 L720 180 L800 210 L800 320 L0 320 Z"
            fill={sceneColors.ground.far}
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
            d="M0 330 C60 330 100 268 180 246 C240 230 280 268 340 286 C390 300 420 240 500 232 C560 226 600 270 660 262 C720 254 760 290 800 300 L800 420 L0 420 Z"
            fill={sceneColors.ground.distant}
          />
          <polygon
            points="214,214 198,250 230,250"
            fill={sceneColors.distantTrees}
          />
          <polygon
            points="214,236 202,264 226,264"
            fill={sceneColors.distantTrees}
          />
          <rect
            x="210"
            y="258"
            width="8"
            height="14"
            fill={sceneColors.distantTrunks}
          />
          <polygon
            points="508,198 490,240 526,240"
            fill={sceneColors.distantTrees}
          />
          <polygon
            points="508,224 494,256 522,256"
            fill={sceneColors.distantTrees}
          />
          <rect
            x="504"
            y="248"
            width="8"
            height="16"
            fill={sceneColors.distantTrunks}
          />
          <polygon
            points="668,236 654,268 682,268"
            fill={sceneColors.distantTrees}
          />
          <polygon
            points="668,254 656,282 680,282"
            fill={sceneColors.distantTrees}
          />
          <rect
            x="664"
            y="274"
            width="8"
            height="12"
            fill={sceneColors.distantTrunks}
          />
        </g>
      );
    case 3:
      return (
        <g
          {...planeAttr(interactivePlanes, 'mid')}
          filter={filter}
        >
          <path
            d="M0 310 L180 270 L340 300 L500 250 L680 290 L800 265 L800 420 L0 420 Z"
            fill={sceneColors.ground.mid}
          />
          <rect
            x="110"
            y="264"
            width="75"
            height="54"
            rx="2"
            fill={sceneColors.cottageWall}
          />
          <polygon
            points="147,226 83,264 211,264"
            fill={sceneColors.cottageRoof}
          />
          <g
            transform="translate(35 0)"
          >
            <rect
              x="524"
              y="276"
              width="12"
              height="50"
              fill={sceneColors.midTrunk}
            />
            <circle
              cx="514"
              cy="264"
              r="15"
              fill={sceneColors.midTreeShade}
            />
            <circle
              cx="546"
              cy="260"
              r="17"
              fill={sceneColors.midTreeShade}
            />
            <circle
              cx="530"
              cy="248"
              r="16"
              fill={sceneColors.midTree}
            />
            <circle
              cx="522"
              cy="274"
              r="13"
              fill={sceneColors.midTree}
            />
            <circle
              cx="544"
              cy="272"
              r="14"
              fill={sceneColors.midTree}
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
            d="M0 356 Q190 328 360 346 T640 334 T800 350 L800 440 L0 440 Z"
            fill={sceneColors.ground.near}
          />
          <ellipse
            cx="210"
            cy="336"
            rx="46"
            ry="22"
            fill={sceneColors.nearBushes}
          />
          <ellipse
            cx="248"
            cy="348"
            rx="34"
            ry="16"
            fill={sceneColors.nearBushesShade}
          />
          <ellipse
            cx="640"
            cy="340"
            rx="40"
            ry="20"
            fill={sceneColors.nearBushes}
          />
          <ellipse
            cx="678"
            cy="350"
            rx="28"
            ry="14"
            fill={sceneColors.nearBushesShade}
          />
        </g>
      );
    case 5:
      return (
        <g
          {...planeAttr(interactivePlanes, 'foreground')}
          filter={filter}
        >
          <path
            d="M0 400 Q200 370 400 395 T800 385 L800 500 L0 500 Z"
            fill={sceneColors.ground.foreground}
          />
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
          interactivePlanes={interactivePlanes}
        />
      ))}
    </g>
  );
}
