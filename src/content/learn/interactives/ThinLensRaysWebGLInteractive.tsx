'use client';

import dynamic from 'next/dynamic';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';

import {
  APERTURE_PLANE_OFFSET,
  rearFocalDistance,
  zoomBarrelLength,
  zoomGroupSeparation,
} from './thinLensMath';
import {
  APERTURE_F_STOPS,
  CAMERA_DEFAULT_LATERAL_Z,
  CAMERA_HOVER_DEFAULT,
  CAMERA_HOVER_MAX,
  CAMERA_HOVER_MIN,
  CAMERA_PITCH_MAX,
  CAMERA_PITCH_MIN,
  FOCAL_LENGTH_LIMITS,
  FOCUS_METERS_DEFAULT,
  GROUND_Y,
  MIN_FOCUS_METERS,
  LENS_ELEMENT_RX,
  NEAR_TREE_GAP,
  TREE_DISPLAY_HEIGHT,
  TREE_IDS,
  TREE_INITIAL_GAP,
  TREE_LATERAL_Z,
  TREE_TIP_Y,
  clamp,
  clampCameraToGroundGrid,
  focusSliderTFromMeters,
  focusTravelForMeters,
  formatFocusMeters,
  metersToScene,
  lensApertureHalfHeightForIndex,
  metersFromFocusSliderT,
  minFocusMeters,
  type ThinLensCameraView,
  type ThinLensTreeView,
  type TreeId,
  type TreePose,
} from './thinLensSceneShared';
import { terrainOffsetY } from './thinLensTerrain';

const ThinLensDualCanvas = dynamic(
  () => import('./ThinLensDualCanvas'),
  { ssr: false },
);

function sliderClass() {
  return 'w-full accent-primary';
}

function sliderLabelClass() {
  return 'text-sm font-medium text-foreground/80';
}

export default function ThinLensRaysWebGLInteractive() {
  const summaryId = useId();

  const [apertureIndex, setApertureIndex] = useState(4);
  const apertureHalfHeight = lensApertureHalfHeightForIndex(apertureIndex);
  const apertureFNumber = APERTURE_F_STOPS[apertureIndex] ?? APERTURE_F_STOPS[0];
  const [focalLength, setFocalLength] = useState(FOCAL_LENGTH_LIMITS.min);
  /** Subject focus distance in metres; `null` = infinity. */
  const [focusMeters, setFocusMeters] = useState<number | null>(FOCUS_METERS_DEFAULT);
  /** Height of the optical axis above local terrain under the body. */
  const [cameraHoverY, setCameraHoverY] = useState(CAMERA_HOVER_DEFAULT);
  const [cameraYaw, setCameraYaw] = useState(0);
  const [cameraPitch, setCameraPitch] = useState(0);
  const [sensorWorldX, setSensorWorldX] = useState(380);
  const [cameraLateralZ, setCameraLateralZ] = useState(CAMERA_DEFAULT_LATERAL_Z);
  const [treePoses, setTreePoses] = useState<Record<TreeId, TreePose>>(() => {
    const barrelLen = zoomBarrelLength(FOCAL_LENGTH_LIMITS.min);
    const nearX = 380 - barrelLen - NEAR_TREE_GAP;
    return {
      far: {
        worldX: nearX - TREE_INITIAL_GAP.far,
        lateralZ: TREE_LATERAL_Z.far,
      },
      mid: {
        worldX: nearX - TREE_INITIAL_GAP.mid,
        lateralZ: TREE_LATERAL_Z.mid,
      },
      near: {
        worldX: nearX,
        lateralZ: TREE_LATERAL_Z.near,
      },
    };
  });

  useEffect(() => {
    setFocalLength((current) => clamp(
      current,
      FOCAL_LENGTH_LIMITS.min,
      FOCAL_LENGTH_LIMITS.max,
    ));
  }, []);

  const zoomSeparation = zoomGroupSeparation(focalLength);
  const infinityBackFocus = rearFocalDistance(zoomSeparation);
  const barrelLength = zoomBarrelLength(focalLength);
  const closestFocusM = minFocusMeters(focalLength);
  const focusTravel = focusTravelForMeters(focalLength, focusMeters);
  const rearToSensor = infinityBackFocus + focusTravel;
  const separation = barrelLength - rearToSensor;
  const frontLensX = sensorWorldX - barrelLength;
  const rearLensX = frontLensX + separation;
  const barrelFrontX = frontLensX - LENS_ELEMENT_RX;
  const apertureX = frontLensX + APERTURE_PLANE_OFFSET;

  useEffect(() => {
    setFocusMeters((current) => {
      if (current === null) return null;
      return Math.max(current, MIN_FOCUS_METERS);
    });
  }, [focalLength]);

  /** Tele barrel grows toward −X — pull the body back onto the grid if needed. */
  useEffect(() => {
    const next = clampCameraToGroundGrid(sensorWorldX, cameraLateralZ, focalLength);
    if (next.sensorX !== sensorWorldX) setSensorWorldX(next.sensorX);
    if (next.lateralZ !== cameraLateralZ) setCameraLateralZ(next.lateralZ);
    // Drag already clamps; only re-run when zoom barrel length changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [focalLength]);

  const treeViews = useMemo((): ThinLensTreeView[] => (
    TREE_IDS.map((id) => {
      const pose = treePoses[id];
      return {
        id,
        worldX: pose.worldX,
        tipY: TREE_TIP_Y,
        lateralZ: pose.lateralZ,
        height: TREE_DISPLAY_HEIGHT,
      };
    })
  ), [treePoses]);

  const cameraWorldY = (
    GROUND_Y
    + terrainOffsetY(sensorWorldX, cameraLateralZ)
    + cameraHoverY
  );

  const cameraView = useMemo((): ThinLensCameraView => ({
    sensorX: sensorWorldX,
    frontLensX,
    rearLensX,
    barrelFrontX,
    apertureX,
    apertureHalfHeight,
    worldY: cameraWorldY,
    lateralZ: cameraLateralZ,
    yaw: cameraYaw,
    pitch: cameraPitch,
  }), [
    apertureHalfHeight,
    apertureX,
    barrelFrontX,
    cameraLateralZ,
    cameraPitch,
    cameraWorldY,
    cameraYaw,
    frontLensX,
    rearLensX,
    sensorWorldX,
  ]);

  /** Amber plane / sensor focus follow the metre slider, not the DOF search. */
  const worldFocusDistance = useMemo(() => {
    if (focusMeters === null || !Number.isFinite(focusMeters)) {
      return Number.POSITIVE_INFINITY;
    }
    return metersToScene(Math.max(focusMeters, MIN_FOCUS_METERS));
  }, [focusMeters]);

  const onTreeMove = useCallback((id: TreeId, worldX: number, lateralZ: number) => {
    setTreePoses((prev) => ({
      ...prev,
      [id]: { worldX, lateralZ },
    }));
  }, []);

  const onCameraMove = useCallback((sensorX: number, lateralZ: number) => {
    const clamped = clampCameraToGroundGrid(sensorX, lateralZ, focalLength);
    setSensorWorldX(clamped.sensorX);
    setCameraLateralZ(clamped.lateralZ);
  }, [focalLength]);

  const onCameraHoverChange = useCallback((hoverY: number) => {
    setCameraHoverY(clamp(hoverY, CAMERA_HOVER_MIN, CAMERA_HOVER_MAX));
  }, []);

  const onCameraAimChange = useCallback((yaw: number, pitch: number) => {
    setCameraYaw(yaw);
    setCameraPitch(clamp(pitch, CAMERA_PITCH_MIN, CAMERA_PITCH_MAX));
  }, []);

  const summary = useMemo(() => {
    const focusLabel = formatFocusMeters(focusMeters);
    if (apertureFNumber <= 2.8) {
      return `Amber marks focus at ${focusLabel}. Wide open (f/${apertureFNumber}), only trees near that plane stay sharp — the rest fall off into blur.`;
    }
    if (apertureFNumber >= 8) {
      return `Amber marks focus at ${focusLabel}. Stopped down to f/${apertureFNumber}, more of the scene stays acceptably sharp.`;
    }
    return `Amber marks focus at ${focusLabel}. Slide Focus to move that plane; aperture and focal length set how quickly blur grows away from it.`;
  }, [apertureFNumber, focusMeters]);

  return (
    <div
      className="flex w-full flex-col gap-4"
    >
      <ThinLensDualCanvas
        summaryId={summaryId}
        trees={treeViews}
        camera={cameraView}
        focalLength={focalLength}
        fNumber={apertureFNumber}
        focusDistance={worldFocusDistance}
        onTreeMove={onTreeMove}
        onCameraMove={onCameraMove}
        cameraHoverY={cameraHoverY}
        onCameraHoverChange={onCameraHoverChange}
        onCameraAimChange={onCameraAimChange}
      />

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
              {formatFocusMeters(focusMeters)}
            </span>
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.001}
            /** Left = 30 cm; exponential to far mark; right stop = ∞. */
            value={focusSliderTFromMeters(focusMeters, closestFocusM)}
            onChange={(e) => {
              setFocusMeters(
                metersFromFocusSliderT(Number(e.target.value), closestFocusM),
              );
            }}
            className={sliderClass()}
            aria-valuetext={formatFocusMeters(focusMeters)}
          />
        </label>
      </div>
    </div>
  );
}
