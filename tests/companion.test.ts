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
} from '../server/services/entitlements.ts';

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
