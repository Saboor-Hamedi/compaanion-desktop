export type LessonCategory = 'all' | 'language' | 'technology' | 'science' | 'life_skills';

export interface LessonStep {
  id: string;
  type: 'intro' | 'quiz';
  title: string;
  content: string;
  question?: string;
  options?: string[];
  correctOptionIndex?: number;
  explanation?: string;
}

export interface Lesson {
  id: string;
  category: Exclude<LessonCategory, 'all'>;
  title: string;
  description: string;
  level: string;
  duration: string;
  steps: LessonStep[];
}

export const LESSON_CATEGORIES: { id: LessonCategory; label: string }[] = [
  { id: 'all', label: 'All Subjects' },
  { id: 'language', label: 'Language' },
  { id: 'technology', label: 'Technology' },
  { id: 'science', label: 'Science' },
  { id: 'life_skills', label: 'Life Skills' },
];

export const CURRICULUM_LESSONS: Lesson[] = [
  {
    id: 'sp-1',
    category: 'language',
    title: 'Basic Spanish Greetings',
    description:
      'Master daily hellos, goodbyes, and polite check-ins like "Hola" and "¿Cómo estás?".',
    level: 'Level 1 · Beginner',
    duration: '5 min',
    steps: [
      {
        id: 'sp-1-1',
        type: 'intro',
        title: 'Essential Vocabulary',
        content:
          'Welcome to Spanish! Here are your foundation phrases:\n\n• Hola (OH-lah) = Hello\n• Buenos días (BWEH-nos DEE-as) = Good morning\n• Gracias (GRAH-see-as) = Thank you\n• Adiós (ah-DEE-os) = Goodbye',
      },
      {
        id: 'sp-1-2',
        type: 'quiz',
        title: 'Quick Check: Good Morning',
        content: 'Let us test your new vocabulary.',
        question: 'How do you politely say "Good morning" to someone in Spanish?',
        options: ['Buenas noches', 'Buenos días', 'Hasta luego', 'Por favor'],
        correctOptionIndex: 1,
        explanation:
          'Exacto! "Buenos días" translates directly to "Good days" and is used all morning until noon.',
      },
      {
        id: 'sp-1-3',
        type: 'quiz',
        title: 'Gratitude Practice',
        content: 'Politeness goes a long way in any language.',
        question: 'Which word means "Thank you"?',
        options: ['Hola', 'Adiós', 'Gracias', 'Amigo'],
        correctOptionIndex: 2,
        explanation: '¡Muy bien! "Gracias" is how you express thanks and appreciation.',
      },
    ],
  },
  {
    id: 'sp-2',
    category: 'language',
    title: 'Ordering at a Café',
    description:
      'Learn essential phrases to confidently order food, coffee, and ask for the check.',
    level: 'Level 1 · Beginner',
    duration: '8 min',
    steps: [
      {
        id: 'sp-2-1',
        type: 'intro',
        title: 'Café Vocabulary',
        content:
          'When visiting a café in Spain or Latin America, use these phrases:\n\n• Quiero un café, por favor = I would like a coffee, please\n• Con leche = With milk\n• ¿Cuánto cuesta? = How much does it cost?\n• La cuenta, por favor = The bill, please',
      },
      {
        id: 'sp-2-2',
        type: 'quiz',
        title: 'Café Scenario',
        content: 'You sit down at a cozy table in Madrid.',
        question: 'How do you ask the waiter for the bill when you finish your drink?',
        options: ['¿Cuánto cuesta?', 'La cuenta, por favor', 'Con leche', 'Quiero agua'],
        correctOptionIndex: 1,
        explanation:
          'Spot on! "La cuenta, por favor" is the universal polite way to ask for the bill.',
      },
    ],
  },
  {
    id: 'tech-1',
    category: 'technology',
    title: 'How AI & Neural Networks Work',
    description:
      'Demystify artificial intelligence, machine learning algorithms, and pattern recognition.',
    level: 'Level 1 · All Ages',
    duration: '6 min',
    steps: [
      {
        id: 'tech-1-1',
        type: 'intro',
        title: 'What is AI?',
        content:
          'Artificial Intelligence allows computers to learn from examples rather than following rigid rules.\n\n• Training Data: Millions of examples fed into the system.\n• Pattern Recognition: The model discovers statistical shapes and structures.\n• Prediction: When shown a new input, it calculates probabilities to infer the best output.',
      },
      {
        id: 'tech-1-2',
        type: 'quiz',
        title: 'Concept Check: Training Data',
        content: 'Think about how humans learn from experience.',
        question:
          'What do machine learning models rely on to recognize patterns and make predictions?',
        options: [
          'Hardcoded if-else trees',
          'Training data & examples',
          'Manual wiring of circuits',
          'Random guessing',
        ],
        correctOptionIndex: 1,
        explanation:
          'Correct! AI systems adjust their internal weights by analyzing large collections of examples.',
      },
    ],
  },
  {
    id: 'tech-2',
    category: 'technology',
    title: 'Cybersecurity & Password Safety',
    description:
      'Essential digital safety practices: spotting phishing links, 2FA, and creating unbreakable keys.',
    level: 'Level 2 · Intermediate',
    duration: '7 min',
    steps: [
      {
        id: 'tech-2-1',
        type: 'intro',
        title: 'The Three Golden Rules of Digital Defense',
        content:
          'Protect your identity online with these principles:\n\n1. Passphrases over Passwords: "BlueOceanRocketFly88!" is much stronger than "P@ssw0rd1".\n2. Two-Factor Authentication (2FA): Always require a secondary code or authenticator prompt.\n3. Beware of Urgency: Phishing emails try to panic you into clicking suspicious links immediately.',
      },
      {
        id: 'tech-2-2',
        type: 'quiz',
        title: 'Phishing Awareness',
        content: 'You receive an urgent email saying your bank account is locked.',
        question: 'What is the safest first action to take?',
        options: [
          'Click the link in the email immediately',
          'Reply with your password and username',
          'Open your official banking app directly without clicking email links',
          'Forward the email to all your contacts',
        ],
        correctOptionIndex: 2,
        explanation:
          'Exactly! Never click unverified links in alarming emails; always navigate via trusted official bookmarks or apps.',
      },
    ],
  },
  {
    id: 'sci-1',
    category: 'science',
    title: 'Wonders of the Solar System',
    description:
      'Explore planetary orbits, gravitational pull, and humanity’s journey to Mars.',
    level: 'Level 1 · Beginner',
    duration: '5 min',
    steps: [
      {
        id: 'sci-1-1',
        type: 'intro',
        title: 'Our Cosmic Neighborhood',
        content:
          'The Sun holds our Solar System together through immense gravitational force.\n\n• Inner Planets: Mercury, Venus, Earth, and Mars are rocky worlds.\n• Gas Giants: Jupiter and Saturn are massive spheres of swirling gas and ice rings.\n• Gravity: The invisible pull that keeps Earth orbiting at the right distance for liquid water.',
      },
      {
        id: 'sci-1-2',
        type: 'quiz',
        title: 'Planetary Knowledge',
        content: 'Let us test your astronomy fundamentals.',
        question:
          'Which planet is known as the "Red Planet" due to iron oxide on its surface?',
        options: ['Venus', 'Jupiter', 'Mars', 'Neptune'],
        correctOptionIndex: 2,
        explanation:
          'Correct! Mars gets its reddish hue from iron oxide (rust) covering its landscape.',
      },
    ],
  },
  {
    id: 'life-1',
    category: 'life_skills',
    title: 'Active Recall & Deliberate Study',
    description:
      'Evidence-based techniques to retain complex books, lectures, and notes for the long term.',
    level: 'Level 1 · Foundation',
    duration: '6 min',
    steps: [
      {
        id: 'life-1-1',
        type: 'intro',
        title: 'Why Re-Reading Feels Easy But Fades Fast',
        content:
          'Highlighting feels productive, yet memory strengthens when the brain works to retrieve an idea from scratch.\n\n• Active Recall: Close the page and summarize the thesis in three sentences.\n• Spaced Repetition: Revisit key notes after 1 day, 4 days, and 14 days.\n• Teaching Effect: Explaining a concept aloud immediately reveals gaps in understanding.',
      },
      {
        id: 'life-1-2',
        type: 'quiz',
        title: 'Retention Strategy Check',
        content: 'Choose the highest-leverage review habit after finishing an essay.',
        question: 'Which practice produces the strongest long-term memory retention?',
        options: [
          'Highlighting every sentence in yellow',
          'Re-reading the same chapter three times in one evening',
          'Closing the essay and writing a short summary from memory',
          'Skimming only the section titles',
        ],
        correctOptionIndex: 2,
        explanation:
          'Spot on! Retrieving ideas from memory strengthens neural pathways far more effectively than passive re-reading.',
      },
    ],
  },
];

const COMPLETED_LESSONS_KEY = 'companion_web_completed_lessons_v1';

export function loadCompletedLessonIds(): string[] {
  try {
    const raw = window.localStorage.getItem(COMPLETED_LESSONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markLessonCompleted(lessonId: string): string[] {
  const existing = loadCompletedLessonIds();
  if (existing.includes(lessonId)) return existing;
  const next = [...existing, lessonId];
  try {
    window.localStorage.setItem(COMPLETED_LESSONS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
