'use client';

type ExposureTriangleSettingsLetterboxProps = {
  f: number;
  shutterLabel: string;
  iso: number;
  ndLabel?: string;
};

const readoutClass =
  'font-mono text-[11px] tabular-nums tracking-wide text-white/90 sm:text-xs';

export default function ExposureTriangleSettingsLetterbox({
  f,
  shutterLabel,
  iso,
  ndLabel,
}: ExposureTriangleSettingsLetterboxProps) {
  return (
    <div
      className="flex w-full shrink-0 items-center justify-center gap-x-4 bg-black px-2 py-1 leading-none"
      aria-live="polite"
      aria-label="Exposure settings"
    >
      <span
        className={readoutClass}
      >
        f/
        {f}
      </span>
      <span
        className={readoutClass}
      >
        {shutterLabel}
      </span>
      <span
        className={readoutClass}
      >
        ISO
        {iso}
      </span>
      {ndLabel ? (
        <span
          className={readoutClass}
        >
          {ndLabel}
        </span>
      ) : null}
    </div>
  );
}
