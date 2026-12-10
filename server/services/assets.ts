/**
 * @file server/services/assets.ts
 * Protected product asset storage, single-use HMAC iframe token signing, and
 * sandboxed HTML5 document preparation (including 20s preview lock timers).
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import crypto from 'node:crypto';
import {
  getProductAssetsBucket,
  getSignedUrlTtlSeconds,
  isSupabaseConfigured,
} from '../config/env.ts';
import { localStore, type StoredProductAsset } from '../db/localStore.ts';
import { getSupabaseClient } from '../db/supabase.ts';
import type {
  ProductAssetAccess,
  ProductAssetKind,
  ProductAssetSummary,
} from '../../src/types/index.ts';

export const PRODUCT_ASSET_KINDS: readonly ProductAssetKind[] = [
  'interactive_html',
  'download_zip',
  'audio',
  'image',
  'external_bundle',
];

const MAX_INLINE_HTML_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_UPLOAD_FILE_BYTES = 4 * 1024 * 1024; // 4 MB (fits within 6 MB JSON body limit)
const FRAME_TOKEN_TTL_SECONDS = 60;
const EPHEMERAL_ASSET_SECRET = crypto.randomBytes(32).toString('hex');

// Single-use burn registry for frame tokens so copied URLs cannot be reopened in a browser.
const consumedFrameTokenIds = new Map<string, number>(); // jti -> expSec

function pruneConsumedTokens(nowSec: number): void {
  if (consumedFrameTokenIds.size < 200) return;
  for (const [jti, exp] of consumedFrameTokenIds.entries()) {
    if (exp < nowSec) consumedFrameTokenIds.delete(jti);
  }
}

function getAssetSigningSecret(): string {
  const configured = (process.env.SESSION_SECRET || '').trim();
  if (configured.length >= 16) return configured;
  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  if (supabaseKey.length >= 16) {
    return crypto
      .createHmac('sha256', 'companion-asset-frame-v1')
      .update(supabaseKey)
      .digest('hex');
  }
  return EPHEMERAL_ASSET_SECRET;
}

/**
 * Signs a short-lived single-use HMAC token for `/api/asset-frame/:token`.
 * When `previewSeconds` is provided, the rendered iframe enforces a timed glimpse.
 */
export function signAssetFrameToken(
  postId: string,
  assetId: string,
  ttlSeconds = FRAME_TOKEN_TTL_SECONDS,
  previewSeconds?: number
): string {
  const exp = Math.floor(Date.now() / 1000) + Math.max(15, Math.min(300, ttlSeconds));
  const jti = crypto.randomBytes(12).toString('hex');
  const clampedPreview =
    typeof previewSeconds === 'number' && Number.isFinite(previewSeconds) && previewSeconds > 0
      ? Math.max(5, Math.min(60, Math.round(previewSeconds)))
      : undefined;
  const payload = Buffer.from(
    JSON.stringify({
      postId,
      assetId,
      exp,
      jti,
      ...(clampedPreview ? { previewSeconds: clampedPreview } : {}),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAssetSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

/**
 * Verifies a single-use HMAC frame token, optionally burning its `jti` on first read.
 */
export function verifyAssetFrameToken(
  token: string,
  options: { consume?: boolean } = {}
): { postId: string; assetId: string; exp: number; previewSeconds?: number } | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getAssetSigningSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      postId?: string;
      assetId?: string;
      exp?: number;
      jti?: string;
      previewSeconds?: number;
    };
    if (
      typeof parsed.postId !== 'string' ||
      typeof parsed.assetId !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp < nowSec) return null;
    if (parsed.jti) {
      pruneConsumedTokens(nowSec);
      if (consumedFrameTokenIds.has(parsed.jti)) return null;
      if (options.consume) {
        consumedFrameTokenIds.set(parsed.jti, parsed.exp);
      }
    }
    return {
      postId: parsed.postId,
      assetId: parsed.assetId,
      exp: parsed.exp,
      previewSeconds:
        typeof parsed.previewSeconds === 'number' && parsed.previewSeconds > 0
          ? parsed.previewSeconds
          : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Wraps an interactive HTML5 bundle with sandbox shims (storage, Web Audio
 * unlock, Neural TTS bridge, error banner) and an optional timed preview lock.
 */
export function prepareSandboxedHtmlDocument(
  rawHtml: string,
  options: { previewSeconds?: number } = {}
): string {
  const hasBody = /<body[\s>]/i.test(rawHtml) && /<\/body>/i.test(rawHtml);
  const unclosedStyle = /<style[\s>]/i.test(rawHtml) && !/<\/style>/i.test(rawHtml);
  if (unclosedStyle || !hasBody) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:24px;color:#374151;background:#f9fafb;margin:0}div{max-width:520px;margin:32px auto;padding:20px;border-radius:10px;border:1px solid #e5e7eb;background:#fff}h2{margin:0 0 8px;font-size:16px;color:#b91c1c}p{margin:0;font-size:13px;line-height:1.5}</style></head><body><div><h2>Incomplete Interactive Bundle</h2><p>This older HTML5 bundle was truncated before <code>&lt;/body&gt;</code> when generated. Regenerate this product with <code>npm run ai:studio</code> or AI Writer to get a complete, verified build.</p></div></body></html>`;
  }
  const previewLockScript =
    typeof options.previewSeconds === 'number' && options.previewSeconds > 0
      ? `<script>(function(){var ms=${Math.round(options.previewSeconds * 1000)};setTimeout(function(){try{if(window.parent&&window.parent!==window){window.parent.postMessage({type:'companion:preview-ended'},'*');}}catch(_){}try{document.body.innerHTML='<div style="height:100vh;display:grid;place-items:center;background:#07090D;color:#F3F5F8;font-family:system-ui,sans-serif;text-align:center;padding:24px"><div><h2 style="margin:0 0 8px;font-size:18px">Free Preview Ended</h2><p style="margin:0;color:#94a3b8;font-size:13px">Unlock the full experience to keep playing.</p></div></div>';}catch(_){}},ms);})();</script>`
      : '';
  const scrollbarStyle = `<style>*{scrollbar-width:thin;scrollbar-color:rgba(148,163,184,0.28) transparent}*::-webkit-scrollbar{width:5px;height:5px}*::-webkit-scrollbar-button{display:none;width:0;height:0}*::-webkit-scrollbar-track{background:transparent}*::-webkit-scrollbar-thumb{background:rgba(148,163,184,0.25);border-radius:9999px}*::-webkit-scrollbar-thumb:hover{background:rgba(148,163,184,0.48)}</style>`;
  const shim =
    `${scrollbarStyle}${previewLockScript}<script>(function(){try{void window.localStorage}catch(_){var m={};var s={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}}};try{Object.defineProperty(window,'localStorage',{value:s});Object.defineProperty(window,'sessionStorage',{value:s})}catch(__){}}var NativeAC=window.AudioContext||window.webkitAudioContext;if(NativeAC){var ctxs=[];var WrappedAC=function(){var inst=arguments.length?new NativeAC(arguments[0]):new NativeAC();ctxs.push(inst);return inst;};WrappedAC.prototype=NativeAC.prototype;try{window.AudioContext=WrappedAC;window.webkitAudioContext=WrappedAC;}catch(__){}var unlockAudio=function(){for(var i=0;i<ctxs.length;i++){try{if(ctxs[i]&&ctxs[i].state==='suspended')ctxs[i].resume();}catch(__){}}};window.addEventListener('pointerdown',unlockAudio,{capture:true,passive:true});window.addEventListener('keydown',unlockAudio,{capture:true,passive:true});}if(window.parent&&window.parent!==window){var fakeSynth={speaking:false,pending:false,paused:false,getVoices:function(){return[]},cancel:function(){this.speaking=false;window.parent.postMessage({type:'companion:tts',action:'cancel'},'*')},pause:function(){this.paused=true;window.parent.postMessage({type:'companion:tts',action:'cancel'},'*')},resume:function(){this.paused=false},speak:function(u){var t=typeof u==='string'?u:(u&&u.text?String(u.text):'');if(!t.trim())return;this.speaking=true;window.parent.postMessage({type:'companion:tts',action:'speak',text:t,lang:u&&u.lang?String(u.lang):'',rate:u&&typeof u.rate==='number'?u.rate:1},'*');if(u&&typeof u.onend==='function'){setTimeout(function(){fakeSynth.speaking=false;try{u.onend()}catch(_){}},Math.min(4000,Math.max(800,t.length*65)))}}};try{Object.defineProperty(window,'speechSynthesis',{value:fakeSynth,configurable:true})}catch(__){}if(typeof window.SpeechSynthesisUtterance==='undefined'){window.SpeechSynthesisUtterance=function(t){this.text=t||'';this.lang='';this.rate=1;this.pitch=1;this.volume=1}}}window.addEventListener('error',function(e){if(!document.body||document.body.innerText.trim())return;var d=document.createElement('div');d.style.cssText='font-family:system-ui,sans-serif;padding:16px;color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;margin:16px;font-size:13px;';d.textContent='Interactive module error: '+(e.message||'Script failed to initialize.');document.body.appendChild(d);});})();</script>`;
  if (/<head[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<head([^>]*)>/i, `<head$1>${shim}`);
  }
  if (/<html[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<html([^>]*)>/i, `<html$1><head>${shim}</head>`);
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${shim}</head><body>${rawHtml}</body></html>`;
}

let assetsTableCache: boolean | null = null;

export function normalizeAssetKind(value: unknown): ProductAssetKind {
  const raw = String(value ?? '').toLowerCase().trim();
  return (PRODUCT_ASSET_KINDS as readonly string[]).includes(raw)
    ? (raw as ProductAssetKind)
    : 'interactive_html';
}

export function computeSha256(input: Buffer | string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 80);
  return cleaned || 'asset.bin';
}

function mapAssetSummary(
  row: {
    id: string;
    post_id: string;
    asset_kind: string;
    label: string;
    mime_type: string;
    size_bytes: number;
    sha256?: string | null;
    is_primary: boolean;
    created_at: string;
  },
  locked: boolean
): ProductAssetSummary {
  return {
    id: String(row.id),
    postId: String(row.post_id),
    assetKind: normalizeAssetKind(row.asset_kind),
    label: String(row.label),
    mimeType: String(row.mime_type || 'application/octet-stream'),
    sizeBytes: Number(row.size_bytes || 0),
    sha256: row.sha256 ? String(row.sha256) : undefined,
    isPrimary: Boolean(row.is_primary),
    locked,
    createdAt: String(row.created_at),
  };
}

/** Probes once whether the product_assets migration has been applied. */
export async function supportsAssetsTable(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  if (assetsTableCache !== null) return assetsTableCache;
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('product_assets').select('id').limit(1);
    if (!error) {
      assetsTableCache = true;
      return true;
    }
    const msg = String(error.message || '').toLowerCase();
    if (error.code === '42P01' || msg.includes('product_assets') || msg.includes('does not exist')) {
      assetsTableCache = false;
      return false;
    }
    return false;
  } catch {
    return false;
  }
}

export async function listPostAssets(
  postId: string,
  locked: boolean
): Promise<ProductAssetSummary[]> {
  if (isSupabaseConfigured()) {
    if (!(await supportsAssetsTable())) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('product_assets')
      .select('id, post_id, asset_kind, label, mime_type, size_bytes, sha256, is_primary, created_at')
      .eq('post_id', postId)
      .order('is_primary', { ascending: false })
      .order('created_at', { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => mapAssetSummary(row, locked));
  }

  return localStore.productAssets
    .filter((a) => a.post_id === postId)
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((row) => mapAssetSummary(row, locked));
}

export interface CreatePostAssetInput {
  postId: string;
  userId: string;
  assetKind: ProductAssetKind;
  label: string;
  inlineHtml?: string;
  fileBase64?: string;
  fileName?: string;
  mimeType?: string;
  isPrimary?: boolean;
}

export async function createPostAsset(input: CreatePostAssetInput): Promise<ProductAssetSummary> {
  const assetKind = normalizeAssetKind(input.assetKind);
  const label = String(input.label || '').trim().slice(0, 160);
  if (!label) {
    throw new Error('Asset label is required.');
  }

  const bucket = getProductAssetsBucket();
  let storagePath: string | null = null;
  let inlineHtml: string | null = null;
  let localBase64: string | null = null;
  let mimeType = String(input.mimeType || '').trim();
  let sizeBytes = 0;
  let sha256 = '';

  if (input.inlineHtml && input.inlineHtml.trim()) {
    const html = input.inlineHtml.trim();
    const buf = Buffer.from(html, 'utf8');
    if (buf.byteLength > MAX_INLINE_HTML_BYTES) {
      throw new Error('Interactive HTML bundle exceeds the 2 MB limit.');
    }
    mimeType = mimeType || 'text/html; charset=utf-8';
    sizeBytes = buf.byteLength;
    sha256 = computeSha256(buf);

    // Prefer Private Supabase Storage for uploaded HTML games so Postgres stays
    // lightweight; fall back to inline_html if the bucket is unavailable.
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const safeName = sanitizeFileName(`${label}.html`);
      const objectPath = `${input.postId}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(objectPath, buf, {
          contentType: 'text/html; charset=utf-8',
          upsert: false,
        });
      if (!uploadError) {
        storagePath = objectPath;
      } else {
        inlineHtml = html;
      }
    } else {
      inlineHtml = html;
    }
  } else if (input.fileBase64 && input.fileBase64.trim()) {
    const stripped = input.fileBase64.replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(stripped, 'base64');
    if (buf.byteLength === 0) {
      throw new Error('Uploaded file is empty.');
    }
    if (buf.byteLength > MAX_UPLOAD_FILE_BYTES) {
      throw new Error('Uploaded file exceeds the 4 MB limit.');
    }
    mimeType = mimeType || 'application/octet-stream';
    sizeBytes = buf.byteLength;
    sha256 = computeSha256(buf);

    const safeName = sanitizeFileName(input.fileName || `${assetKind}.bin`);
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const objectPath = `${input.postId}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(objectPath, buf, {
          contentType: mimeType,
          upsert: false,
        });
      if (uploadError) {
        throw new Error(
          `Private storage upload failed (${uploadError.message}). Ensure bucket "${bucket}" exists.`
        );
      }
      storagePath = objectPath;
    } else {
      localBase64 = buf.toString('base64');
      storagePath = `local://${input.postId}/${safeName}`;
    }
  } else {
    throw new Error('Provide either inlineHtml or a file upload.');
  }

  const isPrimary = Boolean(input.isPrimary);

  if (isSupabaseConfigured()) {
    if (!(await supportsAssetsTable())) {
      throw new Error(
        'Product assets table is not ready. Run supabase/migrations/20261206_product_assets.sql in Supabase first.'
      );
    }
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('product_assets')
      .insert({
        post_id: input.postId,
        asset_kind: assetKind,
        label,
        storage_bucket: bucket,
        storage_path: storagePath,
        inline_html: inlineHtml,
        mime_type: mimeType,
        size_bytes: sizeBytes,
        sha256,
        is_primary: isPrimary,
        created_by: input.userId,
      })
      .select('id, post_id, asset_kind, label, mime_type, size_bytes, sha256, is_primary, created_at')
      .single();
    if (error) throw error;
    return mapAssetSummary(data, false);
  }

  const nowIso = new Date().toISOString();
  const stored: StoredProductAsset = {
    id: localStore.nextId(),
    post_id: input.postId,
    asset_kind: assetKind,
    label,
    storage_bucket: bucket,
    storage_path: storagePath,
    inline_html: inlineHtml,
    local_base64: localBase64,
    mime_type: mimeType,
    size_bytes: sizeBytes,
    sha256,
    is_primary: isPrimary,
    created_by: input.userId,
    created_at: nowIso,
    updated_at: nowIso,
  };
  localStore.productAssets.push(stored);
  return mapAssetSummary(stored, false);
}

/**
 * Generates an entitled access payload (short-lived signed URL for Private
 * Supabase Storage objects, or inline HTML for self-contained bundles).
 * Caller MUST verify entitlement before calling this function.
 */
export async function resolveEntitledAssetAccess(
  postId: string,
  assetId: string
): Promise<ProductAssetAccess | null> {
  const ttl = getSignedUrlTtlSeconds();

  if (isSupabaseConfigured()) {
    if (!(await supportsAssetsTable())) return null;
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('product_assets')
      .select('id, post_id, asset_kind, label, storage_bucket, storage_path, inline_html, mime_type, sha256')
      .eq('id', assetId)
      .eq('post_id', postId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;

    const kind = normalizeAssetKind(data.asset_kind);

    if (kind === 'interactive_html') {
      let html = data.inline_html ? String(data.inline_html) : '';
      if (!html && data.storage_path) {
        const bucket = String(data.storage_bucket || getProductAssetsBucket());
        const { data: downloaded, error: dlErr } = await supabase.storage
          .from(bucket)
          .download(String(data.storage_path));
        if (dlErr || !downloaded) {
          throw new Error(dlErr?.message || 'Unable to load interactive game bundle from storage.');
        }
        html = await downloaded.text();
      }
      if (!html) return null;
      const frameToken = signAssetFrameToken(postId, String(data.id), FRAME_TOKEN_TTL_SECONDS);
      return {
        assetId: String(data.id),
        assetKind: kind,
        label: String(data.label),
        mimeType: String(data.mime_type || 'text/html; charset=utf-8'),
        sha256: data.sha256 ? String(data.sha256) : undefined,
        accessType: 'inline_html',
        html,
        expiresIn: FRAME_TOKEN_TTL_SECONDS,
        renderUrl: `/api/asset-frame/${encodeURIComponent(frameToken)}`,
      };
    }

    if (data.inline_html) {
      const frameToken = signAssetFrameToken(postId, String(data.id), FRAME_TOKEN_TTL_SECONDS);
      return {
        assetId: String(data.id),
        assetKind: kind,
        label: String(data.label),
        mimeType: String(data.mime_type || 'text/html; charset=utf-8'),
        sha256: data.sha256 ? String(data.sha256) : undefined,
        accessType: 'inline_html',
        html: String(data.inline_html),
        expiresIn: FRAME_TOKEN_TTL_SECONDS,
        renderUrl: `/api/asset-frame/${encodeURIComponent(frameToken)}`,
      };
    }

    if (data.storage_path) {
      const bucket = String(data.storage_bucket || getProductAssetsBucket());
      const { data: signed, error: signErr } = await supabase.storage
        .from(bucket)
        .createSignedUrl(String(data.storage_path), ttl, {
          download: data.asset_kind === 'download_zip' ? String(data.label) : undefined,
        });
      if (signErr || !signed?.signedUrl) {
        throw new Error(signErr?.message || 'Unable to generate signed asset URL.');
      }
      return {
        assetId: String(data.id),
        assetKind: normalizeAssetKind(data.asset_kind),
        label: String(data.label),
        mimeType: String(data.mime_type || 'application/octet-stream'),
        sha256: data.sha256 ? String(data.sha256) : undefined,
        accessType: 'signed_url',
        url: signed.signedUrl,
        expiresIn: ttl,
      };
    }

    return null;
  }

  const stored = localStore.productAssets.find((a) => a.id === assetId && a.post_id === postId);
  if (!stored) return null;

  if (stored.inline_html) {
    const frameToken = signAssetFrameToken(postId, stored.id, FRAME_TOKEN_TTL_SECONDS);
    return {
      assetId: stored.id,
      assetKind: stored.asset_kind,
      label: stored.label,
      mimeType: stored.mime_type,
      sha256: stored.sha256 ?? undefined,
      accessType: 'inline_html',
      html: stored.inline_html,
      expiresIn: FRAME_TOKEN_TTL_SECONDS,
      renderUrl: `/api/asset-frame/${encodeURIComponent(frameToken)}`,
    };
  }

  if (stored.local_base64) {
    return {
      assetId: stored.id,
      assetKind: stored.asset_kind,
      label: stored.label,
      mimeType: stored.mime_type,
      sha256: stored.sha256 ?? undefined,
      accessType: 'signed_url',
      url: `data:${stored.mime_type};base64,${stored.local_base64}`,
      expiresIn: ttl,
    };
  }

  return null;
}

export async function deletePostAsset(postId: string, assetId: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    if (!(await supportsAssetsTable())) return false;
    const supabase = getSupabaseClient();
    const { data: existing } = await supabase
      .from('product_assets')
      .select('id, storage_bucket, storage_path')
      .eq('id', assetId)
      .eq('post_id', postId)
      .maybeSingle();
    if (!existing) return false;

    if (existing.storage_path) {
      const bucket = String(existing.storage_bucket || getProductAssetsBucket());
      await supabase.storage.from(bucket).remove([String(existing.storage_path)]).catch(() => {});
    }

    const { error } = await supabase
      .from('product_assets')
      .delete()
      .eq('id', assetId)
      .eq('post_id', postId);
    if (error) throw error;
    return true;
  }

  const idx = localStore.productAssets.findIndex((a) => a.id === assetId && a.post_id === postId);
  if (idx === -1) return false;
  localStore.productAssets.splice(idx, 1);
  return true;
}
