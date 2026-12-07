import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Code2,
  Eye,
  FileArchive,
  Gamepad2,
  GraduationCap,
  FileText,
  Sparkles,
  Trash2,
  Upload,
  Video,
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
} from '../../types/index.ts';
import { POST_CATEGORIES, POST_TONES, THUMBNAIL_STYLES } from '../../utils/posts.ts';
import { PRODUCT_TYPE_META, PRODUCT_TYPE_ORDER } from '../../utils/products.ts';
import { isAdmin } from '../../utils/roles.ts';
import { BentoSelect } from '../ui/BentoSelect.tsx';
import { extractYouTubeId } from '../../utils/youtube.ts';
import { MarkdownContent } from '../ui/MarkdownContent.tsx';
import { YouTubeEmbed } from './YouTubeEmbed.tsx';

const PRODUCT_TYPE_ICONS: Record<ProductType, React.ComponentType<{ className?: string }>> = {
  article: FileText,
  lesson: GraduationCap,
  game: Gamepad2,
};

/**
 * Injects a lightweight capture listener into the admin's local game preview
 * iframe so we can grab a crisp thumbnail from either an HTML5 <canvas> OR
 * standard HTML/CSS/SVG DOM games (via SVG foreignObject -> offscreen canvas).
 */
function buildCapturePreviewHtml(rawHtml: string): string {
  const captureScript = `<script>(function(){function drawFit(src,sw,sh){var ow=960,oh=540;var c=document.createElement('canvas');c.width=ow;c.height=oh;var ctx=c.getContext('2d');var bg=getComputedStyle(document.body).backgroundColor||'#0f172a';ctx.fillStyle=(bg==='rgba(0, 0, 0, 0)'||bg==='transparent')?'#0f172a':bg;ctx.fillRect(0,0,ow,oh);var scale=Math.min(ow/sw,oh/sh);var dw=Math.round(sw*scale),dh=Math.round(sh*scale);var dx=Math.round((ow-dw)/2),dy=Math.round((oh-dh)/2);ctx.drawImage(src,0,0,sw,sh,dx,dy,dw,dh);var url=c.toDataURL('image/webp',0.88);return(!url||url==='data:,')?c.toDataURL('image/png'):url;}function captureDom(onDone,onErr){try{var sw=Math.max(document.documentElement.scrollWidth||0,document.documentElement.clientWidth||0,800);var sh=Math.max(document.documentElement.scrollHeight||0,document.documentElement.clientHeight||0,450);sw=Math.min(sw,1600);sh=Math.min(sh,1600);var clone=document.documentElement.cloneNode(true);var scripts=clone.querySelectorAll('script');for(var i=0;i<scripts.length;i++)scripts[i].remove();var serialized=new XMLSerializer().serializeToString(clone);var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+sw+'" height="'+sh+'"><foreignObject width="100%" height="100%">'+serialized+'</foreignObject></svg>';var img=new Image();img.onload=function(){try{onDone(drawFit(img,sw,sh));}catch(e){onErr(e);}};img.onerror=function(e){onErr(e);};img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);}catch(e){onErr(e);}}function snap(auto){var list=Array.prototype.slice.call(document.querySelectorAll('canvas')).filter(function(c){return c.width>0&&c.height>0;});if(list.length){list.sort(function(a,b){return(b.width*b.height)-(a.width*a.height);});try{var c0=list[0];var url=drawFit(c0,c0.width,c0.height);if(url&&url.length>120){window.parent.postMessage({type:auto?'companion:canvas-auto':'companion:canvas-captured',dataUrl:url},'*');return;}}catch(_){}}captureDom(function(url){if(url&&url.length>120){window.parent.postMessage({type:auto?'companion:canvas-auto':'companion:canvas-captured',dataUrl:url},'*');}},function(err){if(!auto)window.parent.postMessage({type:'companion:canvas-error',message:String(err)},'*');});}window.addEventListener('message',function(e){if(e.data&&e.data.type==='companion:capture-canvas')snap(false);});window.addEventListener('load',function(){setTimeout(function(){snap(true);},1200);});})();</script>`;
  if (/<\/body>/i.test(rawHtml)) {
    return rawHtml.replace(/<\/body>/i, `${captureScript}</body>`);
  }
  return `${rawHtml}${captureScript}`;
}

interface PostCreatorModalProps {
  open: boolean;
  initialPost?: Post | null;
  onClose: () => void;
  onSaved: (post: Post) => void;
}

export function PostCreatorModal({
  open,
  initialPost,
  onClose,
  onSaved,
}: PostCreatorModalProps) {
  const { notify } = useNotifications();
  const { user } = useAuth();
  // AI is an admin-only privilege; managers publish manually.
  const canUseAi = isAdmin(user);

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
  const [productType, setProductType] = useState<ProductType>('article');
  const [preview, setPreview] = useState('');
  const [gameUrl, setGameUrl] = useState('');
  const [genre, setGenre] = useState('');
  const [interactiveHtml, setInteractiveHtml] = useState('');
  const [interactiveLabel, setInteractiveLabel] = useState('');
  const [pendingFile, setPendingFile] = useState<{
    fileName: string;
    mimeType: string;
    base64: string;
  } | null>(null);
  const [existingAssets, setExistingAssets] = useState<ProductAssetSummary[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [loadedInteractiveAssetId, setLoadedInteractiveAssetId] = useState<string | null>(null);
  const [interactiveDirty, setInteractiveDirty] = useState(false);

  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);
  const coverImageRef = useRef(coverImage);
  coverImageRef.current = coverImage;

  const capturePreviewSrcDoc = useMemo(
    () => (interactiveHtml.trim() ? buildCapturePreviewHtml(interactiveHtml) : ''),
    [interactiveHtml]
  );

  useEffect(() => {
    if (!open) return;
    const handleMessage = (event: MessageEvent) => {
      if (!previewFrameRef.current || event.source !== previewFrameRef.current.contentWindow) return;
      const msg = event.data as { type?: string; dataUrl?: string } | null;
      if (!msg?.type) return;
      if (msg.type === 'companion:canvas-captured' && typeof msg.dataUrl === 'string') {
        setCoverImage(msg.dataUrl);
        notify('Thumbnail captured', 'Game canvas snapshot set as the cover image.', 'success');
      } else if (
        msg.type === 'companion:canvas-auto' &&
        typeof msg.dataUrl === 'string' &&
        !coverImageRef.current.trim()
      ) {
        setCoverImage(msg.dataUrl);
      } else if (msg.type === 'companion:canvas-error') {
        notify(
          'Thumbnail capture blocked',
          'This bundle uses external images that restrict snapshot export. Upload a cover screenshot manually.',
          'info'
        );
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [open, notify]);
  const [generating, setGenerating] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setPreviewMode(false);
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
      setAiPrompt(initialPost.prompt || '');
      setProductType(initialPost.productType || 'article');
      setPreview(initialPost.preview || '');
      setGameUrl(
        typeof initialPost.metadata?.gameUrl === 'string' ? initialPost.metadata.gameUrl : ''
      );
      setGenre(typeof initialPost.metadata?.genre === 'string' ? initialPost.metadata.genre : '');
      setInteractiveHtml('');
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
            try {
              const access = await api.getPostAssetAccess(initialPost.id, primaryInteractive.id);
              if (!cancelled && access.html) {
                setInteractiveHtml(access.html);
                setInteractiveLabel(primaryInteractive.label);
                setLoadedInteractiveAssetId(primaryInteractive.id);
                setInteractiveDirty(false);
              }
            } catch {
              // Keep asset listed even if preview fetch fails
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
      setAiPrompt('');
      setProductType('article');
      setPreview('');
      setGameUrl('');
      setGenre('');
      setInteractiveHtml('');
      setInteractiveLabel('');
      setLoadedInteractiveAssetId(null);
      setInteractiveDirty(false);
      setPendingFile(null);
      setExistingAssets([]);
      setLoadingAssets(false);
    }
  }, [open, initialPost]);

  if (!open) return null;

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

  const handleInteractiveFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Interactive HTML file must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setInteractiveHtml(reader.result);
        setInteractiveLabel(file.name.replace(/\.html?$/i, ''));
        setInteractiveDirty(true);
        setError('');
      }
    };
    reader.readAsText(file);
  };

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

  const handleDeleteExistingAsset = async (assetId: string) => {
    if (!initialPost) return;
    try {
      await api.deletePostAsset(initialPost.id, assetId);
      setExistingAssets((prev) => prev.filter((a) => a.id !== assetId));
      if (loadedInteractiveAssetId === assetId) {
        setLoadedInteractiveAssetId(null);
        setInteractiveHtml('');
        setInteractiveLabel('');
        setInteractiveDirty(false);
      }
      notify('Asset removed', 'Protected file detached from this product.', 'info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove asset.');
    }
  };

  const handleAiGenerate = async () => {
    if (!aiPrompt.trim()) {
      setError('Describe a topic or brief for the AI writer first.');
      return;
    }
    setGenerating(true);
    setError('');
    try {
      const draft = await api.aiGenerateDraft({ prompt: aiPrompt.trim(), tone });
      setTitle(draft.title);
      setContent(draft.content);
      if (draft.category) setCategory(draft.category);
      setShowAiDrawer(false);
      notify('Draft generated', 'Review and refine your essay before publishing.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate AI draft.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setError('Please enter both a headline and essay body.');
      return;
    }
    const parsedPrice = isPaid ? Math.max(0.5, parseFloat(price) || 0) : 0;

    setSubmitting(true);
    setError('');
    try {
      const metadata: ProductMetadata = {};
      if (gameUrl.trim()) metadata.gameUrl = gameUrl.trim();
      if (genre.trim()) metadata.genre = genre.trim();
      if (galleryImages.length > 0) metadata.galleryImages = galleryImages.slice(0, 4);
      if (interactiveHtml.trim() || existingAssets.some((a) => a.assetKind === 'interactive_html')) {
        metadata.hasInteractive = true;
      }

      const payload: PostInput = {
        title: title.trim(),
        content: content.trim(),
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

      if (interactiveDirty && interactiveHtml.trim()) {
        if (initialPost && loadedInteractiveAssetId) {
          await api.deletePostAsset(initialPost.id, loadedInteractiveAssetId).catch(() => {});
        }
        await api.createPostAsset(res.post.id, {
          assetKind: 'interactive_html',
          label: interactiveLabel.trim() || `${res.post.title} (Interactive)`,
          inlineHtml: interactiveHtml.trim(),
          mimeType: 'text/html; charset=utf-8',
          isPrimary: true,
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

  const validYoutubePreview = extractYouTubeId(youtubeUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="composer-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-6 py-4"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div>
            <h2
              id="composer-title"
              className="font-serif text-xl font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              {initialPost ? 'Edit Product' : 'Publish to the Store'}
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Articles, lesson packs, and games share one catalogue, paywall, and library.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canUseAi && (
              <button
                type="button"
                onClick={() => setShowAiDrawer((v) => !v)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-opacity hover:opacity-80"
                style={{
                  borderColor: showAiDrawer ? 'var(--accent-brand)' : 'var(--border-hairline)',
                  color: showAiDrawer ? 'var(--accent-brand)' : 'var(--text-primary)',
                }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>AI Writer</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPreviewMode((v) => !v)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-opacity hover:opacity-80"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{previewMode ? 'Edit' : 'Preview'}</span>
            </button>
            <button
              type="button"
              aria-label="Close composer"
              onClick={onClose}
              className="cursor-pointer rounded-md p-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {showAiDrawer && (
            <div
              className="rounded-lg border p-4"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Companion AI Editorial Assistant
                </span>
                <div className="flex items-center gap-1">
                  {POST_TONES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTone(t)}
                      className="cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors"
                      style={{
                        backgroundColor: tone === t ? 'var(--accent-ink)' : 'transparent',
                        color: tone === t ? 'var(--text-inverse)' : 'var(--text-secondary)',
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Describe your essay topic, e.g. How spaced repetition accelerates language study"
                  className="flex-1 rounded-md border px-3 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={handleAiGenerate}
                  disabled={generating}
                  className="cursor-pointer rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--accent-brand)',
                    color: '#FFFFFF',
                  }}
                >
                  {generating ? 'Drafting…' : 'Generate Draft'}
                </button>
              </div>
            </div>
          )}

          {previewMode ? (
            <div className="space-y-4">
              <h1 className="font-serif text-3xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                {title || 'Untitled Edition'}
              </h1>
              {validYoutubePreview && <YouTubeEmbed url={youtubeUrl} title={title} />}
              <MarkdownContent content={content || 'Start writing to preview your article…'} enableDropCap />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Headline
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter a clear, compelling title"
                  className="mt-1.5 w-full rounded-md border px-3.5 py-2.5 font-serif text-lg outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Body (Markdown supported)
                </label>
                <textarea
                  required
                  rows={8}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write your essay using ## headings, > pull quotes, lists, and #hashtags..."
                  className="mt-1.5 w-full rounded-md border px-3.5 py-3 text-sm leading-relaxed outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Product type
                </label>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {PRODUCT_TYPE_ORDER.map((type) => {
                    const Icon = PRODUCT_TYPE_ICONS[type];
                    const meta = PRODUCT_TYPE_META[type];
                    const active = productType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setProductType(type)}
                        aria-pressed={active}
                        className="flex cursor-pointer flex-col items-center gap-1.5 rounded-md border py-2.5 text-xs font-semibold transition-colors"
                        style={{
                          backgroundColor: active ? meta.accent : 'var(--bg-canvas)',
                          borderColor: active ? meta.accent : 'var(--border-hairline)',
                          color: active ? '#FFFFFF' : 'var(--text-primary)',
                        }}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{meta.plural}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {(productType === 'game' || productType === 'lesson') && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      External playable URL (https, optional)
                    </label>
                    <input
                      type="url"
                      value={gameUrl}
                      onChange={(e) => setGameUrl(e.target.value)}
                      placeholder="https://play.example.com/iqra-level-1"
                      className="mt-1.5 w-full rounded-md border px-3 py-2 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Badge / Genre (optional)
                    </label>
                    <input
                      type="text"
                      value={genre}
                      onChange={(e) => setGenre(e.target.value)}
                      placeholder="e.g. Iqra Animation, Short English, Arcade"
                      className="mt-1.5 w-full rounded-md border px-3 py-2 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Protected Interactive HTML5 Bundle & Private Storage File Upload */}
              <div
                className="space-y-3 rounded-lg border p-3.5"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    <Code2 className="h-3.5 w-3.5" />
                    <span>Protected Interactive Bundle &amp; Downloads (buyers only)</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <label
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold"
                      style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
                    >
                      <Upload className="h-3 w-3" />
                      <span>Load .html</span>
                      <input
                        type="file"
                        accept=".html,.htm,text/html"
                        onChange={handleInteractiveFileChange}
                        className="hidden"
                      />
                    </label>
                    <label
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold"
                      style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
                    >
                      <FileArchive className="h-3 w-3" />
                      <span>Attach ZIP / Audio</span>
                      <input
                        type="file"
                        accept=".zip,.mp3,.wav,.ogg,.pdf,application/zip,application/x-zip-compressed,audio/*"
                        onChange={handleProtectedAssetFileChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={interactiveHtml}
                  onChange={(e) => {
                    setInteractiveHtml(e.target.value);
                    setInteractiveDirty(true);
                  }}
                  placeholder={
                    loadingAssets
                      ? 'Loading existing interactive bundle…'
                      : 'Load your compiled .html game/lesson file above or paste self-contained HTML5/Canvas/SVG code…'
                  }
                  className="w-full rounded-md border px-3 py-2 font-mono text-[11px] leading-relaxed outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />

                {capturePreviewSrcDoc && (
                  <div
                    className="overflow-hidden rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <div
                      className="flex items-center justify-between gap-2 border-b px-3 py-2"
                      style={{ borderColor: 'var(--border-hairline)' }}
                    >
                      <span className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Live Game Preview (auto-captures thumbnail)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          previewFrameRef.current?.contentWindow?.postMessage(
                            { type: 'companion:capture-canvas' },
                            '*'
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-80"
                        style={{
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--accent-brand)',
                        }}
                      >
                        <Camera className="h-3 w-3" />
                        <span>Capture Thumbnail</span>
                      </button>
                    </div>
                    <iframe
                      ref={previewFrameRef}
                      title="Game thumbnail preview"
                      srcDoc={capturePreviewSrcDoc}
                      sandbox="allow-scripts allow-forms"
                      className="h-56 w-full border-0 bg-white"
                    />
                  </div>
                )}

                {pendingFile && (
                  <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    <span>Ready to upload to private storage: <strong>{pendingFile.fileName}</strong></span>
                    <button
                      type="button"
                      onClick={() => setPendingFile(null)}
                      className="cursor-pointer underline"
                    >
                      Remove
                    </button>
                  </div>
                )}

                {loadingAssets && (
                  <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Loading attached files (.html, .zip, audio)…
                  </p>
                )}

                {existingAssets.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Attached protected assets ({existingAssets.length})
                    </p>
                    {existingAssets.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between rounded border px-2.5 py-1.5 text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <span className="truncate">
                          {a.label} <span style={{ color: 'var(--text-secondary)' }}>({a.assetKind})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteExistingAsset(a.id)}
                          className="cursor-pointer p-1"
                          style={{ color: 'var(--status-error)' }}
                          aria-label={`Delete ${a.label}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Teaser for locked buyers (optional)
                </label>
                <textarea
                  rows={2}
                  value={preview}
                  onChange={(e) => setPreview(e.target.value)}
                  placeholder="A short hook shown before purchase…"
                  className="mt-1.5 w-full rounded-md border px-3 py-2 text-xs leading-relaxed outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
                <p className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Leave blank to auto-generate a ~320-character excerpt. The server never sends the full
                  body to readers who have not unlocked it.
                </p>
              </div>

              {/* Category & Visibility */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Category
                  </label>
                  <BentoSelect
                    ariaLabel="Category"
                    shape="rounded"
                    value={category}
                    onChange={(next) => setCategory(next)}
                    options={POST_CATEGORIES.map((c) => ({
                      value: c,
                      label: c,
                    }))}
                    className="mt-1.5 h-10 w-full"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Visibility
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    {(['public', 'private'] as PostStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatus(st)}
                        className="flex-1 cursor-pointer rounded-md border py-2 text-xs font-semibold capitalize"
                        style={{
                          backgroundColor: status === st ? 'var(--accent-ink)' : 'var(--bg-canvas)',
                          borderColor: 'var(--border-hairline)',
                          color: status === st ? 'var(--text-inverse)' : 'var(--text-primary)',
                        }}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Cover Media & Gradient Fallback */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Cover Image
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowCoverUrlInput((v) => !v)}
                      className="cursor-pointer text-[11px] font-semibold hover:underline"
                      style={{ color: 'var(--accent-brand)' }}
                    >
                      {showCoverUrlInput ? 'Hide URL field' : 'Paste image URL'}
                    </button>
                  </div>

                  {coverImage.trim() ? (
                    <div
                      className="bento-well mt-1.5 overflow-hidden p-2"
                    >
                      <div className="relative overflow-hidden rounded-xl">
                        <img
                          src={coverImage}
                          alt="Cover preview"
                          className="h-28 w-full object-cover"
                        />
                        <span
                          className="bento-pill absolute top-2 left-2 backdrop-blur-md"
                          style={{
                            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {coverImage.startsWith('data:') ? 'Uploaded · Ready' : 'Custom Cover'}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <label
                          className="bento-btn-soft h-7 cursor-pointer px-3 text-[11px]"
                        >
                          <Upload className="h-3 w-3" />
                          <span>Replace</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleImageFileChange}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setCoverImage('')}
                          className="bento-btn-soft h-7 cursor-pointer px-3 text-[11px]"
                          style={{ color: 'var(--status-error)' }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label
                      className="bento-well mt-1.5 flex h-24 cursor-pointer flex-col items-center justify-center gap-1.5 border-dashed px-3 text-center transition-opacity hover:opacity-85"
                    >
                      <Upload className="h-4 w-4" style={{ color: 'var(--accent-brand)' }} />
                      <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Upload Cover Image
                      </span>
                      <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        PNG, JPG, or WebP · 16:9 recommended
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleImageFileChange}
                        className="hidden"
                      />
                    </label>
                  )}

                  {showCoverUrlInput && (
                    <input
                      type="url"
                      value={coverImage.startsWith('data:') ? '' : coverImage}
                      onChange={(e) => setCoverImage(e.target.value)}
                      placeholder="https://example.com/cover.jpg"
                      className="bento-input mt-2 w-full px-3 py-2 text-xs"
                    />
                  )}

                  {/* Multi-screenshot preview gallery (up to 4) */}
                  <div className="mt-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Preview screenshots ({galleryImages.length}/4)
                      </span>
                      {galleryImages.length < 4 && (
                        <label
                          className="cursor-pointer text-[11px] font-semibold underline"
                          style={{ color: 'var(--accent-brand)' }}
                        >
                          + Add screenshots
                          <input
                            type="file"
                            multiple
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleGalleryFileChange}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                    {galleryImages.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {galleryImages.map((img, idx) => (
                          <div
                            key={idx}
                            className="relative h-12 w-18 overflow-hidden rounded border"
                            style={{ borderColor: 'var(--border-hairline)' }}
                          >
                            <img src={img} alt={`Gallery ${idx + 1}`} className="h-full w-full object-cover" />
                            <button
                              type="button"
                              aria-label={`Remove screenshot ${idx + 1}`}
                              onClick={() =>
                                setGalleryImages((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="absolute top-0.5 right-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Fallback Cover Style
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    {THUMBNAIL_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        title={st.label}
                        onClick={() => setThumbnailStyle(st.id)}
                        className={`h-9 flex-1 cursor-pointer rounded-md bg-gradient-to-br ${st.gradientClass} ${
                          thumbnailStyle === st.id ? 'ring-2 ring-offset-2' : 'opacity-75 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* YouTube & Pricing */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    <Video className="h-3.5 w-3.5" />
                    <span>Companion YouTube URL (optional)</span>
                  </label>
                  <input
                    type="text"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=..."
                    className="mt-1.5 w-full rounded-md border px-3 py-2 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Access &amp; PayPal Pricing
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsPaid(false)}
                      className="cursor-pointer rounded-md border px-3 py-2 text-xs font-semibold"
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
                      onClick={() => setIsPaid(true)}
                      className="cursor-pointer rounded-md border px-3 py-2 text-xs font-semibold"
                      style={{
                        backgroundColor: isPaid ? 'var(--paypal-blue)' : 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: isPaid ? '#FFFFFF' : 'var(--text-primary)',
                      }}
                    >
                      Paid (PayPal)
                    </button>
                    {isPaid && (
                      <input
                        type="number"
                        step="0.50"
                        min="0.50"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        aria-label="Price in USD"
                        className="w-24 rounded-md border px-2.5 py-2 font-mono text-xs tabular-nums outline-none"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    )}
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                />
                <span>Feature this product as the Lead Story on the front page</span>
              </label>
            </>
          )}

          {error && (
            <p className="text-xs font-medium" style={{ color: 'var(--status-error)' }}>
              {error}
            </p>
          )}
        </form>

        {/* Footer */}
        <div
          className="flex items-center justify-end gap-3 border-t px-6 py-4"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="cursor-pointer rounded-md border px-4 py-2 text-xs font-semibold"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="cursor-pointer rounded-md px-5 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
          >
            {submitting ? 'Saving…' : initialPost ? 'Save Changes' : 'Publish Product'}
          </button>
        </div>
      </div>
    </div>
  );
}
