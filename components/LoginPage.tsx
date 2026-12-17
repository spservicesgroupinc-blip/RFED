import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  User,
  Lock,
  Building2,
  ArrowRight,
  Loader2,
  AlertCircle,
  KeyRound,
  Download,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { UserSession } from '../types';
import {
  loginUser,
  signupUser,
  loginCrew,
  getWorkosConfig,
  exchangeWorkosCode,
} from '../services/api';

interface LoginPageProps {
  onLoginSuccess: (session: UserSession) => void;
  installPrompt: any;
  onInstall: () => void;
}

interface PkceBundle {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createPkceBundle(): Promise<PkceBundle> {
  const stateBytes = new Uint8Array(24);
  const verifierBytes = new Uint8Array(32);
  crypto.getRandomValues(stateBytes);
  crypto.getRandomValues(verifierBytes);

  const state = base64UrlEncode(stateBytes);
  const codeVerifier = base64UrlEncode(verifierBytes);
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(codeVerifier)
  );
  const codeChallenge = base64UrlEncode(new Uint8Array(digest));

  return { state, codeVerifier, codeChallenge };
}

const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  installPrompt,
  onInstall,
}) => {
  const [activeTab, setActiveTab] = useState<'admin' | 'crew'>('admin');
  const [isSignup, setIsSignup] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isWorkosLoading, setIsWorkosLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [workosConfig, setWorkosConfig] = useState<{
    enabled: boolean;
    clientId: string | null;
  }>({ enabled: false, clientId: null });

  const [formData, setFormData] = useState({
    email: '',
    username: '',
    password: '',
    companyName: '',
    crewPin: '',
  });

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const pendingPkceRef = useRef<PkceBundle | null>(null);
  const preparedPkceRef = useRef<PkceBundle | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshPreparedPkce = useCallback(async () => {
    try {
      preparedPkceRef.current = await createPkceBundle();
    } catch {
      preparedPkceRef.current = null;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    getWorkosConfig().then((cfg) => {
      if (mounted) setWorkosConfig(cfg);
    });
    refreshPreparedPkce();
    return () => {
      mounted = false;
      stopPolling();
    };
  }, [refreshPreparedPkce, stopPolling]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      // Strict exact same-origin and active popup verification
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'WORKOS_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        pendingPkceRef.current = null;
        setIsWorkosLoading(false);
        setError(data.error || 'WorkOS sign-in was cancelled or failed.');
        refreshPreparedPkce();
        return;
      }

      if (data.type === 'WORKOS_AUTH_CODE') {
        stopPolling();
        popupRef.current = null;
        const expected = pendingPkceRef.current;
        pendingPkceRef.current = null;

        if (!expected || !data.state || data.state !== expected.state) {
          setIsWorkosLoading(false);
          setError('Security verification failed (state mismatch). Please try again.');
          refreshPreparedPkce();
          return;
        }

        try {
          const session = await exchangeWorkosCode(
            String(data.code || ''),
            expected.codeVerifier,
            formData.companyName.trim() || undefined
          );
          setIsWorkosLoading(false);
          setError(null);
          onLoginSuccess(session);
        } catch (err: any) {
          setIsWorkosLoading(false);
          setError(err?.message || 'WorkOS authentication failed.');
          refreshPreparedPkce();
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, [formData.companyName, onLoginSuccess, refreshPreparedPkce, stopPolling]);

  const handleWorkosPopup = () => {
    if (!workosConfig.enabled || !workosConfig.clientId) {
      setError('WorkOS SSO is still initializing. Please try again in a moment.');
      return;
    }

    const pkce = preparedPkceRef.current;
    if (!pkce) {
      setError('Preparing secure sign-in session. Please click again.');
      refreshPreparedPkce();
      return;
    }

    setError(null);
    setIsWorkosLoading(true);

    // Consume prepared PKCE bundle immediately and prepare a fresh one for next click
    pendingPkceRef.current = pkce;
    preparedPkceRef.current = null;
    refreshPreparedPkce();

    const redirectUri = `${window.location.origin}/auth-callback.html`;
    const params = new URLSearchParams({
      client_id: workosConfig.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      provider: 'authkit',
      state: pkce.state,
      code_challenge: pkce.codeChallenge,
      code_challenge_method: 'S256',
      screen_hint: isSignup ? 'sign-up' : 'sign-in',
    });

    const authorizeUrl = `https://api.workos.com/user_management/authorize?${params.toString()}`;
    const popup = window.open(
      authorizeUrl,
      'workos_auth_popup',
      'width=520,height=680,scrollbars=yes,resizable=yes'
    );

    if (!popup) {
      pendingPkceRef.current = null;
      setIsWorkosLoading(false);
      setError('Popups are blocked by your browser. Please allow popups or sign in with email below.');
      return;
    }

    popupRef.current = popup;
    stopPolling();
    pollTimerRef.current = window.setInterval(() => {
      if (!popup.closed) return;
      stopPolling();
      popupRef.current = null;
      if (pendingPkceRef.current) {
        pendingPkceRef.current = null;
        setIsWorkosLoading(false);
      }
    }, 500);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      if (activeTab === 'crew') {
        const session = await loginCrew(formData.username, formData.crewPin);
        if (session) {
          onLoginSuccess(session);
        } else {
          setError('Invalid Company ID or Crew PIN.');
        }
      } else if (!isSignup) {
        const session = await loginUser(formData.email, formData.password);
        if (session) {
          onLoginSuccess(session);
        } else {
          setError('Invalid email or password.');
        }
      } else {
        if (!formData.companyName.trim()) {
          setError('Company Name is required.');
          setIsLoading(false);
          return;
        }
        const session = await signupUser(
          formData.email,
          formData.password,
          formData.companyName,
          formData.username.trim() || undefined
        );
        if (session) {
          onLoginSuccess(session);
        } else {
          setError('Could not create account.');
        }
      }
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred.');
    } finally {
      setIsLoading(false);
    }
  };

  const busy = isLoading || isWorkosLoading;

  return (
    <div className="min-h-[100dvh] flex items-center justify-center p-4 bg-slate-100">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in duration-300 relative border border-slate-200/80">
        {/* PWA Install Banner */}
        {installPrompt && (
          <button
            type="button"
            onClick={onInstall}
            className="w-full min-h-[44px] bg-emerald-600 text-white py-2.5 px-4 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-emerald-700 active:scale-[0.99] transition-all"
          >
            <Download className="w-4 h-4" /> Install Desktop/Mobile App
          </button>
        )}

        {/* Header */}
        <div className="bg-slate-900 p-8 sm:p-10 text-center relative overflow-hidden">
          <div className="relative z-10 flex flex-col items-center justify-center select-none">
            <div className="flex items-center gap-2 mb-2">
              <div className="bg-brand text-white px-2 py-0.5 -skew-x-12 transform origin-bottom-left shadow-sm flex items-center justify-center">
                <span className="skew-x-12 font-black text-3xl tracking-tighter">
                  RFE
                </span>
              </div>
              <span className="text-3xl font-black italic tracking-tighter text-white leading-none">
                RFE
              </span>
            </div>
            <span className="text-[0.6rem] font-bold tracking-[0.2em] text-brand-yellow bg-black px-2 py-0.5 leading-none">
              FOAM EQUIPMENT
            </span>
            <p className="text-slate-400 text-xs mt-4 uppercase tracking-widest font-bold">
              Professional Estimation Suite
            </p>
          </div>
          <div className="absolute inset-0 opacity-20 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand via-slate-900 to-slate-900" />
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-slate-100">
          <button
            type="button"
            onClick={() => {
              setActiveTab('admin');
              setError(null);
            }}
            className={`flex-1 min-h-[48px] py-3.5 text-sm font-bold uppercase tracking-wider transition-colors ${
              activeTab === 'admin'
                ? 'text-brand border-b-2 border-brand'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Admin Access
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('crew');
              setError(null);
              setIsSignup(false);
            }}
            className={`flex-1 min-h-[48px] py-3.5 text-sm font-bold uppercase tracking-wider transition-colors ${
              activeTab === 'crew'
                ? 'text-brand border-b-2 border-brand'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Crew Login
          </button>
        </div>

        {/* Form Container */}
        <div className="p-6 sm:p-8">
          <h2 className="text-xl font-bold text-slate-900 mb-5 text-center tracking-tight">
            {activeTab === 'crew'
              ? 'Job Execution Portal'
              : isSignup
                ? 'Create Company Account'
                : 'Welcome Back'}
          </h2>

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 bg-red-50 text-red-700 text-sm rounded-xl flex items-start gap-2.5 border border-red-200"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* WorkOS AuthKit Primary SSO Button (Admin Tab) */}
          {activeTab === 'admin' && workosConfig.enabled && (
            <div className="mb-5">
              <button
                type="button"
                onClick={handleWorkosPopup}
                disabled={busy}
                className="w-full min-h-[48px] bg-slate-900 hover:bg-slate-800 active:scale-[0.98] disabled:opacity-60 text-white font-bold py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2.5 shadow-sm"
              >
                {isWorkosLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Connecting to WorkOS...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-5 h-5 text-brand-yellow" />
                    {isSignup ? 'Sign up with WorkOS' : 'Continue with WorkOS'}
                  </>
                )}
              </button>

              <div className="relative my-5 flex items-center justify-center">
                <div className="border-t border-slate-200 w-full" />
                <span className="bg-white px-3 text-xs font-semibold uppercase tracking-wider text-slate-400 shrink-0">
                  or work email
                </span>
                <div className="border-t border-slate-200 w-full" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {activeTab === 'admin' && isSignup && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase mb-1.5 ml-1">
                    Company Name
                  </label>
                  <div className="relative">
                    <Building2 className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      required
                      autoComplete="organization"
                      className="w-full min-h-[48px] pl-11 pr-4 py-2.5 text-base bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand outline-none transition-all"
                      placeholder="Acme Insulation LLC"
                      value={formData.companyName}
                      onChange={(e) =>
                        setFormData({ ...formData, companyName: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase mb-1.5 ml-1">
                    Company ID (Optional, for Crew Login)
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      autoComplete="username"
                      className="w-full min-h-[48px] pl-11 pr-4 py-2.5 text-base bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand outline-none transition-all"
                      placeholder="acme-foam"
                      value={formData.username}
                      onChange={(e) =>
                        setFormData({ ...formData, username: e.target.value })
                      }
                    />
                  </div>
                </div>
              </>
            )}

            {activeTab === 'admin' ? (
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1.5 ml-1">
                  {isSignup ? 'Work Email' : 'Work Email or Company ID'}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-400 pointer-events-none" />
                  <input
                    type={isSignup ? 'email' : 'text'}
                    inputMode="email"
                    autoComplete="email"
                    required
                    className="w-full min-h-[48px] pl-11 pr-4 py-2.5 text-base bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand outline-none transition-all"
                    placeholder="you@company.com"
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1.5 ml-1">
                  Company ID or Email
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    autoComplete="username"
                    required
                    className="w-full min-h-[48px] pl-11 pr-4 py-2.5 text-base bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand outline-none transition-all"
                    placeholder="company123"
                    value={formData.username}
                    onChange={(e) =>
                      setFormData({ ...formData, username: e.target.value })
                    }
                  />
                </div>
              </div>
            )}

            {activeTab === 'admin' ? (
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1.5 ml-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-400 pointer-events-none" />
                  <input
                    type="password"
                    required
                    minLength={isSignup ? 8 : 4}
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                    className="w-full min-h-[48px] pl-11 pr-4 py-2.5 text-base bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand outline-none transition-all"
                    placeholder={isSignup ? 'Min. 8 characters' : '••••••••'}
                    value={formData.password}
                    onChange={(e) =>
                      setFormData({ ...formData, password: e.target.value })
                    }
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1.5 ml-1">
                  Crew Access PIN
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-400 pointer-events-none" />
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    className="w-full min-h-[48px] pl-11 pr-4 py-2.5 text-base bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand outline-none transition-all"
                    placeholder="Enter PIN"
                    value={formData.crewPin}
                    onChange={(e) =>
                      setFormData({ ...formData, crewPin: e.target.value })
                    }
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] bg-brand hover:bg-brand-hover active:scale-[0.98] disabled:opacity-60 text-white font-bold py-3 rounded-xl shadow-lg shadow-red-200 transition-all flex items-center justify-center gap-2 mt-4"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Authenticating...
                </>
              ) : (
                <>
                  {activeTab === 'crew'
                    ? 'Access Jobs'
                    : isSignup
                      ? 'Create Account'
                      : 'Sign In'}
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>
          </form>

          {activeTab === 'admin' && (
            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => {
                  setIsSignup(!isSignup);
                  setError(null);
                }}
                className="min-h-[44px] px-3 text-sm text-slate-600 hover:text-brand font-medium transition-colors"
              >
                {isSignup
                  ? 'Already have an account? Sign in'
                  : "Don't have an account? Sign up"}
              </button>
            </div>
          )}

          {activeTab === 'crew' && (
            <div className="mt-6 text-center text-xs text-slate-500">
              Contact your administrator if you don&apos;t have the Company ID or
              Crew PIN.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
