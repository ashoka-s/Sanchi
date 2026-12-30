import React from 'react';
import {
  Bell,
  CalendarDays,
  Home,
  Landmark,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { AppTab } from '../types/finance';
import { SanchiLogo } from './SanchiLogo';

interface AppShellProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  alertCount: number;
  isDemoData: boolean;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  onOpenAssistant: () => void;
  onOpenQuickAdd: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: AppTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'expenses', label: 'Expenses', icon: Wallet },
  { id: 'loans', label: 'Loans', icon: Landmark },
  { id: 'schedule', label: 'Schedule', icon: CalendarDays },
  { id: 'more', label: 'More', icon: MoreHorizontal },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onTabChange,
  alertCount,
  isDemoData,
  onOpenSearch,
  onOpenNotifications,
  onOpenAssistant,
  onOpenQuickAdd,
  children,
}) => {
  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary Navigation">
        <div>
          <button className="brand-mark" onClick={() => onTabChange('home')} id="sidebar-brand-btn">
            <SanchiLogo size={30} />
            <span>Sanchi</span>
            <span className="brand-badge">LOCAL</span>
          </button>

          <nav className="sidebar-nav">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                id={`sidebar-nav-${id}`}
                className={`sidebar-nav-btn ${activeTab === id ? 'active' : ''}`}
                onClick={() => onTabChange(id)}
              >
                <Icon size={18} />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div style={{ marginTop: 18 }}>
            <button
              id="sidebar-assistant-btn"
              className="btn btn-secondary"
              style={{ width: '100%', justifyContent: 'flex-start' }}
              onClick={onOpenAssistant}
            >
              <Sparkles size={16} className="text-accent" />
              <span>Sanchi Assistant</span>
            </button>
          </div>
        </div>

        <div className="sidebar-footer stack-sm">
          <div style={{ fontWeight: 600, color: 'var(--text)' }}>₹0 Local-First Mode</div>
          <div>Your data stays inside this browser. Export encrypted backups anytime in More.</div>
          {isDemoData && (
            <span className="pill pill-warning" style={{ alignSelf: 'flex-start' }}>
              Demo data active
            </span>
          )}
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button className="brand-mark mobile-brand" onClick={() => onTabChange('home')} id="mobile-brand-btn">
              <SanchiLogo size={28} />
              <span>Sanchi</span>
              {isDemoData && <span className="brand-badge">DEMO</span>}
            </button>
          </div>

          <div className="topbar-actions">
            <button
              id="topbar-search-btn"
              className="btn-icon"
              aria-label="Global search (Ctrl+K)"
              title="Search (Ctrl/Cmd + K)"
              onClick={onOpenSearch}
            >
              <Search size={19} />
            </button>
            <button
              id="topbar-assistant-btn"
              className="btn-icon"
              aria-label="Open Sanchi Assistant"
              title="Sanchi Assistant"
              onClick={onOpenAssistant}
            >
              <Sparkles size={19} />
            </button>
            <button
              id="topbar-bell-btn"
              className="btn-icon"
              aria-label="Notifications and reminders"
              title="Reminders & Alerts"
              onClick={onOpenNotifications}
            >
              <Bell size={19} />
              {alertCount > 0 && <span className="btn-icon-dot" />}
            </button>
          </div>
        </header>

        <main className="page-container">{children}</main>

        <button id="fab-quick-add" className="fab-add" onClick={onOpenQuickAdd} aria-label="Quick Add">
          <Plus size={20} />
          <span>Add</span>
        </button>

        <nav className="bottom-nav" aria-label="Bottom Navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              id={`bottom-nav-${id}`}
              className={`bottom-nav-btn ${activeTab === id ? 'active' : ''}`}
              onClick={() => onTabChange(id)}
            >
              <span className="nav-icon-wrap">
                <Icon size={19} />
              </span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
};
