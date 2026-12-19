'use client';

import { routes } from '@/config/routes';
import { getLearnLessonBySlug } from '@/content/learn';
import { useLearnSlideIndex } from '@/hooks/useLearnSlideIndex';
import { slideHash } from '@/lib/learn/navigation';
import { learnSlideNavLabel } from '@/lib/learn/slideLabel';

import {
  learnSlideNavIndexClass,
  learnSlideNavLabelClass,
} from '../learnMobileChrome';

import { OutlineTree, OutlineTreeItem } from './OutlineTree';

export default function SidebarLessonTree({ slug }: { slug: string }) {
  const lesson = getLearnLessonBySlug(slug);
  const slideCount = lesson?.slides.length ?? 0;
  const activeIndex = useLearnSlideIndex(slideCount, slug);

  if (!lesson || slideCount === 0) {
    return null;
  }

  const goToSlide = (index: number) => {
    const url = `${routes.learn.url}/${slug}${slideHash(index)}`;
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` === url) {
      return;
    }
    window.history.replaceState(null, '', url);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  };

  return (
    <OutlineTree
      nested
      className="pr-1"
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
            labelClassName="pl-0"
            label={(
              <span
                className="grid w-full grid-cols-[2ch_minmax(0,1fr)] items-start gap-x-1.5"
              >
                <span
                  className={learnSlideNavIndexClass}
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
