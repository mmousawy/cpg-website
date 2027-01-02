'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import SensorPreviewPanel from './SensorPreviewTreeArchive';
import {
  APERTURE_PLANE_OFFSET,
  buildTwoGroupFanRays,
  evaluateTwoGroupZoom,
  focusState,
  rayDisplayPath,
  sensorExposureFromFanRays,
  zoomFocalLengthLimits,
  zoomGroupSeparation,
  type ConvexLensRays,
  type LensPoint,
} from './thinLensMath';

const AXIS_Y = 160;
const VIEW_WIDTH = 720;
const VIEW_HEIGHT = 320;
const VIEW_ZOOM_MIN = 0.3;
const VIEW_ZOOM_MAX = 3.2;
/** Matches the pan hit `rect` — view cannot scroll past this scene. */
const SCENE_BOUNDS = {
  minX: -8000,
  minY: -5000,
  maxX: 8000,
  maxY: 5000,
} as const;

/** SVG tree sprite; see `public/learn/objects/TREE_OBJECT_LICENSE.md`. */
const TREE_OBJECT_SRC = '/learn/objects/tree-object.svg';
const TREE_OBJECT_ASPECT = 1;
/** World-space sprite height (independent of camera axis drag). */
const TREE_DISPLAY_HEIGHT = 88;
/** Circle around the sprite; rays leave the lens-facing rim radially. */
const TREE_FAN_EMIT_RADIUS = TREE_DISPLAY_HEIGHT / 2;

const SENSOR_STRIP_INSET = 14;
/** Fixed camera body size in model-y (never scales with rays or object). */
const CAMERA_BODY_HALF_HEIGHT = 48;
/** Barrel interior — lens ellipses are centered on `AXIS_Y`. */
const BARREL_HALF_HEIGHT = 36;
const LENS_ELEMENT_RX = 10;
const LENS_ELEMENT_RY = BARREL_HALF_HEIGHT - 4;
const LENS_APERTURE_HALF_MIN = 8;
const APERTURE_F_STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22] as const;

function lensApertureHalfHeightForIndex(index: number) {
  const t = index / Math.max(APERTURE_F_STOPS.length - 1, 1);
  return LENS_ELEMENT_RY - t * (LENS_ELEMENT_RY - LENS_APERTURE_HALF_MIN);
}
/** Rear element to sensor before the focus ring is turned. */
const REAR_TO_SENSOR_REST = 60;
/** How close the rear element may sit to the sensor. */
const REAR_TO_SENSOR_MIN = 12;
/** Focus ring travel. Moves only the rear element, inside the barrel. */
const FOCUS_TRAVEL_MAX = REAR_TO_SENSOR_REST - REAR_TO_SENSOR_MIN;
const FOCAL_LENGTH_LIMITS = zoomFocalLengthLimits();
const CAMERA_BACK_OVERHANG = 22;

function cameraAxisSvgY(cameraWorldY: number) {
  return AXIS_Y - cameraWorldY;
}

type DragTarget = 'object' | 'camera' | 'pan';

type ActiveDrag = {
  target: DragTarget;
  pointerId: number;
  grabX?: number;
  grabY?: number;
  grabSensorX?: number;
  grabSvgY?: number;
  grabCameraY?: number;
  grabPanX?: number;
  grabPanY?: number;
  grabClientX?: number;
  grabClientY?: number;
  grabViewScale?: number;
  grabObjectX?: number;
  grabObjectY?: number;
};

function zoomViewAtPoint(
  panX: number,
  panY: number,
  scale: number,
  svgX: number,
  svgY: number,
  nextScale: number,
) {
  const viewW = VIEW_WIDTH / scale;
  const viewH = VIEW_HEIGHT / scale;
  const fx = (svgX - panX) / viewW;
  const fy = (svgY - panY) / viewH;
  const nextW = VIEW_WIDTH / nextScale;
  const nextH = VIEW_HEIGHT / nextScale;
  return {
    panX: svgX - fx * nextW,
    panY: svgY - fy * nextH,
    scale: nextScale,
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function clampViewPan(panX: number, panY: number, viewScale: number) {
  const viewW = VIEW_WIDTH / viewScale;
  const viewH = VIEW_HEIGHT / viewScale;
  const { minX, minY, maxX, maxY } = SCENE_BOUNDS;
  const contentW = maxX - minX;
  const contentH = maxY - minY;
  return {
    panX:
      viewW >= contentW
        ? minX + (contentW - viewW) / 2
        : clamp(panX, minX, maxX - viewW),
    panY:
      viewH >= contentH
        ? minY + (contentH - viewH) / 2
        : clamp(panY, minY, maxY - viewH),
  };
}

function sliderClass() {
  return 'w-full accent-primary';
}

function sliderLabelClass() {
  return 'text-sm font-medium text-foreground/80';
}

function toSvgY(modelY: number) {
  return AXIS_Y - modelY;
}

function modelYFromSvg(svgY: number) {
  return AXIS_Y - svgY;
}

function pointerToSvg(svg: SVGSVGElement, clientX: number, clientY: number) {
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  return pt.matrixTransform(matrix.inverse());
}

export default function ThinLensRaysInteractive() {
  const summaryId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<ActiveDrag | null>(null);

  const [apertureIndex, setApertureIndex] = useState(4);
  const apertureHalfHeight = lensApertureHalfHeightForIndex(apertureIndex);
  const apertureFNumber = APERTURE_F_STOPS[apertureIndex] ?? APERTURE_F_STOPS[0];
  const [objectWorldX, setObjectWorldX] = useState(80);
  const [objectWorldY, setObjectWorldY] = useState(18);
  const [focalLength, setFocalLength] = useState(FOCAL_LENGTH_LIMITS.min);
  const [focusTravel, setFocusTravel] = useState(0);
  const [cameraWorldY, setCameraWorldY] = useState(0);
  const [viewPanX, setViewPanX] = useState(0);
  const [viewPanY, setViewPanY] = useState(0);
  const [viewScale, setViewScale] = useState(1);
  const [sensorWorldX, setSensorWorldX] = useState(380);

  useEffect(() => {
    setFocalLength((current) => clamp(
      current,
      FOCAL_LENGTH_LIMITS.min,
      FOCAL_LENGTH_LIMITS.max,
    ));
  }, []);

  const objectHeightRelative = objectWorldY - cameraWorldY;
  /** Lens equation uses the sprite center, not the canopy tip. */
  const objectCenterHeight = objectHeightRelative - TREE_DISPLAY_HEIGHT / 2;
  const viewBoxW = VIEW_WIDTH / viewScale;
  const viewBoxH = VIEW_HEIGHT / viewScale;

  const zoomSeparation = zoomGroupSeparation(focalLength);
  const frontLensX = sensorWorldX - REAR_TO_SENSOR_REST - zoomSeparation;
  const focusShift = Math.min(focusTravel, REAR_TO_SENSOR_REST - REAR_TO_SENSOR_MIN);
  const separation = zoomSeparation + focusShift;
  const rearLensX = frontLensX + separation;
  const rearToSensor = sensorWorldX - rearLensX;
  const barrelFrontX = frontLensX - LENS_ELEMENT_RX;
  const apertureX = frontLensX + APERTURE_PLANE_OFFSET;
  const objectDistance = frontLensX - objectWorldX;

  const group = evaluateTwoGroupZoom({
    separation,
    objectDistanceFromFront: objectDistance,
    objectHeight: objectCenterHeight,
    rearToSensor,
  });

  const physics = {
    imageDistance: group.imageDistanceFromRear,
    imageHeight: group.imageHeight,
    magnification: group.magnification,
    focusError: group.focusError,
  };

  const focus = focusState(physics.focusError, focalLength);

  const sensorYMin = -CAMERA_BODY_HALF_HEIGHT + SENSOR_STRIP_INSET;
  const sensorYMax = CAMERA_BODY_HALF_HEIGHT - SENSOR_STRIP_INSET;

  const geometry = useMemo(() => {
    const objectX = objectWorldX;
    const sensorX = sensorWorldX;
    const tipY = objectWorldY;
    const drawEndX = Math.max(sensorX + 400, VIEW_WIDTH + 240);
    const fanRays = buildTwoGroupFanRays({
      objectX,
      emitCenterY: objectCenterHeight,
      emitRadius: TREE_FAN_EMIT_RADIUS,
      frontX: frontLensX,
      rearX: rearLensX,
      apertureX,
      apertureHalfHeight,
      lensHalfHeight: LENS_ELEMENT_RY,
      barrelHalfHeight: BARREL_HALF_HEIGHT,
      drawEndX,
    });
    const lensRays: ConvexLensRays = {
      rays: [],
      fanRays,
      imagePoint: physics.imageDistance !== null
        ? { x: rearLensX + physics.imageDistance, y: physics.imageHeight ?? 0 }
        : null,
      virtual: group.virtual,
    };
    const sensorExposure = sensorExposureFromFanRays({
      fanRays,
      rearX: rearLensX,
      sensorX,
      sensorYMin,
      sensorYMax,
      barrelHalfHeight: BARREL_HALF_HEIGHT,
    });

    return {
      objectX,
      sensorX,
      tipY,
      lensRays,
      sensorExposure,
      barrelFrontX,
      apertureX,
      frontLensX,
      rearLensX,
      sensorYMin,
      sensorYMax,
      cameraAxisSvgY: cameraAxisSvgY(cameraWorldY),
      drawEndX,
    };
  }, [
    apertureHalfHeight,
    objectWorldX,
    objectWorldY,
    cameraWorldY,
    objectCenterHeight,
    frontLensX,
    rearLensX,
    barrelFrontX,
    apertureX,
    group.virtual,
    physics.imageDistance,
    physics.imageHeight,
    sensorWorldX,
    sensorYMin,
    sensorYMax,
  ]);

  const applyDrag = useCallback((
    target: DragTarget,
    svgX: number,
    svgY: number,
    clientX: number,
    clientY: number,
  ) => {
    const drag = dragRef.current;
    switch (target) {
      case 'object': {
        if (
          drag?.grabX === undefined
          || drag.grabSvgY === undefined
          || drag.grabObjectX === undefined
          || drag.grabObjectY === undefined
        ) {
          break;
        }
        const deltaX = svgX - drag.grabX;
        const deltaModelY = modelYFromSvg(svgY) - modelYFromSvg(drag.grabSvgY);
        setObjectWorldX(Math.round(drag.grabObjectX + deltaX));
        setObjectWorldY(Math.round(drag.grabObjectY + deltaModelY));
        break;
      }
      case 'camera': {
        if (
          drag?.grabX === undefined
          || drag.grabSensorX === undefined
          || drag.grabSvgY === undefined
          || drag.grabCameraY === undefined
        ) {
          break;
        }
        const deltaX = svgX - drag.grabX;
        const deltaModelY = modelYFromSvg(svgY) - modelYFromSvg(drag.grabSvgY);
        setSensorWorldX(Math.round(drag.grabSensorX + deltaX));
        setCameraWorldY(Math.round(drag.grabCameraY + deltaModelY));
        break;
      }
      case 'pan': {
        if (
          drag?.grabClientX === undefined
          || drag?.grabClientY === undefined
          || drag.grabPanX === undefined
          || drag.grabPanY === undefined
          || drag.grabViewScale === undefined
        ) {
          break;
        }
        const svg = svgRef.current;
        const rect = svg?.getBoundingClientRect();
        if (!rect?.width || !rect.height) {
          break;
        }
        const boxW = VIEW_WIDTH / drag.grabViewScale;
        const boxH = VIEW_HEIGHT / drag.grabViewScale;
        const dx = clientX - drag.grabClientX;
        const dy = clientY - drag.grabClientY;
        const rawPanX = drag.grabPanX - (dx * boxW) / rect.width;
        const rawPanY = drag.grabPanY - (dy * boxH) / rect.height;
        const clamped = clampViewPan(rawPanX, rawPanY, viewScale);
        setViewPanX(clamped.panX);
        setViewPanY(clamped.panY);
        break;
      }
      default:
        break;
    }
  }, []);

  const onPointerDown = useCallback(
    (target: DragTarget) => (event: ReactPointerEvent<HTMLElement | SVGElement>) => {
      event.preventDefault();
      event.stopPropagation();
      const svg = svgRef.current;
      const point = svg ? pointerToSvg(svg, event.clientX, event.clientY) : null;
      dragRef.current = {
        target,
        pointerId: event.pointerId,
        ...(target === 'object' && point
          ? {
            grabX: point.x,
            grabSvgY: point.y,
            grabObjectX: objectWorldX,
            grabObjectY: objectWorldY,
          }
          : {}),
        ...(target === 'camera' && point
          ? {
            grabX: point.x,
            grabSensorX: sensorWorldX,
            grabSvgY: point.y,
            grabCameraY: cameraWorldY,
          }
          : {}),
        ...(target === 'pan'
          ? {
            grabClientX: event.clientX,
            grabClientY: event.clientY,
            grabPanX: viewPanX,
            grabPanY: viewPanY,
            grabViewScale: viewScale,
          }
          : {}),
      };
      viewportRef.current?.setPointerCapture(event.pointerId);
    },
    [cameraWorldY, objectWorldX, objectWorldY, sensorWorldX, viewPanX, viewPanY, viewScale],
  );

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return undefined;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const svg = svgRef.current;
      if (!svg) return;
      const point = pointerToSvg(svg, event.clientX, event.clientY);
      if (!point) return;
      const factor = event.deltaY > 0 ? 1 / 1.1 : 1.1;
      const nextScale = clamp(viewScale * factor, VIEW_ZOOM_MIN, VIEW_ZOOM_MAX);
      const next = zoomViewAtPoint(
        viewPanX,
        viewPanY,
        viewScale,
        point.x,
        point.y,
        nextScale,
      );
      const clamped = clampViewPan(next.panX, next.panY, next.scale);
      setViewPanX(clamped.panX);
      setViewPanY(clamped.panY);
      setViewScale(next.scale);
    };

    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [viewPanX, viewPanY, viewScale]);

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      const svg = svgRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (drag.target === 'pan') {
        applyDrag('pan', 0, 0, event.clientX, event.clientY);
        return;
      }
      if (!svg) return;
      const point = pointerToSvg(svg, event.clientX, event.clientY);
      if (!point) return;
      applyDrag(drag.target, point.x, point.y, event.clientX, event.clientY);
    },
    [applyDrag],
  );

  const endDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (viewportRef.current?.hasPointerCapture(event.pointerId)) {
      viewportRef.current.releasePointerCapture(event.pointerId);
    }
  }, []);

  const summary = useMemo(() => {
    const exposure = geometry.sensorExposure;
    if (exposure.transmittingRays === 0) {
      return 'No light clears the iris — the sensor stays dark.';
    }
    if (exposure.raysOnSensor === 0) {
      return 'Rays leave the lens but miss the sensor strip — nothing is recorded.';
    }
    if (focus === 'in-focus' || exposure.blurHalfHeight < 1.2) {
      return 'Rays meet on the sensor — the preview looks sharp.';
    }
    if (focus === 'behind') {
      return 'Focus plane sits behind the sensor — the bundle spreads on the chip.';
    }
    if (focus === 'in-front') {
      return 'Focus plane sits in front of the sensor — the bundle spreads on the chip.';
    }
    return 'The sensor records whatever light actually reaches the strip.';
  }, [focus, geometry.sensorExposure]);

  const dragHandleClass =
    'pointer-events-auto cursor-grab touch-none active:cursor-grabbing focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
  const panSurfaceClass =
    'absolute inset-0 z-0 cursor-grab touch-none active:cursor-grabbing';

  return (
    <div
      className="flex w-full flex-col gap-4"
    >
      <div
        className="flex flex-col gap-3 lg:flex-row lg:items-stretch"
      >
        <div
          ref={viewportRef}
          className="relative h-[min(42vh,440px)] min-h-[220px] w-full min-w-0 flex-1 overflow-hidden rounded-xl border border-border-color bg-background-light lg:h-[min(52vh,520px)]"
          aria-labelledby={summaryId}
          data-prevent-pull-refresh=""
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <div
            className={panSurfaceClass}
            aria-hidden
            onPointerDown={onPointerDown('pan')}
          />
          <svg
            ref={svgRef}
            viewBox={`${viewPanX} ${viewPanY} ${viewBoxW} ${viewBoxH}`}
            className="pointer-events-none relative z-10 block h-full w-full touch-none select-none text-foreground"
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="Side-view camera with light fan from the object and aperture-clipped rays — scroll to zoom, drag empty space to pan, drag the object or camera body"
          >
            <line
              x1={SCENE_BOUNDS.minX}
              y1={geometry.cameraAxisSvgY}
              x2={SCENE_BOUNDS.maxX}
              y2={geometry.cameraAxisSvgY}
              className="pointer-events-none stroke-border-color-strong"
              strokeWidth={1 / viewScale}
            />
            <DraggableCamera
              frontLensX={geometry.frontLensX}
              rearLensX={geometry.rearLensX}
              barrelFrontX={geometry.barrelFrontX}
              sensorX={geometry.sensorX}
              axisSvgY={geometry.cameraAxisSvgY}
              className={dragHandleClass}
              onPointerDown={onPointerDown('camera')}
            />
            <RayLines
              lensRays={geometry.lensRays}
              lensX={geometry.rearLensX}
              sensorX={geometry.sensorX}
              sensorYMin={geometry.sensorYMin}
              sensorYMax={geometry.sensorYMax}
              barrelHalfHeight={BARREL_HALF_HEIGHT}
              drawEndX={geometry.drawEndX}
              worldModelYOffset={cameraWorldY}
            />
            <ApertureBlades
              x={geometry.apertureX}
              axisSvgY={geometry.cameraAxisSvgY}
              apertureHalfHeight={apertureHalfHeight}
            />
            <DraggableObject
              objectX={geometry.objectX}
              tipWorldY={geometry.tipY}
              className={dragHandleClass}
              onPointerDown={onPointerDown('object')}
            />
          </svg>
        </div>

        <SensorPreviewPanel
          className="h-[min(36vh,280px)] w-full shrink-0 lg:h-auto lg:w-[min(38%,360px)]"
          exposure={geometry.sensorExposure}
          objectDistance={objectDistance}
          focalLength={focalLength}
          axisOffsetY={objectCenterHeight}
          fNumber={apertureFNumber}
        />
      </div>

      <div
        className="flex flex-col gap-2"
      >
        <p
          id={summaryId}
          className="text-sm leading-relaxed text-foreground/85"
          aria-live="polite"
        >
          {summary}
        </p>
      </div>

      <div
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <label
          className="flex flex-col gap-1.5"
        >
          <span
            className={sliderLabelClass()}
          >
            Focal length
            {' · '}
            <span
              className="font-normal text-foreground/65"
            >
              {Math.round(focalLength)}
              {' '}
              mm
            </span>
          </span>
          <input
            type="range"
            min={FOCAL_LENGTH_LIMITS.min}
            max={FOCAL_LENGTH_LIMITS.max}
            step={1}
            value={focalLength}
            onChange={(e) => setFocalLength(Number(e.target.value))}
            className={sliderClass()}
          />
        </label>
        <label
          className="flex flex-col gap-1.5"
        >
          <span
            className={sliderLabelClass()}
          >
            Aperture
            {' · '}
            <span
              className="font-normal text-foreground/65"
            >
              f/
              {apertureFNumber}
            </span>
          </span>
          <input
            type="range"
            min={0}
            max={APERTURE_F_STOPS.length - 1}
            step={1}
            value={apertureIndex}
            onChange={(e) => setApertureIndex(Number(e.target.value))}
            className={sliderClass()}
          />
        </label>
        <label
          className="flex flex-col gap-1.5"
        >
          <span
            className={sliderLabelClass()}
          >
            Focus
            {' · '}
            <span
              className="font-normal text-foreground/65"
            >
              {Math.round(focusTravel)}
            </span>
          </span>
          <input
            type="range"
            min={0}
            max={FOCUS_TRAVEL_MAX}
            step={1}
            value={focusTravel}
            onChange={(e) => setFocusTravel(Number(e.target.value))}
            className={sliderClass()}
          />
        </label>
      </div>
    </div>
  );
}

function toPolylinePoints(points: LensPoint[], worldModelYOffset = 0) {
  return points
    .map((p) => `${p.x},${toSvgY(p.y + worldModelYOffset)}`)
    .join(' ');
}

const CAMERA_BODY_BACK_OVERHANG = 22;
const CAMERA_BODY_MOUNT_DEPTH = 4;

function DraggableCamera({
  frontLensX,
  rearLensX,
  barrelFrontX,
  sensorX,
  axisSvgY,
  className,
  onPointerDown,
}: {
  frontLensX: number;
  rearLensX: number;
  barrelFrontX: number;
  sensorX: number;
  axisSvgY: number;
  className: string;
  onPointerDown: (event: ReactPointerEvent<SVGElement>) => void;
}) {
  const backX = sensorX + CAMERA_BODY_BACK_OVERHANG;
  const top = axisSvgY - CAMERA_BODY_HALF_HEIGHT;
  const bodyH = CAMERA_BODY_HALF_HEIGHT * 2;

  return (
    <g
      className={className}
      role="button"
      tabIndex={0}
      aria-label="Camera body — drag freely"
      onPointerDown={onPointerDown}
    >
      <ThinLensCameraBody
        frontLensX={frontLensX}
        rearLensX={rearLensX}
        barrelFrontX={barrelFrontX}
        sensorX={sensorX}
        axisSvgY={axisSvgY}
      />
      <rect
        x={sensorX - CAMERA_BODY_MOUNT_DEPTH}
        y={top - 4}
        width={backX - sensorX + CAMERA_BODY_BACK_OVERHANG + 12}
        height={bodyH + 12}
        className="fill-transparent"
      />
    </g>
  );
}

function ThinLensCameraBody({
  frontLensX,
  rearLensX,
  barrelFrontX,
  sensorX,
  axisSvgY,
}: {
  frontLensX: number;
  rearLensX: number;
  barrelFrontX: number;
  sensorX: number;
  axisSvgY: number;
}) {
  const backX = sensorX + CAMERA_BODY_BACK_OVERHANG;
  const top = axisSvgY - CAMERA_BODY_HALF_HEIGHT;
  const bodyH = CAMERA_BODY_HALF_HEIGHT * 2;
  const bottom = top + bodyH;
  const barrelEndX = sensorX;
  const barrelTop = axisSvgY - BARREL_HALF_HEIGHT;
  const barrelBottom = axisSvgY + BARREL_HALF_HEIGHT;
  const hoodLipH = BARREL_HALF_HEIGHT * 2;

  return (
    <g
      className="pointer-events-none"
      aria-hidden
    >
      <rect
        x={barrelFrontX}
        y={barrelTop}
        width={Math.max(barrelEndX - barrelFrontX, 8)}
        height={barrelBottom - barrelTop}
        className="fill-background-medium stroke-border-color-strong"
        strokeWidth="2"
      />
      <rect
        x={barrelFrontX - 5}
        y={barrelTop + (BARREL_HALF_HEIGHT * 2 - hoodLipH) / 2}
        width="5"
        height={hoodLipH}
        rx="1"
        className="fill-background-medium stroke-border-color-strong"
        strokeWidth="1.5"
      />
      <ellipse
        cx={frontLensX}
        cy={axisSvgY}
        rx={LENS_ELEMENT_RX}
        ry={LENS_ELEMENT_RY}
        className="fill-blue-500/30 stroke-blue-500/45 dark:fill-sky-400/30 dark:stroke-sky-400/45"
        strokeWidth="2.5"
      />
      <ellipse
        cx={rearLensX}
        cy={axisSvgY}
        rx={LENS_ELEMENT_RX}
        ry={LENS_ELEMENT_RY}
        className="fill-blue-500/20 stroke-blue-500/55 dark:fill-sky-400/20 dark:stroke-sky-400/55"
        strokeWidth="2.5"
      />
      <rect
        x={sensorX - CAMERA_BODY_MOUNT_DEPTH}
        y={top}
        width={Math.max(backX - sensorX + CAMERA_BODY_MOUNT_DEPTH + 24, 40)}
        height={bodyH}
        rx="8"
        className="fill-background-medium stroke-border-color-strong"
        strokeWidth="2"
      />
      <rect
        x={backX - 14}
        y={top + 4}
        width="12"
        height={bodyH - 8}
        rx="3"
        className="fill-background-medium stroke-border-color-strong"
        strokeWidth="1.75"
      />
      <rect
        x={sensorX - 2.5}
        y={top + 12}
        width="5"
        height={bodyH - 24}
        className="fill-primary/40"
      />
    </g>
  );
}

function ApertureBlades({
  x,
  axisSvgY,
  apertureHalfHeight,
}: {
  x: number;
  axisSvgY: number;
  apertureHalfHeight: number;
}) {
  const barrelTop = axisSvgY - BARREL_HALF_HEIGHT;
  const barrelBottom = axisSvgY + BARREL_HALF_HEIGHT;
  const openTop = axisSvgY - Math.min(apertureHalfHeight, BARREL_HALF_HEIGHT);
  const openBottom = axisSvgY + Math.min(apertureHalfHeight, BARREL_HALF_HEIGHT);

  return (
    <g
      className="pointer-events-none"
      aria-hidden
    >
      <line
        x1={x}
        y1={barrelTop}
        x2={x}
        y2={openTop}
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="butt"
        className="text-foreground/85"
      />
      <line
        x1={x}
        y1={openBottom}
        x2={x}
        y2={barrelBottom}
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="butt"
        className="text-foreground/85"
      />
    </g>
  );
}

function RayLines({
  lensRays,
  lensX,
  sensorX,
  sensorYMin,
  sensorYMax,
  barrelHalfHeight,
  drawEndX,
  worldModelYOffset,
}: {
  lensRays: ConvexLensRays | null;
  lensX: number;
  sensorX: number;
  sensorYMin: number;
  sensorYMax: number;
  barrelHalfHeight: number;
  drawEndX: number;
  worldModelYOffset: number;
}) {
  if (!lensRays) return null;

  return (
    <g
      aria-hidden
    >
      {lensRays.fanRays
        .filter((fan) => fan.hitsLens)
        .map((fan, index) => {
          const solid =
            fan.transmits && fan.solid.length >= 2
              ? rayDisplayPath(
                fan.solid,
                lensX,
                sensorX,
                sensorYMin,
                sensorYMax,
                drawEndX,
                true,
                barrelHalfHeight,
              )
              : fan.solid;

          return (
            <g
              key={`fan-${index}`}
            >
              {solid.length >= 2 ? (
                <polyline
                  fill="none"
                  points={toPolylinePoints(solid, worldModelYOffset)}
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className="pointer-events-none text-foreground/30"
                />
              ) : null}
              {fan.dashed.length >= 2 ? (
                <polyline
                  fill="none"
                  points={toPolylinePoints(fan.dashed, worldModelYOffset)}
                  stroke="currentColor"
                  strokeWidth="1"
                  strokeDasharray="5 4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className="pointer-events-none text-foreground/22"
                />
              ) : null}
            </g>
          );
        })}
    </g>
  );
}

function DraggableObject({
  objectX,
  tipWorldY,
  className,
  onPointerDown,
}: {
  objectX: number;
  /** Rays emit from this height; tree canopy top sits here. */
  tipWorldY: number;
  className: string;
  onPointerDown: (event: ReactPointerEvent<SVGElement>) => void;
}) {
  const treeHeight = TREE_DISPLAY_HEIGHT;
  const treeWidth = treeHeight * TREE_OBJECT_ASPECT;
  const treeTopSvgY = toSvgY(tipWorldY);
  const treeX = objectX - treeWidth / 2;
  const treeY = treeTopSvgY;
  const pad = 8;
  return (
    <g
      className={className}
      role="button"
      tabIndex={0}
      aria-label="Tree — drag freely"
      onPointerDown={onPointerDown}
    >
      <image
        href={TREE_OBJECT_SRC}
        x={treeX}
        y={treeY}
        width={treeWidth}
        height={treeHeight}
        preserveAspectRatio="xMidYMax meet"
        className="pointer-events-none"
      />
      <rect
        x={treeX - pad}
        y={treeY - pad}
        width={treeWidth + pad * 2}
        height={treeHeight + pad * 2}
        className="fill-transparent"
      />
    </g>
  );
}

