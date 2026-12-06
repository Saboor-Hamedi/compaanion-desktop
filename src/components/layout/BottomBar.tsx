import React from 'react';
import {
  BookOpen,
  FilePlus2,
  GraduationCap,
  LogIn,
  ShoppingBag,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { canManagePosts, isAdmin } from '../../utils/roles.ts';
import './dock.css';

export type NavRoute = 'feed' | 'store' | 'lessons' | 'ai' | 'profile' | 'settings' | 'auth';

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
  { id: 'store', label: 'Store', icon: ShoppingBag },
  { id: 'lessons', label: 'Lessons', icon: GraduationCap },
  { id: 'ai', label: 'AI', icon: Sparkles },
  { id: 'profile', label: 'Profile', icon: User },
];

/**
 * Compact mobile island dock. Desktop uses the vertical ActivityBar instead, so
 * this only renders below `md`. It is one frosted island: the destinations share
 * the island width equally (fluid from 320px up, with the admin-only AI item
 * included), a hairline divider, then the labelled primary action. Below 400px
 * — or with six destinations — only the active destination keeps its text label
 * (see dock.css). Settings is reached from the titlebar account pill → Profile →
 * Settings (or `Mod+,`) so the island stays small.
 */
export function BottomBar({ activeRoute, onNavigate, onOpenComposer }: BottomBarProps) {
  const { user } = useAuth();

  const canWrite = canManagePosts(user);
  const admin = isAdmin(user);
  const visibleNavItems = NAV_ITEMS.filter((item) => (item.id === 'ai' ? admin : true));

  const handlePrimaryAction = () => {
    if (canWrite) {
      onOpenComposer();
    } else if (!user) {
      onNavigate('auth');
    } else {
      onNavigate('profile');
    }
  };

  const primaryActionLabel = canWrite ? 'Write post' : user ? 'My library' : 'Sign in';
  const primaryActionShortLabel = canWrite ? 'Write' : user ? 'Library' : 'Sign in';
  const PrimaryActionIcon = canWrite ? FilePlus2 : user ? User : LogIn;

  return (
    <nav aria-label="Primary navigation" className="dock-root">
      <div className="dock-island" data-dense={visibleNavItems.length > 5}>
        <div className="dock-group" role="group" aria-label="Destinations">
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
                data-active={isActive}
                onClick={() => onNavigate(item.id)}
                className="dock-item"
              >
                <Icon aria-hidden="true" />
                <span className="dock-label" aria-hidden="true">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        <span className="dock-divider" aria-hidden="true" />

        <button
          type="button"
          title={primaryActionLabel}
          aria-label={primaryActionLabel}
          aria-current={!canWrite && !user && activeRoute === 'auth' ? 'page' : undefined}
          data-active={!canWrite && !user && activeRoute === 'auth'}
          onClick={handlePrimaryAction}
          className="dock-primary"
        >
          <PrimaryActionIcon aria-hidden="true" />
          <span className="dock-primary-label" aria-hidden="true">
            {primaryActionShortLabel}
          </span>
        </button>
      </div>
    </nav>
  );
}
