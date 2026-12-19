import clsx from 'clsx';

/** Toggle column; vertical spine is centered in this width. */
export const outlineRailClass = 'w-7 shrink-0';

export const outlineToggleButtonClass = clsx(
  'relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-[1px] border-solid border-border-color-strong',
  'bg-background-light text-foreground/60 transition-colors',
  'hover:bg-background-medium hover:text-foreground',
);

/** First row of every tree item — matches the 1.75rem chevron rail. */
export const outlineFirstRowClass = 'min-h-7';

/** Chevron rail cell — matches 1.75rem column; branch targets vertical center. */
export const outlineToggleRailClass =
  'relative flex h-7 w-full shrink-0 items-center justify-center';

export const outlineSoonBadgeClass = clsx(
  'shrink-0 translate-y-px rounded border border-border-color/70 bg-background-medium/60',
  'px-1 py-0.5 text-[9px] font-medium uppercase leading-none tracking-wide text-foreground/45',
);

/** 1px tree chrome — shared width, height, and color for spine segments. */
export const outlineHairlineV = 'w-px bg-border-color-strong';
export const outlineHairlineH = 'h-px bg-border-color-strong';
export const outlineHairlineRailX = 'left-[calc(50%-0.5px)]';
/** Center of the first row (1.75rem / 2), shifted by half a hairline. */
export const outlineHairlineFirstRowY = 'top-[calc(0.875rem-0.5px)]';
/** Last sibling spine ends at the first-row center. */
export const outlineHairlineLastSpineH = 'h-[0.875rem]';
/** Continue vertical spine from the center of the toggle circle (h-7 rail). */
export const outlineHairlineBelowToggleY = 'top-[0.875rem]';

export const outlineTreeOverlayClass =
  'pointer-events-none absolute -left-7 top-0 bottom-0 w-7';

export const outlineCollapsePanelClass = clsx(
  'grid min-h-0 motion-reduce:transition-none',
  'transition-[grid-template-rows,opacity] duration-200 ease-in-out',
);

/** Label wrapper so the first line centers on the 1.75rem first row. */
export const outlineFirstRowLabelClass =
  'flex min-h-7 min-w-0 items-start py-1 text-sm leading-5';
