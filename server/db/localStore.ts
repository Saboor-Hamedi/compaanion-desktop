import crypto from 'node:crypto';
import type {
  PostStatus,
  ProductAssetKind,
  ProductMetadata,
  ProductType,
  UserRole,
} from '../../src/types/index.ts';

export interface StoredProfile {
  id: string;
  email: string;
  password_hash: string | null;
  auth_provider: 'email' | 'google';
  role: UserRole;
  full_name: string;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredPost {
  id: string;
  author_id: string;
  title: string;
  content: string;
  cover_image: string | null;
  youtube_url: string | null;
  prompt_used: string | null;
  tone: string | null;
  status: PostStatus;
  is_featured: boolean;
  price: number;
  likes_count: number;
  category: string | null;
  thumbnail_style: string | null;
  product_type?: ProductType;
  preview?: string | null;
  metadata?: ProductMetadata;
  created_at: string;
  updated_at: string;
}

export interface StoredPurchase {
  id: string;
  user_id: string;
  post_id: string;
  amount_paid: number;
  currency: string;
  payment_provider: 'paypal' | 'manual';
  payment_status: 'completed' | 'pending' | 'failed' | 'refunded';
  paypal_order_id: string | null;
  paypal_capture_id: string | null;
  payer_email: string | null;
  payer_name: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredPaymentTransaction {
  id: string;
  purchase_id: string | null;
  user_id: string;
  post_id: string;
  provider: 'paypal' | 'manual';
  paypal_order_id: string | null;
  paypal_capture_id: string | null;
  payer_email: string | null;
  payer_name: string | null;
  amount: number;
  currency: string;
  status: 'completed' | 'pending' | 'failed' | 'refunded';
  raw_payload: unknown;
  created_at: string;
}

export interface StoredSearchHistory {
  id: string;
  user_id: string;
  query: string;
  created_at: string;
}

export interface StoredCoupon {
  id: string;
  code: string;
  discount_percent: number;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export interface StoredProductAsset {
  id: string;
  post_id: string;
  asset_kind: ProductAssetKind;
  label: string;
  storage_bucket: string;
  storage_path: string | null;
  inline_html: string | null;
  /** Local-preview fallback for binary uploads when Supabase Storage is absent. */
  local_base64?: string | null;
  mime_type: string;
  size_bytes: number;
  sha256: string | null;
  is_primary: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

const AUTHOR_SABOOR_ID = '00000000-0000-4000-8000-000000000001';
const AUTHOR_ELENA_ID = '00000000-0000-4000-8000-000000000002';

const now = Date.now();
const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

class LocalPreviewStore {
  profiles: StoredProfile[] = [
    {
      id: AUTHOR_SABOOR_ID,
      email: 'editorial@companion.press',
      password_hash: null,
      auth_provider: 'email',
      role: 'manager',
      full_name: 'Saboor Hamedi',
      avatar_url: null,
      created_at: hoursAgo(240),
      updated_at: hoursAgo(240),
    },
    {
      id: AUTHOR_ELENA_ID,
      email: 'elena@companion.press',
      password_hash: null,
      auth_provider: 'email',
      role: 'reader',
      full_name: 'Dr. Elena Rostova',
      avatar_url: null,
      created_at: hoursAgo(180),
      updated_at: hoursAgo(180),
    },
  ];

  posts: StoredPost[] = [
    {
      id: '10000000-0000-4000-8000-000000000001',
      author_id: AUTHOR_SABOOR_ID,
      title: 'The Architecture of Deep Reading in an Age of Perpetual Feeds',
      content: `Quiet reading rooms were engineered around a single cognitive truth: comprehension deepens when visual noise disappears. From monastic scriptoria to Alvar Aalto's sunlit municipal libraries, architecture has always served as an external scaffold for sustained human attention.

## Why Spatial Calm Shapes Recall

Cognitive researchers studying long-form retention consistently observe that readers anchor ideas to physical and typographic landmarks. When prose flows across a measured 65-character column with generous vertical rhythm, working memory spends less effort re-locating the next line and more effort synthesizing concepts.

> "A page should not compete with the thought it carries; it should hold stillness long enough for the reader to hear their own questions."

### Practical Habits for Deliberate Study

- Set a bounded reading block of twenty-five minutes with notifications silenced.
- Switch between visual reading and spoken audio narration to reinforce difficult chapters.
- Capture three-sentence summaries in your own words rather than highlighting entire paragraphs.
- Revisit notes forty-eight hours later to connect fresh insights with earlier essays.

When we treat digital reading interfaces with the same curatorial care as physical monographs, software stops fragmenting focus and starts compounding knowledge. #DeepReading #Architecture #StudyNotes`,
      cover_image: '/src/assets/images/editorial_hero_architecture_1796379757228.jpg',
      youtube_url: null,
      prompt_used: 'Editorial essay on calm reading spaces and memory retention',
      tone: 'Academic',
      status: 'public',
      is_featured: true,
      price: 0,
      likes_count: 142,
      category: 'Study Notes',
      thumbnail_style: 'solid-dark',
      created_at: hoursAgo(3),
      updated_at: hoursAgo(3),
    },
    {
      id: '10000000-0000-4000-8000-000000000002',
      author_id: AUTHOR_ELENA_ID,
      title: 'Neural Representation & Reasoning Systems: A Field Monograph',
      content: `Modern transformer models encode linguistic, mathematical, and spatial relationships inside high-dimensional vector manifolds. Understanding how attention heads route information transforms AI from an opaque black box into a disciplined research instrument.

## Attention as Dynamic Routing

Every layer in a transformer performs two complementary operations: contextual mixing across tokens via multi-head attention, and nonlinear feature composition inside feed-forward sublayers. Together, they build layered abstractions from raw syntax up to causal hypotheses.

### Designing Reliable Prompt Architectures

1. **State the role and constraints upfront**: Define output structure, tone, and length boundaries before providing reference material.
2. **Separate retrieval from synthesis**: Ground factual responses in verified corpus excerpts so reasoning steps stay auditable.
3. **Iterate with structured schemas**: Request typed JSON fields when integrating AI drafts into editorial or engineering pipelines.

## Production Checklist for Knowledge Platforms

- Keep API credentials strictly on the server layer and never expose secrets in browser bundles.
- Pair generative tutoring with deterministic curriculum checks and source links.
- Measure latency, readability, and factual grounding on representative reader questions.

This field monograph includes complete mental models for evaluating context windows, temperature trade-offs, and retrieval precision across multilingual study workflows. #AI #NeuralSystems #Resources`,
      cover_image: '/src/assets/images/editorial_neural_systems_1796379757894.jpg',
      youtube_url: 'https://www.youtube.com/watch?v=aircAruvnKk',
      prompt_used: 'In-depth monograph on neural representations and prompt engineering',
      tone: 'Professional',
      status: 'public',
      is_featured: false,
      price: 4.99,
      likes_count: 98,
      category: 'Resources',
      thumbnail_style: 'gradient-blue',
      created_at: hoursAgo(11),
      updated_at: hoursAgo(11),
    },
    {
      id: '10000000-0000-4000-8000-000000000003',
      author_id: AUTHOR_SABOOR_ID,
      title: 'Notebook Craft: Turning Daily Marginalia Into Publishable Essays',
      content: `Most writers fail to publish not because they lack ideas, but because their notes remain scattered across fleeting drafts. A deliberate marginalia workflow bridges private curiosity and finished long-form writing.

## The Three-Pass Synthesis Method

Start with raw observation: jot down a single striking quote, architectural detail, or unanswered question while reading. At the end of the week, group related fragments under one thesis sentence.

### Refining Voice & Rhythm

- Read drafts aloud using the built-in audio reader to catch awkward phrasing and pacing dips.
- Cut opening throat-clearing paragraphs and start directly at the tension.
- Favor concrete examples over abstract adjectives.

> "Clarity is rarely achieved in the first draft; it emerges when you remove everything that does not serve the central argument."

Over a single quarter, twenty minutes of structured notebook synthesis per day yields a full collection of evergreen essays and study guides. #Writing #Craft #Tips`,
      cover_image: '/src/assets/images/editorial_typography_craft_1796379759637.jpg',
      youtube_url: null,
      prompt_used: 'Guide on transforming reading notes into structured essays',
      tone: 'Casual',
      status: 'public',
      is_featured: false,
      price: 0,
      likes_count: 84,
      category: 'Tips',
      thumbnail_style: 'gradient-orange',
      created_at: hoursAgo(26),
      updated_at: hoursAgo(26),
    },
    {
      id: '10000000-0000-4000-8000-000000000004',
      author_id: AUTHOR_ELENA_ID,
      title: 'Orbital Mechanics & Deep-Space Telemetry: Complete Study Companion',
      content: `Navigating a spacecraft across hundreds of millions of kilometers requires balancing gravitational wells, launch windows, and strict power budgets. This premium study companion walks through Hohmann transfers, Lagrange stability points, and deep-space antenna arrays.

## Hohmann Transfer Orbits Explained

A Hohmann transfer uses two precisely timed engine impulses to shift a craft between coplanar circular orbits using the minimum possible propellant. The first burn accelerates the probe into an elliptical transfer trajectory; the second circularizes the orbit upon reaching aphelion.

### Deep-Space Communication Budgets

- Signal strength drops with the inverse square of distance, demanding ultra-sensitive cryogenic receivers on Earth.
- Error-correcting LDPC codes recover faint scientific frames across interplanetary noise.
- Autonomous onboard fault recovery protects missions during multi-minute light-time delays.

Unlocking this edition grants permanent access to our annotated orbital equations, mission case studies from Voyager to Europa Clipper, and quick-reference review prompts. #Astronomy #Science #StudyNotes`,
      cover_image: '/src/assets/images/editorial_solar_astronomy_1796379757210.jpg',
      youtube_url: null,
      prompt_used: 'Premium astronomy and orbital mechanics guide',
      tone: 'Academic',
      status: 'public',
      is_featured: false,
      price: 7.5,
      likes_count: 67,
      category: 'Study Notes',
      thumbnail_style: 'gradient-purple',
      created_at: hoursAgo(42),
      updated_at: hoursAgo(42),
    },
    {
      id: '10000000-0000-4000-8000-000000000005',
      author_id: AUTHOR_SABOOR_ID,
      title: 'Migrating Mobile Products to Clean TypeScript & Tailwind Web Architecture',
      content: `Bringing a production React Native application to the open web is an opportunity to rethink layout hierarchy, keyboard accessibility, and server-side security boundaries from first principles.

## Shared Domain Contracts, Native Web Ergonomics

Rather than mechanically stretching mobile phone frames across a 1440px desktop display, a thoughtful migration preserves every database schema, API endpoint, and user preference while embracing responsive grids, semantic HTML5 landmarks, and crisp typographic scaling.

### Key Architectural Wins

- **Strict TypeScript interfaces**: Shared post, profile, analytics, and PayPal payload contracts eliminate runtime drift.
- **Tailwind CSS v4 design tokens**: Three harmonious themes (Paper, Warm, Night) powered by semantic CSS custom properties.
- **Server-side RLS & payment verification**: Supabase service-role access and PayPal REST v2 order capture run strictly on Express API routes.

What trade-offs have you noticed when maintaining cross-platform TypeScript codebases? Share your approach in our community discussions. #TypeScript #TailwindCSS #Discussion`,
      cover_image: null,
      youtube_url: null,
      prompt_used: 'Technical discussion on migrating React Native apps to TypeScript and Tailwind CSS',
      tone: 'Professional',
      status: 'public',
      is_featured: false,
      price: 0,
      likes_count: 115,
      category: 'Discussion',
      thumbnail_style: 'solid-dark',
      created_at: hoursAgo(58),
      updated_at: hoursAgo(58),
    },
    {
      id: '10000000-0000-4000-8000-000000000006',
      author_id: AUTHOR_ELENA_ID,
      title: 'How Do Spaced Repetition & Active Recall Complement Bilingual Reading?',
      content: `Readers studying in English, Persian, or Indonesian often ask whether they should look up every unfamiliar term immediately or read through an entire section first for context.

## Balancing Fluency and Precision

Research in second-language acquisition suggests a two-stage strategy works best:

1. Read the full paragraph uninterrupted—or listen with the Audio Reader at 0.85x speed—to absorb narrative cadence.
2. Mark at most three high-leverage phrases per page and review them in context the following morning.

### Question for Fellow Learners

How do you balance audio narration, AI explanations, and spaced review when tackling technical subjects in a second language? #Language #Question #ActiveRecall`,
      cover_image: null,
      youtube_url: null,
      prompt_used: 'Community question on spaced repetition for multilingual readers',
      tone: 'Summary',
      status: 'public',
      is_featured: false,
      price: 0,
      likes_count: 53,
      category: 'Question',
      thumbnail_style: 'gradient-green',
      created_at: hoursAgo(79),
      updated_at: hoursAgo(79),
    },
  ];

  likes: Set<string> = new Set(); // `${userId}:${postId}`
  bookmarks: Set<string> = new Set(); // `${userId}:${postId}`
  purchases: StoredPurchase[] = [];
  paymentTransactions: StoredPaymentTransaction[] = [];
  searchHistory: StoredSearchHistory[] = [];
  productAssets: StoredProductAsset[] = [];
  coupons: StoredCoupon[] = [];

  nextId(): string {
    return crypto.randomUUID();
  }
}

export const localStore = new LocalPreviewStore();
