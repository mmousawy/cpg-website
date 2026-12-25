/** Clearance above the mobile tab bar inside learn’s inner scroll regions. */
export const learnMobileScrollBottomPad =
  'max-sm:pb-[calc(var(--mobile-nav-offset,4.5rem)+1.25rem)]';

export const learnMobilePageGutter = 'max-sm:px-3';

/**
 * Mobile body spacing below `LearnMobilePageHeader`. Mirrors `PageContainer` (`pt-0`)
 * and `PageHeading` (`mt-1` when copy follows the sticky title, no extra `py-*` top).
 */
export const learnMobileBodyPad = 'max-sm:pt-0 max-sm:pb-6';

/** Tight gap under the sticky title when intro copy comes next (like PageHeading + description). */
export const learnMobileBelowHeadingIntro = 'max-sm:mt-1';

/** Desktop vertical padding for overview-style learn pages. */
export const learnDesktopOverviewPad = 'sm:py-10';

/** Desktop vertical padding for lesson / interactive panes. */
export const learnDesktopBodyPad = 'sm:py-8';

/** Horizontal padding on learn main scroll panes (desktop). */
export const learnDesktopPageGutter = 'sm:px-8 lg:px-12';

/** Centered column for overview, section landings, and learn home. */
export const learnOverviewColumnClass = 'mx-auto w-full max-w-3xl';

/** Learning hub (`/learn`) — widens from xl (~1080p desktops) for a two-column section grid. */
export const learnHubOverviewColumnClass =
  'mx-auto w-full max-w-3xl xl:max-w-6xl';

/** Centered column for lesson slides and standalone interactives. */
export const learnWideColumnClass = 'mx-auto w-full max-w-6xl';

/** Slide / page list row — index column fits at most two tabular digits. */
export const learnSlideNavRowClass =
  'grid w-full grid-cols-[2ch_minmax(0,1fr)] items-start gap-x-1.5 rounded-md py-1.5 pr-2 pl-0 text-left text-sm transition-colors';

export const learnSlideNavIndexClass =
  'text-right font-(family-name:--font-geist-mono) text-xs leading-5 tabular-nums text-foreground/55';

export const learnSlideNavLabelClass = 'min-w-0 leading-5';
