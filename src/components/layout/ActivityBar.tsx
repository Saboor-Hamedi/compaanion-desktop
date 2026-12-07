import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CircleHelp,
  FileText,
  Gamepad2,
  GraduationCap,
  Library,
  Lightbulb,
  LogIn,
  MessagesSquare,
  NotebookPen,
  Plus,
  Settings,
  ShoppingBag,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { DesktopPlatform } from '../../services/desktop.ts';
import type { StoreFilter } from '../../utils/products.ts';
import { canManagePosts, isAdmin } from '../../utils/roles.ts';
import type { NavRoute } from './BottomBar.tsx';
import './activitybar.css';

interface ActivityBarProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onOpenComposer: () => void;
  feedCategory: string;
  onFeedCategory: (category: string) => void;
  storeFilter: StoreFilter;
  onStoreFilter: (filter: StoreFilter) => void;
  /** Clears room for the native macOS traffic lights at the bar's top. */
  platform?: DesktopPlatform;
}

interface ActivityItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const FEED_CATEGORY_ITEMS: ActivityItem[] = [
  { id: 'Study Notes', label: 'Study Notes', icon: NotebookPen },
  { id: 'Discussion', label: 'Discussion', icon: MessagesSquare },
  { id: 'Question', label: 'Question', icon: CircleHelp },
  { id: 'Resources', label: 'Resources', icon: Library },
  { id: 'Tips', label: 'Tips', icon: Lightbulb },
];

const STORE_TYPE_ITEMS: Array<{ id: StoreFilter; label: string; icon: ActivityItem['icon'] }> = [
  { id: 'article', label: 'Articles', icon: FileText },
  { id: 'lesson', label: 'Lesson packs', icon: GraduationCap },
  { id: 'game', label: 'Games', icon: Gamepad2 },
];

function ActivityButton({
  label,
  icon: Icon,
  active,
  onClick,
  category = false,
}: {
  label: string;
  icon: ActivityItem['icon'];
  active: boolean;
  onClick: () => void;
  category?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`activity-btn${category ? ' is-category' : ''}`}
      data-active={active}
      aria-label={label}
      aria-current={active && !category ? 'page' : undefined}
      aria-pressed={category ? active : undefined}
      title={label}
    >
      <Icon className="activity-icon" />
      <span className="activity-tooltip" aria-hidden="true">
        {label}
      </span>
    </button>
  );
}

/**
 * Desktop activity bar: a slim (35px), FIXED, full-height vertical strip —
 * it runs parallel to the titlebar (together they form the L-shaped window
 * chrome) and never moves when the page scrolls.
 *
 * The contextual group (feed categories / store types) is persistent: it
 * shows the last surface the user visited and stays open on every other
 * route (Lessons, Profile, Settings, AI Tutor, Auth) instead of closing.
 * Selecting a category/type from another route navigates to that surface,
 * so the tabs are always functional and the bar never jumps.
 */
export function ActivityBar({
  activeRoute,
  onNavigate,
  onOpenComposer,
  feedCategory,
  onFeedCategory,
  storeFilter,
  onStoreFilter,
  platform,
}: ActivityBarProps) {
  const { user } = useAuth();
  const admin = isAdmin(user);
  const canWrite = canManagePosts(user);

  // Persistent contextual surface: only feed/store visits change it, so
  // opening Lessons (or any other route) never closes the open tabs.
  const [contextRoute, setContextRoute] = useState<'feed' | 'store'>('feed');
  useEffect(() => {
    if (activeRoute === 'feed' || activeRoute === 'store') {
      setContextRoute(activeRoute);
    }
  }, [activeRoute]);

  const primaryItems: Array<{ id: NavRoute; label: string; icon: ActivityItem['icon'] }> = [
    { id: 'feed', label: 'Feed', icon: BookOpen },
    { id: 'store', label: 'Store', icon: ShoppingBag },
  ];

  const userInitial = (user?.fullName || user?.email || '').trim().charAt(0).toUpperCase();

  return (
    <aside
      className={`activity-bar${platform === 'macos' ? ' is-mac' : ''}`}
      aria-label="Activity bar"
    >
      <div className="activity-group">
        {/* Profile picture at the very top */}
        <button
          type="button"
          onClick={() => onNavigate('profile')}
          className="activity-btn"
          data-active={activeRoute === 'profile'}
          aria-label={user ? `${user.fullName} — Profile & Library` : 'Profile & Library'}
          aria-current={activeRoute === 'profile' ? 'page' : undefined}
          title={user ? `${user.fullName} — Profile & Library` : 'Profile & Library'}
        >
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.fullName}
              className="activity-avatar"
              referrerPolicy="no-referrer"
            />
          ) : userInitial ? (
            <span className="activity-avatar-initial" aria-hidden="true">
              {userInitial}
            </span>
          ) : (
            <User className="activity-icon" />
          )}
          <span className="activity-tooltip" aria-hidden="true">
            {user ? `${user.fullName} · Profile` : 'Profile & Library'}
          </span>
        </button>

        {primaryItems.map((item) => (
          <ActivityButton
            key={item.id}
            label={item.label}
            icon={item.icon}
            active={activeRoute === item.id}
            onClick={() => {
              if (item.id === 'feed') onFeedCategory('All');
              if (item.id === 'store') onStoreFilter('all');
              onNavigate(item.id);
            }}
          />
        ))}
      </div>

      {/* Persistent contextual tabs — never close when switching routes */}
      <span className="activity-divider" aria-hidden="true" />
      {contextRoute === 'feed' ? (
        <div className="activity-group" role="group" aria-label="Article categories">
          {FEED_CATEGORY_ITEMS.map((item) => (
            <ActivityButton
              key={item.id}
              label={item.label}
              icon={item.icon}
              active={feedCategory === item.id}
              onClick={() => {
                onFeedCategory(feedCategory === item.id ? 'All' : item.id);
                if (activeRoute !== 'feed') onNavigate('feed');
              }}
              category
            />
          ))}
        </div>
      ) : (
        <div className="activity-group" role="group" aria-label="Product types">
          {STORE_TYPE_ITEMS.map((item) => (
            <ActivityButton
              key={item.id}
              label={item.label}
              icon={item.icon}
              active={storeFilter === item.id}
              onClick={() => {
                onStoreFilter(storeFilter === item.id ? 'all' : item.id);
                if (activeRoute !== 'store') onNavigate('store');
              }}
              category
            />
          ))}
        </div>
      )}

      <span className="activity-spacer" aria-hidden="true" />

      <div className="activity-group">
        {canWrite && (
          <ActivityButton
            label="Publish a product"
            icon={Plus}
            active={false}
            onClick={onOpenComposer}
          />
        )}
        {user ? (
          <ActivityButton
            label="Settings & Administration"
            icon={Settings}
            active={activeRoute === 'settings'}
            onClick={() => onNavigate('settings')}
          />
        ) : (
          <ActivityButton
            label="Sign in"
            icon={LogIn}
            active={activeRoute === 'auth'}
            onClick={() => onNavigate('auth')}
          />
        )}
        {admin && (
          <ActivityButton
            label="AI Reading Tutor"
            icon={Sparkles}
            active={activeRoute === 'ai'}
            onClick={() => onNavigate('ai')}
          />
        )}
      </div>
    </aside>
  );
}
