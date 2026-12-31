import { useEffect, useState, type FormEvent } from 'react';
import { Download, Shield, Trash2 } from 'lucide-react';
import type {
  AnalysisMode,
  ModelVersionRecord,
  StructuredLogEntry,
  UserProfile,
  UserSettings,
} from '../../../shared/types';
import { apiFetch, downloadJsonFile, setAuthToken } from '../../lib/api';
import { formatDateTime, formatPct } from '../../lib/styles';

interface AdminOverview {
  usage: {
    totalUsers: number;
    activeUsers: number;
    totalAnalyses: number;
    sharedReports: number;
    trainingExamples: number;
    recentAnalyses24h: number;
  };
  users: UserProfile[];
  activeModel: ModelVersionRecord;
  logs: StructuredLogEntry[];
  health: {
    uptimeSeconds: number;
    nodeVersion: string;
    memoryMb: number;
    modelLoaded: boolean;
    deepAnalysisConfigured: boolean;
  };
}

interface SettingsViewProps {
  user: UserProfile;
  settings: UserSettings;
  hasAdmin: boolean;
  onUserUpdated: (user: UserProfile) => void;
  onSettingsUpdated: (settings: UserSettings) => void;
  onAdminClaimed: (token: string, user: UserProfile) => void;
  onAccountDeleted: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SettingsView({
  user,
  settings,
  hasAdmin,
  onUserUpdated,
  onSettingsUpdated,
  onAdminClaimed,
  onAccountDeleted,
  onNotify,
}: SettingsViewProps) {
  const [name, setName] = useState(user.name);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const [deletePassword, setDeletePassword] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [claimCredential, setClaimCredential] = useState('');
  const [claiming, setClaiming] = useState(false);

  const [adminData, setAdminData] = useState<AdminOverview | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);

  useEffect(() => {
    setName(user.name);
  }, [user.name]);

  const loadAdmin = () => {
    if (user.role !== 'admin') return;
    setAdminLoading(true);
    apiFetch<AdminOverview>('/api/v1/admin/overview')
      .then(setAdminData)
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Admin load failed.', 'error'))
      .finally(() => setAdminLoading(false));
  };

  useEffect(() => {
    if (user.role === 'admin') loadAdmin();
  }, [user.role]);

  async function handleProfileSave(e: FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/v1/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() }),
      });
      onUserUpdated(res.user);
      onNotify('Profile updated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Profile update failed.', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordSave(e: FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      onNotify('New password must be at least 8 characters.', 'error');
      return;
    }
    setChangingPass(true);
    try {
      await apiFetch('/api/v1/account/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      onNotify('Password updated securely.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Password change failed.', 'error');
    } finally {
      setChangingPass(false);
    }
  }

  async function updatePref(patch: Partial<UserSettings>) {
    try {
      const updated = await apiFetch<UserSettings>('/api/v1/account/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onSettingsUpdated(updated);
      onNotify('Preferences saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save preferences.', 'error');
    }
  }

  async function handleExportAccount() {
    try {
      const payload = await apiFetch<unknown>('/api/v1/account/export');
      downloadJsonFile(payload, `sentence-analysis-export-${user.email}.json`);
      onNotify('Account data exported as JSON.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  }

  async function handleDeleteAccount(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword }),
      });
      onAccountDeleted();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Account deletion failed.', 'error');
    }
  }

  async function handleClaimAdmin(e: FormEvent) {
    e.preventDefault();
    setClaiming(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/v1/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({ credential: claimCredential }),
      });
      setAuthToken(res.token);
      setClaimCredential('');
      onAdminClaimed(res.token, res.user);
      onNotify('Administrator role claimed and locked.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to claim admin role.', 'error');
    } finally {
      setClaiming(false);
    }
  }

  async function toggleUserStatus(target: UserProfile) {
    const next = target.status === 'active' ? 'suspended' : 'active';
    try {
      await apiFetch(`/api/v1/admin/users/${target.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      loadAdmin();
      onNotify(`Updated ${target.email} to ${next}.`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Manage your profile, security credentials, workspace defaults, and data exports.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Profile */}
        <form
          onSubmit={handleProfileSave}
          className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-display font-semibold">Profile</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Full name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Email address
            </label>
            <input
              type="email"
              value={user.email}
              disabled
              className="w-full rounded-lg border border-[#E6DEC8] dark:border-[#2A251B] bg-slate-100 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-500"
            />
          </div>
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500 capitalize">Role: {user.role}</span>
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 text-xs font-semibold gold-btn rounded-lg disabled:opacity-60"
            >
              {savingProfile ? 'Saving...' : 'Save profile'}
            </button>
          </div>
        </form>

        {/* Password Change */}
        <form
          onSubmit={handlePasswordSave}
          className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-display font-semibold">Change Password</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Current password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              New password (min 8 chars)
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3.5 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={changingPass}
              className="px-4 py-2 text-xs font-semibold gold-btn rounded-lg disabled:opacity-60"
            >
              {changingPass ? 'Updating...' : 'Update password'}
            </button>
          </div>
        </form>
      </div>

      {/* Preferences & Privacy */}
      <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6 space-y-5">
        <h2 className="text-base font-display font-semibold">Preferences & Data Privacy</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Theme appearance
            </label>
            <select
              value={settings.theme}
              onChange={(e) => updatePref({ theme: e.target.value as UserSettings['theme'] })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3 py-2 text-sm"
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System default</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Default analysis mode
            </label>
            <select
              value={settings.defaultMode}
              onChange={(e) => updatePref({ defaultMode: e.target.value as AnalysisMode })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3 py-2 text-sm"
            >
              <option value="ml">Classical ML (TF-IDF + Logistic Regression)</option>
              <option value="deep">Deep Contextual (ML + Gemini)</option>
            </select>
          </div>
        </div>
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={handleExportAccount}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            Export my data (JSON)
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete account
          </button>
        </div>
        {confirmDeleteOpen && (
          <form onSubmit={handleDeleteAccount} className="p-4 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 space-y-3">
            <p className="text-xs text-red-800 dark:text-red-300">
              Confirm your current password to permanently delete your account and all saved analyses.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                required
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Current password"
                className="flex-1 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-[#0B0A08] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg whitespace-nowrap"
              >
                Permanently delete
              </button>
            </div>
          </form>
        )}
      </div>

      {/* First-run Admin Claim (visible only when no admin exists yet) */}
      {!hasAdmin && user.role !== 'admin' && (
        <form
          onSubmit={handleClaimAdmin}
          className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#9A7008] dark:text-[#E5C158]" />
            <h2 className="text-base font-display font-semibold">First-Run Administrator Claim</h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            No administrator has been assigned yet. Confirm your account password (or configured server bootstrap passcode) to claim the single admin role. This locks automatically once claimed.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 max-w-md">
            <input
              type="password"
              required
              value={claimCredential}
              onChange={(e) => setClaimCredential(e.target.value)}
              placeholder="Your password or bootstrap passcode"
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={claiming}
              className="px-4 py-2 text-xs font-semibold gold-btn rounded-lg whitespace-nowrap"
            >
              {claiming ? 'Verifying...' : 'Claim admin role'}
            </button>
          </div>
        </form>
      )}

      {/* Role-Gated Administration Console */}
      {user.role === 'admin' && (
        <div className="space-y-6 pt-4 border-t border-[#E6DEC8] dark:border-[#2A251B]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
                Administration Console
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Private user sentence contents are never exposed in administrative views.
              </p>
            </div>
            <button
              type="button"
              onClick={loadAdmin}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Refresh
            </button>
          </div>

          {adminLoading || !adminData ? (
            <div className="h-48 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-4">
                  <div className="text-xs text-slate-500">Registered Users</div>
                  <div className="text-2xl font-display font-bold tabular-nums mt-1">{adminData.usage.totalUsers}</div>
                  <div className="text-xs text-slate-500">{adminData.usage.activeUsers} active</div>
                </div>
                <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-4">
                  <div className="text-xs text-slate-500">Total Analyses</div>
                  <div className="text-2xl font-display font-bold tabular-nums mt-1">{adminData.usage.totalAnalyses}</div>
                  <div className="text-xs text-slate-500">{adminData.usage.recentAnalyses24h} in last 24h</div>
                </div>
                <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-4">
                  <div className="text-xs text-slate-500">Active Model</div>
                  <div className="text-sm font-mono font-semibold mt-2 truncate">{adminData.activeModel.version}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Mood acc {formatPct(adminData.activeModel.metrics.mood.accuracy)}
                  </div>
                </div>
                <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-4">
                  <div className="text-xs text-slate-500">Runtime Health</div>
                  <div className="text-sm font-mono font-semibold mt-2">{adminData.health.memoryMb} MB RSS</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Deep API: {adminData.health.deepAnalysisConfigured ? 'Configured' : 'Unset'}
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-[#E6DEC8] dark:border-[#2A251B] text-sm font-display font-semibold">
                  User Directory
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E6DEC8] dark:border-[#2A251B] text-slate-500">
                        <th className="text-left font-medium px-5 py-2.5">Name</th>
                        <th className="text-left font-medium px-3 py-2.5">Email</th>
                        <th className="text-left font-medium px-3 py-2.5">Role</th>
                        <th className="text-left font-medium px-3 py-2.5">Status</th>
                        <th className="text-right font-medium px-3 py-2.5">Analyses</th>
                        <th className="text-right font-medium px-5 py-2.5">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {adminData.users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-5 py-2.5 font-medium">{u.name}</td>
                          <td className="px-3 py-2.5 text-slate-500">{u.email}</td>
                          <td className="px-3 py-2.5 capitalize">{u.role}</td>
                          <td className="px-3 py-2.5 capitalize">{u.status}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">{u.analysisCount}</td>
                          <td className="px-5 py-2.5 text-right">
                            {u.id !== user.id ? (
                              <button
                                type="button"
                                onClick={() => toggleUserStatus(u)}
                                className="text-xs font-medium text-[#9A7008] dark:text-[#E5C158] hover:underline"
                              >
                                {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                              </button>
                            ) : (
                              <span className="text-slate-400">You</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-[#E6DEC8] dark:border-[#2A251B] text-sm font-display font-semibold">
                  Structured Application Logs
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 font-mono text-[11px]">
                  {adminData.logs.map((entry) => (
                    <div key={entry.id} className="px-5 py-2 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span className="text-slate-400">{formatDateTime(entry.timestamp)}</span>
                      <span
                        className={
                          entry.level === 'error'
                            ? 'text-red-700 dark:text-red-400 font-semibold'
                            : entry.level === 'warn'
                              ? 'text-amber-700 dark:text-amber-400 font-semibold'
                              : 'text-slate-500'
                        }
                      >
                        {entry.level.toUpperCase()}
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{entry.event}</span>
                      <span className="text-slate-600 dark:text-slate-400">{entry.details}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
