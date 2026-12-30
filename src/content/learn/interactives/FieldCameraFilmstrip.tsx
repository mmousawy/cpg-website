'use client';

import clsx from 'clsx';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  initPhotoSwipe,
  type PhotoSwipeLightboxInstance,
} from '@/utils/photoswipe';
import { prefersReducedMotion } from '@/utils/reduceMotion';

import {
  downloadAllFieldCameraPhotos,
  downloadFieldCameraPhoto,
  type FieldCameraPhoto,
} from './fieldCameraCapture';

function keepLightboxKeysOffThePage(lightbox: PhotoSwipeLightboxInstance) {
  lightbox.on('keydown', (event) => {
    event.originalEvent.stopPropagation();
  });
}

const DOWNLOAD_ICON = {
  isCustomSVG: true as const,
  inner:
    '<path d="M20.5 14.3v2.9c0 .6-.5 1.1-1.1 1.1H4.6c-.6 0-1.1-.5-1.1-1.1v-2.9H2v4.6C2 21 3 22 4.6 22h14.8c1.6 0 2.6-1 2.6-2.6v-4.6h-1.5zm-7.1 1.3 5.4-5.4-1.1-1.1-3.6 3.6V2h-1.5v10.7L8.9 9.1 7.8 10.2l5.6 5.4z"/>',
  outlineID: 'pswp__icn-download',
  size: 32,
};

export default function FieldCameraFilmstrip({
  photos,
  orientation,
  className,
}: {
  photos: readonly FieldCameraPhoto[];
  orientation: 'vertical' | 'horizontal';
  className?: string;
}) {
  const photosRef = useRef(photos);
  const stripRef = useRef<HTMLDivElement>(null);
  const lightboxRef = useRef<PhotoSwipeLightboxInstance | null>(null);
  const pendingOpenRef = useRef<number | null>(null);
  const photosKey = photos.map((photo) => photo.id).join('|');
  const newestId = photos[0]?.id ?? null;
  const [revealedNewestId, setRevealedNewestId] = useState<string | null>(null);
  const enteringNewest = Boolean(
    newestId
    && newestId !== revealedNewestId
    && !prefersReducedMotion(),
  );

  useEffect(() => {
    photosRef.current = photos;
    const strip = stripRef.current;
    if (!strip || photos.length === 0) return;
    strip.scrollTop = 0;
    strip.scrollLeft = 0;
  }, [photos]);

  useEffect(() => {
    if (!newestId || newestId === revealedNewestId || prefersReducedMotion()) return;
    let innerFrame = 0;
    const outerFrame = requestAnimationFrame(() => {
      innerFrame = requestAnimationFrame(() => {
        setRevealedNewestId(newestId);
      });
    });
    return () => {
      cancelAnimationFrame(outerFrame);
      cancelAnimationFrame(innerFrame);
    };
  }, [newestId, revealedNewestId]);

  useEffect(() => {
    if (photos.length === 0) return;

    let mounted = true;

    initPhotoSwipe().then((PhotoSwipeLightbox) => {
      if (!mounted) return;

      const current = photosRef.current;
      const lightbox = new PhotoSwipeLightbox({
        dataSource: current.map((photo) => ({
          src: photo.url,
          width: photo.width,
          height: photo.height,
        })),
        pswpModule: () => import('photoswipe'),
        showHideAnimationType: 'fade',
      });

      keepLightboxKeysOffThePage(lightbox);

      lightbox.on('uiRegister', () => {
        const pswp = lightbox.pswp;
        if (!pswp) return;

        pswp.ui?.registerElement({
          name: 'field-camera-download',
          order: 8,
          isButton: true,
          tagName: 'button',
          title: 'Download',
          ariaLabel: 'Download',
          html: DOWNLOAD_ICON,
          onClick: () => {
            const photo = photosRef.current[pswp.currIndex];
            if (photo) downloadFieldCameraPhoto(photo);
          },
        });

        pswp.ui?.registerElement({
          name: 'field-camera-download-all',
          order: 9,
          isButton: true,
          tagName: 'button',
          title: 'Download all',
          ariaLabel: 'Download all',
          html: 'All',
          onClick: () => {
            void downloadAllFieldCameraPhotos(photosRef.current);
          },
        });
      });

      lightbox.init();
      lightboxRef.current = lightbox;
      const pending = pendingOpenRef.current;
      if (pending != null) {
        pendingOpenRef.current = null;
        lightbox.loadAndOpen(pending);
      }
    });

    return () => {
      mounted = false;
      lightboxRef.current?.destroy();
      lightboxRef.current = null;
    };
  }, [photos.length, photosKey]);

  const openPhoto = useCallback((index: number) => {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    if (lightboxRef.current) {
      lightboxRef.current.loadAndOpen(index);
      return;
    }
    pendingOpenRef.current = index;
  }, []);

  const vertical = orientation === 'vertical';

  if (photos.length === 0) {
    return vertical ? (
      <div
        data-field-camera-filmstrip=""
        className={clsx('h-full w-full', className)}
        aria-hidden
      />
    ) : null;
  }

  return (
    <div
      ref={stripRef}
      data-field-camera-filmstrip=""
      className={clsx(
        vertical
          ? 'scrollbar-hide flex h-full w-full flex-col gap-2 overflow-y-auto'
          : 'scrollbar-hide flex w-full flex-row gap-2 overflow-x-auto p-2',
        className,
      )}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {photos.map((photo, index) => {
        const entering = enteringNewest && photo.id === newestId;
        return (
          <div
            key={photo.id}
            className={clsx(
              'grid shrink-0 transition-[grid-template-rows,grid-template-columns] duration-300 ease-out',
              vertical
                ? entering ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'
                : entering ? 'grid-cols-[0fr]' : 'grid-cols-[1fr]',
            )}
          >
            <div
              className={clsx(
                'min-h-0 min-w-0 overflow-hidden origin-center transition-[scale,opacity] duration-300 ease-out',
                entering ? 'scale-75 opacity-0' : 'scale-100 opacity-100',
              )}
            >
              <button
                type="button"
                className={clsx(
                  'relative block overflow-hidden rounded-[1px] border border-white/20 bg-[#14181f] duration-300 ease-out hover:border-white/55',
                  vertical ? 'aspect-[3/2] w-full' : 'aspect-[3/2] h-14',
                )}
                aria-label={`Open photo ${photo.captureIndex}`}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  openPhoto(index);
                }}
              >
                {/* Session blob URLs — next/image is the wrong loader here. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.url}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
