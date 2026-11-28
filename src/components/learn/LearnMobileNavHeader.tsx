'use client';

import type { ReactNode } from 'react';

import LearnMobileOutlineButton from './LearnMobileOutlineButton';
import LearnMobilePageHeader from './LearnMobilePageHeader';

type LearnMobileNavHeaderProps = {
  title: ReactNode;
};

/** Mobile sticky title + learn topics sheet (subpages). */
export default function LearnMobileNavHeader({ title }: LearnMobileNavHeaderProps) {
  return (
    <LearnMobilePageHeader
      title={title}
      actions={<LearnMobileOutlineButton />}
    />
  );
}
