import clsx from 'clsx';

/** Toggle / nest column width (keep rail + grid + slide indent in sync). */
export const outlineNestColumnClass = 'w-6 shrink-0';

export const outlineTreeGridClass =
  'grid grid-cols-[1.5rem_minmax(0,1fr)] items-start gap-y-0';

export const outlineRailClass = outlineNestColumnClass;

export const outlineFirstRowLabelClass =
  'flex min-h-7 min-w-0 items-start py-1.5 text-sm leading-5';

export const outlineRowRadiusClass = 'rounded-md';

/** Current row — default text, tint fill, subtle inset foreground ring. */
export const outlineActiveRowClass = clsx(
  'bg-primary/15 text-foreground',
  'ring-1 ring-inset ring-foreground/25',
);

export const outlineToggleButtonClass = clsx(
  'relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-0',
  'bg-transparent text-foreground/60 transition-colors',
  'hover:bg-background-medium hover:text-foreground',
);

/**
 * Align toggle center with folder / first text line center:
 * label `py-1.5` + leading `mt-0.5` + half `size-4` icon − half `size-6` button = `pt-1`.
 */
export const outlineToggleColumnClass =
  'flex w-full shrink-0 justify-center self-start pt-1';

/** Leading glyph (folder, lab) — pairs with `outlineFirstRowLabelClass` py-1.5. */
export const outlineLeadingIconWrapClass = 'mt-0.5 shrink-0 leading-none';

/** Label padding for nested rows (topics, slides under a section). */
export const outlineNestedItemPadClass = 'pl-2 pr-1.5';

/** Section hub title padding (top-level expandable; grid column handles nest indent). */
export const outlineSectionLabelPadClass = 'pl-2 pr-1.5';

export const outlineFirstRowClass = 'min-h-7';

export const outlineSoonBadgeClass = clsx(
  'shrink-0 translate-y-px rounded border border-border-color/70 bg-background-medium/60',
  'px-1 py-0.5 text-[9px] font-medium uppercase leading-none tracking-wide text-foreground/45',
);

export const outlineCollapsePanelClass = clsx(
  'grid min-h-0 motion-reduce:transition-none',
  'transition-[grid-template-rows,opacity] duration-200 ease-in-out',
);

/** Vertical rhythm between sibling rows in a list. */
export const outlineTreeListGapClass = 'gap-1';

/** Spacing between top-level outline sections. */
export const outlineSectionStackGapClass = 'gap-2';

/** Extra space below an open folder’s children. */
export const outlineOpenFolderBottomClass = 'mb-2';

/** Leaf slide list — half of the old double-rail nest (one chevron column). */
export const outlineSlideListIndentClass = 'pl-6';

/** Slide index — same 16px slot as `OutlineFolderIcon` for title alignment. */
export const outlineSlideIndexClass = clsx(
  'size-4 shrink-0 text-right font-(family-name:--font-geist-mono) text-xs leading-5',
  'tabular-nums text-foreground/55',
);

/** Hub section + nested item summaries — readable measure beside thumbnails. */
export const learnOutlineHubSummaryClass = 'max-w-[50ch] leading-relaxed';

/** Link rows with a trailing arrow — summary stays in the title column. */
export const learnOutlineLinkCardTextGridClass =
  'grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-0.5 sm:gap-x-2.5';

export const learnOutlineLinkCardSummaryClass =
  'col-start-1 min-w-0 max-w-full leading-relaxed';

/** Learning hub topic sections — one column by default; two columns from xl (~1080p). */
export const learnOutlineHubSectionGridClass =
  'grid grid-cols-1 gap-10 sm:gap-12 xl:grid-cols-2 xl:items-start xl:gap-x-10';
