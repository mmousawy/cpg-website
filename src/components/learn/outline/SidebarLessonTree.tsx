'use client';

import { usePathname, useRouter } from 'next/navigation';

import { routes } from '@/config/routes';
import { getLearnLessonBySlug } from '@/content/learn';
import { useLearnSlideIndex } from '@/hooks/useLearnSlideIndex';
import { navigateToLearnSlide } from '@/lib/learn/navigation';
import { learnSlideNavLabel } from '@/lib/learn/slideLabel';

import { learnSlideNavLabelClass } from '../learnMobileChrome';

import { OutlineTree, OutlineTreeItem } from './OutlineTree';
import {
  outlineNestedItemPadClass,
  outlineSlideIndexClass,
  outlineSlideListIndentClass,
} from './outlineStyles';

export default function SidebarLessonTree({ slug }: { slug: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const lesson = getLearnLessonBySlug(slug);
  const slideCount = lesson?.slides.length ?? 0;
  const activeIndex = useLearnSlideIndex(slideCount, slug);

  if (!lesson || slideCount === 0) {
    return null;
  }

  const goToSlide = (index: number) => {
    navigateToLearnSlide({
      slug,
      index,
      learnBaseUrl: routes.learn.url,
      pathname,
      push: router.push,
    });
  };

  return (
    <OutlineTree
      nested
      className={`${outlineSlideListIndentClass} pr-0`}
    >
      {lesson.slides.map((slide, index) => {
        const isActiveSlide = activeIndex !== null && index === activeIndex;
        const label = learnSlideNavLabel(slide, index);

        return (
          <OutlineTreeItem
            key={`${slug}-slide-${index}`}
            onSelect={() => goToSlide(index)}
            active={isActiveSlide}
            activeBg={isActiveSlide}
            current={isActiveSlide ? 'step' : undefined}
            labelClassName={outlineNestedItemPadClass}
            label={(
              <span
                className="inline-flex min-w-0 items-start gap-1.5"
              >
                <span
                  className={outlineSlideIndexClass}
                  aria-hidden
                >
                  {index + 1}
                </span>
                <span
                  className={learnSlideNavLabelClass}
                >
                  {label}
                </span>
              </span>
            )}
          />
        );
      })}
    </OutlineTree>
  );
}
