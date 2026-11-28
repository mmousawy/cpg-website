'use client';

import { usePathname } from 'next/navigation';

import Button from '@/components/shared/Button';
import { routes } from '@/config/routes';
import TocSVG from 'public/icons/toc.svg';

import { useLearnTopics } from './LearnTopicsContext';

/** Opens the mobile learn topics sheet. Topics are already on the Learn overview. */
export default function LearnMobileOutlineButton() {
  const pathname = usePathname();
  const learnTopics = useLearnTopics();
  if (!learnTopics || pathname === routes.learn.url) {
    return null;
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      aria-label="Browse learn topics"
      onClick={learnTopics.openMenu}
      icon={
        <TocSVG
          className="size-5 shrink-0 fill-current"
          aria-hidden
        />
      }
    >
      Learn
    </Button>
  );
}
