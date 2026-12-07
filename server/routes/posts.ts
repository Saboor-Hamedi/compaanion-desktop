import { Router } from 'express';
import { repository } from '../db/repository.ts';
import { hasPermission, requirePermission } from '../services/rbac.ts';
import { isProductType } from '../services/entitlements.ts';
import { optionalAuth, requireAuth } from '../services/session.ts';

export const postsRouter = Router();

postsRouter.get('/me/library', requireAuth, async (req, res) => {
  try {
    const library = await repository.getUserLibrary(req.authUser!.id, req.authUser!.role);
    res.json(library);
  } catch (err) {
    console.error('GET /api/me/library error:', err);
    res.status(500).json({ error: 'Failed to load library.' });
  }
});

postsRouter.post('/post/:id/bookmark', requireAuth, async (req, res) => {
  try {
    const result = await repository.toggleBookmark(req.authUser!.id, req.params.id);
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('POST /api/post/:id/bookmark error:', err);
    res.status(500).json({ error: 'Failed to update bookmark.' });
  }
});

postsRouter.get('/posts', optionalAuth, async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
    const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 15;
    const includePrivate =
      req.query.includePrivate === 'true' &&
      hasPermission(req.authUser?.role, 'posts:view_private');
    const productTypeRaw = typeof req.query.type === 'string' ? req.query.type : undefined;
    const productType =
      productTypeRaw && isProductType(productTypeRaw) ? productTypeRaw : 'all';
    const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : undefined;
    const sort =
      sortRaw === 'price-low' || sortRaw === 'price-high' || sortRaw === 'newest'
        ? sortRaw
        : 'newest';

    const result = await repository.listPosts({
      userId: req.authUser?.id,
      userRole: req.authUser?.role,
      search,
      category,
      cursor,
      limit: Number.isFinite(limit) ? limit : 15,
      includePrivate,
      productType,
      sort,
    });

    res.json(result);
  } catch (err) {
    console.error('GET /api/posts error:', err);
    res.status(500).json({ error: 'Failed to load posts.' });
  }
});

postsRouter.post('/posts', requireAuth, requirePermission('posts:create'), async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const content = String(req.body?.content || '').trim();
    if (!title || !content) {
      res.status(400).json({ error: 'Title and content are required.' });
      return;
    }

    const created = await repository.createPost(req.authUser!.id, {
      title,
      content,
      prompt: req.body?.prompt ? String(req.body.prompt) : undefined,
      tone: req.body?.tone ? String(req.body.tone) : undefined,
      coverImage: req.body?.coverImage ? String(req.body.coverImage) : undefined,
      youtubeUrl: req.body?.youtubeUrl ? String(req.body.youtubeUrl) : undefined,
      category: req.body?.category ? String(req.body.category) : 'Study Notes',
      thumbnailStyle: req.body?.thumbnailStyle ? String(req.body.thumbnailStyle) : undefined,
      status: req.body?.status === 'private' ? 'private' : 'public',
      price: Number(req.body?.price || 0),
      isFeatured: Boolean(req.body?.isFeatured),
      productType: isProductType(req.body?.productType) ? req.body.productType : undefined,
      preview: req.body?.preview !== undefined ? String(req.body.preview) : undefined,
      metadata:
        req.body?.metadata && typeof req.body.metadata === 'object'
          ? req.body.metadata
          : undefined,
    });

    res.status(201).json({ success: true, post: created });
  } catch (err) {
    console.error('POST /api/posts error:', err);
    res.status(500).json({ error: 'Failed to create post.' });
  }
});

postsRouter.get('/post/:id', optionalAuth, async (req, res) => {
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

    res.json(post);
  } catch (err) {
    console.error('GET /api/post/:id error:', err);
    res.status(500).json({ error: 'Failed to load post.' });
  }
});

postsRouter.put('/post/:id', requireAuth, requirePermission('posts:update'), async (req, res) => {
  try {
    const existing = await repository.getPostById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    const updated = await repository.updatePost(req.params.id, {
      title: req.body?.title !== undefined ? String(req.body.title) : undefined,
      content: req.body?.content !== undefined ? String(req.body.content) : undefined,
      prompt: req.body?.prompt !== undefined ? String(req.body.prompt) : undefined,
      tone: req.body?.tone !== undefined ? String(req.body.tone) : undefined,
      coverImage: req.body?.coverImage !== undefined ? String(req.body.coverImage || '') : undefined,
      youtubeUrl: req.body?.youtubeUrl !== undefined ? String(req.body.youtubeUrl || '') : undefined,
      category: req.body?.category !== undefined ? String(req.body.category) : undefined,
      thumbnailStyle:
        req.body?.thumbnailStyle !== undefined ? String(req.body.thumbnailStyle || '') : undefined,
      status:
        req.body?.status !== undefined
          ? req.body.status === 'private'
            ? 'private'
            : 'public'
          : undefined,
      price: req.body?.price !== undefined ? Number(req.body.price) : undefined,
      isFeatured:
        req.body?.isFeatured !== undefined ? Boolean(req.body.isFeatured) : undefined,
      productType: isProductType(req.body?.productType) ? req.body.productType : undefined,
      preview: req.body?.preview !== undefined ? String(req.body.preview) : undefined,
      metadata:
        req.body?.metadata !== undefined && typeof req.body.metadata === 'object'
          ? req.body.metadata
          : undefined,
    });

    res.json({ success: true, post: updated });
  } catch (err) {
    console.error('PUT /api/post/:id error:', err);
    res.status(500).json({ error: 'Failed to update post.' });
  }
});

postsRouter.delete('/post/:id', requireAuth, requirePermission('posts:delete'), async (req, res) => {
  try {
    const existing = await repository.getPostById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    await repository.deletePost(req.params.id);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/post/:id error:', err);
    res.status(500).json({ error: 'Could not delete post right now.' });
  }
});

postsRouter.post('/post/:id/like', requireAuth, async (req, res) => {
  try {
    const result = await repository.toggleLike(req.params.id, req.authUser!.id);
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('POST /api/post/:id/like error:', err);
    res.status(500).json({ error: 'Failed to update like.' });
  }
});
