import React, { useEffect, useState } from 'react';
import { Eye, Gamepad2, GraduationCap, FileText, Sparkles, Upload, Video, X } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { api } from '../../services/api.ts';
import type { Post, PostInput, PostStatus, PostTone, ProductType } from '../../types/index.ts';
import { POST_CATEGORIES, POST_TONES, THUMBNAIL_STYLES } from '../../utils/posts.ts';
import { PRODUCT_TYPE_META, PRODUCT_TYPE_ORDER } from '../../utils/products.ts';
import { isAdmin } from '../../utils/roles.ts';
import { extractYouTubeId } from '../../utils/youtube.ts';
import { MarkdownContent } from '../ui/MarkdownContent.tsx';
import { YouTubeEmbed } from './YouTubeEmbed.tsx';

const PRODUCT_TYPE_ICONS: Record<ProductType, React.ComponentType<{ className?: string }>> = {
  article: FileText,
  lesson: GraduationCap,
  game: Gamepad2,
};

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
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [status, setStatus] = useState<PostStatus>('public');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [price, setPrice] = useState('4.99');
  const [productType, setProductType] = useState<ProductType>('article');
  const [preview, setPreview] = useState('');
  const [gameUrl, setGameUrl] = useState('');

  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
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
    } else {
      setTitle('');
      setContent('');
      setCategory('Study Notes');
      setTone('Professional');
      setThumbnailStyle('solid-dark');
      setCoverImage('');
      setYoutubeUrl('');
      setStatus('public');
      setIsFeatured(false);
      setIsPaid(false);
      setPrice('4.99');
      setAiPrompt('');
      setProductType('article');
      setPreview('');
      setGameUrl('');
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
        metadata: gameUrl.trim() ? { gameUrl: gameUrl.trim() } : undefined,
      };

      const res = initialPost
        ? await api.updatePost(initialPost.id, payload)
        : await api.createPost(payload);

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

              {productType === 'game' && (
                <div>
                  <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Playable build URL (https, optional)
                  </label>
                  <input
                    type="url"
                    value={gameUrl}
                    onChange={(e) => setGameUrl(e.target.value)}
                    placeholder="https://play.example.com/your-game"
                    className="mt-1.5 w-full rounded-md border px-3 py-2 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Buyers get a “Play” button after unlocking. Use a private, signed URL for real builds.
                  </p>
                </div>
              )}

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
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-md border px-3 py-2.5 text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {POST_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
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
                  <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Cover Image URL or Upload
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      type="text"
                      value={coverImage}
                      onChange={(e) => setCoverImage(e.target.value)}
                      placeholder="https://... or upload image"
                      className="min-w-0 flex-1 rounded-md border px-3 py-2 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <label
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleImageFileChange}
                        className="hidden"
                      />
                    </label>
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
