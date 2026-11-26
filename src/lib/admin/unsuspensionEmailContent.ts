const GUIDANCE_BY_REASON: Record<string, string> = {
  'Advertising a website': 'Keep your profile focused on photography and the community. Do not use it mainly to advertise a shop, brand, or off-site business.',
  'Unverified website': 'Your website or links may need to stay off your profile until they clearly reflect your photography, not only a shop or unrelated business.',
  'Spam or promotional content': 'Do not use the site for bulk promotion, unrelated ads, or repetitive outreach.',
  'Violates community guidelines': 'Review our Terms of Service and keep your profile, comments, and uploads appropriate for a photography community.',
  'Harassment or bullying': 'Treat other members respectfully. Harassment, threats, or targeted abuse are not allowed.',
  'Inappropriate or explicit content': 'Do not upload or link to content that is explicit, illegal, or clearly inappropriate for this community.',
  'Unsafe website': 'Only add website and social links that are safe and relevant to your photography. Suspicious or misleading links can lead to another suspension.',
  'Repeat of a suspended account': 'Use one account per person. Creating a new account to get around a suspension is not allowed.',
  'Impersonation or misleading identity': 'Use your real identity and do not misrepresent who you are or which work is yours.',
  'Commercial profile not suited to a photography community': 'Profiles should read as photographers sharing work, not as storefronts or unrelated businesses.',
};

const DEFAULT_GUIDANCE = [
  'Follow our Terms of Service and keep your profile appropriate for a photography community.',
  'Spam, impersonation, harassment, or using the site mainly to advertise unrelated businesses can lead to another suspension.',
];

/**
 * Copy for the unsuspension email: context for the prior suspension and what to do next.
 */
export function getUnsuspensionEmailGuidance(suspendedReason: string | null | undefined): {
  reasonLabel: string | null;
  guidanceLines: string[];
} {
  const trimmed = suspendedReason?.trim() || null;
  const specific = trimmed ? GUIDANCE_BY_REASON[trimmed] : undefined;
  const guidanceLines = specific
    ? [specific, ...DEFAULT_GUIDANCE]
    : [...DEFAULT_GUIDANCE];

  return {
    reasonLabel: trimmed,
    guidanceLines,
  };
}
