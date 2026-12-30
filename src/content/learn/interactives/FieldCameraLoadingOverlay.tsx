'use client';

export const FIELD_CAMERA_STAGE_CLASS =
  'relative h-[min(78vh,720px)] min-h-[320px] w-full overflow-hidden rounded-xl border border-border-color bg-[#14181f]';

type FieldCameraLoadingOverlayProps = {
  progress: number;
  label: string;
  error?: string | null;
  fading?: boolean;
  onFaded?: () => void;
};

export default function FieldCameraLoadingOverlay({
  progress,
  label,
  error = null,
  fading = false,
  onFaded,
}: FieldCameraLoadingOverlayProps) {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);

  return (
    <div
      className={`absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#14181f] px-6 transition-opacity duration-[400ms] ${fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      aria-busy={!fading && !error}
      aria-live="polite"
      onTransitionEnd={(event) => {
        if (event.propertyName !== 'opacity' || !fading) return;
        onFaded?.();
      }}
    >
      <p
        className="font-heading text-lg font-semibold tracking-wide text-white"
      >
        Field camera
      </p>
      <p
        className="mt-2 max-w-sm text-center text-sm text-white/70"
      >
        {error ?? label}
      </p>
      {error ? null : (
        <div
          className="mt-5 h-1.5 w-[min(18rem,70vw)] overflow-hidden rounded-full bg-white/15"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label="Loading field camera"
        >
          <div
            className="h-full rounded-full bg-white/85 transition-[width] duration-200 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  );
}
