import { notFound } from 'next/navigation';

import LearnPresenter from '@/components/learn/LearnPresenter';
import LearnSectionOverview from '@/components/learn/LearnSectionOverview';
import { getLearnLessonBySlug, getLearnLessonSlugs } from '@/content/learn';
import {
  getLearnOutlineSectionBySlug,
  getLearnTopicSectionSlugs,
} from '@/lib/learn/outlineSections';
import { ensureStaticParams } from '@/lib/staticParams';
import { createMetadata } from '@/utils/metadata';

type LearnLessonPageProps = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return ensureStaticParams(
    [...getLearnTopicSectionSlugs(), ...getLearnLessonSlugs()].map((slug) => ({ slug })),
    { slug: '__build_placeholder__' },
  );
}

export async function generateMetadata({ params }: LearnLessonPageProps) {
  const { slug } = await params;
  if (slug === '__build_placeholder__') {
    return createMetadata({
      title: 'Learn',
      description: 'Photography lessons from Creative Photography Group.',
      canonical: '/learn',
      noindex: true,
      nofollow: true,
    });
  }

  const section = getLearnOutlineSectionBySlug(slug);
  if (section?.path) {
    return createMetadata({
      title: section.title,
      description: section.summary,
      canonical: section.path,
    });
  }

  const lesson = getLearnLessonBySlug(slug);
  if (!lesson) {
    return createMetadata({
      title: 'Lesson not found',
      canonical: '/learn',
    });
  }

  return createMetadata({
    title: lesson.title,
    description: lesson.summary,
    canonical: `/learn/${lesson.slug}`,
  });
}

export default async function LearnLessonPage({ params }: LearnLessonPageProps) {
  const { slug } = await params;
  if (slug === '__build_placeholder__') {
    notFound();
  }

  const section = getLearnOutlineSectionBySlug(slug);
  if (section) {
    return (
      <LearnSectionOverview
        section={section}
      />
    );
  }

  const lesson = getLearnLessonBySlug(slug);
  if (!lesson) {
    notFound();
  }

  return (
    <LearnPresenter
      lesson={lesson}
    />
  );
}
