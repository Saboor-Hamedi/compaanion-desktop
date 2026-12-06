import React from 'react';
import { BookOpen, FilePlus2, GraduationCap, LogIn, Settings, Sparkles, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { canManagePosts, isAdmin } from '../../utils/roles.ts';

export type NavRoute = 'feed' | 'lessons' | 'ai' | 'profile' | 'settings' | 'auth';

interface BottomBarProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onOpenComposer: () => void;
}

const NAV_ITEMS: Array<{
  id: Exclude<NavRoute, 'auth'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'feed', label: 'Feed', icon: BookOpen },
  { id: 'lessons', label: 'Lessons', icon: GraduationCap },
  { id: 'ai', label: 'AI Tutor', icon: Sparkles },
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'settings', label: 'Settings', icon: Settings },
];

/**
 * Compact mobile-style navigation bar, fixed to the bottom-center of the
 * screen (floating pill). Replaces the old top header — intentionally small:
 * icon + 10px label per destination, ~52px tall total.
 */
export function BottomBar({ activeRoute, onNavigate, onOpenComposer }: BottomBarProps) {
  const { user } = useAuth();

  const canWrite = canManagePosts(user);
  const admin = isAdmin(user);
  // AI Tutor is an admin-only surface; managers keep CRUD on posts only.
  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.id === 'ai') return admin;
    if (item.id === 'settings') return Boolean(user);
    return true;
  });

  const handlePrimaryAction = () => {
    if (canWrite) {
      onOpenComposer();
    } else if (!user) {
      onNavigate('auth');
    } else {
      // Readers have no AI access; send them to the profile/library instead.
      onNavigate('profile');
    }
  };

  const primaryActionLabel = canWrite
    ? 'Write Post'
    : user
    ? 'My Library'
    : 'Sign In';
  const PrimaryActionIcon = canWrite ? FilePlus2 : user ? User : LogIn;

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed left-1/2 z-40 -translate-x-1/2"
      style={{ bottom: 'max(12px, env(safe-area-inset-bottom))' }}
    >
      <div
        className="flex max-w-[calc(100vw-1rem)] items-stretch gap-1 rounded-full border px-1.5 py-1.5 shadow-lg backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
          borderColor: 'var(--border-hairline)',
          boxShadow: '0 8px 28px rgba(0, 0, 0, 0.12)',
        }}
      >
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
              className="flex min-w-[52px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1.5 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{
                backgroundColor: isActive ? 'var(--bg-muted)' : 'transparent',
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[10px] leading-tight font-medium">{item.label}</span>
            </button>
          );
        })}

        <span
          aria-hidden="true"
          className="mx-0.5 w-px shrink-0"
          style={{ backgroundColor: 'var(--border-hairline)' }}
        />

        <button
          type="button"
          title={primaryActionLabel}
          aria-label={primaryActionLabel}
          onClick={handlePrimaryAction}
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center self-center rounded-full transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{
            backgroundColor: 'var(--accent-ink)',
            color: 'var(--text-inverse)',
          }}
        >
          <PrimaryActionIcon className="h-[18px] w-[18px]" />
        </button>
      </div>
    </nav>
  );
}
