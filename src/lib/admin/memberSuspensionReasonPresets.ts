/**
 * Standard admin member suspension reasons. Stored verbatim on `profiles.suspended_reason`.
 * Matches automated moderation labels where possible so unsuspension email guidance applies.
 */
export const MEMBER_SUSPENSION_REASON_PRESETS = [
  'Advertising a website',
  'Unverified website',
  'Spam or promotional content',
  'Violates community guidelines',
  'Harassment or bullying',
  'Inappropriate or explicit content',
  'Repeat of a suspended account',
  'Unsafe website',
  'Impersonation or misleading identity',
  'Commercial profile not suited to a photography community',
] as const;

export type MemberSuspensionReasonPreset = (typeof MEMBER_SUSPENSION_REASON_PRESETS)[number];

const PRESET_SET = new Set<string>(MEMBER_SUSPENSION_REASON_PRESETS);

export function isMemberSuspensionReasonPreset(
  reason: string,
): reason is MemberSuspensionReasonPreset {
  return PRESET_SET.has(reason.trim());
}

export const MEMBER_SUSPENSION_REASON_SELECT_OPTIONS = [
  { value: '', label: 'Choose a common reason…' },
  ...MEMBER_SUSPENSION_REASON_PRESETS.map((text) => ({ value: text, label: text })),
];
