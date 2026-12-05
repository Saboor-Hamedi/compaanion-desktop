import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReadingFontSize, ReadingTheme, UserPreferences } from '../types/index.ts';

const PREFS_STORAGE_KEY = 'companion_web_preferences_v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  readingFontSize: 'medium',
  readingTheme: 'paper',
  notificationsEnabled: true,
  hapticsEnabled: true,
  autoplayMedia: true,
  dataSaver: false,
};

export const FONT_SCALE_META: Record<
  ReadingFontSize,
  { label: string; scale: number; samplePx: number }
> = {
  small: { label: 'Compact', scale: 0.92, samplePx: 14 },
  medium: { label: 'Standard', scale: 1.0, samplePx: 16 },
  large: { label: 'Large', scale: 1.15, samplePx: 18 },
};

export const THEME_OPTIONS: Array<{
  id: ReadingTheme;
  label: string;
  canvas: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
}> = [
  {
    id: 'paper',
    label: 'Paper',
    canvas: '#F7F6F2',
    surface: '#FFFFFF',
    border: '#E4E2DC',
    text: '#141413',
    muted: '#686660',
  },
  {
    id: 'warm',
    label: 'Warm',
    canvas: '#F3EEE4',
    surface: '#FCF9F2',
    border: '#E0D6C4',
    text: '#221D18',
    muted: '#786E62',
  },
  {
    id: 'night',
    label: 'Night',
    canvas: '#0C0E12',
    surface: '#14171F',
    border: '#252B39',
    text: '#F2F4F7',
    muted: '#98A0AE',
  },
];

function readStoredPreferences(): UserPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      readingFontSize:
        parsed.readingFontSize === 'small' ||
        parsed.readingFontSize === 'medium' ||
        parsed.readingFontSize === 'large'
          ? parsed.readingFontSize
          : 'medium',
      readingTheme:
        parsed.readingTheme === 'paper' ||
        parsed.readingTheme === 'warm' ||
        parsed.readingTheme === 'night'
          ? parsed.readingTheme
          : 'paper',
      notificationsEnabled:
        typeof parsed.notificationsEnabled === 'boolean'
          ? parsed.notificationsEnabled
          : true,
      hapticsEnabled:
        typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
      autoplayMedia:
        typeof parsed.autoplayMedia === 'boolean' ? parsed.autoplayMedia : true,
      dataSaver: typeof parsed.dataSaver === 'boolean' ? parsed.dataSaver : false,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

interface ThemeContextValue {
  mode: ReadingTheme;
  isDark: boolean;
  preferences: UserPreferences;
  setThemeMode: (mode: ReadingTheme) => void;
  updatePreferences: (partial: Partial<UserPreferences>) => void;
  triggerTactile: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'paper',
  isDark: false,
  preferences: DEFAULT_PREFERENCES,
  setThemeMode: () => {},
  updatePreferences: () => {},
  triggerTactile: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState<UserPreferences>(readStoredPreferences);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', preferences.readingTheme);
    if (preferences.readingTheme === 'night') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const scale = FONT_SCALE_META[preferences.readingFontSize]?.scale ?? 1;
    root.style.setProperty('--reader-scale', String(scale));

    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage failures
    }
  }, [preferences]);

  const updatePreferences = useCallback((partial: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...partial }));
  }, []);

  const setThemeMode = useCallback((mode: ReadingTheme) => {
    setPreferences((prev) => ({ ...prev, readingTheme: mode }));
  }, []);

  const triggerTactile = useCallback(() => {
    if (preferences.hapticsEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(10);
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }, [preferences.hapticsEnabled]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode: preferences.readingTheme,
      isDark: preferences.readingTheme === 'night',
      preferences,
      setThemeMode,
      updatePreferences,
      triggerTactile,
    }),
    [preferences, setThemeMode, updatePreferences, triggerTactile]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
