import clsx from 'clsx';
import Image from 'next/image';

type LearnInteractivePreviewImageProps = {
  src: string;
  alt: string;
  className?: string;
  imageClassName?: string;
  priority?: boolean;
  variant?: 'thumb' | 'banner';
};

export default function LearnInteractivePreviewImage({
  src,
  alt,
  className,
  imageClassName,
  priority = false,
  variant = 'banner',
}: LearnInteractivePreviewImageProps) {
  const isThumb = variant === 'thumb';

  return (
    <div
      className={clsx(
        'relative overflow-hidden bg-[#101012] border border-border-color',
        isThumb
          ? 'h-16 w-24 shrink-0 rounded-md sm:h-20 sm:w-32'
          : 'aspect-16/10 w-full',
        className,
      )}
    >
      <Image
        src={src}
        alt={alt}
        fill
        priority={priority}
        className={clsx('object-cover object-top', imageClassName)}
        sizes={isThumb ? '128px' : '(max-width: 768px) 100vw, 42rem'}
      />
    </div>
  );
}
