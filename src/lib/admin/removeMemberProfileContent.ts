import type { Json } from '@/database.types';
import type { LinkPublishState } from '@/lib/profileUrl/linkPublishState';
import { extractUrlsFromText } from '@/lib/profileUrl/checkProfileUrl';
import { getSupabaseStorageObjectPath } from '@/utils/supabaseStorage';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/database.types';

type AdminClient = SupabaseClient<Database>;

const ADMIN_REMOVED_REASON = 'admin_removed';

function adminLinkPublishState(bio: string | null | undefined): LinkPublishState {
  const bioUrls = extractUrlsFromText(bio ?? '');
  return {
    websiteAllowed: false,
    socialByUrl: {},
    bioPublic: bioUrls.length === 0,
    reasons: {
      website: ADMIN_REMOVED_REASON,
      ...(bioUrls.length > 0 ? { bio: ADMIN_REMOVED_REASON } : {}),
    },
    checkedAt: new Date().toISOString(),
  };
}

export async function removeMemberProfileLinks(
  admin: AdminClient,
  userId: string,
): Promise<{ nickname: string | null; changed: boolean }> {
  const { data: profile, error } = await admin
    .from('profiles')
    .select('nickname, website, social_links, bio')
    .eq('id', userId)
    .single();

  if (error || !profile) {
    throw new Error('Profile not found');
  }

  const hasWebsite = Boolean(profile.website?.trim());
  const socials = Array.isArray(profile.social_links) ? profile.social_links : [];
  const hasSocial = socials.some(
    (item) => item && typeof item === 'object' && typeof (item as { url?: string }).url === 'string'
      && (item as { url: string }).url.trim(),
  );
  const hasBioUrls = extractUrlsFromText(profile.bio ?? '').length > 0;

  if (!hasWebsite && !hasSocial && !hasBioUrls) {
    return { nickname: profile.nickname?.trim() || null, changed: false };
  }

  const state = adminLinkPublishState(profile.bio);

  const { error: updateError } = await admin
    .from('profiles')
    .update({
      website: null,
      social_links: null,
      link_publish_state: state as unknown as Json,
    })
    .eq('id', userId);

  if (updateError) {
    throw new Error(updateError.message);
  }

  return { nickname: profile.nickname?.trim() || null, changed: true };
}

export async function removeMemberProfileBanner(
  admin: AdminClient,
  userId: string,
): Promise<{ nickname: string | null; changed: boolean }> {
  const { data: profile, error } = await admin
    .from('profiles')
    .select('nickname, banner_url')
    .eq('id', userId)
    .single();

  if (error || !profile) {
    throw new Error('Profile not found');
  }

  if (!profile.banner_url?.trim()) {
    return { nickname: profile.nickname?.trim() || null, changed: false };
  }

  const previousBanner = profile.banner_url;

  const { error: updateError } = await admin
    .from('profiles')
    .update({
      banner_url: null,
      banner_blurhash: null,
    })
    .eq('id', userId);

  if (updateError) {
    throw new Error(updateError.message);
  }

  const bannerPath = getSupabaseStorageObjectPath(previousBanner, 'user-banners');
  if (bannerPath) {
    const { error: storageError } = await admin.storage.from('user-banners').remove([bannerPath]);
    if (storageError) {
      console.error('removeMemberProfileBanner storage:', storageError);
    }
  }

  return { nickname: profile.nickname?.trim() || null, changed: true };
}
