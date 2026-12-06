import { Router } from 'express';
import { repository } from '../db/repository.ts';
import {
  createPostAsset,
  deletePostAsset,
  listPostAssets,
  normalizeAssetKind,
  prepareSandboxedHtmlDocument,
  resolveEntitledAssetAccess,
  verifyAssetFrameToken,
} from '../services/assets.ts';
import { hasPermission, requirePermission } from '../services/rbac.ts';
import { optionalAuth, requireAuth } from '../services/session.ts';

export const assetsRouter = Router();

/**
 * Lists asset descriptors attached to a product. Never exposes signed URLs,
 * storage paths, or inline HTML bundles — callers must request `/access`
 * which enforces server-side entitlement.
 */
assetsRouter.get('/post/:id/assets', optionalAuth, async (req, res) => {
  try {
    const post = await repository.getPostById(
      req.params.id,
      req.authUser?.id,
      req.authUser?.role
    );
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    if (post.status === 'private' && !hasPermission(req.authUser?.role, 'posts:view_private')) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    const locked = Boolean(post.isPreview);
    const assets = await listPostAssets(post.id, locked);
    res.json({ assets, locked });
  } catch (err) {
    console.error('GET /api/post/:id/assets error:', err);
    res.status(500).json({ error: 'Failed to load product assets.' });
  }
});

/**
 * Server-enforced entitlement gate for paid product files & interactive bundles.
 * Non-owners of paid products always receive 403.
 */
assetsRouter.get('/post/:id/asset/:assetId/access', optionalAuth, async (req, res) => {
  try {
    const post = await repository.getPostById(
      req.params.id,
      req.authUser?.id,
      req.authUser?.role
    );
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    if (post.status === 'private' && !hasPermission(req.authUser?.role, 'posts:view_private')) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    if (post.isPreview) {
      res.status(403).json({
        error: 'Unlock this product to access its interactive files and downloads.',
      });
      return;
    }

    const access = await resolveEntitledAssetAccess(post.id, req.params.assetId);
    if (!access) {
      res.status(404).json({ error: 'Product asset not found.' });
      return;
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.json(access);
  } catch (err) {
    console.error('GET /api/post/:id/asset/:assetId/access error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to unlock product asset.',
    });
  }
});

/**
 * Serves an entitled interactive HTML5 bundle over real HTTP using a single-use,
 * 60-second HMAC token issued by `/access`. Burning the token on first read
 * prevents copied iframe URLs from being reopened in another browser tab.
 */
assetsRouter.get('/asset-frame/:token', async (req, res) => {
  try {
    const verified = verifyAssetFrameToken(req.params.token, { consume: true });
    if (!verified) {
      res.status(403).type('text/plain').send('Asset link expired or already used. Reload the product inside Companion.');
      return;
    }

    const access = await resolveEntitledAssetAccess(verified.postId, verified.assetId);
    if (!access || !access.html) {
      res.status(404).type('text/plain').send('Interactive bundle not found.');
      return;
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https: blob:; style-src 'unsafe-inline' https: blob:; img-src data: blob: https:; media-src data: blob: https:; font-src data: https:; connect-src https: data: blob:; worker-src blob:;"
    );
    res.send(prepareSandboxedHtmlDocument(access.html));
  } catch (err) {
    console.error('GET /api/asset-frame/:token error:', err);
    res.status(500).type('text/plain').send('Unable to render interactive bundle.');
  }
});

/** Attach an interactive HTML5 bundle or protected file to a product (admin/manager). */
assetsRouter.post(
  '/post/:id/assets',
  requireAuth,
  requirePermission('posts:update'),
  async (req, res) => {
    try {
      const existing = await repository.getPostById(
        req.params.id,
        req.authUser?.id,
        req.authUser?.role
      );
      if (!existing) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }

      const asset = await createPostAsset({
        postId: existing.id,
        userId: req.authUser!.id,
        assetKind: normalizeAssetKind(req.body?.assetKind),
        label: String(req.body?.label || '').trim(),
        inlineHtml: typeof req.body?.inlineHtml === 'string' ? req.body.inlineHtml : undefined,
        fileBase64: typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64 : undefined,
        fileName: typeof req.body?.fileName === 'string' ? req.body.fileName : undefined,
        mimeType: typeof req.body?.mimeType === 'string' ? req.body.mimeType : undefined,
        isPrimary: Boolean(req.body?.isPrimary),
      });

      res.status(201).json({ success: true, asset });
    } catch (err) {
      console.error('POST /api/post/:id/assets error:', err);
      const message = err instanceof Error ? err.message : 'Failed to upload product asset.';
      res.status(400).json({ error: message });
    }
  }
);

assetsRouter.delete(
  '/post/:id/asset/:assetId',
  requireAuth,
  requirePermission('posts:delete'),
  async (req, res) => {
    try {
      const removed = await deletePostAsset(req.params.id, req.params.assetId);
      if (!removed) {
        res.status(404).json({ error: 'Product asset not found.' });
        return;
      }
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/post/:id/asset/:assetId error:', err);
      res.status(500).json({ error: 'Failed to remove product asset.' });
    }
  }
);
