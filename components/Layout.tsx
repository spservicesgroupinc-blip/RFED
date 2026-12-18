import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Plus, Warehouse, Users, User, LogOut, Settings,
  CheckCircle2, AlertCircle, X, Calculator, UserPlus, Receipt, Copy, Download,
} from 'lucide-react';
import { UserSession } from '../types';
import { BrandLogo } from './Brand';

interface LayoutProps {
  children: React.ReactNode;
  userSession: UserSession;
  view: string;
  setView: (view: any) => void;
  syncStatus: 'idle' | 'syncing' | 'error' | 'success' | 'pending';
  onLogout: () => void;
  notification: { type: 'success' | 'error', message: string } | null;
  clearNotification: () => void;
  onQuickAction: (action: 'new_estimate' | 'new_customer' | 'new_invoice') => void;
  installPrompt: boolean;
  isIOS?: boolean;
  onInstall: () => void;
}

const destinations = [
  { key: 'dashboard', label: 'Jobs', icon: LayoutDashboard, views: ['dashboard', 'estimate_detail'] },
  { key: 'calculator', label: 'Create', icon: Plus, views: ['calculator', 'work_order_stage', 'invoice_stage', 'estimate_stage'] },
  { key: 'customers', label: 'Customers', icon: Users, views: ['customers', 'customer_detail'] },
  { key: 'warehouse', label: 'Stock', icon: Warehouse, views: ['warehouse', 'material_report', 'equipment_tracker', 'material_order'] },
];

const actions = [
  { key: 'new_estimate', label: 'New estimate', icon: Calculator },
  { key: 'new_customer', label: 'New customer', icon: UserPlus },
  { key: 'new_invoice', label: 'Invoice a sold job', icon: Receipt },
] as const;

const syncLabels = { idle: 'Ready', syncing: 'Syncing…', error: 'Sync failed', success: 'Synced', pending: 'Pending sync' };

export const Layout: React.FC<LayoutProps> = ({
  children, userSession, view, setView, syncStatus, onLogout, notification,
  clearNotification, onQuickAction, installPrompt, isIOS = false, onInstall,
}) => {
  const createDialog = useRef<HTMLDialogElement>(null);
  const accountDialog = useRef<HTMLDialogElement>(null);
  const [copyStatus, setCopyStatus] = useState('');

  useEffect(() => {
    if (notification?.type !== 'success') return;
    const timer = setTimeout(clearNotification, 4000);
    return () => clearTimeout(timer);
  }, [notification, clearNotification]);

  useEffect(() => { window.scrollTo(0, 0); }, [view]);

  async function copyUsername() {
    try {
      await navigator.clipboard.writeText(userSession.username);
      setCopyStatus('Company ID copied');
    } catch {
      setCopyStatus('Select the company ID to copy it manually.');
    }
  }

  return (
    <div className="workspace" data-view={view}>
      <header className="shop-header">
        <div className="site-width">
          <button onClick={() => setView('dashboard')} aria-label="Go to jobs"><BrandLogo /></button>
          <nav className="workspace-nav" aria-label="Workspace">
            {destinations.map(({ key, label, icon: Icon, views }) => (
              <button key={key} aria-current={views.includes(view) ? 'page' : undefined}
                onClick={() => key === 'calculator' ? createDialog.current?.showModal() : setView(key)}>
                <Icon size={22} />{label}
              </button>
            ))}
            <button aria-current={['settings', 'profile'].includes(view) ? 'page' : undefined}
              onClick={() => { setCopyStatus(''); accountDialog.current?.showModal(); }}>
              <User size={22} />Account
            </button>
          </nav>
          <span role="status" className="sync-label">{syncLabels[syncStatus]}</span>
        </div>
      </header>

      {notification && (
        <div className="workspace-notice" role={notification.type === 'error' ? 'alert' : 'status'}>
          {notification.type === 'success' ? <CheckCircle2 /> : <AlertCircle />}
          <span>{notification.message}</span>
          <button onClick={clearNotification} aria-label="Dismiss"><X size={18} /></button>
        </div>
      )}

      <main className="site-width workspace-body">{children}</main>

      <dialog ref={createDialog} className="workspace-menu" aria-labelledby="create-heading">
        <div>
          <h2 id="create-heading">Create</h2>
          <button onClick={() => createDialog.current?.close()} aria-label="Close"><X /></button>
        </div>
        {actions.map(({ key, icon: Icon, label }) => (
          <button key={key} onClick={() => { createDialog.current?.close(); onQuickAction(key); }}>
            <Icon /> {label}
          </button>
        ))}
      </dialog>

      <dialog ref={accountDialog} className="workspace-menu" aria-labelledby="account-heading">
        <div>
          <h2 id="account-heading">{userSession.companyName || 'Account'}</h2>
          <button onClick={() => accountDialog.current?.close()} aria-label="Close"><X /></button>
        </div>
        <button onClick={copyUsername}><Copy /> Company ID <span className="select-text">{userSession.username}</span></button>
        <p role="status">{copyStatus}</p>
        <button onClick={() => { accountDialog.current?.close(); setView('profile'); }}><User /> Company profile</button>
        <button onClick={() => { accountDialog.current?.close(); setView('settings'); }}><Settings /> Settings</button>
        {installPrompt && (
          <button
            type="button"
            onClick={() => {
              accountDialog.current?.close();
              onInstall();
            }}
          >
            <Download /> {isIOS ? 'Add to iPhone Home Screen' : 'Install Foam Pro'}
          </button>
        )}
        <button onClick={onLogout}><LogOut /> Sign out</button>
      </dialog>
    </div>
  );
};
