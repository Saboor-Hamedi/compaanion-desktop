import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  Database,
  Eye,
  EyeOff,
  FileText,
  Keyboard,
  Lock,
  Palette,
  Search,
  Trash2,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { FONT_SCALE_META, THEME_OPTIONS, useTheme } from '../../context/ThemeContext.tsx';
import { api } from '../../services/api.ts';
import type {
  DesktopEnvironmentInfo,
  PendingDesktopUpdate,
} from '../../services/desktop.ts';
import type {
  AdminAnalytics,
  ManagedUser,
  ReadingFontSize,
  UserRole,
} from '../../types/index.ts';
import { formatCount, formatPrice, timeAgo } from '../../utils/format.ts';
import { isAdmin, ROLE_META } from '../../utils/roles.ts';
import { ConfirmModal } from '../ui/ConfirmModal.tsx';

export type SettingsTab =
  | 'appearance'
  | 'desktop'
  | 'personal'
  | 'security'
  | 'users'
  | 'analytics'
  | 'legal';

interface SettingsViewProps {
  onNavigateAuth: () => void;
  onOpenPostById: (postId: string) => void;
  desktopEnv?: DesktopEnvironmentInfo;
  pendingUpdate?: PendingDesktopUpdate | null;
  checkingUpdates?: boolean;
  onCheckForUpdates?: () => void;
  onOpenUpdatePrompt?: () => void;
  onOpenCommandPalette?: () => void;
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div
      className="flex items-center justify-between gap-4 py-4"
      style={{ borderColor: 'var(--border-hairline)' }}
    >
      <div>
        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
          {title}
        </p>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
          {description}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors"
        style={{
          backgroundColor: checked ? 'var(--accent-brand)' : 'var(--border-hairline)',
        }}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsView({
  onNavigateAuth,
  onOpenPostById,
  desktopEnv,
  pendingUpdate,
  checkingUpdates,
  onCheckForUpdates,
  onOpenUpdatePrompt,
  onOpenCommandPalette,
}: SettingsViewProps) {
  const { user, systemStatus, updateUser, updateSessionToken, logout } = useAuth();
  const { mode, preferences, setThemeMode, updatePreferences } = useTheme();
  const { notify } = useNotifications();

  const userIsAdmin = isAdmin(user);
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');

  // Personal info state
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Admin Users state
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  // Admin Analytics state
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  useEffect(() => {
    setFullName(user?.fullName || '');
    setAvatarUrl(user?.avatarUrl || '');
  }, [user]);

  const loadUsers = useCallback(async () => {
    if (!userIsAdmin) return;
    setUsersLoading(true);
    try {
      const res = await api.adminListUsers(userSearch);
      setUsers(res.users);
    } catch (err) {
      notify(
        'Could not load users',
        err instanceof Error ? err.message : 'Please try again.',
        'error'
      );
    } finally {
      setUsersLoading(false);
    }
  }, [notify, userIsAdmin, userSearch]);

  const loadAnalytics = useCallback(async () => {
    if (!userIsAdmin) return;
    setAnalyticsLoading(true);
    try {
      const data = await api.adminGetAnalytics();
      setAnalytics(data);
    } catch (err) {
      notify(
        'Could not load analytics',
        err instanceof Error ? err.message : 'Please try again.',
        'error'
      );
    } finally {
      setAnalyticsLoading(false);
    }
  }, [notify, userIsAdmin]);

  useEffect(() => {
    if (activeTab === 'users' && userIsAdmin) {
      loadUsers();
    }
    if (activeTab === 'analytics' && userIsAdmin) {
      loadAnalytics();
    }
  }, [activeTab, loadAnalytics, loadUsers, userIsAdmin]);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      notify('File too large', 'Avatar photo must be under 1.5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      notify('Display name required', 'Please enter your name.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await api.updateProfile({
        fullName: fullName.trim(),
        avatarUrl: avatarUrl.trim() || null,
      });
      updateUser(res.user, res.token);
      notify('Profile updated', 'Your personal information has been saved.', 'success');
    } catch (err) {
      notify(
        'Update failed',
        err instanceof Error ? err.message : 'Unable to save profile.',
        'error'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      notify('Password too short', 'Use at least 8 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('Passwords do not match', 'Confirm your new password identically.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await api.changePassword(currentPassword, newPassword);
      if (res.token) updateSessionToken(res.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify('Password updated', 'Your account password was changed securely.', 'success');
    } catch (err) {
      notify(
        'Password update failed',
        err instanceof Error ? err.message : 'Check your current password.',
        'error'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await api.deleteAccount();
      setDeleteModalOpen(false);
      // Silent logout — no notification on the logout flow.
      logout();
    } catch (err) {
      notify(
        'Could not delete account',
        err instanceof Error ? err.message : 'Please try again.',
        'error'
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleRoleChange = async (target: ManagedUser, nextRole: UserRole) => {
    if (target.role === nextRole || updatingUserId) return;
    setUpdatingUserId(target.id);
    try {
      const res = await api.adminUpdateUserRole(target.id, nextRole);
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
      notify('Role updated', `${target.fullName} is now ${ROLE_META[nextRole].label}.`, 'success');
    } catch (err) {
      notify(
        'Role update failed',
        err instanceof Error ? err.message : 'Unable to update role.',
        'error'
      );
    } finally {
      setUpdatingUserId(null);
    }
  };

  const passwordStrength =
    newPassword.length === 0
      ? 0
      : newPassword.length < 6
      ? 1
      : newPassword.length >= 10 && /[0-9]/.test(newPassword) && /[^a-zA-Z0-9]/.test(newPassword)
      ? 3
      : 2;

  const filteredUsers =
    roleFilter === 'all' ? users : users.filter((u) => u.role === roleFilter);

  const navItems: Array<{
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
    { id: 'appearance', label: 'Appearance & Reading', icon: Palette },
    { id: 'desktop', label: 'Desktop & Shortcuts', icon: Keyboard },
    { id: 'personal', label: 'Personal Information', icon: User },
    { id: 'security', label: 'Security & Account', icon: Lock },
    { id: 'users', label: 'Manage Users', icon: Users, adminOnly: true },
    { id: 'analytics', label: 'Analytics Dashboard', icon: BarChart3, adminOnly: true },
    { id: 'legal', label: 'Connections & Legal', icon: FileText },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <header className="border-b pb-6" style={{ borderColor: 'var(--border-hairline)' }}>
        <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl" style={{ color: 'var(--text-primary)' }}>
          Settings &amp; Administration
        </h1>
        <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Customize your reading atmosphere, manage account credentials, and oversee platform permissions.
        </p>
      </header>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Navigation Rail */}
        <aside className="lg:col-span-3">
          <nav aria-label="Settings sections" className="space-y-1">
            {navItems
              .filter((item) => !item.adminOnly || userIsAdmin)
              .map((item) => {
                const active = activeTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      border: active
                        ? '1px solid var(--border-hairline)'
                        : '1px solid transparent',
                    }}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </aside>

        {/* Main Settings Panel */}
        <div className="lg:col-span-9">
          {/* 1. APPEARANCE & READING */}
          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <section
                className="rounded-xl border p-6"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <h2 className="font-serif text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Reading Theme
                </h2>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Changes apply instantly across every view and persist on this browser.
                </p>

                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {THEME_OPTIONS.map((opt) => {
                    const active = mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setThemeMode(opt.id);
                        }}
                        className="cursor-pointer rounded-xl p-3 text-left transition-all"
                        style={{
                          backgroundColor: opt.canvas,
                          border: active
                            ? '2px solid var(--accent-brand)'
                            : `1px solid ${opt.border}`,
                        }}
                      >
                        <div
                          className="rounded-md border p-3"
                          style={{
                            backgroundColor: opt.surface,
                            borderColor: opt.border,
                          }}
                        >
                          <div
                            className="h-2 w-3/4 rounded-full"
                            style={{ backgroundColor: opt.text }}
                          />
                          <div
                            className="mt-2 h-1.5 w-1/2 rounded-full opacity-55"
                            style={{ backgroundColor: opt.muted }}
                          />
                        </div>
                        <div className="mt-3 flex items-center justify-between px-1">
                          <span className="text-xs font-semibold" style={{ color: opt.text }}>
                            {opt.label}
                          </span>
                          {active && (
                            <span
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-white"
                              style={{ backgroundColor: 'var(--accent-brand)' }}
                            >
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Reading Text Size */}
                <div className="mt-8">
                  <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Reading Text Size
                  </label>
                  <div
                    className="mt-2 grid grid-cols-3 gap-1.5 rounded-lg p-1"
                    style={{ backgroundColor: 'var(--bg-muted)' }}
                  >
                    {(['small', 'medium', 'large'] as ReadingFontSize[]).map((sz) => {
                      const active = preferences.readingFontSize === sz;
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => updatePreferences({ readingFontSize: sz })}
                          className="cursor-pointer rounded-md py-2 text-xs font-semibold transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                            color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                          }}
                        >
                          {FONT_SCALE_META[sz].label}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    className="mt-4 rounded-lg border p-4"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <p className="text-xs font-semibold" style={{ color: 'var(--accent-brand)' }}>
                      Live Reader Preview
                    </p>
                    <p
                      className="mt-2 font-serif leading-relaxed"
                      style={{
                        color: 'var(--text-primary)',
                        fontSize: `${FONT_SCALE_META[preferences.readingFontSize].samplePx}px`,
                      }}
                    >
                      Companion adapts smoothly across phones, tablets, and desktops so long-form monographs remain effortless to read.
                    </p>
                  </div>
                </div>
              </section>

              <section
                className="divide-y rounded-xl border px-6 py-2"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <ToggleRow
                  title="In-App Notifications"
                  description="Show toast alerts for saved drafts, completed lessons, and copied links"
                  checked={preferences.notificationsEnabled}
                  onChange={(val) => updatePreferences({ notificationsEnabled: val })}
                />
                <ToggleRow
                  title="Autoplay Video & Media"
                  description="Load companion YouTube lectures automatically inside articles"
                  checked={preferences.autoplayMedia}
                  onChange={(val) => updatePreferences({ autoplayMedia: val })}
                />
                <ToggleRow
                  title="Data Saver Mode"
                  description="Defer heavy cover images and video previews until you tap to load them"
                  checked={preferences.dataSaver}
                  onChange={(val) => updatePreferences({ dataSaver: val })}
                />
                <ToggleRow
                  title="Tactile Feedback"
                  description="Enable gentle vibration feedback on supported touch devices"
                  checked={preferences.hapticsEnabled}
                  onChange={(val) => updatePreferences({ hapticsEnabled: val })}
                />
              </section>
            </div>
          )}

          {/* 2. PERSONAL INFORMATION */}
          {activeTab === 'personal' && (
            <section
              className="rounded-xl border p-6"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <h2 className="font-serif text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                Personal Information
              </h2>
              {!user ? (
                <div className="mt-4">
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    Sign in to update your display name and profile photo.
                  </p>
                  <button
                    type="button"
                    onClick={onNavigateAuth}
                    className="mt-4 cursor-pointer rounded-md px-4 py-2 text-xs font-semibold"
                    style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
                  >
                    Sign In
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSaveProfile} className="mt-6 space-y-5">
                  <div className="flex flex-wrap items-center gap-4">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={fullName || user.fullName}
                        referrerPolicy="no-referrer"
                        className="h-16 w-16 rounded-full border object-cover"
                        style={{ borderColor: 'var(--border-hairline)' }}
                      />
                    ) : (
                      <div
                        className="flex h-16 w-16 items-center justify-center rounded-full border font-serif text-xl font-semibold"
                        style={{
                          backgroundColor: 'var(--bg-muted)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {(fullName || user.email).slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold"
                        style={{
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload Photo</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleAvatarUpload}
                          className="hidden"
                        />
                      </label>
                      {avatarUrl && (
                        <button
                          type="button"
                          onClick={() => setAvatarUrl('')}
                          className="cursor-pointer rounded-md border px-3 py-2 text-xs font-semibold"
                          style={{
                            borderColor: 'var(--border-hairline)',
                            color: 'var(--status-error)',
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Display Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-1.5 w-full max-w-md rounded-md border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Avatar Image URL (optional)
                    </label>
                    <input
                      type="text"
                      value={avatarUrl}
                      onChange={(e) => setAvatarUrl(e.target.value)}
                      placeholder="https://..."
                      className="mt-1.5 w-full max-w-md rounded-md border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>

                  <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Email: <span className="font-mono" style={{ color: 'var(--text-primary)' }}>{user.email}</span> · Role:{' '}
                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {ROLE_META[user.role].label}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="cursor-pointer rounded-md px-5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                    style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
                  >
                    {savingProfile ? 'Saving…' : 'Save Personal Info'}
                  </button>
                </form>
              )}
            </section>
          )}

          {/* 3. SECURITY & ACCOUNT */}
          {activeTab === 'security' && (
            <div className="space-y-6">
              <section
                className="rounded-xl border p-6"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-serif text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Change Password
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    <span>{showPasswords ? 'Hide' : 'Show'}</span>
                  </button>
                </div>

                {!user ? (
                  <div className="mt-4">
                    <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                      Sign in to update your password or manage account security.
                    </p>
                    <button
                      type="button"
                      onClick={onNavigateAuth}
                      className="mt-4 cursor-pointer rounded-md px-4 py-2 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
                    >
                      Sign In
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleChangePassword} className="mt-5 max-w-md space-y-4">
                    <div>
                      <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        Current Password
                      </label>
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="mt-1.5 w-full rounded-md border px-3.5 py-2.5 text-sm outline-none"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        New Password
                      </label>
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="mt-1.5 w-full rounded-md border px-3.5 py-2.5 text-sm outline-none"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      {newPassword.length > 0 && (
                        <div className="mt-2 flex items-center gap-2 text-xs">
                          <div className="flex flex-1 gap-1">
                            {[1, 2, 3].map((lvl) => (
                              <div
                                key={lvl}
                                className="h-1 flex-1 rounded-full"
                                style={{
                                  backgroundColor:
                                    passwordStrength >= lvl
                                      ? passwordStrength === 3
                                        ? 'var(--status-success)'
                                        : passwordStrength === 2
                                        ? '#D97706'
                                        : 'var(--status-error)'
                                      : 'var(--border-hairline)',
                                }}
                              />
                            ))}
                          </div>
                          <span style={{ color: 'var(--text-secondary)' }}>
                            {passwordStrength === 3
                              ? 'Strong'
                              : passwordStrength === 2
                              ? 'Good'
                              : 'Weak'}
                          </span>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        Confirm New Password
                      </label>
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="mt-1.5 w-full rounded-md border px-3.5 py-2.5 text-sm outline-none"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingPassword}
                      className="cursor-pointer rounded-md px-5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                      style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
                    >
                      {savingPassword ? 'Updating…' : 'Update Password'}
                    </button>
                  </form>
                )}
              </section>

              {user && (
                <section
                  className="rounded-xl border p-6"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <h3 className="font-serif text-lg font-semibold" style={{ color: 'var(--status-error)' }}>
                    Danger Zone
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    Deleting your account permanently removes your profile, authored drafts, search history, and purchase records.
                  </p>
                  <button
                    type="button"
                    onClick={() => setDeleteModalOpen(true)}
                    className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-4 py-2 text-xs font-semibold"
                    style={{
                      borderColor: 'var(--status-error)',
                      color: 'var(--status-error)',
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Account</span>
                  </button>
                </section>
              )}
            </div>
          )}

          {/* 4. ADMIN MANAGE USERS */}
          {activeTab === 'users' && userIsAdmin && (
            <section
              className="rounded-xl border p-6"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-serif text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Manage Users &amp; Roles
                  </h2>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Role changes take effect immediately on every protected API request.
                  </p>
                </div>

                <div
                  className="flex items-center rounded-md border px-3"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <Search className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Filter by name or email…"
                    className="h-9 bg-transparent px-2 text-xs outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>
              </div>

              <div className="mt-4 flex items-center gap-1.5">
                {(['all', 'admin', 'manager', 'reader'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className="cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold capitalize"
                    style={{
                      backgroundColor: roleFilter === r ? 'var(--accent-ink)' : 'transparent',
                      color: roleFilter === r ? 'var(--text-inverse)' : 'var(--text-secondary)',
                    }}
                  >
                    {r}
                  </button>
                ))}
              </div>

              {usersLoading ? (
                <p className="mt-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Loading member directory…
                </p>
              ) : filteredUsers.length === 0 ? (
                <p className="mt-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  No users match the current filter.
                </p>
              ) : (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}>
                        <th className="py-2.5 pr-4 font-medium">Member</th>
                        <th className="py-2.5 pr-4 font-medium">Joined</th>
                        <th className="py-2.5 text-right font-medium">Role</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                      {filteredUsers.map((member) => {
                        const isSelf = member.id === user?.id;
                        return (
                          <tr key={member.id}>
                            <td className="py-3 pr-4">
                              <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
                                {member.fullName} {isSelf ? '(You)' : ''}
                              </p>
                              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                                {member.email}
                              </p>
                            </td>
                            <td className="py-3 pr-4 font-mono text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                              {timeAgo(member.createdAt)}
                            </td>
                            <td className="py-3 text-right">
                              <select
                                aria-label={`Role for ${member.fullName}`}
                                value={member.role}
                                disabled={isSelf || updatingUserId === member.id}
                                onChange={(e) =>
                                  handleRoleChange(member, e.target.value as UserRole)
                                }
                                className="rounded-md border px-2.5 py-1.5 text-xs font-semibold outline-none disabled:opacity-50"
                                style={{
                                  backgroundColor: 'var(--bg-canvas)',
                                  borderColor: 'var(--border-hairline)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                <option value="reader">Reader</option>
                                <option value="manager">Manager</option>
                                <option value="admin">Admin</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* 5. ADMIN ANALYTICS */}
          {activeTab === 'analytics' && userIsAdmin && (
            <div className="space-y-6">
              {analyticsLoading ? (
                <div
                  className="rounded-xl border p-8 text-sm"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Loading platform analytics…
                </div>
              ) : analytics ? (
                <>
                  <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    {[
                      {
                        label: 'PayPal Revenue',
                        value: `$${analytics.summary.totalRevenue.toFixed(2)}`,
                        sub: `${analytics.summary.totalPurchases} completed sales`,
                      },
                      {
                        label: 'Members',
                        value: formatCount(analytics.summary.totalUsers),
                        sub: `${analytics.summary.adminCount} admin · ${analytics.summary.managerCount} mgr`,
                      },
                      {
                        label: 'Published Editions',
                        value: formatCount(analytics.summary.totalPosts),
                        sub: `${analytics.summary.paidPostsCount} paid · ${analytics.summary.freePostsCount} free`,
                      },
                      {
                        label: 'Total Appreciation',
                        value: formatCount(analytics.summary.totalLikes),
                        sub: 'Cumulative post likes',
                      },
                    ].map((kpi) => (
                      <div
                        key={kpi.label}
                        className="rounded-xl border p-5"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-hairline)',
                        }}
                      >
                        <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                          {kpi.label}
                        </p>
                        <p className="mt-2 font-mono text-2xl font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                          {kpi.value}
                        </p>
                        <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {kpi.sub}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    <section
                      className="rounded-xl border p-6"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      <h3 className="font-serif text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Most Purchased Editions
                      </h3>
                      {analytics.mostPurchasedPosts.length === 0 ? (
                        <p className="mt-4 text-xs" style={{ color: 'var(--text-secondary)' }}>
                          No completed PayPal purchases recorded yet.
                        </p>
                      ) : (
                        <div className="mt-4 divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                          {analytics.mostPurchasedPosts.map((p, idx) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => onOpenPostById(p.id)}
                              className="flex w-full cursor-pointer items-center justify-between gap-3 py-3 text-left hover:opacity-80"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-serif text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                                  {idx + 1}. {p.title}
                                </p>
                                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                                  {p.purchasesCount} sale{p.purchasesCount === 1 ? '' : 's'} · {formatPrice(p.price)}
                                </p>
                              </div>
                              <span className="shrink-0 font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--status-success)' }}>
                                ${p.revenue.toFixed(2)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </section>

                    <section
                      className="rounded-xl border p-6"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      <h3 className="font-serif text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Most Liked Articles
                      </h3>
                      <div className="mt-4 divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                        {analytics.topLikedPosts.map((p, idx) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onOpenPostById(p.id)}
                            className="flex w-full cursor-pointer items-center justify-between gap-3 py-3 text-left hover:opacity-80"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-serif text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                                {idx + 1}. {p.title}
                              </p>
                              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                                {p.author} · {p.category}
                              </p>
                            </div>
                            <span className="shrink-0 font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--accent-brand)' }}>
                              {formatCount(p.likes)} likes
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* 1b. DESKTOP & SHORTCUTS */}
          {activeTab === 'desktop' && (
            <div className="space-y-6">
              <section
                className="rounded-xl border p-6"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2
                      className="font-serif text-xl font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      Cross-Platform Keyboard Shortcuts
                    </h2>
                    <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Adapted automatically for macOS (⌘), Windows (Ctrl), and Linux (Ctrl) across both Tauri 2.0 desktop and web.
                    </p>
                  </div>
                  {onOpenCommandPalette && (
                    <button
                      type="button"
                      onClick={onOpenCommandPalette}
                      className="cursor-pointer rounded-md px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--accent-ink)',
                        color: 'var(--text-inverse)',
                      }}
                    >
                      Open Command Palette
                    </button>
                  )}
                </div>

                <dl
                  className="mt-5 divide-y text-sm"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  {[
                    ['Open Command Palette', `${desktopEnv?.modifierKey || 'Ctrl'} + K`],
                    ['Editorial Feed', `${desktopEnv?.modifierKey || 'Ctrl'} + 1`],
                    ['Interactive Lessons', `${desktopEnv?.modifierKey || 'Ctrl'} + 2`],
                    ['AI Reading Tutor', `${desktopEnv?.modifierKey || 'Ctrl'} + 3`],
                    ['Profile & Library', `${desktopEnv?.modifierKey || 'Ctrl'} + 4`],
                    ['Settings', `${desktopEnv?.modifierKey || 'Ctrl'} + ,`],
                    ['Cycle Reading Theme', `${desktopEnv?.modifierKey || 'Ctrl'} + Shift + L`],
                    ['Compose New Article (Creators)', `${desktopEnv?.modifierKey || 'Ctrl'} + N`],
                  ].map(([label, keys]) => (
                    <div key={label} className="flex items-center justify-between py-3">
                      <dt style={{ color: 'var(--text-primary)' }}>{label}</dt>
                      <dd>
                        <kbd
                          className="rounded border px-2 py-1 font-mono text-xs font-medium"
                          style={{
                            borderColor: 'var(--border-hairline)',
                            backgroundColor: 'var(--bg-canvas)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {keys}
                        </kbd>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>

              <section
                className="rounded-xl border p-6"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <h3
                  className="font-serif text-lg font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Tauri 2.0 Desktop Targets
                </h3>
                <p
                  className="mt-1 text-xs leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Native application bundles are configured in <code className="font-mono">src-tauri/</code> with native menus, overlay titlebar support on macOS, WebView2 installers on Windows, and AppImage/DEB packaging on Linux.
                </p>

                <dl
                  className="mt-4 divide-y text-sm"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <div className="flex items-center justify-between py-3">
                    <dt style={{ color: 'var(--text-secondary)' }}>Active Environment</dt>
                    <dd className="font-mono text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {desktopEnv?.isDesktop
                        ? `Tauri ${desktopEnv.tauriVersion || '2.0'} Desktop (${desktopEnv.platform} · ${desktopEnv.arch})`
                        : `Web Runtime (${desktopEnv?.platform || 'browser'})`}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt style={{ color: 'var(--text-secondary)' }}>macOS Build Targets</dt>
                    <dd className="font-mono text-xs" style={{ color: 'var(--text-primary)' }}>
                      Apple Silicon &amp; Intel (.dmg, .app · macOS 10.15+)
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt style={{ color: 'var(--text-secondary)' }}>Windows Build Targets</dt>
                    <dd className="font-mono text-xs" style={{ color: 'var(--text-primary)' }}>
                      Windows 10/11 WebView2 (.msi, NSIS .exe)
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt style={{ color: 'var(--text-secondary)' }}>Linux Build Targets</dt>
                    <dd className="font-mono text-xs" style={{ color: 'var(--text-primary)' }}>
                      WebKitGTK 4.1 (.deb, .AppImage, .rpm)
                    </dd>
                  </div>
                </dl>
              </section>

              <section
                className="rounded-xl border p-6"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3
                      className="font-serif text-lg font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      Automatic Desktop Updates
                    </h3>
                    <p
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Updates download silently in the background from GitHub Releases and prompt you to install on launch — just like VS Code, with zero terminal windows.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {pendingUpdate && onOpenUpdatePrompt ? (
                      <button
                        type="button"
                        onClick={onOpenUpdatePrompt}
                        className="cursor-pointer rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--accent-brand)',
                          color: '#FFFFFF',
                        }}
                      >
                        Install v{pendingUpdate.version}
                      </button>
                    ) : (
                      onCheckForUpdates && (
                        <button
                          type="button"
                          onClick={onCheckForUpdates}
                          disabled={checkingUpdates}
                          className="cursor-pointer rounded-md border px-4 py-2 text-xs font-semibold whitespace-nowrap transition-opacity hover:opacity-80 disabled:opacity-60"
                          style={{
                            borderColor: 'var(--border-hairline)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {checkingUpdates ? 'Checking…' : 'Check for Updates'}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <dl
                  className="mt-4 divide-y text-sm"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  <div className="flex items-center justify-between py-3">
                    <dt style={{ color: 'var(--text-secondary)' }}>Installed Version</dt>
                    <dd className="font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      v{desktopEnv?.appVersion || '1.0.0'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt style={{ color: 'var(--text-secondary)' }}>Release Channel</dt>
                    <dd className="font-mono text-xs" style={{ color: 'var(--text-primary)' }}>
                      github.com/Saboor-Hamedi/companion-desktop
                    </dd>
                  </div>
                </dl>
              </section>
            </div>
          )}

          {/* 6. CONNECTIONS & LEGAL */}
          {activeTab === 'legal' && (
            <div className="space-y-6">
              <section
                className="rounded-xl border p-6"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4" style={{ color: 'var(--accent-brand)' }} />
                  <h2 className="font-serif text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Backend Integrations
                  </h2>
                </div>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  All database, PayPal, and AI credentials are read exclusively on the Express server from environment secrets.
                </p>

                <dl className="mt-5 divide-y text-sm" style={{ borderColor: 'var(--border-hairline)' }}>
                  <div className="flex items-center justify-between py-3">
                    <dt style={{ color: 'var(--text-secondary)' }}>PostgreSQL / Supabase</dt>
                    <dd className="font-mono text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {systemStatus?.databaseMode === 'supabase'
                        ? 'Connected (Supabase Service Role)'
                        : 'Local Preview Store (Configure SUPABASE_URL)'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt style={{ color: 'var(--text-secondary)' }}>PayPal REST API v2</dt>
                    <dd className="font-mono text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {systemStatus?.paypalMode === 'live'
                        ? 'Live Production'
                        : systemStatus?.paypalMode === 'sandbox'
                        ? 'PayPal Sandbox'
                        : 'Preview Sandbox Checkout'}
                    </dd>
                  </div>
                  {userIsAdmin && (
                    <div className="flex items-center justify-between py-3">
                      <dt style={{ color: 'var(--text-secondary)' }}>AI Tutor &amp; Post Writer (Admin)</dt>
                      <dd className="font-mono text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {systemStatus?.aiProvider?.startsWith('supabase-edge:')
                          ? `DeepSeek Edge (${systemStatus.aiProvider.replace('supabase-edge:', '')})`
                          : systemStatus?.aiConfigured
                          ? 'Connected (DeepSeek)'
                          : 'Awaiting configuration'}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>

              <section
                className="rounded-xl border p-6"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <h3 className="font-serif text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Privacy Policy &amp; Terms of Service
                </h3>
                <div className="mt-3 space-y-3 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  <p>
                    <strong style={{ color: 'var(--text-primary)' }}>Privacy:</strong> Companion stores only your account profile, authored posts, likes, search queries, and verified PayPal transaction receipts in PostgreSQL with Row-Level Security enabled. Passwords are salted and hashed via bcrypt on the server.
                  </p>
                  <p>
                    <strong style={{ color: 'var(--text-primary)' }}>Terms:</strong> Premium monographs purchased through PayPal grant non-transferable personal reading and audio-listening rights within your account. Administrators and Managers are responsible for ensuring published content and embedded media respect copyright.
                  </p>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={deleteModalOpen}
        title="Delete your account permanently?"
        description="This action cannot be undone. Your profile, authored essays, and purchase history will be deleted immediately."
        confirmLabel="Yes, Delete Account"
        destructive
        loading={deletingAccount}
        onConfirm={handleDeleteAccount}
        onCancel={() => setDeleteModalOpen(false)}
      />
    </div>
  );
}
