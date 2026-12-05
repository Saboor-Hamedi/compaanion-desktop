import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { canManagePosts } from '../../utils/roles.ts';

export type NavRoute = 'feed' | 'lessons' | 'ai' | 'profile' | 'settings' | 'auth';

interface TopBarProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onOpenComposer: () => void;
}

const NAV_LINKS: Array<{ id: Exclude<NavRoute, 'auth'>; label: string }> = [
  { id: 'feed', label: 'Feed' },
  { id: 'lessons', label: 'Lessons' },
  { id: 'ai', label: 'AI Tutor' },
  { id: 'profile', label: 'Profile' },
  { id: 'settings', label: 'Settings' },
];

export function TopBar({ activeRoute, onNavigate, onOpenComposer }: TopBarProps) {
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const canWrite = canManagePosts(user);
  const visibleNavLinks = user ? NAV_LINKS : NAV_LINKS.filter((item) => item.id !== 'settings');

  const handlePrimaryAction = () => {
    setMobileOpen(false);
    if (canWrite) {
      onOpenComposer();
    } else if (!user) {
      onNavigate('auth');
    } else {
      onNavigate('ai');
    }
  };

  const primaryActionLabel = canWrite ? 'Write Post' : user ? 'Ask Tutor' : 'Sign In';

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single wordmark */}
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            onNavigate('feed');
          }}
          className="cursor-pointer font-serif text-xl font-semibold tracking-tight whitespace-nowrap shrink-0 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4"
          style={{ color: 'var(--text-primary)' }}
        >
          Companion
        </button>

        {/* Zone 2: 5 clean single-line text links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {visibleNavLinks.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="relative cursor-pointer py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4"
                style={{
                  color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {item.label}
                {isActive && (
                  <span
                    className="absolute right-0 bottom-0 left-0 h-[1.5px]"
                    style={{ backgroundColor: 'var(--accent-brand)' }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action (+ compact mobile menu toggle on narrow viewports) */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handlePrimaryAction}
            className="cursor-pointer rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--text-inverse)',
            }}
          >
            {primaryActionLabel}
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border md:hidden"
            style={{
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Collapsible mobile menu */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t px-4 py-3 md:hidden"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="flex flex-col gap-1">
            {visibleNavLinks.map((item) => {
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onNavigate(item.id);
                  }}
                  className="flex h-11 cursor-pointer items-center justify-between rounded-md px-3 text-left text-sm font-medium transition-colors"
                  style={{
                    backgroundColor: isActive ? 'var(--bg-muted)' : 'transparent',
                    color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      className="text-xs font-semibold"
                      style={{ color: 'var(--accent-brand)' }}
                    >
                      Active
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
