import { useCallback, useEffect, useState } from 'react';
import type { AnalysisRecord, UserProfile, UserSettings } from '../shared/types';
import { apiFetch, setAuthToken } from './lib/api';
import { applyThemePreference, readThemePreference, type ThemePreference } from './lib/theme';
import { ToastStack, type ToastMessage } from './components/Toast';
import { AppShell, type WorkspaceSection } from './components/AppShell';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { SharedReportPage } from './pages/SharedReportPage';
import { OverviewView } from './pages/workspace/OverviewView';
import { AnalyzeView } from './pages/workspace/AnalyzeView';
import { SentimentGalaxy3DView } from './pages/workspace/SentimentGalaxy3DView';
import { RewriteToneView } from './pages/workspace/RewriteToneView';
import { SpeechLabView } from './pages/workspace/SpeechLabView';
import { FaceEmotionView } from './pages/workspace/FaceEmotionView';
import { VoiceStudioView } from './pages/workspace/VoiceStudioView';
import { BulkView } from './pages/workspace/BulkView';
import { CompareView } from './pages/workspace/CompareView';
import { HistoryView } from './pages/workspace/HistoryView';
import { AnalyticsView } from './pages/workspace/AnalyticsView';
import { ModelInsightsView } from './pages/workspace/ModelInsightsView';
import { SettingsView } from './pages/workspace/SettingsView';

type AppRoute = 'landing' | 'auth' | 'workspace' | 'shared';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('overview');

  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings>({
    theme: 'dark',
    defaultMode: 'ml',
    saveHistoryByDefault: true,
    emailNotifications: false,
  });
  const [hasAdmin, setHasAdmin] = useState(true);
  const [deepAvailable, setDeepAvailable] = useState(false);

  const [themePref, setThemePref] = useState<ThemePreference>(() => readThemePreference());
  const [resolvedDark, setResolvedDark] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [inspectRecord, setInspectRecord] = useState<AnalysisRecord | null>(null);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [quickStarting, setQuickStarting] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((title: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Apply theme preference on mount & changes
  useEffect(() => {
    const resolved = applyThemePreference(themePref);
    setResolvedDark(resolved === 'dark');
  }, [themePref]);

  // Detect optional ?share=<token> public report link on load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('share');
    if (token) {
      setShareToken(token);
      setRoute('shared');
    }
    apiFetch<{ deepAnalysisAvailable: boolean; hasAdmin: boolean }>('/api/v1/ready')
      .then((res) => {
        setDeepAvailable(res.deepAnalysisAvailable);
        setHasAdmin(res.hasAdmin);
      })
      .catch(() => {});
  }, []);

  const handleToggleTheme = () => {
    const next: ThemePreference = resolvedDark ? 'light' : 'dark';
    setThemePref(next);
    if (user) {
      setSettings((s) => ({ ...s, theme: next }));
      apiFetch('/api/v1/account/settings', {
        method: 'PATCH',
        body: JSON.stringify({ theme: next }),
      }).catch(() => {});
    }
  };

  const handleAuthenticated = (payload: {
    token: string;
    user: UserProfile;
    settings: UserSettings;
    hasAdmin: boolean;
  }) => {
    setAuthToken(payload.token);
    setUser(payload.user);
    setSettings(payload.settings);
    setHasAdmin(payload.hasAdmin);
    setThemePref(payload.settings.theme || 'dark');
    setActiveSection('overview');
    setRoute('workspace');
    notify(`Welcome, ${payload.user.name}. ✨`, 'success');
  };

  const handleQuickStartNoPassword = async () => {
    setQuickStarting(true);
    try {
      const payload = await apiFetch<{
        token: string;
        user: UserProfile;
        settings: UserSettings;
        hasAdmin: boolean;
      }>('/api/v1/auth/guest', { method: 'POST' });
      handleAuthenticated(payload);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open workspace.', 'error');
    } finally {
      setQuickStarting(false);
    }
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setInspectRecord(null);
    setPendingText(null);
    setRoute('landing');
    notify('Signed out cleanly.', 'info');
  };

  const handleInspectRecord = (rec: AnalysisRecord) => {
    setInspectRecord(rec);
    setActiveSection(rec.mode === 'deep' ? 'deep' : 'analyze');
  };

  const handleSendTextToAnalyzer = useCallback((text: string) => {
    setInspectRecord(null);
    setPendingText(text);
    setActiveSection('analyze');
  }, []);

  const clearShareUrlAndGoHome = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('share');
    window.history.replaceState({}, '', url.pathname + url.search);
    setShareToken(null);
    setRoute(user ? 'workspace' : 'landing');
  };

  return (
    <>
      {route === 'shared' && shareToken && (
        <SharedReportPage token={shareToken} onGoHome={clearShareUrlAndGoHome} />
      )}

      {route === 'landing' && (
        <LandingPage
          isDark={resolvedDark}
          onToggleTheme={handleToggleTheme}
          isAuthenticated={Boolean(user)}
          onOpenAuth={(mode) => {
            setAuthMode(mode);
            setRoute('auth');
          }}
          onEnterWorkspace={() => setRoute('workspace')}
          onQuickStartNoPassword={handleQuickStartNoPassword}
          quickStarting={quickStarting}
        />
      )}

      {route === 'auth' && (
        <AuthPage
          initialMode={authMode}
          onBack={() => setRoute('landing')}
          onQuickStartNoPassword={handleQuickStartNoPassword}
          quickStarting={quickStarting}
          onAuthenticated={handleAuthenticated}
        />
      )}

      {route === 'workspace' && user && (
        <AppShell
          activeSection={activeSection}
          onSelectSection={(sec) => {
            if (sec !== 'analyze' && sec !== 'deep') setInspectRecord(null);
            setActiveSection(sec);
          }}
          user={user}
          isDark={resolvedDark}
          onToggleTheme={handleToggleTheme}
          onSignOut={handleSignOut}
          onGoLanding={() => setRoute('landing')}
        >
          {activeSection === 'overview' && (
            <OverviewView
              onNavigate={(sec) => setActiveSection(sec)}
              onInspectRecord={handleInspectRecord}
              refreshTick={refreshTick}
            />
          )}
          {(activeSection === 'analyze' || activeSection === 'deep') && (
            <AnalyzeView
              key={activeSection}
              defaultMode={activeSection === 'deep' ? 'deep' : 'ml'}
              deepAvailable={deepAvailable}
              initialRecord={inspectRecord}
              initialText={pendingText}
              onConsumeInitialText={() => setPendingText(null)}
              onRecordChanged={() => setRefreshTick((t) => t + 1)}
              onNotify={notify}
            />
          )}
          {activeSection === 'galaxy' && (
            <SentimentGalaxy3DView
              refreshTick={refreshTick}
              onSendTextToAnalyzer={handleSendTextToAnalyzer}
            />
          )}
          {activeSection === 'rewrite' && (
            <RewriteToneView
              onSendTextToAnalyzer={handleSendTextToAnalyzer}
              onNotify={notify}
            />
          )}
          {activeSection === 'lab' && (
            <SpeechLabView
              onSendTextToAnalyzer={handleSendTextToAnalyzer}
              onNotify={notify}
            />
          )}
          {activeSection === 'face' && (
            <FaceEmotionView
              deepAvailable={deepAvailable}
              onSendTextToAnalyzer={handleSendTextToAnalyzer}
              onNotify={notify}
            />
          )}
          {activeSection === 'voice' && (
            <VoiceStudioView
              deepAvailable={deepAvailable}
              onRecordChanged={() => setRefreshTick((t) => t + 1)}
              onSendTextToAnalyzer={handleSendTextToAnalyzer}
              onNotify={notify}
            />
          )}
          {activeSection === 'bulk' && (
            <BulkView
              onSaved={() => setRefreshTick((t) => t + 1)}
              onNotify={notify}
            />
          )}
          {activeSection === 'compare' && <CompareView />}
          {activeSection === 'history' && (
            <HistoryView
              favoritesOnly={false}
              refreshTick={refreshTick}
              onChanged={() => setRefreshTick((t) => t + 1)}
              onNotify={notify}
            />
          )}
          {activeSection === 'favorites' && (
            <HistoryView
              favoritesOnly={true}
              refreshTick={refreshTick}
              onChanged={() => setRefreshTick((t) => t + 1)}
              onNotify={notify}
            />
          )}
          {activeSection === 'analytics' && <AnalyticsView refreshTick={refreshTick} />}
          {activeSection === 'models' && <ModelInsightsView onNotify={notify} />}
          {activeSection === 'settings' && (
            <SettingsView
              user={user}
              settings={settings}
              hasAdmin={hasAdmin}
              onUserUpdated={setUser}
              onSettingsUpdated={(s) => {
                setSettings(s);
                setThemePref(s.theme);
              }}
              onAdminClaimed={(_token, updated) => {
                setUser(updated);
                setHasAdmin(true);
              }}
              onAccountDeleted={() => {
                setAuthToken(null);
                setUser(null);
                setRoute('landing');
                notify('Account deleted permanently.', 'info');
              }}
              onNotify={notify}
            />
          )}
        </AppShell>
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
