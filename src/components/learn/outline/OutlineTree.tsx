'use client';

import clsx from 'clsx';
import Link from 'next/link';
import {
  Children,
  cloneElement,
  isValidElement,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import FolderMicroSVG from 'public/icons/folder-micro.svg';
import FolderOpenMiniSVG from 'public/icons/folder-open-mini.svg';

import LearnOutlineChevron from '../LearnOutlineChevron';

import {
  outlineActiveRowClass,
  outlineCollapsePanelClass,
  outlineFirstRowClass,
  outlineFirstRowLabelClass,
  outlineLeadingIconWrapClass,
  outlineNestedItemPadClass,
  outlineOpenFolderBottomClass,
  outlineRailClass,
  outlineRowRadiusClass,
  outlineToggleButtonClass,
  outlineToggleColumnClass,
  outlineTreeGridClass,
  outlineTreeListGapClass,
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
  onNavigate?: (event?: MouseEvent<HTMLAnchorElement>) => void;
  onSelect?: () => void;
  active?: boolean;
  activeBg?: boolean;
  current?: 'page' | 'step';
  muted?: boolean;
  items?: ReactNode;
  /** Leaf children (e.g. slides): no chevron column — skip panel nest rail. */
  leafPanel?: boolean;
};

function OutlineFolderIcon({ open }: { open: boolean }) {
  return open ? (
    <FolderOpenMiniSVG
      className="size-4 shrink-0 text-foreground/55"
      aria-hidden
    />
  ) : (
    <FolderMicroSVG
      className="size-4 shrink-0 text-foreground/55"
      aria-hidden
    />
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
      className={clsx('flex min-w-0 flex-col', outlineTreeListGapClass, className)}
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
  leafPanel = false,
}: OutlineTreeItemProps) {
  const showPanel = expandable && items != null;
  const RowTag = nested ? 'li' : 'section';
  const labelClass = clsx(
    outlineFirstRowLabelClass,
    outlineRowRadiusClass,
    'transition-colors',
    labelClassName ?? (expandable || nested ? outlineNestedItemPadClass : undefined),
    activeBg
      ? outlineActiveRowClass
      : muted
        ? 'text-foreground/45 hover:bg-transparent'
        : 'text-foreground hover:bg-background-medium',
  );

  const labelContent = expandable ? (
    <span
      className="inline-flex min-w-0 items-start gap-1.5"
    >
      <span
        className={outlineLeadingIconWrapClass}
      >
        <OutlineFolderIcon
          open={open}
        />
      </span>
      <span
        className="min-w-0"
      >
        {label}
      </span>
    </span>
  ) : (
    label
  );

  let labelNode: ReactNode;
  if (href) {
    labelNode = (
      <Link
        href={href}
        prefetch={false}
        onClick={(event) => onNavigate?.(event)}
        className={labelClass}
        aria-current={current}
      >
        {labelContent}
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
        {labelContent}
      </button>
    );
  } else {
    labelNode = (
      <span
        className={clsx(labelClass, 'hover:bg-transparent')}
      >
        {labelContent}
      </span>
    );
  }

  const header = expandable ? (
    <div
      className={clsx(outlineTreeGridClass, outlineFirstRowClass)}
    >
      <div
        className={outlineToggleColumnClass}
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
          />
        </button>
      </div>
      {labelNode}
    </div>
  ) : (
    labelNode
  );

  return (
    <RowTag
      className={clsx(!nested && 'flex flex-col')}
    >
      {header}
      {showPanel ? (
        <div
          id={panelId}
          className={clsx(
            outlineCollapsePanelClass,
            open
              ? clsx('grid-rows-[1fr] opacity-100', outlineOpenFolderBottomClass)
              : 'grid-rows-[0fr] opacity-0',
          )}
          aria-hidden={!open}
          inert={!open ? true : undefined}
        >
          <div
            className="min-h-0 overflow-hidden"
          >
            {leafPanel ? items : (
              <div
                className={outlineTreeGridClass}
              >
                <div
                  className={outlineRailClass}
                  aria-hidden
                />
                {items}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </RowTag>
  );
}
