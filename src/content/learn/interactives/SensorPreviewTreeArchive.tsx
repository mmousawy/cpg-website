'use client';

import { useId, useMemo } from 'react';

import {
  apertureBrightnessMultiplier,
  type SensorFanExposure,
} from './thinLensMath';

const TREE_OBJECT_SRC = '/learn/objects/tree-object.svg';
const FRAME_WIDTH = 640;
const FRAME_HEIGHT = 400;
const FRAME_CX = FRAME_WIDTH / 2;
const FRAME_CY = FRAME_HEIGHT / 2;
/** How much of the frame height maps to the full sensor strip. */
const FRAME_SENSOR_FRAC = 0.78;
/** Object distance (front glass → tree) that reads as “up against the subject”. */
const CLOSE_DISTANCE = 64;
/** Extra punch so CLOSE_DISTANCE overflows the chip. */
const CLOSE_OVERFLOW = 5.2;
/** Steepens the close-up curve — near subjects grow faster than 1/distance. */
const CLOSE_POWER = 1.35;
/**
 * How strongly off-axis subjects leave the crosshair. Tuned so a tree whose
 * center sits well below the optical axis reads clearly off-center at mid-range.
 */
const FRAMING_GAIN = 7.5;
/** Wide-end focal length used to normalize zoom for framing. */
const FRAMING_FL_REF = 29;

export type SensorPreviewPanelProps = {
  exposure: SensorFanExposure;
  /** Distance from the front glass to the tree — drives how huge the subject looks. */
  objectDistance: number;
  /** Combined focal length; longer zoom enlarges the subject and pulls it off-center. */
  focalLength: number;
  /**
   * Height of the tree’s vertical center above the camera’s optical axis
   * (the horizontal line in the ray diagram).
   */
  axisOffsetY: number;
  fNumber: number;
  className?: string;
};

export default function SensorPreviewPanel({
  exposure,
  objectDistance,
  focalLength,
  axisOffsetY,
  fNumber,
  className,
}: SensorPreviewPanelProps) {
  const uid = useId().replace(/:/g, '');
  const blurFilterId = `${uid}-blur`;
  const sensorClipId = `${uid}-clip`;

  const sensorRect = useMemo(() => ({
    x: 12,
    y: 12,
    width: FRAME_WIDTH - 24,
    height: FRAME_HEIGHT - 24,
  }), []);

  const preview = useMemo(() => {
    const brightness = apertureBrightnessMultiplier(fNumber);
    const hasLight = exposure.raysOnSensor > 0;
    /**
     * Size from how close the front glass sits to the tree (and zoom), not from
     * focus-dependent magnification — walking up must make it giant.
     */
    const dist = Math.max(objectDistance, 18);
    const proximity = (CLOSE_DISTANCE / dist) ** CLOSE_POWER;
    const zoomBoost = Math.max(0.85, focalLength / 36);
    const treeHeight = hasLight
      ? FRAME_HEIGHT * FRAME_SENSOR_FRAC * CLOSE_OVERFLOW * proximity * zoomBoost
      : 0;
    const treeWidth = treeHeight;

    /**
     * Framing from the optical axis: θ ≈ axisOffset / distance, then zoom
     * stretches that angle across the viewfinder. Above the axis → upper half.
     */
    const zoom = Math.max(focalLength, 1) / FRAMING_FL_REF;
    const framing = (axisOffsetY / dist) * zoom * FRAMING_GAIN;
    /** No clamp — aim far above/below and the subject leaves the chip entirely. */
    const treeCenterY = FRAME_CY - framing * ((FRAME_HEIGHT * FRAME_SENSOR_FRAC) / 2);

    /** Blur tracks the real ray spread on the sensor chip. */
    const blurStd = hasLight
      ? Math.min(18, exposure.blurHalfHeight * 0.65)
      : 0;

    return {
      hasLight,
      brightness,
      blurStd,
      treeHeight,
      treeWidth,
      treeCenterY,
    };
  }, [axisOffsetY, exposure, fNumber, focalLength, objectDistance]);

  const caption = useMemo(() => {
    if (exposure.transmittingRays === 0) {
      return 'Sensor · no light through the lens';
    }
    if (exposure.raysOnSensor === 0) {
      return 'Sensor · rays miss the chip';
    }
    if (exposure.blurHalfHeight < 1.2) {
      return 'Sensor · sharp';
    }
    return 'Sensor · soft';
  }, [exposure]);

  const treeLeft = FRAME_CX - preview.treeWidth / 2;
  const treeTop = preview.treeCenterY - preview.treeHeight / 2;

  return (
    <div
      className={className}
    >
      <div
        className="relative h-full min-h-[200px] w-full overflow-hidden rounded-xl border border-border-color bg-[#14181f] shadow-inner"
      >
        <svg
          viewBox={`0 0 ${FRAME_WIDTH} ${FRAME_HEIGHT}`}
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label="Sensor preview driven by where the ray diagram hits the sensor"
        >
          <defs>
            <clipPath
              id={sensorClipId}
            >
              <rect
                x={sensorRect.x}
                y={sensorRect.y}
                width={sensorRect.width}
                height={sensorRect.height}
              />
            </clipPath>
            {/*
              userSpaceOnUse over the whole frame so a tiny subject still has
              room for a wide Gaussian halo — objectBoundingBox clipped blur
              on small images.
            */}
            <filter
              id={blurFilterId}
              filterUnits="userSpaceOnUse"
              x={0}
              y={0}
              width={FRAME_WIDTH}
              height={FRAME_HEIGHT}
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur
                in="SourceGraphic"
                stdDeviation={preview.blurStd}
                result="blurred"
              />
              <feComponentTransfer
                in={preview.blurStd > 0.08 ? 'blurred' : 'SourceGraphic'}
                result="exposed"
              >
                <feFuncR
                  type="linear"
                  slope={preview.brightness}
                />
                <feFuncG
                  type="linear"
                  slope={preview.brightness}
                />
                <feFuncB
                  type="linear"
                  slope={preview.brightness}
                />
              </feComponentTransfer>
            </filter>
          </defs>
          <rect
            width={FRAME_WIDTH}
            height={FRAME_HEIGHT}
            fill="#0e1218"
          />
          {preview.hasLight ? (
            <g
              clipPath={`url(#${sensorClipId})`}
            >
              <g
                filter={`url(#${blurFilterId})`}
              >
                <image
                  href={TREE_OBJECT_SRC}
                  x={treeLeft}
                  y={treeTop}
                  width={preview.treeWidth}
                  height={preview.treeHeight}
                  preserveAspectRatio="xMidYMid meet"
                />
              </g>
            </g>
          ) : null}
          <rect
            x={sensorRect.x}
            y={sensorRect.y}
            width={sensorRect.width}
            height={sensorRect.height}
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth={1.5}
          />
          <line
            x1={FRAME_CX - 18}
            y1={FRAME_CY}
            x2={FRAME_CX + 18}
            y2={FRAME_CY}
            stroke="rgba(255,255,255,0.28)"
            strokeWidth={1}
          />
          <line
            x1={FRAME_CX}
            y1={FRAME_CY - 18}
            x2={FRAME_CX}
            y2={FRAME_CY + 18}
            stroke="rgba(255,255,255,0.28)"
            strokeWidth={1}
          />
        </svg>
        <p
          className="pointer-events-none absolute bottom-2 left-3 right-3 text-[11px] font-medium tracking-wide text-white/55"
        >
          {caption}
        </p>
      </div>
    </div>
  );
}
