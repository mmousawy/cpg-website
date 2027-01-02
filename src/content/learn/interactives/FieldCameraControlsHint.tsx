'use client';

type HintRow = {
  action: string;
  detail: string;
};

const DESKTOP_HINTS: readonly HintRow[] = [
  { action: 'Click', detail: 'Look around (locks the cursor)' },
  { action: 'WASD', detail: 'Walk the meadow' },
  { action: 'Left-drag', detail: 'Pull focus' },
  { action: 'Right-click', detail: 'Shutter (take photo)' },
  { action: 'Scroll', detail: 'Zoom / adjust value' },
  { action: '1', detail: 'Shutter (hold + scroll wheel)' },
  { action: '2', detail: 'Aperture (hold + scroll wheel)' },
  { action: '3', detail: 'ISO (hold + scroll wheel)' },
  { action: 'Esc', detail: 'Release look' },
];

const TOUCH_HINTS: readonly HintRow[] = [
  { action: 'Left side', detail: 'Drag to walk' },
  { action: 'Right side', detail: 'Drag to look, tap to focus' },
  { action: 'Shutter', detail: 'Tap the button to take a photo' },
];

export default function FieldCameraControlsHint({
  coarsePointer,
}: {
  coarsePointer: boolean;
}) {
  const rows = coarsePointer ? TOUCH_HINTS : DESKTOP_HINTS;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4"
    >
      <div
        className="w-[min(22rem,calc(100%-1.5rem))] rounded-xl border border-white/20 bg-black/70 px-4 py-3.5 shadow-lg backdrop-blur-md"
      >
        <p
          className="text-center text-sm font-semibold tracking-wide text-white sm:text-base"
        >
          {coarsePointer ? 'Touch controls' : 'Controls'}
        </p>
        <ul
          className="mt-3 flex flex-col gap-2"
        >
          {rows.map((row) => (
            <li
              key={row.action}
              className="flex items-baseline justify-between gap-3 text-sm text-white/90"
            >
              <span
                className="shrink-0 rounded-md bg-white/12 px-2 py-0.5 font-mono text-[12px] font-semibold tracking-wide text-white"
              >
                {row.action}
              </span>
              <span
                className="text-right text-white/80"
              >
                {row.detail}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
