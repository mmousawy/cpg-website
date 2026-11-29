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
