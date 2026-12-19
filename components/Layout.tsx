import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Plus,
  Warehouse,
  Users,
  User,
  LogOut,
  Settings,
  CheckCircle2,
  AlertCircle,
  X,
  Calculator,
  UserPlus,
  Receipt,
  Copy,
  Check,
  Menu,
} from 'lucide-react';
import { UserSession } from '../types';
import { BrandLogo } from './Brand';
import { PWAInstallButton } from './PWAInstallPrompt';

interface LayoutProps {
  children: React.ReactNode;
  userSession: UserSession;
  view: string;
  setView: (view: any) => void;
  syncStatus: 'idle' | 'syncing' | 'error' | 'success' | 'pending';
  onLogout: () => void;
  notification: { type: 'success' | 'error'; message: string } | null;
  clearNotification: () => void;
  onQuickAction: (action: 'new_estimate' | 'new_customer' | 'new_invoice') => void;
  installPrompt?: any;
  onInstall?: () => void;
}

const destinations = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, views: ['dashboard', 'estimate_detail'] },
  { key: 'customers', label: 'Customers', icon: Users, views: ['customers', 'customer_detail'] },
  { key: 'warehouse', label: 'Stock', icon: Warehouse, views: ['warehouse', 'material_report', 'equipment_tracker', 'material_order'] },
];

const accountDestinations = [
  { key: 'profile', label: 'Company profile', icon: User, views: ['profile'] },
  { key: 'settings', label: 'Settings', icon: Settings, views: ['settings'] },
];

const actions = [
  { key: 'new_estimate', label: 'New estimate', icon: Calculator },
  { key: 'new_customer', label: 'New customer', icon: UserPlus },
  { key: 'new_invoice', label: 'Invoice a sold job', icon: Receipt },
] as const;

const syncLabels = {
  idle: 'Ready',
  syncing: 'Syncing…',
  error: 'Sync failed',
  success: 'Synced',
  pending: 'Pending sync',
};

export const Layout: React.FC<LayoutProps> = ({
  children,
  userSession,
  view,
  setView,
  syncStatus,
  onLogout,
  notification,
  clearNotification,
  onQuickAction,
}) => {
  const createDialog = useRef<HTMLDialogElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const closeDrawerRef = useRef<HTMLButtonElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');

  useEffect(() => {
    if (notification?.type !== 'success') return;
    const timer = setTimeout(clearNotification, 4000);
    return () => clearTimeout(timer);
  }, [notification, clearNotification]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setDrawerOpen(false);
  }, [view]);

  useEffect(() => {
    if (!copyStatus) return;
    const timer = window.setTimeout(() => setCopyStatus(''), 2500);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeDrawerRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        menuTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [drawerOpen]);

  function handleNavigate(nextView: string) {
    setDrawerOpen(false);
    setView(nextView);
  }

  function handleOpenCreate() {
    setDrawerOpen(false);
    createDialog.current?.showModal();
  }

  async function copyUsername() {
    try {
      await navigator.clipboard.writeText(userSession.username);
      setCopyStatus('Copied');
    } catch {
      setCopyStatus('Select ID to copy');
    }
  }

  return (
    <div className="workspace workspace-shell" data-view={view} data-drawer-open={drawerOpen ? 'true' : 'false'}>
      {/* Mobile / Tablet compact top header with slide-out drawer trigger */}
      <header className="workspace-mobile-bar">
        <div className="workspace-mobile-bar-inner">
          <div className="workspace-mobile-left">
            <button
              ref={menuTriggerRef}
              type="button"
              className="workspace-menu-trigger"
              aria-label="Open menu"
              aria-expanded={drawerOpen}
              aria-controls="workspace-sidebar"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={24} />
            </button>
            <button
              type="button"
              className="workspace-brand-btn"
              onClick={() => handleNavigate('dashboard')}
              aria-label="Go to dashboard"
            >
              <BrandLogo />
            </button>
          </div>
          <span role="status" className="sync-label">
            {syncLabels[syncStatus]}
          </span>
        </div>
      </header>

      {/* Mobile slide-out backdrop scrim */}
      <div
        className={`workspace-backdrop${drawerOpen ? ' is-open' : ''}`}
        aria-hidden="true"
        onClick={() => {
          setDrawerOpen(false);
          menuTriggerRef.current?.focus();
        }}
      />

      {/* Persistent desktop side menu / mobile slide-out side drawer */}
      <aside
        id="workspace-sidebar"
        className={`workspace-sidebar${drawerOpen ? ' is-open' : ''}`}
        aria-label="Workspace navigation"
      >
        <div className="sidebar-header">
          <button
            type="button"
            className="workspace-brand-btn"
            onClick={() => handleNavigate('dashboard')}
            aria-label="Go to dashboard"
          >
            <BrandLogo />
          </button>
          <button
            ref={closeDrawerRef}
            type="button"
            className="sidebar-close-btn"
            aria-label="Close menu"
            onClick={() => {
              setDrawerOpen(false);
              menuTriggerRef.current?.focus();
            }}
          >
            <X size={22} />
          </button>
        </div>

        <div className="sidebar-company">
          <div className="sidebar-company-name" title={userSession.companyName || 'Workspace'}>
            {userSession.companyName || 'Workspace'}
          </div>
          <div className="sidebar-sync-row">
            <span className={`sidebar-sync-dot is-${syncStatus}`} aria-hidden="true" />
            <span role="status" className="sync-label">
              {syncLabels[syncStatus]}
            </span>
          </div>
        </div>

        <div className="sidebar-cta-wrap">
          <button type="button" className="sidebar-create-btn" onClick={handleOpenCreate}>
            <Plus size={20} />
            <span>Create</span>
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Primary">
          <div className="sidebar-group">
            {destinations.map(({ key, label, icon: Icon, views }) => (
              <button
                key={key}
                type="button"
                className="sidebar-item"
                aria-current={views.includes(view) ? 'page' : undefined}
                onClick={() => handleNavigate(key)}
              >
                <Icon size={20} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="sidebar-divider" role="separator" />

          <div className="sidebar-group">
            {accountDestinations.map(({ key, label, icon: Icon, views }) => (
              <button
                key={key}
                type="button"
                className="sidebar-item"
                aria-current={views.includes(view) ? 'page' : undefined}
                onClick={() => handleNavigate(key)}
              >
                <Icon size={20} />
                <span>{label}</span>
              </button>
            ))}

            <button
              type="button"
              className="sidebar-item sidebar-copy-btn"
              onClick={copyUsername}
              title="Copy company ID"
            >
              {copyStatus === 'Copied' ? <Check size={20} /> : <Copy size={20} />}
              <span className="sidebar-copy-text">
                <span>Company ID</span>
                <small className="select-text">
                  {copyStatus || userSession.username}
                </small>
              </span>
            </button>
          </div>
        </nav>

        <div className="sidebar-footer">
          <PWAInstallButton
            variant="menu"
            className="sidebar-item"
            onActionTriggered={() => setDrawerOpen(false)}
          />
          <button
            type="button"
            className="sidebar-item sidebar-signout"
            onClick={() => {
              setDrawerOpen(false);
              onLogout();
            }}
          >
            <LogOut size={20} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {notification && (
        <div
          className="workspace-notice"
          role={notification.type === 'error' ? 'alert' : 'status'}
        >
          {notification.type === 'success' ? <CheckCircle2 /> : <AlertCircle />}
          <span>{notification.message}</span>
          <button onClick={clearNotification} aria-label="Dismiss">
            <X size={18} />
          </button>
        </div>
      )}

      <div className="workspace-content">
        <main className="site-width workspace-body">{children}</main>
      </div>

      <dialog ref={createDialog} className="workspace-menu" aria-labelledby="create-heading">
        <div>
          <h2 id="create-heading">Create</h2>
          <button onClick={() => createDialog.current?.close()} aria-label="Close">
            <X />
          </button>
        </div>
        {actions.map(({ key, icon: Icon, label }) => (
          <button
            key={key}
            onClick={() => {
              createDialog.current?.close();
              onQuickAction(key);
            }}
          >
            <Icon /> {label}
          </button>
        ))}
      </dialog>
    </div>
  );
};
