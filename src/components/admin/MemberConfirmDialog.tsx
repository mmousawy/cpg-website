'use client';

import clsx from 'clsx';
import { FocusTrap } from 'focus-trap-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { modalOverlayZClassName } from '@/components/layout/mobileChrome';
import {
  isMemberSuspensionReasonPreset,
  MEMBER_SUSPENSION_REASON_SELECT_OPTIONS,
} from '@/lib/admin/memberSuspensionReasonPresets';
import Button from '@/components/shared/Button';
import Select from '@/components/shared/Select';
import Textarea from '@/components/shared/Textarea';
import type { AdminMember } from '@/types/adminMember';
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock';
import { useDialogVisualViewport } from '@/hooks/useDialogVisualViewport';
import { useMounted } from '@/hooks/useMounted';
import { isPortalOverlayClick } from '@/lib/focusTrapPortals';
import { showDialogWithoutScrolling } from '@/lib/bodyScrollLock';

interface MemberConfirmDialogProps {
  type: 'suspend' | 'delete' | 'unsuspend' | 'cancel-deletion' | 'publish' | 'remove-links' | 'remove-banner';
  member: AdminMember;
  onConfirm: (suspendReason?: string) => void;
  onCancel: () => void;
  isLoading: boolean;
}

export default function MemberConfirmDialog({
  type,
  member,
  onConfirm,
  onCancel,
  isLoading,
}: MemberConfirmDialogProps) {
  const [suspendReason, setSuspendReason] = useState('');
  const modalRef = useRef<HTMLDialogElement>(null);
  const [isTrapped, setIsTrapped] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const mounted = useMounted();

  useBodyScrollLock(true);
  useDialogVisualViewport(modalRef, true);

  useEffect(() => {
    if (!mounted) return;
    showDialogWithoutScrolling(modalRef.current);
    const visibilityTimer = requestAnimationFrame(() => setIsVisible(true));
    const trapTimerId = setTimeout(() => setIsTrapped(true), 16);

    return () => {
      cancelAnimationFrame(visibilityTimer);
      clearTimeout(trapTimerId);
    };
  }, [mounted]);

  if (!mounted) return null;

  return createPortal(
    <dialog
      ref={modalRef}
      className={clsx([
        isVisible ? 'visible opacity-100' : 'invisible opacity-0',
        'fixed inset-0 overflow-auto overscroll-contain',
        modalOverlayZClassName,
        'flex size-full max-h-none max-w-none p-3',
        'bg-black/40',
        'transition-[visibility,opacity] duration-200 ease-out',
      ])}
    >
      <FocusTrap
        active={isTrapped}
        focusTrapOptions={{
          clickOutsideDeactivates: false,
          allowOutsideClick: isPortalOverlayClick,
          escapeDeactivates: !isLoading,
          preventScroll: true,
          onDeactivate: onCancel,
          fallbackFocus: () => modalRef.current || document.body,
        }}
      >
        <div
          className={clsx(
            'w-full max-w-md relative m-auto max-h-full min-h-0 overflow-y-auto rounded-xl sm:rounded-2xl border border-border-color bg-background-light p-6 shadow-xl shadow-black/25 transition-[scale] duration-200 ease-out',
            isVisible ? 'scale-100' : 'scale-95',
          )}
        >
          <h3
            className="mb-4 text-lg font-semibold"
          >
            {type === 'delete' && 'Delete Member'}
            {type === 'suspend' && 'Suspend Member'}
            {type === 'unsuspend' && 'Unsuspend Member'}
            {type === 'cancel-deletion' && 'Cancel Scheduled Deletion'}
            {type === 'publish' && 'Publish profile'}
            {type === 'remove-links' && 'Remove profile links'}
            {type === 'remove-banner' && 'Remove profile banner'}
          </h3>

          <p
            className="mb-4 text-foreground/80"
          >
            {type === 'delete' && (
              <>
                Are you sure you want to schedule
                {' '}
                <strong>
                  {member.full_name || member.email}
                </strong>
                {' '}
                for deletion? Their account and all content will be permanently removed after 30 days.
              </>
            )}
            {type === 'suspend' && (
              <>
                Are you sure you want to suspend
                {' '}
                <strong>
                  {member.full_name || member.email}
                </strong>
                ?
                They will not be able to access their account.
              </>
            )}
            {type === 'unsuspend' && (
              <>
                Are you sure you want to unsuspend
                {' '}
                <strong>
                  {member.full_name || member.email}
                </strong>
                ?
                They will regain access to their account.
              </>
            )}
            {type === 'cancel-deletion' && (
              <>
                Are you sure you want to cancel the scheduled deletion for
                {' '}
                <strong>
                  {member.full_name || member.email}
                </strong>
                ?
                They will regain access to their account.
              </>
            )}
            {type === 'publish' && (
              <>
                Publish
                {' '}
                <strong>
                  {member.full_name || member.email}
                </strong>
                &apos;s profile? They will appear on the public members list and at
                {' '}
                {member.nickname ? `@${member.nickname}` : 'their profile URL'}
                . No email is sent.
              </>
            )}
            {type === 'remove-links' && (
              <>
                Remove the website and social links from
                {' '}
                <strong>
                  {member.full_name || member.email}
                </strong>
                &apos;s profile? Their public profile will stop showing those links. No email is sent.
              </>
            )}
            {type === 'remove-banner' && (
              <>
                Remove the banner image from
                {' '}
                <strong>
                  {member.full_name || member.email}
                </strong>
                &apos;s profile? The file is deleted from storage. No email is sent.
              </>
            )}
          </p>

          {type === 'suspend' && (
            <div
              className="mb-4 space-y-3"
            >
              <div>
                <label
                  className="mb-2 block text-sm font-medium"
                >
                  Common reason
                </label>
                <Select
                  value={isMemberSuspensionReasonPreset(suspendReason) ? suspendReason.trim() : ''}
                  onValueChange={setSuspendReason}
                  options={MEMBER_SUSPENSION_REASON_SELECT_OPTIONS}
                  placeholder="Choose a common reason…"
                  fullWidth
                />
              </div>
              <div>
                <label
                  className="mb-2 block text-sm font-medium"
                >
                  Reason (optional)
                </label>
                <Textarea
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder="Enter a reason for suspension, or pick one above and edit if needed..."
                  rows={3}
                />
                <p
                  className="mt-1.5 text-xs text-foreground/60"
                >
                  Shown in admin and may be included in emails to the member.
                </p>
              </div>
            </div>
          )}

          <div
            className="flex justify-end gap-3"
          >
            <Button
              variant="secondary"
              onClick={onCancel}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button
              variant={type === 'delete' || type === 'remove-links' || type === 'remove-banner' ? 'danger' : 'primary'}
              onClick={() => onConfirm(type === 'suspend' ? suspendReason : undefined)}
              loading={isLoading}
            >
              {type === 'delete' && 'Schedule deletion'}
              {type === 'suspend' && 'Suspend'}
              {type === 'unsuspend' && 'Unsuspend'}
              {type === 'cancel-deletion' && 'Cancel deletion'}
              {type === 'publish' && 'Publish profile'}
              {type === 'remove-links' && 'Remove links'}
              {type === 'remove-banner' && 'Remove banner'}
            </Button>
          </div>
        </div>
      </FocusTrap>
    </dialog>,
    document.body,
  );
}
