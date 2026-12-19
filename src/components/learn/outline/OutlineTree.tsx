'use client';

import clsx from 'clsx';
import Link from 'next/link';
import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';

import LearnOutlineChevron from '../LearnOutlineChevron';

import {
  outlineCollapsePanelClass,
  outlineFirstRowClass,
  outlineFirstRowLabelClass,
  outlineHairlineBelowToggleY,
  outlineHairlineFirstRowY,
  outlineHairlineH,
  outlineHairlineLastSpineH,
  outlineHairlineRailX,
  outlineHairlineV,
  outlineRailClass,
  outlineToggleButtonClass,
  outlineToggleRailClass,
  outlineTreeOverlayClass,
} from './outlineStyles';

type OutlineTreeProps = {
  nested?: boolean;
  className?: string;
  children: ReactNode;
};

type OutlineTreeItemProps = {
  nested?: boolean;
  isLast?: boolean;
  expandable?: boolean;
  open?: boolean;
  onToggle?: () => void;
  toggleLabel?: string;
  panelId?: string;
  label: ReactNode;
  labelClassName?: string;
  href?: string;
  onNavigate?: () => void;
  onSelect?: () => void;
  active?: boolean;
  activeBg?: boolean;
  current?: 'page' | 'step';
  muted?: boolean;
  items?: ReactNode;
};

function OutlineTreeLines({ isLast }: { isLast: boolean }) {
  return (
    <span
      className={outlineTreeOverlayClass}
      aria-hidden
    >
      <span
        className={clsx(
          'absolute',
          outlineHairlineV,
          outlineHairlineRailX,
          'top-0',
          isLast ? outlineHairlineLastSpineH : 'bottom-0',
        )}
      />
      <span
        className={clsx(
          'absolute w-3.5',
          outlineHairlineH,
          outlineHairlineRailX,
          outlineHairlineFirstRowY,
        )}
      />
    </span>
  );
}

export function OutlineTree({
  nested = false,
  className,
  children,
}: OutlineTreeProps) {
  const items = Children.toArray(children).filter(isValidElement);

  return (
    <ul
      className={clsx('flex min-w-0 flex-col gap-0', className)}
    >
      {items.map((child, index) => cloneElement(
        child as ReactElement<OutlineTreeItemProps>,
        {
          nested,
          isLast: index === items.length - 1,
        },
      ))}
    </ul>
  );
}

export function OutlineTreeItem({
  nested = false,
  isLast = false,
  expandable = false,
  open = false,
  onToggle,
  toggleLabel,
  panelId,
  label,
  labelClassName,
  href,
  onNavigate,
  onSelect,
  active = false,
  activeBg = false,
  current,
  muted = false,
  items,
}: OutlineTreeItemProps) {
  const showPanel = expandable && items != null;
  const RowTag = nested ? 'li' : 'section';
  const labelClass = clsx(
    outlineFirstRowLabelClass,
    'rounded-lg transition-colors',
    labelClassName ?? (expandable || nested ? 'pl-2.5 pr-2' : undefined),
    activeBg
      ? 'bg-primary/15 font-medium text-primary'
      : active
        ? 'font-medium text-primary hover:bg-background-medium'
        : muted
          ? 'text-foreground/45 hover:bg-transparent'
          : 'text-foreground hover:bg-background-medium',
  );

  let labelNode: ReactNode;
  if (href) {
    labelNode = (
      <Link
        href={href}
        prefetch={false}
        onClick={() => onNavigate?.()}
        className={labelClass}
        aria-current={current}
      >
        {label}
      </Link>
    );
  } else if (onSelect) {
    labelNode = (
      <button
        type="button"
        onClick={onSelect}
        className={clsx(labelClass, 'w-full text-left')}
        aria-current={current}
      >
        {label}
      </button>
    );
  } else {
    labelNode = (
      <span
        className={clsx(labelClass, 'hover:bg-transparent')}
      >
        {label}
      </span>
    );
  }

  const header = expandable ? (
    <div
      className={clsx(
        'grid grid-cols-[1.75rem_minmax(0,1fr)] items-start gap-y-0',
        outlineFirstRowClass,
      )}
    >
      <div
        className="relative flex min-h-7 flex-col items-center self-stretch"
      >
        <div
          className={outlineToggleRailClass}
        >
          <button
            type="button"
            onClick={onToggle}
            className={outlineToggleButtonClass}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={toggleLabel}
          >
            <LearnOutlineChevron
              open={open}
              className="size-3"
            />
          </button>
        </div>
        {open ? (
          <span
            className={clsx(
              'pointer-events-none absolute bottom-0',
              outlineHairlineV,
              outlineHairlineRailX,
              outlineHairlineBelowToggleY,
            )}
            aria-hidden
          />
        ) : null}
      </div>
      {labelNode}
    </div>
  ) : (
    labelNode
  );

  return (
    <RowTag
      className={clsx(nested && 'relative', !nested && 'flex flex-col')}
    >
      {nested ? (
        <OutlineTreeLines
          isLast={isLast}
        />
      ) : null}
      {header}
      {showPanel ? (
        <div
          id={panelId}
          className={clsx(
            outlineCollapsePanelClass,
            open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
          )}
          aria-hidden={!open}
          inert={!open ? true : undefined}
        >
          <div
            className="min-h-0 overflow-hidden"
          >
            <div
              className="grid grid-cols-[1.75rem_minmax(0,1fr)]"
            >
              <div
                className={outlineRailClass}
                aria-hidden
              />
              {items}
            </div>
          </div>
        </div>
      ) : null}
    </RowTag>
  );
}
