import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  estimateReadingTime,
  formatCount,
  formatPrice,
  stripMarkdownExcerpt,
} from '../src/utils/format.ts';
import { canManagePosts, isAdmin, isManager, normalizeRole } from '../src/utils/roles.ts';
import { hasPermission } from '../server/services/rbac.ts';
import { repository } from '../server/db/repository.ts';
import {
  attachYouTubeFallback,
  extractYouTubeId,
  isSafeHttpUrl,
  normalizeImageUrl,
  normalizeYouTubeUrl,
  stripYouTubeFallback,
} from '../src/utils/youtube.ts';
import {
  revokeSessionToken,
  signSessionToken,
  verifySessionToken,
} from '../server/services/session.ts';
import {
  buildProductPreview,
  canViewFullContent,
  normalizeProductType,
  sanitizeMetadataForPreview,
} from '../server/services/entitlements.ts';
import {
  computeSha256,
  createPostAsset,
  deletePostAsset,
  listPostAssets,
  normalizeAssetKind,
  resolveEntitledAssetAccess,
  signAssetFrameToken,
  verifyAssetFrameToken,
} from '../server/services/assets.ts';
import {
  buildTtsCacheKey,
  detectTextLanguage,
  normalizeSpeechRate,
  resolveNeuralVoice,
} from '../server/services/tts.ts';
import {
  calculateDiscountedPrice,
  createCoupon,
  deleteCoupon,
  normalizeCouponCode,
  validateCoupon,
} from '../server/services/coupons.ts';
import { generatePayPalQrDataUrl } from '../server/services/paypal.ts';

describe('Editorial Formatting Utilities', () => {
  it('formats prices cleanly', () => {
    assert.equal(formatPrice(0), 'Free');
    assert.equal(formatPrice(-5), 'Free');
    assert.equal(formatPrice(9.5), '$9.50');
  });

  it('formats compact counts', () => {
    assert.equal(formatCount(42), '42');
    assert.equal(formatCount(1500), '1.5K');
    assert.equal(formatCount(2_300_000), '2.3M');
  });

  it('estimates reading time and strips markdown for excerpts', () => {
    assert.equal(estimateReadingTime('short essay'), '1 min read');
    const excerpt = stripMarkdownExcerpt('# Heading\n\n**Bold** [Link](https://example.com) #tag');
    assert.equal(excerpt, 'Heading Bold Link');
  });
});

describe('Role-Based Access Control Helpers', () => {
  it('normalizes roles safely to admin, manager, or reader', () => {
    assert.equal(normalizeRole('ADMIN'), 'admin');
    assert.equal(normalizeRole('manager'), 'manager');
    assert.equal(normalizeRole('unknown'), 'reader');
    assert.equal(normalizeRole(null), 'reader');
  });

  it('enforces post management permissions', () => {
    assert.equal(isAdmin({ role: 'admin' }), true);
    assert.equal(isManager({ role: 'manager' }), true);
    assert.equal(canManagePosts({ role: 'admin' }), true);
    assert.equal(canManagePosts({ role: 'manager' }), true);
    assert.equal(canManagePosts({ role: 'reader' }), false);
    assert.equal(canManagePosts(null), false);
  });

  it('gives managers editorial CRUD but never AI, users, or analytics', () => {
    assert.equal(hasPermission('manager', 'posts:create'), true);
    assert.equal(hasPermission('manager', 'posts:update'), true);
    assert.equal(hasPermission('manager', 'posts:delete'), true);
    assert.equal(hasPermission('manager', 'ai:chat'), false);
    assert.equal(hasPermission('manager', 'ai:generate'), false);
    assert.equal(hasPermission('manager', 'users:manage'), false);
    assert.equal(hasPermission('manager', 'analytics:read'), false);
  });

  it('gives admins the full permission set including AI and user management', () => {
    for (const permission of [
      'posts:create',
      'posts:update',
      'posts:delete',
      'ai:chat',
      'ai:generate',
      'users:read',
      'users:manage',
      'analytics:read',
    ] as const) {
      assert.equal(hasPermission('admin', permission), true, `admin should have ${permission}`);
    }
    assert.equal(hasPermission('reader', 'ai:chat'), false);
    assert.equal(hasPermission('reader', 'posts:create'), false);
  });
});

describe('YouTube & Safe URL Validation', () => {
  it('extracts and normalizes YouTube IDs across URL formats', () => {
    assert.equal(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(
      extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s'),
      'dQw4w9WgXcQ'
    );
    assert.equal(
      normalizeYouTubeUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ'),
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
    assert.equal(extractYouTubeId('https://evil.example/watch?v=dQw4w9WgXcQ'), null);
  });

  it('attaches and strips YouTube fallback markers cleanly', () => {
    const withMarker = attachYouTubeFallback('Hello world', 'https://youtu.be/dQw4w9WgXcQ');
    const stripped = stripYouTubeFallback(withMarker);
    assert.equal(stripped.content, 'Hello world');
    assert.equal(stripped.youtubeUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  it('blocks unsafe javascript: and SVG data URIs in image/link validation', () => {
    assert.equal(isSafeHttpUrl('https://github.com/Saboor-Hamedi/companion-desktop'), true);
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(normalizeImageUrl('javascript:alert(1)'), null);
    assert.equal(normalizeImageUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
    assert.equal(normalizeImageUrl('/src/assets/images/cover.jpg'), '/src/assets/images/cover.jpg');
  });
});

describe('Session Token Signing & Revocation', () => {
  it('signs, verifies, rejects tampering, and revokes tokens', () => {
    const token = signSessionToken('user-123', 'admin');
    const verified = verifySessionToken(token);
    assert.ok(verified);
    assert.equal(verified.sub, 'user-123');
    assert.equal(verified.role, 'admin');

    // Tampered token must fail verification
    const tampered = `${token.slice(0, -4)}xxxx`;
    assert.equal(verifySessionToken(tampered), null);

    // Revoked token must fail verification immediately
    revokeSessionToken(token);
    assert.equal(verifySessionToken(token), null);
  });
});

describe('Product Entitlements (server-enforced paywall)', () => {
  it('normalizes unknown product types to article', () => {
    assert.equal(normalizeProductType('lesson'), 'lesson');
    assert.equal(normalizeProductType('GAME'), 'game');
    assert.equal(normalizeProductType('podcast'), 'article');
    assert.equal(normalizeProductType(undefined), 'article');
  });

  it('lets free products be read by anyone', () => {
    assert.equal(
      canViewFullContent({ price: 0, hasPurchased: false, isAuthor: false, role: 'reader' }),
      true
    );
  });

  it('withholds paid bodies until purchased, authored, or managed', () => {
    const base = { price: 9.5, hasPurchased: false, isAuthor: false, role: 'reader' as const };
    assert.equal(canViewFullContent(base), false);
    assert.equal(canViewFullContent({ ...base, hasPurchased: true }), true);
    assert.equal(canViewFullContent({ ...base, isAuthor: true }), true);
    assert.equal(canViewFullContent({ ...base, role: 'manager' }), true);
    assert.equal(canViewFullContent({ ...base, role: 'admin' }), true);
    assert.equal(canViewFullContent({ ...base, role: undefined }), false);
  });

  it('prefers an author-written teaser and otherwise derives a bounded excerpt', () => {
    assert.equal(buildProductPreview('Full body text', 'Custom hook'), 'Custom hook');
    const derived = buildProductPreview('word '.repeat(200));
    assert.ok(derived.length <= 321, 'derived preview must stay bounded');
    assert.ok(derived.endsWith('…'), 'derived preview should be trimmed with an ellipsis');
  });

  it('strips buyer-only URLs from metadata while preserving safe public badges', () => {
    const sanitized = sanitizeMetadataForPreview({
      gameUrl: 'https://secret.example.com/paid-game',
      genre: 'Iqra Animation',
      demoUrl: 'https://demo.example.com/preview',
      secretKey: 'should-not-leak',
    });
    assert.ok(sanitized);
    assert.equal(sanitized.gameUrl, undefined);
    assert.equal(sanitized.secretKey, undefined);
    assert.equal(sanitized.genre, 'Iqra Animation');
    assert.equal(sanitized.demoUrl, 'https://demo.example.com/preview');
    assert.equal(sanitized.hasInteractive, true);
  });
});

describe('Protected Product Assets & Single-Use Frame Tokens', () => {
  it('normalizes asset kinds safely', () => {
    assert.equal(normalizeAssetKind('download_zip'), 'download_zip');
    assert.equal(normalizeAssetKind('AUDIO'), 'audio');
    assert.equal(normalizeAssetKind('unknown'), 'interactive_html');
  });

  it('stores, hashes, resolves, burns single-use frame tokens, and deletes protected assets', async () => {
    const postId = '10000000-0000-4000-8000-000000000001';
    const html = '<!doctype html><html><body><h1>Iqra Level 1</h1></body></html>';
    const created = await createPostAsset({
      postId,
      userId: '00000000-0000-4000-8000-000000000001',
      assetKind: 'interactive_html',
      label: 'Iqra Interactive Test',
      inlineHtml: html,
      isPrimary: true,
    });

    assert.equal(created.assetKind, 'interactive_html');
    assert.equal(created.sha256, computeSha256(html));
    assert.ok(created.sizeBytes > 0);

    const listedLocked = await listPostAssets(postId, true);
    const match = listedLocked.find((a) => a.id === created.id);
    assert.ok(match);
    assert.equal(match.locked, true);

    const access = await resolveEntitledAssetAccess(postId, created.id);
    assert.ok(access);
    assert.equal(access.accessType, 'inline_html');
    assert.equal(access.html, html);
    assert.ok(access.renderUrl?.startsWith('/api/asset-frame/'));

    const token = signAssetFrameToken(postId, created.id, 60);
    const verified = verifyAssetFrameToken(token, { consume: true });
    assert.deepEqual(verified && { postId: verified.postId, assetId: verified.assetId }, {
      postId,
      assetId: created.id,
    });
    // Single-use: second read must be rejected
    assert.equal(verifyAssetFrameToken(token, { consume: true }), null);
    assert.equal(verifyAssetFrameToken(`${token}tampered`), null);

    const deleted = await deletePostAsset(postId, created.id);
    assert.equal(deleted, true);
  });
});

describe('Neural Text-to-Speech Helpers', () => {
  it('detects English, Arabic, Persian, and Indonesian and resolves neural voices', () => {
    assert.equal(detectTextLanguage('Good morning, how are you?'), 'en-US');
    assert.equal(detectTextLanguage('السلام عليكم'), 'ar-SA');
    assert.equal(detectTextLanguage('سلام چطوری؟'), 'fa-IR');
    assert.equal(detectTextLanguage('Cara belajar bahasa dengan cepat'), 'id-ID');

    assert.equal(resolveNeuralVoice(undefined, undefined, 'Hello'), 'en-US-AvaMultilingualNeural');
    assert.equal(resolveNeuralVoice(undefined, 'ar-SA', ''), 'ar-SA-HamedNeural');
    assert.equal(
      resolveNeuralVoice('en-US-AndrewMultilingualNeural', 'en-US', 'Hi'),
      'en-US-AndrewMultilingualNeural'
    );
    assert.equal(resolveNeuralVoice('invalid-voice', 'en-US', 'Hi'), 'en-US-AvaMultilingualNeural');
  });

  it('normalizes speech rates and computes deterministic cache keys', () => {
    assert.equal(normalizeSpeechRate(1), '+0%');
    assert.equal(normalizeSpeechRate(1.25), '+25%');
    assert.equal(normalizeSpeechRate(0.85), '-15%');
    assert.equal(normalizeSpeechRate(5), '+80%');
    assert.equal(
      buildTtsCacheKey('en-US-AvaMultilingualNeural', '+0%', 'Hello'),
      buildTtsCacheKey('en-US-AvaMultilingualNeural', '+0%', 'Hello')
    );
  });
});

describe('Promo Coupons & PayPal QR Helpers', () => {
  it('normalizes coupon codes and computes discounted prices safely', () => {
    assert.equal(normalizeCouponCode(' launch50! '), 'LAUNCH50');
    assert.equal(calculateDiscountedPrice(10, 50), 5);
    assert.equal(calculateDiscountedPrice(10, 100), 0);
    assert.equal(calculateDiscountedPrice(0.6, 50), 0.5); // PayPal minimum
  });

  it('creates, validates, and deletes promo coupons in local-preview mode', async () => {
    const created = await createCoupon({
      code: 'TEST50',
      discountPercent: 50,
      maxUses: 5,
      createdBy: '00000000-0000-4000-8000-000000000001',
    });
    assert.equal(created.code, 'TEST50');
    const valid = await validateCoupon('test50', 10);
    assert.equal(valid.valid, true);
    assert.equal(valid.finalPrice, 5);
    const removed = await deleteCoupon(created.id);
    assert.equal(removed, true);
  });

  it('generates an offline PNG QR Data URL for PayPal checkout links', async () => {
    const qr = await generatePayPalQrDataUrl('https://www.sandbox.paypal.com/checkoutnow?token=ABC123');
    assert.ok(qr?.startsWith('data:image/png;base64,'));
    assert.equal(await generatePayPalQrDataUrl('javascript:alert(1)'), null);
  });

  it('recovers pending purchase amounts and coupon codes from repository storage', async () => {
    const userId = '00000000-0000-4000-8000-000000000099';
    const postId = '10000000-0000-4000-8000-000000000001';
    const orderId = 'PP-TEST-RECOVER-1';

    await repository.upsertPurchaseAndTransaction({
      userId,
      postId,
      amount: 4.5,
      currency: 'USD',
      status: 'pending',
      paypalOrderId: orderId,
      note: 'Coupon SAVE50',
    });

    const recovered = await repository.findPendingPurchaseByOrderId(orderId, userId, postId);
    assert.deepEqual(recovered, { expectedAmount: 4.5, couponCode: 'SAVE50' });
  });

  it('syncs bookmarks and returns unified user library in one call', async () => {
    const userId = '00000000-0000-4000-8000-000000000088';
    const postId = '10000000-0000-4000-8000-000000000001';

    const added = await repository.toggleBookmark(userId, postId);
    assert.equal(added.isBookmarked, true);
    assert.ok(added.ids.includes(postId));

    const lib = await repository.getUserLibrary(userId, 'reader');
    assert.ok(lib.savedIds.includes(postId));
    assert.equal(lib.authored.length, 0);

    const removed = await repository.toggleBookmark(userId, postId);
    assert.equal(removed.isBookmarked, false);
    assert.equal(removed.ids.includes(postId), false);
  });

  it('revokes post access immediately when a PayPal refund/reversal arrives', async () => {
    const userId = '00000000-0000-4000-8000-000000000077';
    const postId = '10000000-0000-4000-8000-000000000001';
    const orderId = 'PP-REFUND-ORDER-1';
    const captureId = 'CAP-REFUND-1';

    await repository.upsertPurchaseAndTransaction({
      userId,
      postId,
      amount: 9.99,
      currency: 'USD',
      status: 'completed',
      paypalOrderId: orderId,
      paypalCaptureId: captureId,
    });

    const before = await repository.getPostById(postId, userId, 'reader');
    assert.equal(before?.hasPurchased, true);

    const rev = await repository.revokePurchaseByPayPalIds({
      orderId,
      captureId,
      reason: 'PAYMENT.CAPTURE.REFUNDED',
    });
    assert.equal(rev.revoked, true);

    const after = await repository.getPostById(postId, userId, 'reader');
    assert.equal(after?.hasPurchased, false);
  });
});

describe('Tauri 2.0 Cross-Platform Desktop Packaging Integrity', () => {
  const rootDir = path.resolve(process.cwd());

  it('keeps package.json, tauri.conf.json, and Cargo.toml versions in sync', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    const tauriConf = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8')
    );
    const cargoToml = fs.readFileSync(path.join(rootDir, 'src-tauri', 'Cargo.toml'), 'utf8');
    const cargoVersionMatch = cargoToml.match(/^version\s*=\s*"([^"]+)"/m);

    assert.ok(pkg.version, 'package.json version must be defined');
    assert.equal(tauriConf.version, pkg.version, 'tauri.conf.json version must match package.json');
    assert.equal(
      cargoVersionMatch?.[1],
      pkg.version,
      'Cargo.toml version must match package.json'
    );
  });

  it('includes all required desktop icons for Windows, macOS, and Linux bundles', () => {
    const tauriConf = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8')
    );
    for (const relIcon of tauriConf.bundle.icon as string[]) {
      const fullPath = path.join(rootDir, 'src-tauri', relIcon);
      assert.equal(fs.existsSync(fullPath), true, `Missing icon asset: src-tauri/${relIcon}`);
    }
  });
});
