'use client';

import LearnMobileNavHeader from './LearnMobileNavHeader';

type LearnInteractiveStandaloneMobileHeaderProps = {
  title: string;
};

export default function LearnInteractiveStandaloneMobileHeader({
  title,
}: LearnInteractiveStandaloneMobileHeaderProps) {
  return (
    <LearnMobileNavHeader
      title={title}
    />
  );
}
