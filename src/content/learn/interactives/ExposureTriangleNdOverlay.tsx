'use client';

import NdFilterSVG from 'public/icons/nd-filter.svg';

type ExposureTriangleNdOverlayProps = {
  ndOn: boolean;
  onToggle: () => void;
};

function NdFilterIcon() {
  return (
    <NdFilterSVG
      className="h-8 w-14 shrink-0"
      aria-hidden
    />
  );
}

export default function ExposureTriangleNdOverlay({
  ndOn,
  onToggle,
}: ExposureTriangleNdOverlayProps) {
  return (
    <div
      className="absolute bottom-2 left-5 z-30 max-w-[16.5rem] rounded-md border border-white/25 bg-black/70 p-2.5 shadow-sm backdrop-blur-sm"
      role="status"
    >
      {ndOn ? (
        <div
          className="flex items-center gap-2"
        >
          <NdFilterIcon />
          <p
            className="font-mono text-[11px] tabular-nums tracking-wide text-white/90"
          >
            ND32 on
          </p>
          <button
            type="button"
            className="rounded border border-white/30 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white/90 transition-colors hover:bg-white/20"
            aria-pressed
            onClick={onToggle}
          >
            Take off
          </button>
        </div>
      ) : (
        <div
          className="flex flex-col gap-2"
        >
          <div
            className="flex items-start gap-2"
          >
            <NdFilterIcon />
            <p
              className="text-xs leading-snug text-white/90"
            >
              Hey, there&apos;s an ND32 filter in your bag!
            </p>
          </div>
          <button
            type="button"
            className="self-start rounded border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-white/20"
            aria-pressed={false}
            onClick={onToggle}
          >
            Put the ND filter on
          </button>
        </div>
      )}
    </div>
  );
}
