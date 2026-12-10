/**
 * @file src/components/posts/ImageLightboxModal.tsx
 * Full-screen image gallery lightbox for inspecting post cover images and
 * preview screenshots with next/previous navigation.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import React from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface ImageLightboxModalProps {
  title: string;
  images: string[];
  activeIndex: number | null;
  onClose: () => void;
  onSelectIndex: (next: number) => void;
}

/**
 * Renders the full-screen screenshot/cover lightbox when `activeIndex` is valid.
 */
export function ImageLightboxModal({
  title,
  images,
  activeIndex,
  onClose,
  onSelectIndex,
}: ImageLightboxModalProps) {
  if (activeIndex === null || !images[activeIndex]) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${title} full preview`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <button
        type="button"
        aria-label="Close preview"
        onClick={onClose}
        className="fixed top-12 right-5 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
      >
        <X className="h-5 w-5" />
      </button>

      {images.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous screenshot"
            onClick={(e) => {
              e.stopPropagation();
              onSelectIndex((activeIndex - 1 + images.length) % images.length);
            }}
            className="fixed left-4 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Next screenshot"
            onClick={(e) => {
              e.stopPropagation();
              onSelectIndex((activeIndex + 1) % images.length);
            }}
            className="fixed right-4 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </>
      )}

      <img
        src={images[activeIndex]}
        alt={`${title} preview ${activeIndex + 1}`}
        referrerPolicy="no-referrer"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85vh] max-w-[90vw] rounded-xl border border-white/15 object-contain shadow-2xl"
      />
    </div>
  );
}
