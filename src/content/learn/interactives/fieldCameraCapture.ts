export type FieldCameraCapture = {
  blob: Blob;
  url: string;
  width: number;
  height: number;
};

export type FieldCameraPhoto = FieldCameraCapture & {
  id: string;
  /** 1-based order in which the shot was taken. */
  captureIndex: number;
};

const JPEG_QUALITY = 0.92;

/** 2× per axis → 4× pixel count for still capture. */
export const FIELD_CAMERA_CAPTURE_SUPERSAMPLE = 2;

type FieldCameraCaptureRequest = {
  supersample: number;
  phase: 'pending' | 'awaitingDpr' | 'settle';
  framesLeft: number;
  baseDpr: number;
  expectedDpr: number;
  logicalWidth: number;
  logicalHeight: number;
  targetWidth: number;
  targetHeight: number;
  resolve: (canvas: HTMLCanvasElement | null) => void;
};

let activeCaptureRequest: FieldCameraCaptureRequest | null = null;

export function getFieldCameraCaptureRequest(): FieldCameraCaptureRequest | null {
  return activeCaptureRequest;
}

export function completeFieldCameraCaptureRequest(
  canvas: HTMLCanvasElement | null,
): void {
  const request = activeCaptureRequest;
  if (!request) return;
  activeCaptureRequest = null;
  request.resolve(canvas);
}

export function requestSupersampledSensorCapture(
  supersample = FIELD_CAMERA_CAPTURE_SUPERSAMPLE,
): Promise<HTMLCanvasElement | null> {
  if (activeCaptureRequest) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    activeCaptureRequest = {
      supersample,
      phase: 'pending',
      framesLeft: 0,
      baseDpr: 1,
      expectedDpr: 1,
      logicalWidth: 0,
      logicalHeight: 0,
      targetWidth: 0,
      targetHeight: 0,
      resolve,
    };
  });
}

export function fieldCameraPhotoFilename(captureIndex: number): string {
  return `field-camera-${String(captureIndex).padStart(2, '0')}.jpg`;
}

/** Session export archive — local calendar date in the filename. */
export function fieldCameraZipFilename(at: Date = new Date()): string {
  const year = at.getFullYear();
  const month = String(at.getMonth() + 1).padStart(2, '0');
  const day = String(at.getDate()).padStart(2, '0');
  return `field-camera-${year}${month}${day}.zip`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function waitAnimationFrames(count: number): Promise<void> {
  return new Promise((resolve) => {
    const step = (left: number) => {
      if (left <= 0) {
        resolve();
        return;
      }
      requestAnimationFrame(() => step(left - 1));
    };
    step(count);
  });
}

/** Copy now so a later blackout or buffer swap cannot wipe the shot. */
export function copySensorCanvas(
  source: HTMLCanvasElement,
): HTMLCanvasElement | null {
  if (source.width < 1 || source.height < 1) return null;
  const copy = document.createElement('canvas');
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0);
  return copy;
}

export function downscaleSensorCanvas(
  source: HTMLCanvasElement,
  width: number,
  height: number,
): HTMLCanvasElement | null {
  if (width < 1 || height < 1) return null;
  const copy = document.createElement('canvas');
  copy.width = width;
  copy.height = height;
  const ctx = copy.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return copy;
}

export function encodeFieldCameraJpeg(
  canvas: HTMLCanvasElement,
): Promise<FieldCameraCapture | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        resolve({
          blob,
          url: URL.createObjectURL(blob),
          width: canvas.width,
          height: canvas.height,
        });
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}

export function downloadFieldCameraPhoto(photo: FieldCameraPhoto): void {
  downloadBlob(photo.blob, fieldCameraPhotoFilename(photo.captureIndex));
}

export async function downloadAllFieldCameraPhotos(
  photos: readonly FieldCameraPhoto[],
): Promise<void> {
  if (photos.length === 0) return;

  const ordered = [...photos].sort((a, b) => a.captureIndex - b.captureIndex);
  const { zipSync } = await import('fflate');
  const files: Record<string, Uint8Array> = {};
  await Promise.all(ordered.map(async (photo) => {
    files[fieldCameraPhotoFilename(photo.captureIndex)] = new Uint8Array(
      await photo.blob.arrayBuffer(),
    );
  }));

  downloadBlob(
    new Blob([zipSync(files)], { type: 'application/zip' }),
    fieldCameraZipFilename(),
  );
}
