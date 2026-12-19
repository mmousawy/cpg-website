import clsx from 'clsx';
import type { CSSProperties, FC, SVGProps } from 'react';

import AfterTheShutterSVG from 'public/learn/topics/after-the-shutter.svg';
import CameraBasicsSVG from 'public/learn/topics/camera-basics.svg';
import InTheFieldSVG from 'public/learn/topics/in-the-field.svg';
import InteractiveLabsSVG from 'public/learn/topics/interactive-labs.svg';
import PhotographyConceptsSVG from 'public/learn/topics/photography-concepts.svg';

const illustrationsByPath: Record<string, FC<SVGProps<SVGSVGElement>>> = {
  '/learn/interactives': InteractiveLabsSVG,
  '/learn/camera-basics': CameraBasicsSVG,
  '/learn/photography-concepts': PhotographyConceptsSVG,
  '/learn/in-the-field': InTheFieldSVG,
  '/learn/after-the-shutter': AfterTheShutterSVG,
};

const accentsByPath: Record<string, string> = {
  '/learn/interactives': '#4aa3d8',
  '/learn/camera-basics': '#d4a054',
  '/learn/photography-concepts': '#d4788a',
  '/learn/in-the-field': '#6aaa72',
  '/learn/after-the-shutter': '#8b86d4',
};

type LearnTopicIllustrationProps = {
  path?: string;
  className?: string;
};

export default function LearnTopicIllustration({
  path,
  className,
}: LearnTopicIllustrationProps) {
  const Illustration = path ? illustrationsByPath[path] : undefined;
  const accent = path ? accentsByPath[path] : undefined;
  if (!Illustration || !accent) {
    return null;
  }

  return (
    <span
      className={clsx(
        'learn-topic-illustration flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border-color bg-background-light sm:size-14',
        className,
      )}
      style={{
        '--topic-accent': accent,
        color: `color-mix(in oklab, ${accent} 42%, var(--foreground))`,
      } as CSSProperties}
      aria-hidden
    >
      <span
        className="learn-topic-illustration-primary"
        aria-hidden
      />
      <Illustration
        className="relative z-10 size-8 drop-shadow-[1px_1px_0_rgb(0_0_0_/_0.45)] sm:size-9"
      />
    </span>
  );
}
