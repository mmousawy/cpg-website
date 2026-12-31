'use client';

import dynamic from 'next/dynamic';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { isoNoiseGrainLayer } from '@/lib/learn/isoNoise';

import {
  FIELD_ISO_DEFAULT_INDEX,
  FIELD_ISO_STOPS,
  FIELD_SHUTTER_DEFAULT_INDEX,
  FIELD_SHUTTER_SECONDS,
  fieldCameraExposureBrightness,
} from './fieldCameraExposure';
import type { FieldCameraViewMode } from './ThinLensDualCanvas';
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
  clampCameraPivot,
  clampCameraToGroundGrid,
  focusTravelForMeters,
  pivotFromSensorX,
  sensorXFromPivot,
  formatFocusMeters,
  metersToScene,
  lensApertureHalfHeightForIndex,
  type ThinLensCameraView,
  type ThinLensTreeView,
  type TreeId,
  type TreePose,
} from './thinLensSceneShared';
import { terrainOffsetY } from './thinLensTerrain';
import { buildFieldCameraColliders } from './fieldCameraCollision';
import {
  buildRandomForestPoses,
  type ForestTreePose,
} from './thinLensTreeModels';
import { useAnimatedFocusMeters } from './useAnimatedFocusMeters';
import { useAnimatedFocalLength } from './useAnimatedFocalLength';
import FieldCameraLoadingOverlay, {
  FIELD_CAMERA_STAGE_CLASS,
} from './FieldCameraLoadingOverlay';
import {
  getFieldCameraLoadProgress,
  preloadFieldCameraAssets,
  subscribeFieldCameraLoadProgress,
} from './thinLensFieldCameraAssets';

function FieldCameraBootFallback() {
  const [load, setLoad] = useState(getFieldCameraLoadProgress);

  useEffect(() => subscribeFieldCameraLoadProgress(setLoad), []);

  return (
    <div
      className={FIELD_CAMERA_STAGE_CLASS}
    >
      <FieldCameraLoadingOverlay
        progress={load.progress * 0.62}
        label={load.label}
      />
    </div>
  );
}

const ThinLensDualCanvas = dynamic(
  () => import('./ThinLensDualCanvas'),
  {
    ssr: false,
    loading: FieldCameraBootFallback,
  },
);

export default function ThinLensRaysWebGLInteractive() {
  const summaryId = useId();

  useEffect(() => {
    void preloadFieldCameraAssets();
  }, []);

  const [viewMode, setViewMode] = useState<FieldCameraViewMode>('first');
  const [apertureIndex, setApertureIndex] = useState(4);
  const apertureHalfHeight = lensApertureHalfHeightForIndex(apertureIndex);
  const apertureFNumber = APERTURE_F_STOPS[apertureIndex] ?? APERTURE_F_STOPS[0];
  const [shutterIndex, setShutterIndex] = useState(FIELD_SHUTTER_DEFAULT_INDEX);
  const [isoIndex, setIsoIndex] = useState(FIELD_ISO_DEFAULT_INDEX);
  const shutterSec = FIELD_SHUTTER_SECONDS[shutterIndex] ?? FIELD_SHUTTER_SECONDS[0];
  const iso = FIELD_ISO_STOPS[isoIndex] ?? FIELD_ISO_STOPS[0];
  const {
    focalLength,
    setFocalLength,
    nudgeFocalLength,
  } = useAnimatedFocalLength(FOCAL_LENGTH_LIMITS.min);
  const { focusMeters, focusSettled, setFocusMeters } = useAnimatedFocusMeters(
    FOCUS_METERS_DEFAULT,
    focalLength,
  );
  /** Height of the optical axis above local terrain under the body. */
  const [cameraHoverY, setCameraHoverY] = useState(CAMERA_HOVER_DEFAULT);
  const [cameraYaw, setCameraYaw] = useState(0);
  const [cameraPitch, setCameraPitch] = useState(0);
  const [cameraRoll, setCameraRoll] = useState(0);
  const [cameraLateralZ, setCameraLateralZ] = useState(CAMERA_DEFAULT_LATERAL_Z);
  /** Walk pivot (barrel front) — zoom only slides the sensor along the barrel. */
  const [walkBarrelFrontX, setWalkBarrelFrontX] = useState(
    () => pivotFromSensorX(380, FOCAL_LENGTH_LIMITS.min),
  );
  const focalLengthRef = useRef(focalLength);
  focalLengthRef.current = focalLength;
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

  const [forestPoses, setForestPoses] = useState<ForestTreePose[]>(() => {
    const barrelLen = zoomBarrelLength(FOCAL_LENGTH_LIMITS.min);
    const nearX = 380 - barrelLen - NEAR_TREE_GAP;
    const keepOut = TREE_IDS.map((id) => ({
      worldX: id === 'near' ? nearX : nearX - TREE_INITIAL_GAP[id],
      lateralZ: TREE_LATERAL_Z[id],
    }));
    return buildRandomForestPoses({
      groundY: GROUND_Y,
      keepOut,
    });
  });

  const zoomSeparation = zoomGroupSeparation(focalLength);
  const infinityBackFocus = rearFocalDistance(zoomSeparation);
  const barrelLength = zoomBarrelLength(focalLength);
  const focusTravel = focusTravelForMeters(focalLength, focusMeters);
  const rearToSensor = infinityBackFocus + focusTravel;
  const separation = barrelLength - rearToSensor;
  const barrelFrontX = walkBarrelFrontX;
  const frontLensX = barrelFrontX + LENS_ELEMENT_RX;
  const rearLensX = frontLensX + separation;
  const apertureX = frontLensX + APERTURE_PLANE_OFFSET;
  const sensorWorldX = sensorXFromPivot(walkBarrelFrontX, focalLength);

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

  const walkColliders = useMemo(
    () => buildFieldCameraColliders(treeViews, forestPoses),
    [forestPoses, treeViews],
  );

  const cameraWorldY = (
    GROUND_Y
    + terrainOffsetY(walkBarrelFrontX, cameraLateralZ)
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
    roll: cameraRoll,
  }), [
    apertureHalfHeight,
    apertureX,
    barrelFrontX,
    cameraLateralZ,
    cameraPitch,
    cameraRoll,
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

  const exposureBrightness = useMemo(
    () => fieldCameraExposureBrightness(apertureFNumber, shutterSec, iso),
    [apertureFNumber, iso, shutterSec],
  );

  const isoGrain = useMemo(() => isoNoiseGrainLayer(iso), [iso]);

  const onTreeMove = useCallback((id: TreeId, worldX: number, lateralZ: number) => {
    setTreePoses((prev) => ({
      ...prev,
      [id]: { worldX, lateralZ },
    }));
  }, []);

  const onForestMove = useCallback((key: string, worldX: number, lateralZ: number) => {
    setForestPoses((prev) => prev.map((pose) => {
      if (pose.key !== key) return pose;
      return {
        ...pose,
        worldX,
        lateralZ,
        worldY: GROUND_Y + terrainOffsetY(worldX, lateralZ),
      };
    }));
  }, []);

  const onCameraMove = useCallback((sensorX: number, lateralZ: number) => {
    const fl = focalLengthRef.current;
    const clamped = clampCameraToGroundGrid(sensorX, lateralZ, fl);
    const pivotX = pivotFromSensorX(clamped.sensorX, fl);
    setWalkBarrelFrontX(pivotX);
    setCameraLateralZ(clamped.lateralZ);
  }, []);

  const onCameraPivotMove = useCallback((pivotX: number, lateralZ: number) => {
    const clamped = clampCameraPivot(pivotX, lateralZ, focalLengthRef.current);
    setWalkBarrelFrontX(clamped.barrelFrontX);
    setCameraLateralZ(clamped.lateralZ);
  }, []);

  const onCameraHoverChange = useCallback((hoverY: number) => {
    setCameraHoverY(clamp(hoverY, CAMERA_HOVER_MIN, CAMERA_HOVER_MAX));
  }, []);

  const onCameraAimChange = useCallback((yaw: number, pitch: number, roll?: number) => {
    setCameraYaw(yaw);
    setCameraPitch(clamp(pitch, CAMERA_PITCH_MIN, CAMERA_PITCH_MAX));
    if (roll !== undefined) {
      setCameraRoll(roll);
    }
  }, []);


  return (
    <div
      className="flex w-full flex-col gap-3"
    >
      <ThinLensDualCanvas
        summaryId={summaryId}
        trees={treeViews}
        camera={cameraView}
        focalLength={focalLength}
        fNumber={apertureFNumber}
        focusDistance={worldFocusDistance}
        exposureBrightness={exposureBrightness}
        isoGrain={isoGrain}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        onTreeMove={onTreeMove}
        forestPoses={forestPoses}
        onForestMove={onForestMove}
        onCameraMove={onCameraMove}
        onCameraPivotMove={onCameraPivotMove}
        cameraHoverY={cameraHoverY}
        onCameraHoverChange={onCameraHoverChange}
        onCameraAimChange={onCameraAimChange}
        apertureIndex={apertureIndex}
        onApertureIndexChange={setApertureIndex}
        shutterIndex={shutterIndex}
        onShutterIndexChange={setShutterIndex}
        isoIndex={isoIndex}
        onIsoIndexChange={setIsoIndex}
        onFocalLengthChange={setFocalLength}
        onFocalLengthNudge={nudgeFocalLength}
        focusMeters={focusMeters}
        focusSettled={focusSettled}
        onFocusMetersChange={setFocusMeters}
        walkColliders={walkColliders}
      />
    </div>
  );
}
