import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bell,
  Bookmark,
  Box,
  BrainCircuit,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Moon,
  PlusSquare,
  ScanFace,
  Settings,
  Sparkles,
  Sun,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type { NotificationItem, UserProfile } from '../../shared/types';
import { apiFetch } from '../lib/api';
import { formatDateTime } from '../lib/styles';
import { LogoMark } from './Logo';

export type WorkspaceSection =
  | 'overview'
  | 'analyze'
  | 'deep'
  | 'galaxy'
  | 'rewrite'
  | 'lab'
  | 'face'
  | 'voice'
  | 'bulk'
  | 'compare'
  | 'history'
  | 'favorites'
  | 'analytics'
  | 'models'
  | 'settings';

const NAV_ITEMS: { id: WorkspaceSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'analyze', label: 'New Analysis', icon: PlusSquare },
  { id: 'deep', label: 'Deep Analysis', icon: Sparkles },
  { id: 'galaxy', label: '3D Emotion Map', icon: Box },
  { id: 'rewrite', label: 'Tone Transformer', icon: Wand2 },
  { id: 'lab', label: 'Speech & Lab', icon: Volume2 },
  { id: 'face', label: 'Face Emotion', icon: ScanFace },
  { id: 'voice', label: 'Voice Studio', icon: Mic },
  { id: 'bulk', label: 'Bulk Analysis', icon: FileSpreadsheet },
  { id: 'compare', label: 'Compare Text', icon: Columns2 },
  { id: 'history', label: 'History', icon: History },
  { id: 'favorites', label: 'Favorites', icon: Bookmark },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'models', label: 'Model Insights', icon: BrainCircuit },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface AppShellProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  user: UserProfile;
  isDark: boolean;
  onToggleTheme: () => void;
  onSignOut: () => void;
  onGoLanding: () => void;
  children: ReactNode;
}

export function AppShell({
  activeSection,
  onSelectSection,
  user,
  isDark,
  onToggleTheme,
  onSignOut,
  onGoLanding,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const loadNotifications = () => {
    apiFetch<NotificationItem[]>('/api/v1/notifications')
      .then(setNotifications)
      .catch(() => {});
  };

  const activeNav = NAV_ITEMS.find((i) => i.id === activeSection) || NAV_ITEMS[0];
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full">
      <div className={`h-16 flex items-center ${collapsed && !isMobile ? 'justify-center px-2' : 'justify-between px-4'} border-b gold-border shrink-0`}>
        <button
          type="button"
          onClick={onGoLanding}
          className="inline-flex items-center gap-2.5 text-sm font-display font-bold text-[#171512] dark:text-[#F5F1E6] whitespace-nowrap overflow-hidden"
        >
          <LogoMark className="w-6 h-6 shrink-0" />
          {(!collapsed || isMobile) && <span className="truncate">Sentence Analysis AI</span>}
        </button>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
            className="p-1.5 rounded-lg text-[#7A705D] hover:bg-[#D4AF37]/10"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.id === activeSection;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                setMobileOpen(false);
              }}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`w-full flex items-center ${
                collapsed && !isMobile ? 'justify-center px-2' : 'px-3'
              } py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#D4AF37]/15 text-[#8C6508] dark:text-[#F4DC8B] border border-[#D4AF37]/30'
                  : 'border border-transparent text-[#5A5243] dark:text-[#B8AE96] hover:bg-[#D4AF37]/8 hover:text-[#171512] dark:hover:text-[#F5F1E6]'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#B8860B] dark:text-[#E5C158]' : ''}`} />
              {(!collapsed || isMobile) && <span className="ml-3 truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="p-2.5 border-t gold-border shrink-0 space-y-1">
        {!isMobile && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={`w-full flex items-center ${
              collapsed ? 'justify-center' : 'px-3'
            } py-2 rounded-lg text-xs font-medium text-[#7A705D] dark:text-[#9C927C] hover:bg-[#D4AF37]/10`}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <>
                <ChevronLeft className="w-4 h-4 mr-2" />
                Collapse sidebar
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FAF8F3] dark:bg-[#09090C] text-[#171512] dark:text-[#F5F1E6]">
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white dark:bg-[#0E0D0A] border-r gold-border transition-all duration-200 no-print ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="sticky top-0 h-screen flex flex-col">
          {renderSidebarContent(false)}
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] bg-white dark:bg-[#0E0D0A] border-r gold-border h-full">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-[#FAF8F3]/90 dark:bg-[#09090C]/90 backdrop-blur-md border-b gold-border px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-[#5A5243] dark:text-[#D5C9A8] hover:bg-[#D4AF37]/10"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#7A705D] dark:text-[#9C927C]">Workspace</span>
              <span className="hidden sm:inline text-[#B8860B]/60">/</span>
              <span className="font-display font-semibold text-[#171512] dark:text-[#F5F1E6] truncate">
                {activeNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle dark or light theme"
              className="p-2 rounded-lg text-[#5A5243] dark:text-[#D5C9A8] hover:bg-[#D4AF37]/10 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4 text-[#E5C158]" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications popover */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) loadNotifications();
                }}
                aria-label="View notifications"
                className="p-2 rounded-lg text-[#5A5243] dark:text-[#D5C9A8] hover:bg-[#D4AF37]/10 transition-colors"
              >
                <Bell className="w-4 h-4" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#11100D] border gold-border rounded-xl shadow-2xl p-3 z-40">
                  <div className="text-xs font-display font-semibold text-[#171512] dark:text-[#F5F1E6] px-2 pb-2 border-b gold-border">
                    Recent activity
                  </div>
                  <div className="divide-y divide-[#E6DEC8]/60 dark:divide-[#242018] max-h-72 overflow-y-auto mt-1">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-[#7A705D] dark:text-[#9C927C] px-2 py-4">
                        No recent events yet.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="px-2 py-2.5 space-y-0.5">
                          <div className="text-xs font-medium text-[#171512] dark:text-[#F5F1E6]">
                            {n.title}
                          </div>
                          <div className="text-xs text-[#5A5243] dark:text-[#B8AE96] line-clamp-2">
                            {n.description}
                          </div>
                          <div className="text-[11px] font-mono text-[#7A705D] dark:text-[#8E846E]">
                            {formatDateTime(n.createdAt)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg hover:bg-[#D4AF37]/10 transition-colors"
              >
                <span className="w-7 h-7 rounded-md bg-gradient-to-br from-[#E8C766] to-[#B8860B] text-[#110F0B] text-xs font-bold flex items-center justify-center shadow-sm">
                  {initials || 'U'}
                </span>
                <span className="hidden sm:inline text-xs font-medium text-[#171512] dark:text-[#EDE6D4] max-w-[120px] truncate">
                  {user.name}
                </span>
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#11100D] border gold-border rounded-xl shadow-2xl p-1.5 z-40">
                  <div className="px-3 py-2 border-b gold-border">
                    <div className="text-xs font-semibold text-[#171512] dark:text-[#F5F1E6] truncate">{user.name}</div>
                    <div className="text-xs text-[#7A705D] dark:text-[#B8AE96] truncate">{user.email}</div>
                    <div className="text-[11px] text-[#9A7008] dark:text-[#E5C158] mt-0.5 capitalize">{user.role} account</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setProfileOpen(false); onSelectSection('settings'); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[#171512] dark:text-[#EDE6D4] hover:bg-[#D4AF37]/10 rounded-lg mt-1"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Account settings
                  </button>
                  <button
                    type="button"
                    onClick={() => { setProfileOpen(false); onSignOut(); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
