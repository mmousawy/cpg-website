import { notFound } from 'next/navigation';

import LearnInteractiveStandalone from '@/components/learn/LearnInteractiveStandalone';
import {
  getLearnInteractiveEntry,
  learnInteractivePath,
} from '@/content/learn/interactives/catalog';
import { isLearnInteractiveId, learnInteractiveIds } from '@/content/learn/interactives/registry';
import { ensureStaticParams } from '@/lib/staticParams';
import { createMetadata } from '@/utils/metadata';

type LearnInteractivePageProps = {
  params: Promise<{ interactiveId: string }>;
};

export function generateStaticParams() {
  return ensureStaticParams(
    learnInteractiveIds.map((interactiveId) => ({ interactiveId })),
    { interactiveId: '__build_placeholder__' },
  );
}

export async function generateMetadata({ params }: LearnInteractivePageProps) {
  const { interactiveId } = await params;
  if (interactiveId === '__build_placeholder__') {
    return createMetadata({
      title: 'Interactive',
      canonical: '/learn/interactives',
      noindex: true,
      nofollow: true,
    });
  }

  if (!isLearnInteractiveId(interactiveId)) {
    return createMetadata({
      title: 'Interactive not found',
      canonical: '/learn/interactives',
    });
  }

  const entry = getLearnInteractiveEntry(interactiveId);
  if (!entry) {
    return createMetadata({
      title: 'Interactive not found',
      canonical: '/learn/interactives',
    });
  }

  return createMetadata({
    title: entry.title,
    description: entry.summary,
    canonical: learnInteractivePath(interactiveId),
    image: entry.screenshot.src,
  });
}

export default async function LearnInteractivePage({ params }: LearnInteractivePageProps) {
  const { interactiveId } = await params;
  if (interactiveId === '__build_placeholder__') {
    notFound();
  }

  if (!isLearnInteractiveId(interactiveId) || !getLearnInteractiveEntry(interactiveId)) {
    notFound();
  }

  return (
    <LearnInteractiveStandalone
      interactiveId={interactiveId}
    />
  );
}
