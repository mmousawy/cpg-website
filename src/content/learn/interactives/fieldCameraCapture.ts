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

export function fieldCameraPhotoFilename(captureIndex: number): string {
  return `field-camera-${String(captureIndex).padStart(2, '0')}.jpg`;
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
  const link = document.createElement('a');
  link.href = photo.url;
  link.download = fieldCameraPhotoFilename(photo.captureIndex);
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
}

export async function downloadAllFieldCameraPhotos(
  photos: readonly FieldCameraPhoto[],
): Promise<void> {
  const ordered = [...photos].sort((a, b) => a.captureIndex - b.captureIndex);
  for (const photo of ordered) {
    downloadFieldCameraPhoto(photo);
    await new Promise((resolve) => {
      window.setTimeout(resolve, 280);
    });
  }
}
