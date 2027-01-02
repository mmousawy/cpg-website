import type { ReactNode } from 'react';

import FlaskMicroSVG from 'public/icons/flask-micro.svg';

import { outlineLeadingIconWrapClass } from './outlineStyles';

type OutlineLeadingLabelProps = {
  children: ReactNode;
};

export function OutlineInteractiveLabLabel({ children }: OutlineLeadingLabelProps) {
  return (
    <span
      className="inline-flex min-w-0 items-start gap-1.5"
    >
      <span
        className={outlineLeadingIconWrapClass}
      >
        <FlaskMicroSVG
          className="size-4 shrink-0 text-foreground/55"
          aria-hidden
        />
      </span>
      <span
        className="min-w-0"
      >
        {children}
      </span>
    </span>
  );
}
