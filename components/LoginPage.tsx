import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Building2,
  ArrowRight,
  Loader2,
  AlertCircle,
  Download,
  MailCheck,
  ShieldCheck,
  HardHat,
  LogOut,
  RefreshCw,
  UserCheck,
  Ban,
} from 'lucide-react';
import { ShopHeader } from './Brand';
import type { EntryMode } from './LandingPage';
import type { WorkspaceContextResult } from '../types';
import {
  acceptInvitation,
  createCompanyWorkspace,
  getWorkosAuthUrl,
  logoutUser,
  restoreServerSession,
} from '../services/api';

interface LoginPageProps {
  initialMode: EntryMode;
  onBack: () => void;
  onAuthReady: () => Promise<void>;
  workspaceContext: WorkspaceContextResult | null;
  pendingInviteToken?: string | null;
  installPrompt: boolean;
  isIOS?: boolean;
  onInstall: () => void;
}

const LoginPage: React.FC<LoginPageProps> = ({
  initialMode,
  onBack,
  onAuthReady,
  workspaceContext,
  pendingInviteToken,
  installPrompt,
  isIOS = false,
  onInstall,
}) => {
  const [isStartingAuth, setIsStartingAuth] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState('');

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const handledPopupSuccessRef = useRef<boolean>(false);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopPolling();
    };
  }, [stopPolling]);

  const finishAuthHandshake = useCallback(async () => {
    if (handledPopupSuccessRef.current) return;
    handledPopupSuccessRef.current = true;
    stopPolling();
    popupRef.current = null;
    setError(null);

    try {
      const state = await restoreServerSession(true);
      if (!state.authenticated) {
        setIsStartingAuth(false);
        setError('Sign-in completed, but session cookies were blocked. Please allow cookies and try again.');
        return;
      }
      await onAuthReady();
    } catch (err: any) {
      setError(err?.message || 'Unable to finish sign-in. Please try again.');
    } finally {
      setIsStartingAuth(false);
    }
  }, [onAuthReady, stopPolling]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setIsStartingAuth(false);
        setError(
          typeof data.error === 'string' && data.error
            ? data.error
            : 'Sign-in was cancelled or failed. Please try again.'
        );
        return;
      }

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        void finishAuthHandshake();
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, [finishAuthHandshake, stopPolling]);

  const handleStartWorkosSignIn = async (screenHint: 'sign-in' | 'sign-up') => {
    setError(null);
    setIsStartingAuth(true);
    handledPopupSuccessRef.current = false;

    try {
      const { url } = await getWorkosAuthUrl(screenHint);

      // In top-level browsers (including Vercel & iPhone Home Screen standalone PWAs),
      // redirect directly so WorkOS sets the session cookie on the same window without popup isolation.
      let isEmbeddedIframe = false;
      try {
        isEmbeddedIframe = window.self !== window.top;
      } catch {
        isEmbeddedIframe = true;
      }

      if (!isEmbeddedIframe) {
        window.location.assign(url);
        return;
      }

      const popup = window.open(
        url,
        'rfe_workos_auth',
        'width=520,height=680,scrollbars=yes,resizable=yes'
      );

      if (!popup) {
        setIsStartingAuth(false);
        setError('Popups are blocked by your browser. Please allow popups and try again.');
        return;
      }

      popupRef.current = popup;
      stopPolling();

      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        if (handledPopupSuccessRef.current) return;

        const restored = await restoreServerSession(false);
        if (restored.authenticated) {
          await finishAuthHandshake();
        } else {
          setIsStartingAuth(false);
        }
      }, 500);
    } catch (err: any) {
      setError(err?.message || 'Unable to start sign-in. Try again.');
      setIsStartingAuth(false);
    }
  };

  const handleSignOut = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      await logoutUser();
      await onAuthReady();
    } catch {
      setError("Could not sign out. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRefreshVerification = async () => {
    setError(null);
    setIsRefreshingStatus(true);
    try {
      await restoreServerSession(true);
      await onAuthReady();
    } catch (err: any) {
      setError(err?.message || 'Could not refresh verification status.');
    } finally {
      setIsRefreshingStatus(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent, claimCompanyId?: string) => {
    e.preventDefault();
    setError(null);
    if (!claimCompanyId && companyName.trim().length < 2) {
      setError('Please enter a company name (at least 2 characters).');
      return;
    }

    setIsSubmitting(true);
    try {
      const resolvedName =
        companyName.trim() ||
        (workspaceContext?.status === 'needs_onboarding'
          ? workspaceContext.claimableCompany?.companyName || ''
          : '');
      await createCompanyWorkspace(resolvedName, claimCompanyId);
      await onAuthReady();
    } catch (err: any) {
      setError(err?.message || 'Could not set up your workspace.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAcceptInvite = async (inviteId?: string, inviteToken?: string) => {
    setError(null);
    setIsSubmitting(true);
    try {
      await acceptInvitation({ inviteId, inviteToken });
      await onAuthReady();
    } catch (err: any) {
      setError(err?.message || 'Could not accept this invitation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const busy = isStartingAuth || isSubmitting || isRefreshingStatus;

  // --- POST-WORKOS ONBOARDING / INVITE / VERIFICATION / REVOKED VIEWS ---
  const renderAuthenticatedGate = (ctx: WorkspaceContextResult) => {
    if (ctx.status === 'revoked') {
      return (
        <div className="pt-6 space-y-5">
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800">
            <Ban className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="text-sm leading-relaxed">
              <p className="font-bold mb-1">Workspace access revoked</p>
              <p>
                Your administrator has revoked access for <strong>{ctx.identity.email}</strong>.
                Contact your company administrator if you need access restored.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={busy}
            className="secondary w-full min-h-[48px]"
          >
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>
      );
    }

    if (ctx.identity.needsLegacyVerification) {
      return (
        <div className="pt-6 space-y-4">
          <h2 className="text-2xl font-bold">Verify your existing account</h2>
          <p>To protect your company records, sign in once with an email code or a connected Google, Apple or Microsoft account for <strong>{ctx.identity.email}</strong>.</p>
          <p className="text-sm">If you only see a password option, contact the app administrator to enable email codes in WorkOS.</p>
          <button type="button" className="primary w-full min-h-[48px]" disabled={busy}
            onClick={async () => {
              try {
                await logoutUser();
                await handleStartWorkosSignIn('sign-in');
              } catch {
                setError('Could not restart sign-in. Check your connection and retry.');
              }
            }}>Sign in again</button>
        </div>
      );
    }

    if (!ctx.identity.emailVerified) {
      return (
        <div className="pt-6 space-y-5">
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900">
            <MailCheck className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
            <div className="text-sm leading-relaxed">
              <p className="font-bold mb-1">Verify your email to continue</p>
              <p>
                Follow the WorkOS verification instructions for <strong>{ctx.identity.email}</strong>.
                Confirm your address before creating or joining a company workspace.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 bg-red-50 text-red-700 text-sm rounded-xl flex items-start gap-2.5 border border-red-200"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleRefreshVerification}
            disabled={busy}
            className="primary w-full min-h-[48px]"
          >
            {isRefreshingStatus ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" /> Checking verification…
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" /> I&apos;ve verified my email
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={busy}
            className="secondary w-full min-h-[48px]"
          >
            <LogOut className="w-4 h-4" /> Sign in with a different account
          </button>
        </div>
      );
    }

    if (ctx.status === 'invited') {
      return (
        <div className="pt-6 space-y-5">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              You&apos;re invited
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Signed in as <strong>{ctx.identity.email}</strong>
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 bg-red-50 text-red-700 text-sm rounded-xl flex items-start gap-2.5 border border-red-200"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-3">
            {ctx.pendingInvites.map((invite) => (
              <div
                key={invite.inviteId}
                className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{invite.companyName}</div>
                    <div className="text-xs text-slate-500">
                      Role: <span className="uppercase font-semibold">{invite.role}</span> ·{' '}
                      {invite.displayName}
                    </div>
                  </div>
                  <UserCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAcceptInvite(invite.inviteId)}
                  className="primary w-full min-h-[44px]"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Joining workspace…
                    </>
                  ) : (
                    <>
                      Accept &amp; join workspace <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={busy}
            className="secondary w-full min-h-[44px]"
          >
            <LogOut className="w-4 h-4" /> Switch account
          </button>
        </div>
      );
    }

    if (ctx.status === 'needs_onboarding') {
      return (
        <div className="pt-6 space-y-5">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              Set up your workspace
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Verified account: <strong>{ctx.identity.email}</strong>
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 bg-red-50 text-red-700 text-sm rounded-xl flex items-start gap-2.5 border border-red-200"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {pendingInviteToken && (
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
              <div className="text-sm text-slate-700 font-medium">
                You opened a team invitation link. Click below to accept it with{' '}
                <strong>{ctx.identity.email}</strong>.
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAcceptInvite(undefined, pendingInviteToken)}
                className="primary w-full min-h-[44px]"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Accepting invitation…
                  </>
                ) : (
                  <>
                    Accept invitation link <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}

          {ctx.claimableCompany && (
            <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 space-y-3">
              <div className="text-sm text-emerald-900">
                <p className="font-bold">Existing company workspace found</p>
                <p className="mt-1">
                  Reconnect your verified email to{' '}
                  <strong>{ctx.claimableCompany.companyName}</strong> to keep all existing
                  estimates, customers, and inventory.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={(e) => handleCreateWorkspace(e, ctx.claimableCompany!.id)}
                className="primary w-full min-h-[44px]"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Reconnecting…
                  </>
                ) : (
                  <>
                    Reconnect {ctx.claimableCompany.companyName} <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}

          <form onSubmit={(e) => handleCreateWorkspace(e)} className="space-y-4">
            <div>
              <label htmlFor="workspace-company-name" className="block text-sm font-semibold mb-1.5">
                Create a new company workspace
              </label>
              <div className="relative">
                <Building2 className="absolute left-3.5 top-4 w-5 h-5 text-slate-400 pointer-events-none" />
                <input
                  id="workspace-company-name"
                  type="text"
                  required
                  autoComplete="organization"
                  className="w-full pl-11 pr-4"
                  placeholder="Acme Spray Foam LLC"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="primary w-full min-h-[48px]"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" /> Creating workspace…
                </>
              ) : (
                <>
                  Create company workspace <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>
          </form>

          <div className="text-xs text-slate-500 leading-relaxed border-t border-slate-200 pt-4">
            Joining as a field crew member? Ask your company administrator to invite{' '}
            <strong>{ctx.identity.email}</strong> from <strong>Company profile → Team &amp; Crew Access</strong>, then refresh below.
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleRefreshVerification}
              disabled={busy}
              className="secondary flex-1 min-h-[44px]"
            >
              <RefreshCw className="w-4 h-4" /> Check invites
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={busy}
              className="secondary flex-1 min-h-[44px]"
            >
              <LogOut className="w-4 h-4" /> Sign out
            </button>
          </div>
        </div>
      );
    }

    return null;
  };

  const isCrewIntent = initialMode === 'crew' || Boolean(pendingInviteToken);
  const isSignupIntent = initialMode === 'signup' && !pendingInviteToken;

  return (
    <>
      <ShopHeader />
      <main className="auth-wrap">
        <div className="auth-panel">
          <h1 className="app-kicker">RFE Foam Pro</h1>

          {workspaceContext && error && (workspaceContext.identity.needsLegacyVerification || workspaceContext.status === "revoked") && <p role="alert" className="text-red-700">{error}</p>}
          {workspaceContext ? (
            renderAuthenticatedGate(workspaceContext)
          ) : (
            <div className="pt-4 space-y-5">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                  {pendingInviteToken
                    ? 'Accept your team invitation'
                    : isCrewIntent
                      ? 'Crew & team sign in'
                      : isSignupIntent
                        ? 'Create a company account'
                        : 'Sign in to RFE Foam Pro'}
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  {pendingInviteToken
                    ? 'Sign in or create your WorkOS account with the invited email address to join your company workspace.'
                    : isCrewIntent
                      ? 'Use the email address your company invited.'
                      : 'Continue to the secure sign-in page to access your company workspace.'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 bg-red-50 text-red-700 text-sm rounded-xl flex items-start gap-2.5 border border-red-200"
                >
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    handleStartWorkosSignIn(isSignupIntent ? 'sign-up' : 'sign-in')
                  }
                  disabled={busy}
                  className="primary w-full min-h-[48px]"
                >
                  {isStartingAuth ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Connecting to WorkOS…
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-5 h-5" />
                      {isSignupIntent ? 'Create account with WorkOS' : 'Continue with WorkOS'}
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                {!isSignupIntent ? (
                  <button
                    type="button"
                    onClick={() => handleStartWorkosSignIn('sign-up')}
                    disabled={busy}
                    className="secondary w-full min-h-[48px]"
                  >
                    {isCrewIntent ? 'Create an account with your invited email' : 'New company? Create an account'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleStartWorkosSignIn('sign-in')}
                    disabled={busy}
                    className="secondary w-full min-h-[48px]"
                  >
                    Already have an account? Sign in
                  </button>
                )}
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-2 text-xs text-slate-500">
                <div className="flex items-start gap-2">
                  <HardHat className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Field crew:</strong> Ask your company admin for an email invitation,
                    then sign in above to view your assigned work orders.
                  </span>
                </div>
              </div>
            </div>
          )}
          <button className="secondary mt-4 w-full min-h-[48px]" type="button" disabled={busy} onClick={onBack}>Back to home</button>
        </div>

        {installPrompt && (
          <button
            type="button"
            className="secondary mx-auto mt-4 min-h-[48px]"
            onClick={onInstall}
          >
            <Download size={18} /> {isIOS ? 'Add to iPhone Home Screen' : 'Install Foam Pro'}
          </button>
        )}
      </main>
    </>
  );
};

export default LoginPage;
