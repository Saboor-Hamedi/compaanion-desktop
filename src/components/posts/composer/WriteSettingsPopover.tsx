/**
 * @file src/components/posts/composer/WriteSettingsPopover.tsx
 * Floating Settings dropdown popover for the Write tab: format, category,
 * visibility, badge, PayPal pricing, 20-second Free Glimpse, links, and
 * downloadable file attachments. Never pushes the writing canvas down.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import React, { useEffect, useRef } from 'react';
import { FileArchive, SlidersHorizontal, Timer, Trash2, X } from 'lucide-react';
import type { PostStatus, ProductAssetSummary, ProductType } from '../../../types/index.ts';
import { POST_CATEGORIES } from '../../../utils/posts.ts';
import { PRODUCT_TYPE_META, PRODUCT_TYPE_ORDER } from '../../../utils/products.ts';
import { BentoSelect } from '../../ui/BentoSelect.tsx';

export interface PendingUploadFile {
  fileName: string;
  mimeType: string;
  base64: string;
}

export interface WriteSettingsPopoverProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  productType: ProductType;
  category: string;
  status: PostStatus;
  genre: string;
  youtubeUrl: string;
  isPaid: boolean;
  price: string;
  freePreviewSeconds: number;
  preview: string;
  gameUrl: string;
  pendingFile: PendingUploadFile | null;
  existingAssets: ProductAssetSummary[];
  loadingAssets: boolean;
  isFeatured: boolean;
  onChangeProductType: (next: ProductType) => void;
  onChangeCategory: (next: string) => void;
  onChangeStatus: (next: PostStatus) => void;
  onChangeGenre: (next: string) => void;
  onChangeYoutubeUrl: (next: string) => void;
  onChangeIsPaid: (next: boolean) => void;
  onChangePrice: (next: string) => void;
  onChangeFreePreviewSeconds: (next: number) => void;
  onChangePreview: (next: string) => void;
  onChangeGameUrl: (next: string) => void;
  onProtectedAssetFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClearPendingFile: () => void;
  onDeleteExistingAsset: (assetId: string) => void;
  onChangeIsFeatured: (next: boolean) => void;
}

/**
 * Renders the Settings trigger button and its floating dropdown popover.
 */
export function WriteSettingsPopover({
  open,
  onToggle,
  onClose,
  productType,
  category,
  status,
  genre,
  youtubeUrl,
  isPaid,
  price,
  freePreviewSeconds,
  preview,
  gameUrl,
  pendingFile,
  existingAssets,
  loadingAssets,
  isFeatured,
  onChangeProductType,
  onChangeCategory,
  onChangeStatus,
  onChangeGenre,
  onChangeYoutubeUrl,
  onChangeIsPaid,
  onChangePrice,
  onChangeFreePreviewSeconds,
  onChangePreview,
  onChangeGameUrl,
  onProtectedAssetFileChange,
  onClearPendingFile,
  onDeleteExistingAsset,
  onChangeIsFeatured,
}: WriteSettingsPopoverProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors hover:bg-[var(--bg-muted)]"
        style={{
          backgroundColor: open ? 'var(--bg-muted)' : 'transparent',
          color: open ? 'var(--text-primary)' : 'var(--text-secondary)',
        }}
      >
        <SlidersHorizontal className="h-3 w-3" />
        <span>Settings</span>
      </button>

      {open && (
        <div
          className="bento-select-popover absolute top-8 right-0 z-30 w-[340px] max-w-[calc(100vw-2rem)] space-y-3 p-3.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <BentoSelect
              size="sm"
              ariaLabel="Format"
              value={productType}
              onChange={(v) => onChangeProductType(v as ProductType)}
              options={PRODUCT_TYPE_ORDER.map((t) => ({
                value: t,
                label: PRODUCT_TYPE_META[t].label,
              }))}
            />
            <BentoSelect
              size="sm"
              ariaLabel="Category"
              value={category}
              onChange={onChangeCategory}
              options={POST_CATEGORIES.map((c) => ({ value: c, label: c }))}
            />
            <BentoSelect
              size="sm"
              ariaLabel="Visibility"
              value={status}
              onChange={(v) => onChangeStatus(v as PostStatus)}
              options={[
                { value: 'public', label: 'Public' },
                { value: 'private', label: 'Private' },
              ]}
            />
            <input
              type="text"
              value={genre}
              onChange={(e) => onChangeGenre(e.target.value)}
              placeholder="Badge (optional)"
              className="bento-input h-8 px-2 text-xs"
            />
          </div>

          <div className="space-y-2 border-t pt-2.5" style={{ borderColor: 'var(--border-hairline)' }}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onChangeIsPaid(false)}
                  className="h-6 cursor-pointer rounded-[5px] border px-2.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: !isPaid ? 'var(--accent-ink)' : 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: !isPaid ? 'var(--text-inverse)' : 'var(--text-primary)',
                  }}
                >
                  Free
                </button>
                <button
                  type="button"
                  onClick={() => onChangeIsPaid(true)}
                  className="h-6 cursor-pointer rounded-[5px] border px-2.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: isPaid ? 'var(--paypal-blue)' : 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: isPaid ? '#FFFFFF' : 'var(--text-primary)',
                  }}
                >
                  Paid
                </button>
              </div>
              {isPaid && (
                <input
                  type="number"
                  step="0.50"
                  min="0.50"
                  value={price}
                  onChange={(e) => onChangePrice(e.target.value)}
                  aria-label="Price in USD"
                  className="bento-input h-6 w-20 px-2 font-mono text-xs tabular-nums"
                />
              )}
            </div>

            {isPaid && (
              <div className="flex items-center justify-between gap-1">
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Timer className="h-3 w-3" />
                  <span>Glimpse</span>
                </span>
                <div className="flex items-center gap-1">
                  {[0, 10, 20, 30].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => onChangeFreePreviewSeconds(sec)}
                      className="h-5 cursor-pointer rounded-[4px] border px-1.5 text-[10px] font-semibold"
                      style={{
                        backgroundColor:
                          freePreviewSeconds === sec ? 'var(--accent-ink)' : 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color:
                          freePreviewSeconds === sec ? 'var(--text-inverse)' : 'var(--text-primary)',
                      }}
                    >
                      {sec === 0 ? 'Off' : `${sec}s`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isPaid && (
              <input
                type="text"
                value={preview}
                onChange={(e) => onChangePreview(e.target.value)}
                placeholder="Public teaser before unlock..."
                className="bento-input h-7 w-full px-2 text-xs"
              />
            )}
          </div>

          <div className="space-y-2 border-t pt-2.5" style={{ borderColor: 'var(--border-hairline)' }}>
            <input
              type="text"
              value={youtubeUrl}
              onChange={(e) => onChangeYoutubeUrl(e.target.value)}
              placeholder="YouTube URL (optional)"
              className="bento-input h-7 w-full px-2 text-xs"
            />
            <input
              type="url"
              value={gameUrl}
              onChange={(e) => onChangeGameUrl(e.target.value)}
              placeholder="External playable URL (optional)"
              className="bento-input h-7 w-full px-2 text-xs"
            />
            <div className="flex items-center gap-1.5">
              <label
                className="inline-flex h-7 flex-1 cursor-pointer items-center gap-1.5 truncate rounded-[5px] border px-2 text-[11px] font-medium hover:bg-[var(--bg-muted)]"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                <FileArchive className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  {pendingFile ? pendingFile.fileName : 'Attach download file (≤ 4 MB)'}
                </span>
                <input type="file" onChange={onProtectedAssetFileChange} className="hidden" />
              </label>
              {pendingFile && (
                <button
                  type="button"
                  onClick={onClearPendingFile}
                  className="cursor-pointer p-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {!loadingAssets && existingAssets.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {existingAssets.map((asset) => (
                <span
                  key={asset.id}
                  className="inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[10px]"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
                >
                  <span className="max-w-[140px] truncate">{asset.label}</span>
                  <button
                    type="button"
                    onClick={() => onDeleteExistingAsset(asset.id)}
                    className="cursor-pointer"
                    style={{ color: 'var(--status-error)' }}
                    title="Remove asset"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <label
            className="flex cursor-pointer items-center gap-2 border-t pt-2.5 text-[11px] font-medium"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
          >
            <input
              type="checkbox"
              checked={isFeatured}
              onChange={(e) => onChangeIsFeatured(e.target.checked)}
            />
            <span>Feature as Lead Story</span>
          </label>
        </div>
      )}
    </div>
  );
}
