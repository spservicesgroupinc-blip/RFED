import React, { useCallback, useEffect, useState } from 'react';
import {
  Upload,
  Save,
  Loader2,
  Users,
  ShieldCheck,
  Copy,
  Check,
  UserPlus,
  Ban,
  RotateCcw,
  Clock,
  Mail,
  XCircle,
  AlertCircle,
  HardHat,
} from 'lucide-react';
import type { CalculatorState, TeamAndActivityData, TeamMemberRecord } from '../types';
import {
  inviteMember,
  listTeamAndActivity,
  restoreMember,
  revokeInvite,
  revokeMember,
  uploadImage,
} from '../services/api';

interface ProfileProps {
  state: CalculatorState;
  onUpdateProfile: (field: string, value: string) => void;
  onManualSync: () => void;
  syncStatus: string;
  username?: string;
  spreadsheetId?: string;
}

function formatRelativeTime(timestamp?: number): string {
  if (!timestamp) return 'Never';
  const diffMs = Date.now() - timestamp;
  if (diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(timestamp).toLocaleDateString();
}

export const Profile: React.FC<ProfileProps> = ({
  state,
  onUpdateProfile,
  onManualSync,
  syncStatus,
  spreadsheetId,
}) => {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Team & Crew Management state
  const [teamData, setTeamData] = useState<TeamAndActivityData | null>(null);
  const [isLoadingTeam, setIsLoadingTeam] = useState(true);
  const [teamError, setTeamError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'crew' | 'admin'>('crew');
  const [isInviting, setIsInviting] = useState(false);
  const [createdInviteLink, setCreatedInviteLink] = useState<{
    email: string;
    url: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [pendingRevokeMember, setPendingRevokeMember] =
    useState<TeamMemberRecord | null>(null);
  const [actionMemberId, setActionMemberId] = useState<string | null>(null);

  const loadTeam = useCallback(async () => {
    setIsLoadingTeam(true);
    setTeamError(null);
    try {
      const data = await listTeamAndActivity();
      setTeamData(data);
    } catch (err: any) {
      setTeamError(err?.message || 'Unable to load team members.');
    } finally {
      setIsLoadingTeam(false);
    }
  }, []);

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Logo file is too large. Maximum size is 5 MB.');
      return;
    }

    setIsUploading(true);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result as string;
        if (spreadsheetId) {
          const url = await uploadImage(base64, spreadsheetId, 'company_logo.jpg');
          if (url) {
            onUpdateProfile('logoUrl', url);
          } else {
            setUploadError('Upload failed. Please try again.');
          }
        } else {
          setUploadError('Online session required to upload logo.');
        }
        setIsUploading(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error(err);
      setUploadError('Error reading logo file.');
      setIsUploading(false);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamError(null);
    setCreatedInviteLink(null);

    const email = inviteEmail.trim();
    const displayName = inviteName.trim() || email.split('@')[0];
    if (!email || !email.includes('@')) {
      setTeamError('Enter a valid email address for the crew member.');
      return;
    }

    setIsInviting(true);
    try {
      const res = await inviteMember(email, displayName, inviteRole);
      const inviteUrl = `${window.location.origin}/?invite=${encodeURIComponent(
        res.inviteToken
      )}`;
      setCreatedInviteLink({ email: res.email, url: inviteUrl });
      setInviteEmail('');
      setInviteName('');
      await loadTeam();
    } catch (err: any) {
      setTeamError(err?.message || 'Could not send invitation.');
    } finally {
      setIsInviting(false);
    }
  };

  const handleCancelInvite = async (inviteId: string) => {
    setActionMemberId(inviteId);
    setTeamError(null);
    try {
      await revokeInvite(inviteId);
      await loadTeam();
    } catch (err: any) {
      setTeamError(err?.message || 'Could not cancel invitation.');
    } finally {
      setActionMemberId(null);
    }
  };

  const handleConfirmRevokeMember = async () => {
    if (!pendingRevokeMember) return;
    setActionMemberId(pendingRevokeMember.id);
    setTeamError(null);
    try {
      await revokeMember(pendingRevokeMember.id);
      setPendingRevokeMember(null);
      await loadTeam();
    } catch (err: any) {
      setTeamError(err?.message || 'Could not revoke access.');
    } finally {
      setActionMemberId(null);
    }
  };

  const handleRestoreMember = async (memberId: string) => {
    setActionMemberId(memberId);
    setTeamError(null);
    try {
      await restoreMember(memberId);
      await loadTeam();
    } catch (err: any) {
      setTeamError(err?.message || 'Could not restore access.');
    } finally {
      setActionMemberId(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in zoom-in duration-200 pb-20">
      <div className="flex justify-between items-end mb-2">
        <div>
          <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight">
            Company profile
          </h2>
          <p className="text-slate-500 font-medium text-sm">
            Manage company branding, individual team invitations, and crew access.
          </p>
        </div>
      </div>

      {/* MAIN PROFILE CARD */}
      <div className="bg-white p-6 md:p-10 rounded-3xl border shadow-sm space-y-10">
        {/* 1. BRANDING SECTION */}
        <div className="flex flex-col md:flex-row gap-10">
          <div className="flex flex-col items-center gap-4">
            <div className="w-40 h-40 bg-slate-50 rounded-3xl flex items-center justify-center border-4 border-dashed border-slate-100 overflow-hidden relative group shadow-inner">
              {isUploading ? (
                <Loader2 className="w-10 h-10 text-brand animate-spin" />
              ) : state.companyProfile.logoUrl ? (
                <img
                  src={state.companyProfile.logoUrl}
                  alt="Company logo"
                  className="w-full h-full object-contain p-4"
                />
              ) : (
                <Upload className="w-10 h-10 text-slate-200" />
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                disabled={isUploading}
                aria-label="Upload company logo"
                className="absolute inset-0 opacity-0 cursor-pointer z-20 disabled:cursor-not-allowed"
              />
              {!isUploading && (
                <div className="absolute inset-0 bg-slate-900/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-[10px] font-black uppercase tracking-widest z-10 pointer-events-none">
                  Upload Logo
                </div>
              )}
            </div>
            <div className="text-center">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Branding
              </p>
              <p className="text-xs font-medium text-slate-400 mt-1 italic">
                Used on PDF estimates
              </p>
            </div>
            {uploadError && (
              <p className="text-xs text-red-600 font-medium text-center max-w-[180px]">
                {uploadError}
              </p>
            )}
          </div>

          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="md:col-span-2">
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">
                Company name
              </label>
              <input
                type="text"
                value={state.companyProfile.companyName}
                onChange={(e) => onUpdateProfile('companyName', e.target.value)}
                className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold focus:ring-2 focus:ring-brand outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">
                Business address
              </label>
              <input
                type="text"
                value={state.companyProfile.addressLine1}
                onChange={(e) => onUpdateProfile('addressLine1', e.target.value)}
                className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold focus:ring-2 focus:ring-brand outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">
                Phone
              </label>
              <input
                type="text"
                inputMode="tel"
                value={state.companyProfile.phone}
                onChange={(e) => onUpdateProfile('phone', e.target.value)}
                className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold focus:ring-2 focus:ring-brand outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">
                Email
              </label>
              <input
                type="email"
                inputMode="email"
                value={state.companyProfile.email}
                onChange={(e) => onUpdateProfile('email', e.target.value)}
                className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold focus:ring-2 focus:ring-brand outline-none"
              />
            </div>
          </div>
        </div>

        {/* SAVE PROFILE BUTTON */}
        <div className="pt-6 border-t border-slate-100 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-xs text-slate-500 font-medium">
            Save company branding changes to your Convex workspace.
          </p>
          <button
            type="button"
            onClick={onManualSync}
            className="primary w-full md:w-auto min-h-[44px]"
          >
            {syncStatus === 'syncing' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Save &amp; sync profile
          </button>
        </div>
      </div>

      {/* TEAM & CREW ACCESS MANAGEMENT */}
      <div className="bg-white p-6 md:p-10 rounded-3xl border shadow-sm space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-slate-100 rounded-xl text-slate-700">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 uppercase tracking-tight">
                Team &amp; Crew Access
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                Invite individual crew members with verified WorkOS identities. Revoke access instantly with full activity history.
              </p>
            </div>
          </div>
        </div>

        {teamError && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{teamError}</span>
          </div>
        )}

        {/* Invite Form */}
        <form
          onSubmit={handleInviteSubmit}
          className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4"
        >
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-slate-600">
            <UserPlus className="w-4 h-4 text-brand" /> Invite team member
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="invite-name"
                className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5"
              >
                Full name
              </label>
              <input
                id="invite-name"
                type="text"
                required
                placeholder="Jordan Rivera"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                className="w-full p-3.5 bg-white border border-slate-200 rounded-xl font-medium text-slate-900 outline-none focus:ring-2 focus:ring-brand"
              />
            </div>

            <div>
              <label
                htmlFor="invite-email"
                className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5"
              >
                Work email
              </label>
              <input
                id="invite-email"
                type="email"
                inputMode="email"
                required
                placeholder="jordan@company.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="w-full p-3.5 bg-white border border-slate-200 rounded-xl font-medium text-slate-900 outline-none focus:ring-2 focus:ring-brand"
              />
            </div>

            <div>
              <label
                htmlFor="invite-role"
                className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5"
              >
                Role
              </label>
              <select
                id="invite-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'crew' | 'admin')}
                className="w-full p-3.5 bg-white border border-slate-200 rounded-xl font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-brand"
              >
                <option value="crew">Crew (Work Orders only, no pricing)</option>
                <option value="admin">Admin (Full workspace access)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isInviting}
              className="primary min-h-[44px]"
            >
              {isInviting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Creating invite…
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" /> Create invitation
                </>
              )}
            </button>
          </div>
        </form>

        {/* Shareable Personal Invite Link Banner */}
        {createdInviteLink && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
            <div className="text-sm font-bold text-emerald-900">
              Invitation ready for {createdInviteLink.email}
            </div>
            <p className="text-xs text-emerald-800">
              Send this personal link to the worker, or have them sign in with{' '}
              <strong>{createdInviteLink.email}</strong> via WorkOS.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                readOnly
                value={createdInviteLink.url}
                className="flex-1 px-3 py-2 bg-white border border-emerald-200 rounded-xl text-xs font-mono text-slate-700"
              />
              <button
                type="button"
                onClick={() => copyToClipboard(createdInviteLink.url)}
                className="secondary min-h-[44px] px-4 shrink-0"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" /> Copy link
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Active & Revoked Members */}
        <div className="space-y-3">
          <h4 className="text-xs font-black uppercase tracking-widest text-slate-400">
            Workspace members
          </h4>

          {isLoadingTeam ? (
            <div className="space-y-3">
              <div className="h-16 rounded-2xl bg-slate-100 animate-pulse" />
              <div className="h-16 rounded-2xl bg-slate-100 animate-pulse" />
            </div>
          ) : !teamData || teamData.members.length === 0 ? (
            <div className="p-6 text-center rounded-2xl border border-dashed border-slate-200 text-sm text-slate-500">
              No team members yet. Create your first crew invitation above.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
              {teamData.members.map((member) => (
                <div
                  key={member.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900 truncate">
                        {member.displayName}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                          member.role === 'admin'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {member.role === 'admin' ? (
                          <ShieldCheck className="w-3 h-3" />
                        ) : (
                          <HardHat className="w-3 h-3" />
                        )}
                        {member.role}
                      </span>
                      {member.status === 'revoked' && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-red-100 text-red-700">
                          Revoked
                        </span>
                      )}
                      {member.isSelf && (
                        <span className="text-xs text-slate-400 font-medium">(You)</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex items-center gap-3 flex-wrap">
                      <span>{member.email}</span>
                      <span>· Last active {formatRelativeTime(member.lastActiveAt)}</span>
                    </div>
                  </div>

                  {!member.isSelf && (
                    <div className="flex items-center gap-2 shrink-0">
                      {member.status === 'active' ? (
                        <button
                          type="button"
                          disabled={actionMemberId === member.id}
                          onClick={() => setPendingRevokeMember(member)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold flex items-center gap-1.5 transition-colors"
                        >
                          <Ban className="w-4 h-4" /> Revoke access
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={actionMemberId === member.id}
                          onClick={() => handleRestoreMember(member.id)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 transition-colors"
                        >
                          {actionMemberId === member.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <RotateCcw className="w-4 h-4" />
                          )}
                          Restore
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pending Invitations */}
        {teamData && teamData.invites.length > 0 && (
          <div className="space-y-3">
            <h4 className="text-xs font-black uppercase tracking-widest text-slate-400">
              Pending invitations
            </h4>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
              {teamData.invites.map((inv) => (
                <div
                  key={inv.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="font-bold text-slate-800 truncate">
                        {inv.displayName}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-amber-100 text-amber-800">
                        {inv.role}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {inv.email} · Expires {new Date(inv.expiresAt).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={actionMemberId === inv.id}
                    onClick={() => handleCancelInvite(inv.id)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-red-700 hover:border-red-200 text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0"
                  >
                    {actionMemberId === inv.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                    Cancel invite
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recent Per-Worker Activity History */}
        <div className="space-y-3 border-t border-slate-100 pt-6">
          <h4 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" /> Recent crew activity
          </h4>
          {!teamData || teamData.recentActivity.length === 0 ? (
            <p className="text-xs text-slate-500">
              Time clock entries and completed material logs from individual crew members will appear here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
              {teamData.recentActivity.slice(0, 10).map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-3 flex items-center justify-between gap-4 text-sm bg-white"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900">{item.actor}</span>{' '}
                    <span className="text-slate-600">{item.summary}</span>
                  </div>
                  <span className="text-xs text-slate-400 shrink-0 tabular-nums">
                    {formatRelativeTime(item.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Revoke Confirmation Modal */}
      {pendingRevokeMember && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="revoke-dialog-title"
        >
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-xl space-y-4">
            <h3
              id="revoke-dialog-title"
              className="text-lg font-bold text-slate-900"
            >
              Revoke access for {pendingRevokeMember.displayName}?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              This immediately ends active sessions for{' '}
              <strong>{pendingRevokeMember.email}</strong> and blocks access to company
              work orders. Historical time and material logs remain preserved.
            </p>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingRevokeMember(null)}
                disabled={Boolean(actionMemberId)}
                className="secondary flex-1 min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRevokeMember}
                disabled={Boolean(actionMemberId)}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                {actionMemberId ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  'Revoke access'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
