# Companion — Feature & Implementation Contract

> **Read this before building the web or mobile app.**
> This document describes the reference implementation that already exists in this repository
> (React + Express + Supabase + Tauri desktop). Web and phone must reproduce the **same
> behaviour, copy, permissions, and security invariants** described here. Do not simplify or
> "improve" a rule without updating this file and the server together.

Companion is a cross-platform **paid-content store and reading/learning app**. It sells articles,
lesson packs, and games, enforces the paywall on the server, and includes an **admin-only**
DeepSeek RAG tutor. The desktop app is the canonical implementation; the web app is the same
client served over HTTP; the phone app is a wrapper around the same client and API.

---

## 0. Non-negotiable invariants (do not violate)

1. **The server is the security boundary.** Hiding a button is never enough. Every permission and
   every paywall check is enforced in the Express API.
2. **Paid bodies are never sent to a non-owner.** Locked products return a teaser plus
   `isPreview: true`. `GET /api/post/:id` must not leak the full body.
3. **AI is DeepSeek-only and admin-only.** No Gemini, no OpenAI, no template fallback. Managers and
   readers get `403` from every AI route even if they call it directly.
4. **Managers get editorial CRUD only.** No AI, no user management, no analytics.
5. **Server port is fixed at `3000` everywhere.**
6. **Navigation is split by form factor, never a full-width menu header**: a slim **35 px** global
   titlebar (fixed overlay; content scrolls underneath it) on every platform, a **35 px-wide fixed
   full-height activity bar** on desktop/tablet running parallel to the titlebar (L-shaped chrome),
   and a small bottom-centre floating island dock on phones. Primary destinations and
   category/type filters live there, and the activity bar's contextual tabs **never close** when
   switching routes. The titlebar carries **no** Sign-in/account controls — sign-in lives in the
   activity bar (desktop) and the island dock (phone). All chrome is fixed: scrolling (mouse,
   touchpad, keyboard) moves only the page content, never the titlebar, activity bar, dock, or
   the AI composer.
7. **No toast/notification on login or logout.** Screens close silently instead.
8. **Web + mobile + desktop must behave identically.** Same API, same rules, same copy.
9. **Feature-degrade gracefully** if the product migration is missing: treat every row as
   `article`, warn the publisher, never crash.
10. **Do not trust client flags.** `isPreview`, `hasPurchased`, role, and price are decided by the
    server.

---

## 1. Runtime topology

| Layer | What it is |
|---|---|
| API server | Node 20+ Express, TypeScript, `tsx`, listens on `0.0.0.0:3000` |
| Database | Supabase Postgres, accessed **only** by the server with the service-role key |
| Client | React 19 + Vite + Tailwind, talks to `http://localhost:3000` |
| Desktop | Tauri 2.x wrapper loading the same client |
| Web | Same client served/build by Vite behind the Express server |
| Phone | Wrapper (e.g. Capacitor) around the same client + the same API host |

### API base URL resolution (all platforms)

The client resolves the API base like this (`src/services/desktop.ts`):

1. If `VITE_API_BASE_URL` is set, use it.
2. In a Tauri webview (`protocol === 'tauri:'` or `hostname === 'tauri.localhost'`), use
   `http://localhost:3000`.
3. Otherwise use same-origin (`''`), i.e. the server that served the page.

Phone builds must either point at the deployed API via `VITE_API_BASE_URL` **or** ship a reachable
server URL. Do not hardcode `localhost` on a physical device.

**Production builds bake this value at build time.** Vite env vars are compiled into the bundle; a
`.env` file sitting next to a finished desktop app or static `dist/` is never read by the client.
`vite.config.ts` resolves the baked value as: explicit `VITE_API_BASE_URL` (shell / CI secret /
`.env`) → non-localhost `APP_URL` from `.env` → unset (localhost fallback in Tauri, same-origin on
web). A production build with neither prints a loud console warning.

**Two production modes.** (a) *Remote mode* — `VITE_API_BASE_URL` set (GitHub secret): baked into
the bundle and the app talks to the deployed server. (b) *Embedded-server mode* (default; **no URL
needed**) — `scripts/prepare-sidecar.mjs` bundles the Node runtime + an esbuild server bundle + a
build-time `server.env` into the installer's `resources/server/`; at launch `src-tauri/src/embedded_server.rs`
probes port 3000 once and, finding nothing, spawns the bundled server immediately (API-only via
`COMPANION_API_ONLY=true`) and stops it on app exit (extended-length `\\?\` path prefixes are stripped before spawning —
Node 22 on Windows crashes on them). The frontend targets `localhost:3000` inside
Tauri either way, and a dev/remote server that already answers is always reused, never duplicated.
CI writes the sidecar `server.env` from the `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` /
`SESSION_SECRET` secrets; local builds copy the dev `.env`. **Security note:** embedded mode ships
the service-role key inside the installer — anyone who extracts it has full DB access — so treat
embedded installers as trusted-only and prefer remote mode for public distribution.
Release builds enable WebView devtools (F12 / Ctrl+Shift+I) and the embedded server logs
to `embedded-server.log` in the app log directory for field diagnostics.

### Required environment variables (server)

```
PORT=3000
SESSION_SECRET=<at least 16 chars>          # HMAC signing key for sessions
SUPABASE_URL=https://<project>.supabase.co  # EXPO_PUBLIC_SUPABASE_URL also accepted
SUPABASE_SERVICE_ROLE_KEY=<service role key>
SUPABASE_ASSETS_BUCKET=product-assets        # private Storage bucket for paid product files
SIGNED_URL_TTL_SECONDS=300                   # 60..900s TTL for signed asset URLs
APP_URL=https://your-public-app              # used for PayPal return URLs + AI citations
PAYPAL_CLIENT_ID=...
PAYPAL_CLIENT_SECRET=...
PAYPAL_MODE=sandbox | live
PAYPAL_WEBHOOK_ID=...                        # enables cryptographic PayPal webhook verification
COMPANION_DEEPSEEK_AI_FUNCTION=companion-deepseek-ai
USE_SUPABASE_EDGE_FUNCTIONS=true
```

If Supabase is not configured, the server runs in **local-preview mode** with in-memory data.
If PayPal is not configured, payment runs in **preview mode** (see §9).

**How the server finds `.env`:** `server/config/loadEnv.ts` (the first import in `server.ts`) loads
`.env` — and `.env.production` when `NODE_ENV=production` — anchored to the project root (next to
`server.ts` / the bundled `server.js`), not `process.cwd()`. Production launches from any directory
(PM2, systemd, Docker, `node server.js`) therefore behave identically; real environment variables
always override file values, and `.env.production` takes precedence over `.env`. `.env` is
gitignored: on a fresh checkout or host copy it must be recreated from `.env.example` or provided
as host environment variables, otherwise the server silently runs in local-preview mode
(`GET /api/system/status` → `databaseMode: "local-preview"`, seed data only).

---

## 2. Roles & permissions (authoritative)

Three roles: `admin`, `manager`, `reader`. Anything unrecognised normalises to `reader`.

### Permission set (`server/services/rbac.ts`)

```
posts:read, posts:view_private, posts:create, posts:update, posts:delete,
posts:like, posts:purchase, ai:chat, ai:generate,
users:read, users:manage, analytics:read
```

### Role matrix

| Capability | admin | manager | reader |
|---|:---:|:---:|:---:|
| Read public posts | ✅ | ✅ | ✅ |
| Read private/draft posts | ✅ | ✅ | ❌ |
| Create / edit / delete posts | ✅ | ✅ | ❌ |
| Like / purchase | ✅ | ✅ | ✅ |
| AI tutor chat (`ai:chat`) | ✅ | ❌ | ❌ |
| AI writing (`ai:generate`) | ✅ | ❌ | ❌ |
| Manage users (`users:*`) | ✅ | ❌ | ❌ |
| Analytics (`analytics:read`) | ✅ | ❌ | ❌ |

### Enforcement rules

- `requireAuth` → `401` when there is no valid session.
- `requirePermission(p)` → `403` when the live role lacks `p`.
- The **live role is re-read from the database on every request** (`findProfileById`); a token's
  embedded role is never trusted on its own.
- UI gating is layered on top of, never instead of, server checks.

### UI visibility rules

- **AI Tutor** appears in the bottom nav, footer, and command palette **only for admins**.
- Navigating to `ai` as a non-admin silently redirects to `feed` (no error toast).
- **Settings** appears only when signed in.
- **Publish / Edit / Delete** appears only for managers and admins (`canManagePosts`).
- **AI Writer** inside the post composer is rendered only for admins.
- Settings shows `Manage Users` and `Analytics` sections only for admins.

---

## 3. Authentication & session

### Endpoints (`server/routes/auth.ts`)

| Method | Path | Auth | Behaviour |
|---|---|---|---|
| POST | `/api/auth/register` | public | `{fullName,email,password}`; password ≥ 8; bcrypt cost 12; returns `{token,user}` |
| POST | `/api/auth/login` | public | `{email,password}`; constant-time compare with dummy hash; returns `{token,user}` |
| POST | `/api/auth/logout` | required | revokes current token; returns `{success:true}` |
| GET | `/api/auth/profile` | required | returns `{token,user}` (fresh token) |
| PUT | `/api/auth/profile` | required | `{fullName,avatarUrl}`; returns `{success,token,user}` |
| PUT | `/api/auth/password` | required | `{currentPassword,newPassword}`; new ≥ 8 and different; revokes all sessions |
| DELETE | `/api/auth/account` | required | deletes account; revokes sessions |

Rate limiting: **8 attempts / 15 minutes** per IP (login keyed per IP+email). Lockout returns a
friendly "try again in N minutes" error.

### Session token

- JSON Web Token format, **HS256**, signed with `SESSION_SECRET` (if `SESSION_SECRET` is omitted,
  derives a deterministic key from `SUPABASE_SERVICE_ROLE_KEY` via HMAC-SHA256 so tokens still
  survive server restarts; explicit `SESSION_SECRET` ≥ 16 chars in `.env` always takes priority).
- Payload: `{sub, role, jti, iat, exp}`; TTL **7 days**.
- Server-side revocation registries: `revokedTokenIds` (by `jti`) and `userInvalidatedBefore`
  (by user id), so logout / password change / account deletion invalidate immediately.
- Sent as `Authorization: Bearer <token>`.

### Client session storage

- The session token is persisted in `localStorage` (`companion_session_token`, with cached display
  profile `companion_session_user`) in `src/services/api.ts` so users stay signed in across page
  refreshes, app closes, and server restarts. (On phone, use Capacitor Preferences/Secure Storage
  with the same semantics.)
- On startup, `AuthProvider` restores the cached display user immediately (zero UI flicker) and
  validates the token against `GET /api/auth/profile` to refresh the 7-day JWT and re-sync the
  server-authoritative role.
- Only explicit `401` / `403` responses (or logout, password change, account deletion) clear the
  persisted session — transient network or server-startup errors must **never** log the user out.

### Logout / login UX

- Closing the session must also **close privileged surfaces**: if the route is `settings` or `ai`,
  reset to `feed` and clear the selected post.
- **No toast/notification** is shown on login or logout.
- A logged-out user who tries to like is silently sent to the auth screen.

### Deep links

- `/post/:id` → open that product's detail view.
- `/payment/success?postId=...` → notify "Returned from PayPal…" and reopen the post; if still
  locked, open the PayPal modal.
- `/payment/cancel` → info toast "Checkout canceled".

---

## 4. Product model (the core)

Every catalogue item is a row in `public.posts`, typed as one of `article | lesson | game`.
Purchases, likes, payments, and analytics all reference `post_id`, so one pipeline covers all
product kinds.

### Types (`src/types/index.ts`)

```ts
type ProductType = 'article' | 'lesson' | 'game';
type StoreSort = 'newest' | 'price-low' | 'price-high';

interface ProductMetadata {
  lessonId?: string;        // lesson pack: curriculum lesson to open
  gameUrl?: string;         // game/lesson: https playable build (buyers only; stripped in previews)
  demoUrl?: string;         // optional public preview URL (safe before purchase)
  genre?: string;           // free-form badge, e.g. "Iqra Animation", "Short English", "Arcade Game"
  hasInteractive?: boolean; // true when an interactive HTML5 bundle is attached
  [key: string]: unknown;
}
```

A `Post` additionally carries: `productType` (defaults to `article`), `preview` (author teaser),
`metadata`, and `isPreview` (server-authoritative "body withheld").

### Database schema (`supabase/schema.sql` / migration)

Applies idempotently to an existing database:

```sql
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'article';
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS preview TEXT;
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.posts
  ADD CONSTRAINT posts_product_type_check
  CHECK (product_type IN ('article', 'lesson', 'game'));

CREATE INDEX IF NOT EXISTS idx_posts_product_type ON public.posts(product_type);
CREATE INDEX IF NOT EXISTS idx_posts_product_type_created_at
  ON public.posts(product_type, created_at DESC);
```

Legacy rows become `article`. The migration file is
`supabase/migrations/20261206_products.sql`; `supabase/schema.sql` contains the same block.

### Entitlements — single source of truth (`server/services/entitlements.ts`)

```
canViewFullContent({price, hasPurchased, isAuthor, role}):
  price <= 0                → true (free)
  hasPurchased              → true
  isAuthor                  → true
  role is admin or manager  → true
  otherwise                 → false
```

- `DEFAULT_PREVIEW_LENGTH = 320`.
- `buildProductPreview(content, explicitPreview)`:
  - if the author wrote `preview`, return it verbatim;
  - otherwise return a plain-text excerpt of the content, max **320 characters**.
- `sanitizeMetadataForPreview(metadata)`:
  - strips buyer-only fields (`gameUrl`, etc.) from `metadata` on locked products while keeping
    safe public badges (`genre`, `demoUrl`, `hasInteractive`).
- The repository applies both on **every** list and detail response. The client must never compute
  access; it only displays `isPreview`.

### Protected product assets (`public.product_assets` + Private Storage + Single-Use Frame)

- Paid interactive HTML5 bundles (games, Iqra animations, Short English widgets) and downloadable
  files (`.zip`, `.mp3`, `.wav`, `.pdf`) live in `public.product_assets` (SHA-256 hashed on upload).
  Migration: `supabase/migrations/20261206_product_assets.sql` (also in `supabase/schema.sql`).
- **Storage strategy:**
  - When Supabase is configured, **both** uploaded `.html` bundles (≤ 2 MB) and binary downloads
    (`.zip`/audio/PDF ≤ 4 MB) are uploaded to the **private** Supabase Storage bucket
    `product-assets` so Postgres stays tiny (falls back to `inline_html` only if Storage is
    unavailable or in local-preview mode).
- `GET /api/post/:id/assets` returns descriptors only (`id`, `assetKind`, `label`, `mimeType`,
  `sizeBytes`, `sha256`, `isPrimary`, `locked`) — never storage paths, signed URLs, or HTML.
- `GET /api/post/:id/asset/:assetId/access` re-checks `canViewFullContent` on the server:
  - locked non-owners → `403`.
  - `interactive_html` → issues a **single-use, 60-second HMAC-signed `renderUrl`**
    (`/api/asset-frame/:token`, `Cache-Control: private, no-store`).
  - binary downloads (`download_zip`, `audio`, `image`) → returns a short-lived signed Storage URL
    (`createSignedUrl`, default 300 s).
- `GET /api/asset-frame/:token` serves interactive HTML5 bundles directly over HTTP:
  - **Burns the token on first read** (`consumedFrameTokenIds`); any replay or expired token gets
    `403`, so copied iframe URLs cannot be reopened in another browser tab or shared.
  - Sets `Cache-Control: private, no-store` and frame CSP:
    `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https: blob:; style-src 'unsafe-inline' https: blob:; img-src data: blob: https:; media-src data: blob: https:; font-src data: https:; connect-src https: data: blob:; worker-src blob:;`
    so Tailwind CDN, Google Fonts, and AI Studio HTML5/Canvas/DOM games render identically while
    staying isolated from Companion.
  - Injects the sandbox shim (`prepareSandboxedHtmlDocument`):
    1. In-memory `localStorage`/`sessionStorage` polyfill (prevents `SecurityError` crashes inside
       opaque-origin sandboxed iframes).
    2. `AudioContext` wrapper that auto-resumes suspended Web Audio on the first `pointerdown` or
       `keydown` so game sound effects always play.
    3. `speechSynthesis` bridge forwarding `speak()` / `cancel()` to `window.parent.postMessage`
       (`{ type: 'companion:tts', action, text, lang, rate }`) so English/Iqra lessons speak with
       Companion's Neural Edge TTS instead of robotic OS voices.
    4. Visible runtime error fallback + incomplete-bundle notice instead of silent white frames.
- `POST /api/post/:id/assets` (`posts:update`) and `DELETE /api/post/:id/asset/:assetId`
  (`posts:delete`) let admins and managers attach/remove bundles and files.
- Degrades gracefully if the migration is not yet applied (`assetsModelReady: false` in
  `/api/system/status`).

### Server degradation

- Probe once whether `product_type/preview/metadata` exist.
- If missing: treat all rows as `article`, ignore product filters, and drop product fields on
  writes instead of failing. `/api/system/status.productModelReady` reports `false` so the Store
  can warn publishers.

---

## 5. Store catalogue (`StoreView`)

### Placement

- Route id: `store`. Bottom-nav label **Store**, icon `ShoppingBag`, second nav slot.
- Window title: `Store — Companion`.
- Publisher button "**Publish a product**" (managers/admins only).

### Header

- Eyebrow: `The Companion Store`.
- Title: `Interactive fiction, games, lessons & indie downloads`.
- Subtitle: `One library across web, mobile, and desktop. Buy once, then read, play, or learn offline on the device you are using.`

### Controls

- **Type filter**: desktop uses the activity bar (see §11); the in-page tab row
  (`role="tablist"`, label "Product type") renders **only below `md`**. Tabs:
  `All` (LayoutGrid), `Articles` (FileText), `Lesson packs` (GraduationCap), `Games` (Gamepad2).
  The `All` tab may show a count when > 0. The selected filter lives in `App.tsx` so both controls
  stay in sync.
- **Search** input, placeholder `Search the store`, submit on Enter, clear (X) button.
- **Sort** select: `newest` → "Newest first", `price-low` → "Price: low to high",
  `price-high` → "Price: high to low".
- **Pagination**: page size `12` for `newest`; price sorts request up to `50` and hide "Load more".
  "Load more" is only shown for `newest` when `hasMore`.

### Behaviour

- Filter/sort/search changes reset to page 1 and cancels in-flight stale requests (request id
  guard).
- Empty state: `Nothing here yet`; if searching, `No products match "<query>". Try another search.`
  else `New products will appear here as soon as they are published.`
- Loading: spinner + `Loading the catalogue…`.
- Publisher warning when `productModelReady === false`:
  title `Product model migration not applied`, body tells them to run
  `supabase/migrations/20261206_products.sql` in the Supabase SQL editor and restart.
- Products render as `PostCard` grid (3 columns desktop, 2 tablet, 1 phone).
- Managers and admins pass `includePrivate: true` so private `Draft` products appear in the Store
  for review before publishing.

### API used

`GET /api/posts?type=<article|lesson|game>&sort=<newest|price-low|price-high>&search=<q>&limit=<n>&cursor=<iso>&includePrivate=<true|false>`

---

## 6. Product detail & paywall (`PostDetailView`)

- Reached from Feed **and** Store; back label is `Back to Feed` or `Back to Store` accordingly.
- On open, re-fetch `GET /api/post/:id` to get the freshest entitlement.
- Managers/admins see `Edit` and `Delete`. Delete asks for confirmation.

### Header metadata

- Category (brand colour), type badge for non-articles (`Article` hidden, `Lesson pack`, `Game`).
- Reading time (`Interactive` for games).
- Price: `Free`, `$X.XX`, or `Unlocked ($X.XX)`.
- Title, author, `Published <relative time>`.
- Actions: Like (count), Save/Bookmark, Share (native share sheet or copy link).

### Cover thumbnail & full-size lightbox

- Below the header, the cover thumbnail renders compactly (`max-w-md aspect-[16/9]`) so it never
  crops 16:9 game screenshots or pushes the content down. (`PostCard` keeps its standard card
  aspect.)
- Clicking a cover image (marked with a `View full` badge) opens a full-resolution, uncropped
  lightbox modal (close via `Esc`, `X`, or backdrop click).
- On locked games/interactive products, the cover displays an `Interactive Preview · Unlock to Play`
  badge while withholding all game code.

### Locked state (server set `isPreview: true`)

- Show only the teaser `post.content` with a bottom fade and a lock icon.
- Paywall copy by type:
  - **game**: heading `Unlock this game`; body "Unlock the full game, all levels, and future
    updates with a one-time PayPal payment of **$X.XX USD**."
  - **lesson**: heading `Unlock this lesson pack`; body "Unlock the complete lesson pack,
    exercises, and companion media with a one-time PayPal payment of **$X.XX USD**."
  - **article**: heading `Continue reading this premium edition`; body "Unlock the complete
    monograph, audio narration, and companion video with a one-time PayPal payment of **$X.XX USD**."
- CTA: `Unlock with PayPal · $X.XX`.
- Audio reader, YouTube embed, and `InteractiveProductPlayer` are **not** shown while locked.
- Managers and the author never see the paywall (server returns full body).

### Unlocked state

- Full Markdown body, neural `AudioReaderBar` (with voice picker & speed control), optional YouTube
  embed.
- `InteractiveProductPlayer` mounts **only when unlocked** (keyed by `${post.id}-${post.updatedAt || ''}`
  so edits refresh immediately):
  - renders attached `interactive_html` / `external_bundle` assets inside a strictly sandboxed
    `<iframe>` (`h-[560px] sm:h-[640px]`, `allow="autoplay; fullscreen"`,
    `sandbox="allow-scripts allow-forms allow-pointer-lock"`, no `allow-same-origin`,
    `referrerPolicy="no-referrer"`) served via single-use 60 s `/api/asset-frame/:token` URLs;
  - exposes **Restart** and **Expand/Fullscreen** controls only — **no Open-in-browser or Save HTML
    buttons** so buyers play strictly inside Companion;
  - bridges `companion:tts` `postMessage` events from the iframe to `/api/tts/speak` for natural
    neural voice playback inside lessons;
  - lets buyers play external HTTPS `metadata.gameUrl` builds inline or externally;
  - lists attached downloadable files (`download_zip`, `audio`, `image`) in an **Included files &
    downloads** card that fetches a fresh short-lived signed URL on click and shows a
    `Download started` toast.
- After a successful purchase, **re-fetch the post** so the full body and protected assets load
  immediately (`handleUnlocked`).

### Cards (`PostCard`)

- Grid and lead variants.
- Type badge for non-articles.
- Price/lock indicator: `Unlocked` when owned, `$X.XX` with a lock icon when locked, nothing when
  free.
- `Draft` marker for private posts (visible to managers/admins).
- Like / bookmark / share actions stop propagation so they don't open the card.

---

## 7. Publishing (`PostCreatorModal`)

Title: `Publish to the Store` (new) / `Edit Product` (editing). Subtitle: "Articles, lesson packs,
and games share one catalogue, paywall, and library."

Fields:

| Field | Rules |
|---|---|
| Headline | required |
| Body (Markdown) | required |
| Product type | `Articles` / `Lessons` / `Games` selector |
| Playable build URL | shown for games and lessons; https only; stored as `metadata.gameUrl` (stripped for locked buyers) |
| Badge / Genre | optional badge for games/lessons (`metadata.genre`) |
| Protected Interactive HTML5 & Downloads | upload compiled `.html` game/lesson (≤ 2 MB, stored in Private Storage) or attach `.zip`/audio/PDF (≤ 4 MB, accepts `application/zip` and `application/x-zip-compressed`); file inputs reset `e.target.value = ''` after each selection |
| Live Game Preview & Thumbnail Capture | loading `.html` opens a live sandboxed preview that auto-captures a full-frame `960×540` (16:9) WebP/PNG thumbnail (works for both `<canvas>` and HTML/CSS/SVG DOM games via SVG `foreignObject` aspect-fit) when Cover Image is blank, plus a manual **Capture Thumbnail** button |
| Edit-mode Asset Sync | opening Edit fetches all existing `.html`/`.zip`/audio assets, loads the existing `.html` into the editor & Live Preview, and replaces the old `.html` asset cleanly on save if modified (no duplicates) |
| Teaser for locked buyers | optional; if blank the server derives a ~320-char excerpt |
| Category | `Study Notes`, `Discussion`, `Question`, `Resources`, `Tips` |
| Visibility | `public` / `private` |
| Cover image | URL or upload (≤ 2.5 MB), with live preview thumbnail rendered below the field |
| Fallback cover style | Obsidian Ink, Deep Cobalt, Warm Terracotta, Archive Plum, Botanical Pine |
| YouTube URL | optional |
| Access & pricing | `Free` or `Paid (PayPal)`; paid price minimum **$0.50**, default **$4.99** |
| Feature on front page | optional `isFeatured` |
| AI Writer | **admin only**; hidden for managers/readers |

Success toasts: `Product updated`, `Article published`, or `Product published`.

---

## 8. Lessons (Store products only)

The standalone `Interactive Lessons` curriculum tab has been removed. All lessons (Iqra, Short
English, etc.) are published and sold as `lesson` products inside the Store.

---

## 9. Payments (PayPal + QR Scan-to-Pay + Promo Coupons)

### Endpoints

| Method | Path | Auth | Behaviour |
|---|---|---|---|
| POST | `/api/payments/coupon/validate` | required | `{postId, code}` → validates promo code server-side, returns `{valid, code, discountPercent, originalPrice, finalPrice}` |
| POST | `/api/payments/paypal/create-order` | required | `{postId, couponCode?, ...}` → applies server-verified discount (100%-off unlocks immediately), creates pending purchase, returns `{orderId, approvalUrl, qrCodeDataUrl, qrTargetUrl, mode, amount, currency}` |
| POST | `/api/payments/paypal/capture-order` | required | `{orderId, postId, ...}` → verifies discounted amount and captures, increments coupon uses, records completed purchase |
| GET | `/api/payments/paypal/order-status/:postId` | required | returns `{unlocked}` for 4 s QR checkout polling |
| POST | `/api/payments/paypal/webhook` | webhook | verifies signature via PayPal `/v1/notifications/verify-webhook-signature` and unlocks completed captures automatically |
| GET/POST/DELETE | `/api/admin/coupons` | `users:manage` | admin-only promo coupon management (`public.coupons`) |

Rules:

- Free posts cannot create an order (`400`).
- **QR Scan-to-Pay:** Every checkout order generates a local ISO-standard PNG QR code (`qrcode`)
  pointing to the live/sandbox PayPal `approvalUrl` (or `paypal.me/<handle>/<amount>USD` in preview
  mode) and auto-polls every 4 s so phone-scanned payments unlock Desktop/Web automatically.
- **Rate limiting:** `/api/payments/*` (25 req / 15 min per user), `/api/tts/speak` (60 req / min),
  and `/api/ai/*` (40 req / 15 min per user) via `server/services/rateLimit.ts`.
- **Health probe:** `GET /api/health` returns `{ok, uptimeSec, databaseMode, timestamp}`.
- **Error Boundary:** `ErrorBoundary` wraps the root React tree so unexpected UI crashes render a
  clean recovery screen with Reload.
- **Multi-screenshot preview gallery:** `metadata.galleryImages` (up to 4 screenshots) renders below
  the cover thumbnail and opens in the same lightbox with `←` / `→` keyboard & button navigation.
- **Store Purchased filter:** Signed-in users get a `Purchased` toggle pill in `StoreView` to filter
  directly to their unlocked products.
- Return/cancel URLs are `${APP_URL}/payment/success?postId=…` and `/payment/cancel?postId=…`.
- Capture verifies the captured amount matches the post price before unlocking.
- Purchases are unique per `(user_id, post_id)` and `payment_status` gates entitlement.
- **Preview mode**: when PayPal is not configured, the server issues a verifiable preview order so
  the full unlock flow can be tested without real credentials. It is recorded as a real completed
  purchase locally.
- `GET /api/system/status` exposes `paypalMode: live | sandbox | preview` and `paypalMeHandle`.

---

## 10. AI Tutor (DeepSeek-only RAG) — admin only

### Routes (`server/routes/ai.ts`)

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/api/ai/chat` | `ai:chat` | main tutor |
| POST | `/api/ai/generate` | `ai:generate` | article draft writer |
| GET | `/api/ai/recommend` | `ai:chat` | retrieval helper |

Anonymous → `401`; manager/reader → `403`.

### DeepSeek-only

- All model calls go through the Supabase Edge Function `companion-deepseek-ai` (configurable via
  `COMPANION_DEEPSEEK_AI_FUNCTION`).
- **No Gemini, no other provider, no template fallback.** If the agent is unreachable, return a real
  error (`502`) — never fake an answer.

### Token-cheap pipeline (must be preserved)

1. **Plan** (`planRetrieval`): one tiny model call (`maxTokens: 80`) turns the question into a
   2–6 word archive query and decides `needsArchive`. Cached **30 minutes**, up to **200** entries.
   Local keyword extraction is the fallback if the agent is down.
2. **Retrieve** only when `needsArchive`: `repository.recommendPosts(query, 5)`. This calls
   `listPosts` **without a userId**, so locked paid bodies contribute only their teaser — paid text
   can never leak into the tutor.
3. **Answer**: grounded prompt with at most **3** posts, **140-char** snippets, last **4** history
   turns at **300** chars each, `maxTokens: 700`.

Log line: `[ai] plan=model|cache query="…" archive=yes|no posts=N`.

### Modes

`ask`, `summarize`, `explain`, `quiz`, each with its own instruction and default follow-up
questions. Response returns `{answer, followUps, recommendations}`.

### Citations (in-app links)

- The prompt tells the model to cite at most **2** archive posts using their exact
  `${APP_URL}/post/<id>` URLs.
- `MarkdownContent` detects `/post/<id>` links and calls `onPostClick(postId)` instead of
  navigating away, so citations open **in-app**. External links still open safely (https only).

### UI (`AiTutorView`) — Companion Studio Chat, DeepSeek brain

- The view is a full viewport-height chat panel (`100dvh − titlebar`) pinned under the titlebar on
  **every** screen size. **Only the message list scrolls** — an inner scroller with
  `scrollbar-gutter: stable`. The page itself never scrolls or jumps while chatting, and **both the
  site footer and the mobile bottom dock (`BottomBar`) are suppressed on `route === 'ai'`** so the
  dock never sits underneath or pushes the composer on phones. On mobile (`< 768px`), a compact
  `← Back` button sits in the AI header to return to Feed.
- The composer is our bespoke **Companion Studio card** pinned cleanly to the bottom (integrated
  top mode strip for `Ask / Summarize / Explain / Quiz` + `Enter to send` hint, auto-growing
  textarea capped at 160 px, and circular accent send button). Sending, receiving, focusing, or
  resizing never moves the composer or surrounding chrome. No `scrollIntoView` on the window is
  ever used.
- Auto-scroll sticks to the bottom **only while the user is already at the bottom** (instant
  `scrollTop`, no smooth window animation). Scrolling up to read history is never interrupted;
  a floating **Latest** button appears instead.
- Turns render Gemini-style: user messages are right-aligned bubbles; assistant answers are
  plain full-width Markdown with a small `Companion AI · mode · time` label, ghost Copy button,
  recommendation cards, and follow-up chips. The empty state centres a "How can I help you
  study?" welcome with starter-prompt cards. Fully hidden/unreachable for non-admins.
- Settings relabels the AI provider as **DeepSeek**.

---

## 11. Navigation shell

The shell is three coordinated pieces: a global **titlebar** on every platform, a vertical
**activity bar** on desktop/tablet, and a compact **bottom dock** on phones. They all share the same
route state, so navigating from any of them behaves identically.

### Global titlebar (`src/components/titlebar/Titlebar.tsx` + `titlebar.css`) — 35 px

- A single **35 px** (`--titlebar-h: 35px`) **fixed overlay** bar at the top on **web, desktop, and
  mobile** — no per-platform titlebar component. It is translucent with blur
  (`saturate(150%) blur(16px)` over a 76% canvas mix, one hairline bottom border), so **page
  content scrolls underneath it**. `App.tsx` renders a 35 px spacer after it so nothing starts
  hidden beneath the bar.
- **Parallel layout:** at `md` and up the titlebar is offset by the activity-bar width
  (`left: var(--activitybar-w)` = 35 px) and the content column carries the same left margin, so
  the fixed full-height activity strip and the titlebar run side-by-side as one L-shaped chrome
  frame. Below `md` the titlebar spans the full width (no activity bar; the island dock is used).
- Left: 18 px brand mark (`C` on the accent colour, 5 px radius) + `Companion` wordmark, a hairline
  divider, then the current section in uppercase micro-type (`Reading`, `The Store`,
  `AI Reading Tutor`, `Profile & Library`, `Settings`, `Sign In`, `Editorial Feed`).
- Right: Search button (`Search` + `Mod+K` kbd hint on wide screens), theme cycle button
  (Moon/Sun), and an update button only when an update is staged. **There is no Sign-in button and
  no account/avatar pill in the titlebar** — sign-in and profile live in the activity bar
  (desktop/tablet) and the island dock (phone), which already expose both.
- **Windows/Linux Tauri (`decorations: false` in `tauri.conf.json`, also set in Rust setup):**
  native-style caption buttons flush with the top/right edges — **46 px wide × full titlebar
  height (35 px)**, like a native window caption area: Minimize, Maximize/Restore, Close (turns
  brand red on hover, darker while pressed). The header, actions wrapper, and controls all stretch
  (`align-items: stretch`, explicit `height: var(--titlebar-h)`) so the buttons provably fill the
  bar top-to-bottom — do not regress this to shrink-to-fit heights.
- **macOS Tauri:** `titleBarStyle: "Overlay"` + `hiddenTitle: true` keeps the native traffic lights;
  left padding (76 px) clears them and no custom caption buttons render.
- **Drag region discipline (important):** the ONLY element with `data-tauri-drag-region` is the
  empty `.titlebar-drag` strip between the left cluster and the actions (double-click there toggles
  maximise). The header/brand/section/buttons are never drag regions, so **clicking any control can
  never drag the window**, and the window moves only when the user deliberately drags empty
  titlebar space. Do not re-add drag-region attributes to interactive ancestors.
- Mobile (`< 768px`): hides the wordmark and section label, keeps mark/search/theme. On coarse
  pointers the action buttons grow to the full 35 px bar height.
- Global premium scrollbars: thin theme-aware thumb, 3 px inset track, brightens on hover; only on
  `pointer: fine` devices. The document reserves its scrollbar gutter (`scrollbar-gutter: stable`
  on `html`), clips horizontal overflow (`overflow-x: clip` on `html` and `body`), and disables
  overscroll bounce/chaining (`overscroll-behavior: none`), so **scrolling with a touchpad never
  shifts the layout sideways, never rubber-bands the chrome, and components never appear to move
  on their own** — titlebar, activity bar, island dock, and AI composer are all fixed.

### Activity bar (`src/components/layout/ActivityBar.tsx` + `activitybar.css`) — 35 px, full height

- Vertical strip, **`35px` wide (`--activitybar-w`), `position: fixed`, full window height**
  (`100dvh`, `top: 0; left: 0`; z-index 46); **desktop/tablet only** (`min-width: 768px`). It runs
  parallel to the titlebar (which starts at x = 35px at `md`+, and the content column carries a
  matching left margin in `App.tsx`). Being fixed, it **never moves while scrolling**. On macOS
  the bar gets top clearance (`is-mac` padding) for the native traffic lights.
- Primary group, in order: `Profile & Library` (at the very top, showing the user's profile picture/initial), `Editorial Feed`, `The Store`.
- Contextual group below a divider — **persistent, it never closes**:
  - Feed categories with icons: `All`, `Study Notes`, `Discussion`, `Question`, `Resources`, `Tips`.
  - Store types with icons: `All products`, `Articles`, `Lesson packs`, `Games`.
  - The bar remembers the last of `feed`/`store` visited (`contextRoute`) and keeps that group
    open on **every** other route (Profile, Settings, AI Tutor, Auth) — switching routes must never
    collapse the tabs. Selecting a category/type while on another route also navigates to that
    surface, so the tabs stay functional from anywhere.
- Bottom group: `Publish a product` (managers/admins), `Settings & Administration` (signed in)
  or `Sign in` (guest), then `AI Reading Tutor` (admin only, at the very bottom) — the activity bar
  is the canonical home of Sign-in (the titlebar has none).
- Each button is a 27 px tile (23 px for categories) with 15/13 px icons, an active surface + a
  3 px accent rail flush with the bar's left edge; hover/focus reveals a right-side flyout label.
  Icons are `lucide-react`. On windows shorter than 560px the bar scrolls internally (tooltips
  hidden, since they would clip).
- Selecting a category/type is **lifted into `App.tsx`** (`activeCategory`, `storeFilter`) so the
  in-page tabs and the activity bar can never disagree. On mobile the same filters render as compact
  horizontal tab rows inside `FeedView` / `StoreView` (`md:hidden`).

### Bottom dock (`BottomBar` + `dock.css`) — phones only

- Fixed, horizontally centred sleek floating pill (`border-radius: 999px`, `42 px` tall,
  `width: fit-content`, `max-width: calc(100vw - 24px)`) at the **bottom** with safe-area inset
  (`bottom: calc(10px + env(safe-area-inset-bottom))`); hidden at `md` and up, and **suppressed on
  `route === 'ai'`** so it never overlaps the chat composer.
- Clean `34 px` pill targets with `16 px` icons: inactive destinations stay icon-only, while the
  active destination expands gently with a soft tinted pill and inline `11 px` label.
- Items in order: `Profile`, `Feed`, `Store`, `AI Tutor` (admin only, at the end). Settings is
  reached from Profile → Settings or via the command palette (`Mod+,`).
- Trailing `32 px` circular accent primary button (`15 px` icon, `aria-label` always present):
  - managers/admins → `Write` (opens composer)
  - signed-in reader → `Library` (Profile)
  - guest → `Sign in` (Auth)
- Entrance animation, `prefers-reduced-motion` equivalent, and a `forced-colors` (Windows
  high-contrast) treatment are handled in `dock.css`.
- A bottom spacer (`md:hidden`) so the dock never covers the footer.

### Password fields (`PasswordInput`)

- One shared component (`src/components/ui/PasswordInput.tsx`) used by the Auth view and the
  Settings change-password form. Each field has exactly **one** reveal toggle (`aria-pressed`,
  `aria-controls`); the native Edge/WebView2 eye (`::-ms-reveal`/`::-ms-clear`) is suppressed in
  `index.css` so two eyes can never appear. Settings previously used one global Show/Hide button
  for three fields — each field now toggles independently.

### Feed hero (`FeedView`)

- The default feed (no search, `All` category) opens with a **contained hero image**: a rounded
  (12 px) banner *inside* the page gutter (`max-w-6xl`, page padding on every side) — never
  edge-to-edge, never full-width/full-screen, and fixed-height (`280/340/380 px` across
  breakpoints) so it cannot push the layout around.
- The hero features the lead edition (featured post, else the first post): its cover image wins,
  with the bundled editorial photo (`src/assets/images/editorial_hero_architecture_*.jpg`) as the
  on-error fallback. A bottom gradient carries `Featured edition` + category chips, the
  `Plus Jakarta Sans` title, a 2-line deck, and an author · time · reading-time · price meta row
  with a **Read now** affordance. Clicking the hero opens the edition; the lead post is excluded
  from the grid below so nothing is duplicated.
- Everything under the hero keeps the standard rhythm: `Latest from the archive` heading + count,
  then the 3/2/1-column `PostCard` grid, then Load more. The loading state reserves the same hero
  height as a skeleton so the page does not jump when posts arrive.

### Keyboard shortcuts (desktop/web)

`Mod` = Cmd on macOS, Ctrl elsewhere.

| Shortcut | Action |
|---|---|
| `Mod+K` | Command palette |
| `Mod+1` | Feed |
| `Mod+2` | Store |
| `Mod+3` | AI Tutor (admin only) |
| `Mod+4` | Profile |
| `Mod+,` | Settings |
| `Mod+Shift+L` | Cycle reading theme (paper → warm → night) |
| `Mod+N` | New article (managers/admins) |

Suppress shortcuts while focus is in an input/textarea/select/contenteditable.

### Command palette (`CommandPalette`)

Searchable list mirroring nav, including `Editorial Feed` (`Mod+1`), `The Store` (`Mod+2`),
`AI Reading Tutor` (`Mod+3`, admin only), `Profile & Library` (`Mod+4`), theme cycling, and
`New Editorial Article`. Arrow keys + Enter to select.

### Footer

Links: Feed, Store, AI Tutor (admin only), Command Palette, Settings & Legal (signed in only).
Copyright line mentions Windows, macOS & Linux.

---

## 12. API reference

### Posts

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/posts` | optional | list with `type`, `sort`, `search`, `category`, `cursor`, `limit`, `includePrivate` |
| POST | `/api/posts` | `posts:create` | create product |
| GET | `/api/post/:id` | optional | detail; gated body; `404` for private non-editors |
| PUT | `/api/post/:id` | `posts:update` | update |
| DELETE | `/api/post/:id` | `posts:delete` | delete |
| POST | `/api/post/:id/like` | required | toggle like |

`GET /api/posts` returns `{ posts, hasMore, nextCursor }`.

- `limit` clamped to `1..50`.
- Non-editors only see `status = 'public'`.
- `type` filters `product_type`; `sort` orders by price or newest.
- `cursor` paging only applies to `newest`.
- Search matches title/content (and category in local mode).

`GET /api/post/:id` returns the full body only for: free, purchased, author, manager, admin.
Otherwise `content` is the teaser and `isPreview` is `true`.

### Protected Product Assets

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/post/:id/assets` | optional | list asset descriptors (no URLs/HTML) |
| GET | `/api/post/:id/asset/:assetId/access` | optional | entitlement-gated single-use `renderUrl` (HTML5) or short-lived signed Storage URL (`403` when locked) |
| GET | `/api/asset-frame/:token` | token | serves sandboxed interactive HTML5 over HTTP, burns token on first read (60 s TTL), injects audio/storage/TTS shim |
| POST | `/api/post/:id/assets` | `posts:update` | attach interactive HTML5 bundle or upload file to Private Storage |
| DELETE | `/api/post/:id/asset/:assetId` | `posts:delete` | remove asset row and Private Storage object |

### Neural Text-to-Speech (`msedge-tts`)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/tts/voices` | public | curated natural neural voices (English, Arabic, Indonesian, Persian) |
| POST / GET | `/api/tts/speak` | public | synthesizes `audio/mpeg` MP3 (`24 kHz 48 kbps mono`, max 1200 chars) via Edge Neural TTS with 160-entry LRU cache |

- Curated voices (`server/services/tts.ts`): `en-US-AvaMultilingualNeural` (default),
  `en-US-AndrewMultilingualNeural`, `en-US-EmmaMultilingualNeural`, `en-GB-SoniaNeural`,
  `ar-SA-HamedNeural`, `ar-SA-ZariyahNeural`, `id-ID-GadisNeural`, `fa-IR-DilaraNeural`, with
  automatic language detection (`en-US`, `ar-SA`, `fa-IR`, `id-ID`).
- `AudioReaderBar` / `usePostAudio` stream natural neural MP3s in 420-char chunks with **background
  next-chunk prefetching** (zero gap between sentences), voice selector persisted in `localStorage`
  (`companion_tts_voice`), live `playbackRate` speed control (`0.85x`–`1.5x`), and automatic browser
  speech fallback when offline.
- Sandboxed interactive lessons (`InteractiveProductPlayer` + `/api/asset-frame/:token`) intercept
  `speechSynthesis.speak(...)` via `postMessage` and route it through `/api/tts/speak` so English
  flashcards and Iqra lessons use neural voices automatically.

### Search history

| Method | Path | Auth |
|---|---|---|
| GET | `/api/search/history` | required |
| DELETE | `/api/search/history[?query=]` | required |

### Admin

| Method | Path | Permission |
|---|---|---|
| GET | `/api/admin/users[?search=]` | `users:read` |
| PATCH | `/api/admin/users` | `users:manage` |
| GET | `/api/admin/analytics` | `analytics:read` |

### System

`GET /api/system/status` (public, no secrets):

```ts
{
  databaseMode: 'supabase' | 'local-preview',
  paypalMode: 'live' | 'sandbox' | 'preview',
  paypalMeHandle: string,
  aiConfigured: boolean,
  aiProvider: string,          // e.g. "supabase-edge:companion-deepseek-ai"
  productModelReady: boolean,  // false until the product migration is applied
  assetsModelReady: boolean    // false until the product_assets migration is applied
}
```

---

## 13. Visual / design language

- Clean modern sans-serif typography: `Plus Jakarta Sans` for headings and titles, `Inter` for
  body and UI copy, `JetBrains Mono` for prices and code (no curved display serifs).
- Three reading themes: **paper**, **warm**, **night**, driven by CSS variables:
  `--bg-canvas`, `--bg-surface`, `--bg-muted`, `--text-primary`, `--text-secondary`,
  `--text-inverse`, `--border-hairline`, `--accent-brand`, `--accent-ink`, `--status-error`,
  `--paypal-blue`.
- Product type accents: article = `--accent-brand`, lesson = `#7c5cff`, game = `#e0653a`.
- Shell metrics: `--titlebar-h: 35px`, `--activitybar-w: 35px` (the same 35 px module, titlebar
  offset beside the fixed full-height activity strip at `md`+), `--chrome-radius: 5px` for chrome
  corners, and `--scrollbar-thumb: color-mix(in srgb, var(--text-secondary) 30%, transparent)` in
  `titlebar.css`. Chrome (titlebar, activity bar, island dock, AI composer) is fixed and must never
  move during scroll; `html` reserves the scrollbar gutter, clips horizontal overflow, and disables
  overscroll bounce.
  Scrollbars are thin and inset, never raw OS grey; all three themes inherit automatically.
- Chrome is solid and calm: one hairline border per surface, one soft shadow, no neon or heavy
  gradients. Navigation targets are ≥ 34 px with a visible focus ring.
- Accessible: `role="tablist"/"tab"`, `aria-selected`, `aria-current`, labelled inputs, focus
  rings, keyboard support, `aria-modal` dialogs.

---

## 14. Cross-platform parity requirements

### Web

- Same React client, same API. Serve on port 3000. `npm run dev:web` is browser-only.
- Deep links and PayPal return URLs must resolve in the browser.
- Bottom nav must respect browser safe areas and not overlap content.

### Phone (Capacitor or equivalent)

- Reuse the **same** client and API. Do not fork business logic.
- Replace the web bottom bar positioning with the safe-area-aware pill above the home indicator.
- Use the native share sheet for Share when available, else copy to clipboard.
- Store any persisted token in secure storage; on `401` clear it and route to auth.
- Deep links: register `/post/:id` and `/payment/success|cancel` handlers.
- External links (game builds, YouTube) open in the system browser/webview with https-only checks.
- Respect reduced motion / haptics preference where provided.

### Desktop (reference)

- Tauri 2.x loads the same client; single-instance lock; updater is desktop-only.
- `npm run dev` starts the server, waits for health on port 3000, then opens the window.

### Parity checklist (agent must satisfy all)

- [ ] Same role → same visible surfaces on web, phone, desktop.
- [ ] Same locked/unlocked behaviour, exact paywall copy, and `Interactive Preview · Unlock to Play`
      badge on locked games.
- [ ] Paid full body and buyer-only `metadata.gameUrl` never returned before entitlement (verified
      via direct API call).
- [ ] Paid interactive bundles served only via single-use 60 s `/api/asset-frame/:token` with
      `allow="autoplay; fullscreen"`, `AudioContext` auto-resume, and no Open/Save HTML buttons.
- [ ] AI returns `403` for manager/reader on every AI route (verified via direct API call).
- [ ] Persistent login remembers users across refresh/restart (`localStorage` + `GET /api/auth/profile`),
      only clearing on explicit `401`/`403` or logout.
- [ ] Global 35 px titlebar (brand, section, search, theme — **no** Sign-in/account) on every
      platform, parallel to the fixed 35 px full-height activity bar; profile picture at the very
      top, Feed → Store next, AI Tutor at the very bottom; contextual tabs never close on route
      switch; no `Interactive Lessons` tab.
- [ ] Production env contract: desktop builds either bake `VITE_API_BASE_URL` (remote mode) or bundle the embedded API
      server sidecar (no-URL mode), and the server resolves `.env` from the project root
      regardless of launch cwd; verify production `GET /api/system/status` reports
      `databaseMode: "supabase"`, never silent `local-preview`.
- [ ] Clean `Plus Jakarta Sans` + `Inter` + `JetBrains Mono` typography (no curved `Fraunces` serif
      or drop caps); compact `max-w-md aspect-[16/9]` clickable cover thumbnail with full-size
      lightbox on detail view.
- [ ] Neural TTS (`msedge-tts` `/api/tts/speak`) powers both `AudioReaderBar` (with voice picker and
      chunk prefetching) and sandboxed interactive lessons (`postMessage` bridge).
- [ ] Store tabs/sort/search/pagination match, and managers/admins see `Draft` products in Store.
- [ ] Publish/Edit modal loads existing `.html`/`.zip` assets, supports full-frame canvas/DOM
      thumbnail capture, and validates paid price min `$0.50`.
- [ ] Purchase unlock immediately loads the full body and protected assets.
- [ ] Login/logout produce no toast; settings/AI close on logout.
- [ ] Port 3000 everywhere.
- [ ] Missing migrations (`productModelReady` / `assetsModelReady`) degrade cleanly without crashing.

---

## 15. Tests that must keep passing

`npm test` (`tests/companion.test.ts` — 22 unit tests across 8 suites) covers, and web/mobile work
must not regress:

1. Editorial formatting (price, counts, reading time, excerpt).
2. RBAC matrix: manager has CRUD but **no** AI/users/analytics; admin has everything.
3. YouTube + safe-URL validation (blocks `javascript:` and SVG data URIs).
4. Session token sign/verify/tamper/revoke.
5. Entitlements: free readable; paid withheld until purchased/authored/managed; teaser bounds;
   preview metadata sanitization (`gameUrl` stripped); unknown type → `article`.
6. Protected product assets: kind normalization, SHA-256 hashing, single-use frame token burn &
   tamper rejection, CRUD in local-preview mode.
7. Neural TTS helpers: language detection (`en-US`, `ar-SA`, `fa-IR`, `id-ID`), voice resolution,
   speech-rate normalization, deterministic cache keys.
8. Packaging integrity (version sync, required icons).

`cargo test` covers the desktop updater (desktop only).

---

## 16. File map (reference implementation)

```
server.ts                        Express bootstrap, port 3000, graceful reuse
server/config/env.ts             Supabase/PayPal/AI/Storage env resolution
server/config/loadEnv.ts         cwd-independent .env/.env.production loading (first import)
server/services/rbac.ts          permissions + requirePermission
server/services/session.ts       HMAC session tokens (stable fallback key) + revocation
server/services/entitlements.ts  paywall source of truth + teaser + preview metadata sanitizer
server/services/assets.ts        Private Storage + signed URLs + single-use frame tokens + shim
server/services/tts.ts           Edge Neural TTS (msedge-tts) + 160-entry LRU MP3 cache
server/services/ai.ts            DeepSeek RAG pipeline
server/services/paypal.ts        live/sandbox/preview checkout
server/routes/{posts,assets,tts,ai,auth,payments,admin,search}.ts
server/db/repository.ts          product-aware queries, gating, sort/filter
supabase/schema.sql              canonical schema (idempotent, includes product_assets + bucket)
supabase/migrations/20261206_products.sql
supabase/migrations/20261206_product_assets.sql
src/types/index.ts               ProductType, ProductMetadata, ProductAsset*, Post, SystemStatus
src/services/api.ts              typed API client + persisted session token + 401 status errors
src/hooks/usePostAudio.ts        Neural MP3 chunk streamer + next-chunk prefetch + voice picker
src/utils/products.ts            type meta, isProductLocked, price label
src/utils/roles.ts               role helpers
src/App.tsx                      routes, deep links, shortcuts, guards, unlock refetch; owns
                                 activeCategory + storeFilter state shared by nav surfaces
src/components/titlebar/{Titlebar.tsx,titlebar.css}
src/components/layout/{ActivityBar.tsx,activitybar.css,BottomBar.tsx,dock.css}
src/components/desktop/CommandPalette.tsx
src/components/views/{FeedView,StoreView,AiTutorView,ProfileView,SettingsView,AuthView}.tsx
src/components/posts/{PostCard,PostDetailView,PostCreatorModal,InteractiveProductPlayer,AudioReaderBar}.tsx
src/components/ui/MarkdownContent.tsx   in-app citation links
src-tauri/src/embedded_server.rs  probes port 3000, spawns/stops the bundled API sidecar
scripts/prepare-sidecar.mjs       bundles server + Node runtime + build-time server.env into resources
tests/companion.test.ts
```

---

## 17. Future layer (next DRM milestones)

Implemented in the current build:
- ✅ **Private Supabase Storage (`product-assets` bucket) + short-lived signed URLs** (`GET /api/post/:id/asset/:assetId/access`, default 300 s TTL), **single-use 60 s HTML5 frame tokens** (`/api/asset-frame/:token`), and **SHA-256 integrity hashes** on every uploaded asset.

Remaining planned DRM upgrades, in order:

1. **Encrypted per-product bundles** decrypted client-side only after entitlement.
2. **Per-user watermarking** of downloads.
3. **License tokens with offline grace** for cached desktop/phone bundles.

These build on the existing entitlement helper and must keep the same server-authoritative rule:
no entitlement, no key, no content.

---

*This document is the contract. If the web or phone implementation needs to differ, update this file
and the server first so all three platforms stay identical.*
