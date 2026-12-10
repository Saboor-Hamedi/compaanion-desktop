/**
 * @file src/components/posts/PostCreatorModal.tsx
 * Full-screen 2-tab Post Studio shell (`Write` · `Code Studio`).
 * Locked parallel to the activity bar and below the desktop titlebar with a
 * rigid 3-column flat top dock so typing never shifts header controls.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Code2,
  PenLine,
  X,
} from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { api } from '../../services/api.ts';
import type {
  Post,
  PostInput,
  PostStatus,
  PostTone,
  ProductAssetSummary,
  ProductMetadata,
  ProductType,
  StudioProjectFiles,
} from '../../types/index.ts';
import {
  compileProjectToHtml,
  DEFAULT_FREE_PREVIEW_SECONDS,
  EMPTY_STUDIO_FILES,
  extractProjectFromHtml,
  hasStudioCode,
} from '../../utils/codeCompiler.ts';
import { buildStudioZipPayload } from '../../utils/zipBuilder.ts';
import { isAdmin } from '../../utils/roles.ts';
import { CodeStudioPanel } from './CodeStudioPanel.tsx';
import {
  ComposerWriteTab,
  type PendingUploadFile,
} from './composer/ComposerWriteTab.tsx';

type StudioTab = 'write' | 'code';

const STUDIO_TAB_STORAGE_KEY = 'companion_studio_active_tab';

/** Loads the last-used studio tab so reopening stays where you left off. */
function readSavedStudioTab(): StudioTab {
  if (typeof window === 'undefined') return 'write';
  try {
    const saved = window.localStorage.getItem(STUDIO_TAB_STORAGE_KEY);
    if (saved === 'write' || saved === 'code') return saved;
  } catch {
    // Ignore storage restrictions
  }
  return 'write';
}

export interface PostCreatorModalProps {
  open: boolean;
  initialPost?: Post | null;
  onClose: () => void;
  onSaved: (post: Post) => void;
}

/**
 * Full-screen 3-tab composer overlay with a top dock switcher for Details,
 * Markdown Editor, and Code Studio.
 */
export function PostCreatorModal({
  open,
  initialPost,
  onClose,
  onSaved,
}: PostCreatorModalProps) {
  const { notify } = useNotifications();
  const { user } = useAuth();
  const canUseAi = isAdmin(user);

  const [activeTab, setActiveTab] = useState<StudioTab>(readSavedStudioTab);

  /** Updates the active tab and remembers it in localStorage. */
  const selectTab = useCallback((tab: StudioTab) => {
    setActiveTab(tab);
    try {
      window.localStorage.setItem(STUDIO_TAB_STORAGE_KEY, tab);
    } catch {
      // Ignore storage restrictions
    }
  }, []);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<string>('Study Notes');
  const [tone, setTone] = useState<PostTone>('Professional');
  const [thumbnailStyle, setThumbnailStyle] = useState<string>('solid-dark');
  const [coverImage, setCoverImage] = useState('');
  const [showCoverUrlInput, setShowCoverUrlInput] = useState(false);
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [status, setStatus] = useState<PostStatus>('public');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [price, setPrice] = useState('4.99');
  const [freePreviewSeconds, setFreePreviewSeconds] = useState<number>(DEFAULT_FREE_PREVIEW_SECONDS);
  const [productType, setProductType] = useState<ProductType>('article');
  const [preview, setPreview] = useState('');
  const [gameUrl, setGameUrl] = useState('');
  const [genre, setGenre] = useState('');

  const [studioFiles, setStudioFiles] = useState<StudioProjectFiles>({ ...EMPTY_STUDIO_FILES });
  const [interactiveLabel, setInteractiveLabel] = useState('');
  const [pendingFile, setPendingFile] = useState<PendingUploadFile | null>(null);
  const [existingAssets, setExistingAssets] = useState<ProductAssetSummary[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [loadedInteractiveAssetId, setLoadedInteractiveAssetId] = useState<string | null>(null);
  const [interactiveDirty, setInteractiveDirty] = useState(false);

  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const coverImageRef = useRef(coverImage);
  coverImageRef.current = coverImage;

  /** Hydrates composer fields when opening for a new creation or editing an existing post. */
  useEffect(() => {
    if (!open) return;
    setError('');
    setShowAiDrawer(false);

    if (initialPost) {
      setTitle(initialPost.title);
      setContent(initialPost.content);
      setCategory(initialPost.category || 'Study Notes');
      setTone((initialPost.tone as PostTone) || 'Professional');
      setThumbnailStyle(initialPost.thumbnailStyle || 'solid-dark');
      setCoverImage(initialPost.coverImage || '');
      setGalleryImages(
        Array.isArray(initialPost.metadata?.galleryImages)
          ? initialPost.metadata.galleryImages.filter((x): x is string => typeof x === 'string').slice(0, 4)
          : []
      );
      setYoutubeUrl(initialPost.youtubeUrl || '');
      setStatus(initialPost.status || 'public');
      setIsFeatured(Boolean(initialPost.isFeatured));
      setIsPaid(initialPost.price > 0);
      setPrice(initialPost.price > 0 ? initialPost.price.toFixed(2) : '4.99');
      setFreePreviewSeconds(
        typeof initialPost.metadata?.freePreviewSeconds === 'number'
          ? initialPost.metadata.freePreviewSeconds
          : DEFAULT_FREE_PREVIEW_SECONDS
      );
      setAiPrompt(initialPost.prompt || '');
      setProductType(initialPost.productType || 'article');
      setPreview(initialPost.preview || '');
      setGameUrl(
        typeof initialPost.metadata?.gameUrl === 'string' ? initialPost.metadata.gameUrl : ''
      );
      setGenre(typeof initialPost.metadata?.genre === 'string' ? initialPost.metadata.genre : '');

      const savedStudioFiles = initialPost.metadata?.studioFiles;
      if (
        savedStudioFiles &&
        typeof savedStudioFiles === 'object' &&
        (typeof savedStudioFiles.html === 'string' ||
          typeof savedStudioFiles.css === 'string' ||
          typeof savedStudioFiles.js === 'string')
      ) {
        setStudioFiles({
          html: savedStudioFiles.html || '',
          css: savedStudioFiles.css || '',
          js: savedStudioFiles.js || '',
        });
      } else {
        setStudioFiles({ ...EMPTY_STUDIO_FILES });
      }

      setInteractiveLabel('');
      setLoadedInteractiveAssetId(null);
      setInteractiveDirty(false);
      setPendingFile(null);
      setExistingAssets([]);
      setLoadingAssets(true);

      let cancelled = false;
      api
        .listPostAssets(initialPost.id)
        .then(async (res) => {
          if (cancelled) return;
          setExistingAssets(res.assets);
          const primaryInteractive = res.assets.find((a) => a.assetKind === 'interactive_html');
          if (primaryInteractive) {
            setInteractiveLabel(primaryInteractive.label);
            setLoadedInteractiveAssetId(primaryInteractive.id);
            if (!savedStudioFiles) {
              try {
                const access = await api.getPostAssetAccess(initialPost.id, primaryInteractive.id);
                if (!cancelled && access.html) {
                  setStudioFiles(extractProjectFromHtml(access.html));
                  setInteractiveDirty(false);
                }
              } catch {
                // Keep asset listed even if preview fetch fails
              }
            }
          }
        })
        .catch(() => {
          if (!cancelled) setExistingAssets([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingAssets(false);
        });

      return () => {
        cancelled = true;
      };
    } else {
      setTitle('');
      setContent('');
      setCategory('Study Notes');
      setTone('Professional');
      setThumbnailStyle('solid-dark');
      setCoverImage('');
      setGalleryImages([]);
      setYoutubeUrl('');
      setStatus('public');
      setIsFeatured(false);
      setIsPaid(false);
      setPrice('4.99');
      setFreePreviewSeconds(DEFAULT_FREE_PREVIEW_SECONDS);
      setAiPrompt('');
      setProductType('article');
      setPreview('');
      setGameUrl('');
      setGenre('');
      setStudioFiles({ ...EMPTY_STUDIO_FILES });
      setInteractiveLabel('');
      setLoadedInteractiveAssetId(null);
      setInteractiveDirty(false);
      setPendingFile(null);
      setExistingAssets([]);
      setLoadingAssets(false);
    }
  }, [open, initialPost]);

  /** Stores a live canvas/DOM snapshot from Code Studio as the post cover image. */
  const handleCaptureCover = useCallback(
    (dataUrl: string, auto: boolean) => {
      if (auto && coverImageRef.current.trim()) return;
      setCoverImage(dataUrl);
      if (!auto) {
        notify('Cover captured', 'Live preview snapshot set as your cover image.', 'success');
      }
    },
    [notify]
  );

  /** Updates the 3-file Code Studio state, marks dirty, and auto-selects game type if still article. */
  const handleStudioFilesChange = useCallback((next: StudioProjectFiles) => {
    setStudioFiles(next);
    setInteractiveDirty(true);
    if (hasStudioCode(next)) {
      setProductType((prev) => (prev === 'article' ? 'game' : prev));
    }
  }, []);

  if (!open) return null;

  const hasCode = hasStudioCode(studioFiles);

  /** Reads a local cover image file (<= 2.5 MB) as a data URL. */
  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      setError('Cover image must be under 2.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCoverImage(reader.result);
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  /** Reads up to 4 gallery screenshots (<= 2 MB each) as data URLs. */
  const handleGalleryFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, Math.max(0, 4 - galleryImages.length));
    e.target.value = '';
    for (const file of files) {
      if (file.size > 2 * 1024 * 1024) {
        setError('Each gallery screenshot must be under 2 MB.');
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setGalleryImages((prev) => (prev.length < 4 ? [...prev, reader.result as string] : prev));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  /** Stages a protected downloadable attachment (ZIP/Audio/PDF <= 4 MB). */
  const handleProtectedAssetFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Protected download file must be under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPendingFile({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64: reader.result,
        });
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  /** Detaches an already-uploaded asset from an existing post. */
  const handleDeleteExistingAsset = async (assetId: string) => {
    if (!initialPost) return;
    try {
      await api.deletePostAsset(initialPost.id, assetId);
      setExistingAssets((prev) => prev.filter((a) => a.id !== assetId));
      if (loadedInteractiveAssetId === assetId) {
        setLoadedInteractiveAssetId(null);
        setStudioFiles({ ...EMPTY_STUDIO_FILES });
        setInteractiveLabel('');
        setInteractiveDirty(false);
      }
      notify('Asset removed', 'Protected file detached from this product.', 'info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove asset.');
    }
  };

  /** Generates, updates, or clears the post draft with full cross-tab context. */
  const handleAiGenerate = async (
    overridePrompt?: string
  ): Promise<{ title: string; content: string; tools?: string[] } | null> => {
    const promptText = (overridePrompt ?? aiPrompt).trim();
    if (!promptText) {
      setError('Describe a topic or brief for the Agent first.');
      return null;
    }
    setGenerating(true);
    setError('');
    try {
      const draft = await api.aiGenerateDraft({
        prompt: promptText,
        tone,
        currentTitle: title.trim() || undefined,
        currentContent: content.trim() || undefined,
        codeSummary: hasCode
          ? `HTML (${studioFiles.html.length} chars), CSS (${studioFiles.css.length} chars), JS (${studioFiles.js.length} chars):\n${studioFiles.js.slice(0, 1200)}`
          : undefined,
      });
      setTitle(draft.title);
      setContent(draft.content);
      if (draft.category) setCategory(draft.category);
      notify('Draft updated', 'Review your post before publishing.', 'success');
      return { title: draft.title, content: draft.content, tools: draft.tools };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate AI draft.';
      setError(message);
      throw err;
    } finally {
      setGenerating(false);
    }
  };

  /** Validates fields, compiles Code Studio files, and saves/publishes the product. */
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!title.trim()) {
      selectTab('write');
      setError('Please enter a title before publishing.');
      return;
    }
    const effectiveContent =
      content.trim() ||
      (hasCode ? `Interactive ${productType} built in Companion Code Studio.` : '');
    if (!effectiveContent) {
      selectTab('write');
      setError('Please write a description or post body before publishing.');
      return;
    }

    const parsedPrice = isPaid ? Math.max(0.5, parseFloat(price) || 0) : 0;
    const compiledHtml = hasCode ? compileProjectToHtml(studioFiles, { title: title.trim() }) : '';

    setSubmitting(true);
    setError('');
    try {
      const metadata: ProductMetadata = {};
      if (gameUrl.trim()) metadata.gameUrl = gameUrl.trim();
      if (genre.trim()) metadata.genre = genre.trim();
      if (galleryImages.length > 0) metadata.galleryImages = galleryImages.slice(0, 4);
      if (hasCode || existingAssets.some((a) => a.assetKind === 'interactive_html')) {
        metadata.hasInteractive = true;
        metadata.freePreviewSeconds = freePreviewSeconds;
      }
      if (hasCode) {
        metadata.studioFiles = {
          html: studioFiles.html,
          css: studioFiles.css,
          js: studioFiles.js,
        };
      }

      const payload: PostInput = {
        title: title.trim(),
        content: effectiveContent,
        prompt: aiPrompt.trim() || undefined,
        tone,
        category,
        thumbnailStyle,
        coverImage: coverImage.trim() || undefined,
        youtubeUrl: youtubeUrl.trim() || undefined,
        status,
        price: parsedPrice,
        isFeatured,
        productType,
        preview: preview.trim() || undefined,
        metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
      };

      const res = initialPost
        ? await api.updatePost(initialPost.id, payload)
        : await api.createPost(payload);

      if (interactiveDirty && compiledHtml.trim()) {
        if (initialPost && loadedInteractiveAssetId) {
          await api.deletePostAsset(initialPost.id, loadedInteractiveAssetId).catch(() => {});
        }
        await api.createPostAsset(res.post.id, {
          assetKind: 'interactive_html',
          label: interactiveLabel.trim() || `${res.post.title} (Playable HTML)`,
          inlineHtml: compiledHtml.trim(),
          mimeType: 'text/html; charset=utf-8',
          isPrimary: true,
        });

        // Also package the source files + compiled play.html into a downloadable ZIP
        if (initialPost) {
          const oldStudioZip = existingAssets.find(
            (a) =>
              a.assetKind === 'download_zip' &&
              a.label.includes('(Source + Playable ZIP)')
          );
          if (oldStudioZip) {
            await api.deletePostAsset(initialPost.id, oldStudioZip.id).catch(() => {});
          }
        }
        const zipPayload = buildStudioZipPayload(studioFiles, compiledHtml.trim(), res.post.title);
        await api
          .createPostAsset(res.post.id, {
            assetKind: 'download_zip',
            label: zipPayload.label,
            fileBase64: zipPayload.base64,
            fileName: zipPayload.fileName,
            mimeType: 'application/zip',
          })
          .catch(() => {
            // Non-fatal if storage bucket rejects zip upload; standalone HTML remains downloadable
          });
      }

      if (pendingFile) {
        const kind = pendingFile.mimeType.startsWith('audio/')
          ? 'audio'
          : pendingFile.mimeType.startsWith('image/')
          ? 'image'
          : 'download_zip';
        await api.createPostAsset(res.post.id, {
          assetKind: kind,
          label: pendingFile.fileName,
          fileBase64: pendingFile.base64,
          fileName: pendingFile.fileName,
          mimeType: pendingFile.mimeType,
        });
      }

      notify(
        initialPost
          ? 'Product updated'
          : productType === 'article'
          ? 'Article published'
          : 'Product published',
        `"${res.post.title}" has been saved.`,
        'success'
      );
      onSaved(res.post);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save post.');
    } finally {
      setSubmitting(false);
    }
  };

  const DOCK_TABS: Array<{
    id: StudioTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: boolean;
  }> = [
    { id: 'write', label: 'Write', icon: PenLine },
    { id: 'code', label: 'Code Studio', icon: Code2, badge: hasCode },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={initialPost ? 'Edit Post' : 'New Post'}
      className="composer-shell bento-view-enter flex flex-col"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Single Flat 3-Column Grid Dock Bar (never shifts when typing) */}
      <header
        className="grid h-10 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b px-2.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        {/* Left: Back only */}
        <div className="flex items-center justify-start">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors hover:bg-[var(--bg-muted)] disabled:opacity-50"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowLeft className="h-3 w-3" />
            <span>Back</span>
          </button>
        </div>

        {/* Center: 2 Flat Underline Tabs (always dead-center) */}
        <nav aria-label="Composer sections" className="flex h-full items-stretch gap-1">
          {DOCK_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectTab(tab.id)}
                className="relative inline-flex cursor-pointer items-center gap-1.5 px-2.5 text-[11px] font-medium transition-colors"
                style={{
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="h-3 w-3" />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className="h-1 w-1 rounded-full"
                    style={{ backgroundColor: 'var(--accent-brand)' }}
                  />
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-1.5 bottom-0 h-[1.5px]"
                    style={{ backgroundColor: 'var(--text-primary)' }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Calm Monochrome Ink Publish / Save */}
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={submitting}
            className="inline-flex h-6 cursor-pointer items-center rounded-[5px] px-2.5 text-[11px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--text-inverse)',
            }}
          >
            <span>{submitting ? 'Saving…' : initialPost ? 'Save' : 'Publish'}</span>
          </button>
        </div>
      </header>

      {/* Error banner */}
      {error && (
        <div
          className="flex items-center justify-between border-b px-4 py-2 text-xs font-medium"
          style={{
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            borderColor: 'rgba(239, 68, 68, 0.25)',
            color: 'var(--status-error)',
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="cursor-pointer p-0.5"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Keep both panels mounted so switching preserves scroll & live game state */}
      <div className={activeTab === 'write' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
        <ComposerWriteTab
          productType={productType}
          title={title}
          content={content}
          tone={tone}
          category={category}
          status={status}
          genre={genre}
          coverImage={coverImage}
          showCoverUrlInput={showCoverUrlInput}
          galleryImages={galleryImages}
          thumbnailStyle={thumbnailStyle}
          youtubeUrl={youtubeUrl}
          isPaid={isPaid}
          price={price}
          freePreviewSeconds={freePreviewSeconds}
          preview={preview}
          gameUrl={gameUrl}
          pendingFile={pendingFile}
          existingAssets={existingAssets}
          loadingAssets={loadingAssets}
          isFeatured={isFeatured}
          canUseAi={canUseAi}
          showAiDrawer={showAiDrawer}
          aiPrompt={aiPrompt}
          generating={generating}
          onChangeProductType={setProductType}
          onChangeTitle={setTitle}
          onChangeContent={setContent}
          onChangeTone={setTone}
          onChangeCategory={setCategory}
          onChangeStatus={setStatus}
          onChangeGenre={setGenre}
          onChangeCoverImage={setCoverImage}
          onToggleCoverUrlInput={() => setShowCoverUrlInput((v) => !v)}
          onCoverFileChange={handleImageFileChange}
          onGalleryFileChange={handleGalleryFileChange}
          onRemoveGalleryImage={(idx) =>
            setGalleryImages((prev) => prev.filter((_, i) => i !== idx))
          }
          onChangeThumbnailStyle={setThumbnailStyle}
          onChangeYoutubeUrl={setYoutubeUrl}
          onChangeIsPaid={setIsPaid}
          onChangePrice={setPrice}
          onChangeFreePreviewSeconds={setFreePreviewSeconds}
          onChangePreview={setPreview}
          onChangeGameUrl={setGameUrl}
          onProtectedAssetFileChange={handleProtectedAssetFileChange}
          onClearPendingFile={() => setPendingFile(null)}
          onDeleteExistingAsset={(id) => void handleDeleteExistingAsset(id)}
          onChangeIsFeatured={setIsFeatured}
          onToggleAiDrawer={() => setShowAiDrawer((v) => !v)}
          onChangeAiPrompt={setAiPrompt}
          onAiGenerate={(override) => handleAiGenerate(override)}
        />
      </div>

      <div className={activeTab === 'code' ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'hidden'}>
        <CodeStudioPanel
          title={title}
          postBody={content}
          productType={productType}
          files={studioFiles}
          canUseAi={canUseAi}
          onChangeFiles={handleStudioFilesChange}
          onSuggestTitle={(suggested) => {
            if (!title.trim()) setTitle(suggested);
          }}
          onCaptureCover={handleCaptureCover}
          onNotify={notify}
        />
      </div>
    </div>
  );
}
