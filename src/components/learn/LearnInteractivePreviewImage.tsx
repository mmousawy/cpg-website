import clsx from 'clsx';
import Image from 'next/image';

type LearnInteractivePreviewImageProps = {
  src: string;
  alt: string;
  className?: string;
  imageClassName?: string;
  priority?: boolean;
  variant?: 'thumb' | 'banner';
  /** Nested overview cards use a smaller thumbnail than section hubs. */
  size?: 'md' | 'sm';
};

export default function LearnInteractivePreviewImage({
  src,
  alt,
  className,
  imageClassName,
  priority = false,
  variant = 'banner',
  size = 'md',
}: LearnInteractivePreviewImageProps) {
  const isThumb = variant === 'thumb';
  const isSvg = src.endsWith('.svg');
  const thumbClass = size === 'sm'
    ? 'size-12 shrink-0 rounded-md sm:size-14'
    : 'size-16 shrink-0 rounded-md sm:size-20';

  return (
    <div
      className={clsx(
        'learn-interactive-preview relative overflow-hidden border border-border-color',
        isThumb
          ? thumbClass
          : 'aspect-16/10 w-full',
        className,
      )}
    >
      <Image
        src={src}
        alt={alt}
        fill
        priority={priority}
        unoptimized={isSvg}
        className={clsx('object-cover object-center', imageClassName)}
        sizes={isThumb ? '128px' : '(max-width: 768px) 100vw, 42rem'}
      />
    </div>
  );
}
