'use client';

import LearnMobileNavHeader from './LearnMobileNavHeader';

type LearnSectionOverviewMobileHeaderProps = {
  title: string;
};

export default function LearnSectionOverviewMobileHeader({
  title,
}: LearnSectionOverviewMobileHeaderProps) {
  return (
    <LearnMobileNavHeader
      title={title}
    />
  );
}
