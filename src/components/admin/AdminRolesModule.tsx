import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Crown,
  Edit3,
  Lock,
  Minus,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCog,
  UserPlus,
} from 'lucide-react';
import type {
  AdminPermissionKey,
  AdminRoleId,
  AdminRolesPayload,
  OperatorRoleAssignment,
} from '../../types/admin';
import { adminApi } from './adminApiClient';

interface AdminRolesModuleProps {
  elevationToken: string;
  data: AdminRolesPayload | null;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const ROLE_ACCENT_STYLES: Record<AdminRoleId, string> = {
  super_admin: 'text-indigo-700 dark:text-indigo-300',
  ops_admin: 'text-sky-700 dark:text-sky-300',
  compliance_officer: 'text-emerald-700 dark:text-emerald-300',
  support_moderator: 'text-amber-700 dark:text-amber-300',
  security_auditor: 'text-slate-600 dark:text-neutral-300',
};

export const AdminRolesModule: React.FC<AdminRolesModuleProps> = ({
  elevationToken,
  data,
  loading,
  onRefresh,
  onToast,
}) => {
  const [emailInput, setEmailInput] = useState('');
  const [selectedRole, setSelectedRole] = useState<AdminRoleId>('ops_admin');
  const [customGrants, setCustomGrants] = useState<AdminPermissionKey[]>([]);
  const [customRevokes, setCustomRevokes] = useState<AdminPermissionKey[]>([]);
  const [notesInput, setNotesInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [revokingEmail, setRevokingEmail] = useState<string | null>(null);
  const [confirmRevokeEmail, setConfirmRevokeEmail] = useState<string | null>(null);

  const canAssignRoles = Boolean(data?.actorPermissions.includes('roles.assign'));

  const selectedRoleDef = useMemo(
    () => data?.roleDefinitions.find((r) => r.id === selectedRole) || null,
    [data?.roleDefinitions, selectedRole]
  );

  const effectivePreview = useMemo(() => {
    const base = new Set<AdminPermissionKey>(selectedRoleDef?.defaultPermissions || ['overview.view']);
    customGrants.forEach((p) => base.add(p));
    customRevokes.forEach((p) => base.delete(p));
    base.add('overview.view');
    return base;
  }, [selectedRoleDef, customGrants, customRevokes]);

  const handleTogglePermissionOverride = (perm: AdminPermissionKey) => {
    if (perm === 'overview.view') return;
    const isDefault = Boolean(selectedRoleDef?.defaultPermissions.includes(perm));
    const currentlyGranted = effectivePreview.has(perm);

    if (currentlyGranted) {
      // Remove permission
      setCustomGrants((prev) => prev.filter((p) => p !== perm));
      if (isDefault) {
        setCustomRevokes((prev) => (prev.includes(perm) ? prev : [...prev, perm]));
      }
    } else {
      // Add permission
      setCustomRevokes((prev) => prev.filter((p) => p !== perm));
      if (!isDefault) {
        setCustomGrants((prev) => (prev.includes(perm) ? prev : [...prev, perm]));
      }
    }
  };

  const handleRoleChange = (nextRole: AdminRoleId) => {
    setSelectedRole(nextRole);
    setCustomGrants([]);
    setCustomRevokes([]);
  };

  const handleLoadOperatorForEdit = (op: OperatorRoleAssignment) => {
    setEmailInput(op.email);
    setSelectedRole(op.role);
    setCustomGrants([...op.customGrants]);
    setCustomRevokes([...op.customRevokes]);
    setNotesInput(op.notes || '');
  };

  const handleResetForm = () => {
    setEmailInput('');
    setSelectedRole('ops_admin');
    setCustomGrants([]);
    setCustomRevokes([]);
    setNotesInput('');
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedEmail = emailInput.trim().toLowerCase();
    if (!cleanedEmail || !cleanedEmail.includes('@')) {
      onToast('Enter a valid operator email address.', 'error');
      return;
    }
    setSaving(true);
    try {
      await adminApi.assignOperatorRole(elevationToken, {
        email: cleanedEmail,
        role: selectedRole,
        customGrants,
        customRevokes,
        notes: notesInput.trim(),
      });
      onToast(`Assigned ${selectedRoleDef?.label || selectedRole} to ${cleanedEmail}.`, 'success');
      handleResetForm();
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to assign operator role.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (email: string) => {
    setRevokingEmail(email);
    try {
      await adminApi.revokeOperatorRole(elevationToken, email);
      onToast(`Revoked admin operator access for ${email}.`, 'success');
      setConfirmRevokeEmail(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to revoke operator access.', 'error');
    } finally {
      setRevokingEmail(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-8 text-center text-xs text-slate-500 dark:text-neutral-400">
        Power &amp; Roles directory not loaded yet. Click Refresh to fetch operator permissions.
      </div>
    );
  }

  const { powerSummary, roleDefinitions, permissionCatalog, operators, primaryOwnerEmail } = data;
  const maxRoleCount = Math.max(1, ...powerSummary.roleDistribution.map((r) => r.count));

  return (
    <div className="space-y-6">
      {/* Separation of Duties Health Banner */}
      <div
        className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
          powerSummary.separationOfDutiesHealthy
            ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200'
            : 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200'
        }`}
      >
        <div className="flex items-center gap-2.5">
          {powerSummary.separationOfDutiesHealthy ? (
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          )}
          <span>{powerSummary.separationOfDutiesNote}</span>
        </div>
        <div className="font-mono text-[11px] shrink-0">
          Your Active Role:{' '}
          <strong className="text-slate-900 dark:text-white">
            {roleDefinitions.find((r) => r.id === data.actorRole)?.label || data.actorRole}
          </strong>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1.5">
            <span className="font-medium">Total Operators</span>
            <UserCog className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {powerSummary.totalOperators}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 mt-1">
            Allowlisted &amp; PIN-gated
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1.5">
            <span className="font-medium">Super Admins</span>
            <Crown className="w-3.5 h-3.5 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {powerSummary.superAdminCount}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 mt-1">
            Owner locked: {primaryOwnerEmail.split('@')[0]}
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1.5">
            <span className="font-medium">Delegated Roles</span>
            <Shield className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {powerSummary.delegatedOperatorsCount}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 mt-1">
            Least-privilege scoped seats
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1.5">
            <span className="font-medium">Custom Overrides</span>
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {powerSummary.customOverridesCount}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 mt-1">
            Per-permission exceptions
          </div>
        </div>
      </div>

      {/* Role Assignment Form + Distribution Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                Assign or Delegate Operator Power
              </h2>
            </div>
            {!canAssignRoles && (
              <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>Read-only (requires roles.assign)</span>
              </span>
            )}
          </div>

          <form onSubmit={handleAssignSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-300 mb-1">
                  Operator Account Email
                </label>
                <input
                  type="email"
                  required
                  disabled={!canAssignRoles || saving}
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="teammate@company.com"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-300 mb-1">
                  Justification / Scope Note
                </label>
                <input
                  type="text"
                  disabled={!canAssignRoles || saving}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="e.g., EU GDPR compliance & DSAR processing"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 disabled:opacity-50"
                />
              </div>
            </div>

            {/* Role Selector Grid */}
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-300 mb-1.5">
                Select Authority Tier
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {roleDefinitions.map((roleDef) => {
                  const active = selectedRole === roleDef.id;
                  return (
                    <button
                      key={roleDef.id}
                      type="button"
                      disabled={!canAssignRoles || saving}
                      onClick={() => handleRoleChange(roleDef.id)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/12'
                          : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090b10] hover:border-slate-300 dark:hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          {roleDef.label}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-neutral-500">
                          T{roleDef.tierRank}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-1 line-clamp-2">
                        {roleDef.summary}
                      </p>
                      <div className="mt-2 text-[10px] font-mono text-indigo-600 dark:text-indigo-400">
                        {roleDef.defaultPermissions.length} default capabilities
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Granular Capability Overrides */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-medium text-slate-600 dark:text-neutral-300">
                  Fine-Grained Capability Overrides ({effectivePreview.size}/
                  {permissionCatalog.length} active)
                </label>
                {(customGrants.length > 0 || customRevokes.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomGrants([]);
                      setCustomRevokes([]);
                    }}
                    className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Reset to role defaults
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {permissionCatalog.map((perm) => {
                  const enabled = effectivePreview.has(perm.key);
                  const isLocked = perm.key === 'overview.view';
                  const isCustom =
                    customGrants.includes(perm.key) || customRevokes.includes(perm.key);
                  return (
                    <button
                      key={perm.key}
                      type="button"
                      disabled={!canAssignRoles || saving || isLocked}
                      onClick={() => handleTogglePermissionOverride(perm.key)}
                      className={`px-2.5 py-2 rounded-lg border text-left text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                        enabled
                          ? 'border-indigo-300 dark:border-indigo-500/40 bg-indigo-50/50 dark:bg-indigo-500/10 text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#090b10] text-slate-500 dark:text-neutral-400'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{perm.label}</div>
                        <div className="font-mono text-[9px] text-slate-400 dark:text-neutral-500">
                          {perm.domain} · {perm.riskLevel} risk{isCustom ? ' · custom' : ''}
                        </div>
                      </div>
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                          enabled
                            ? 'bg-indigo-600 text-white'
                            : 'border border-slate-300 dark:border-white/20'
                        }`}
                      >
                        {enabled && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
              {emailInput && (
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 dark:text-neutral-300 cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="submit"
                disabled={!canAssignRoles || saving}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{saving ? 'Applying...' : 'Save Operator Role'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Power Distribution Breakdown */}
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 flex flex-col justify-between shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200 mb-1">
              Power Distribution by Role
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-neutral-400 mb-4">
              How administrative authority is spread across your operator roster
            </p>
            <div className="space-y-3.5">
              {powerSummary.roleDistribution.map((item) => {
                const pct =
                  powerSummary.totalOperators > 0
                    ? Math.round((item.count / powerSummary.totalOperators) * 100)
                    : 0;
                return (
                  <div key={item.role} className="text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <span className={`font-medium ${ROLE_ACCENT_STYLES[item.role]}`}>
                        {item.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-neutral-300">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 dark:bg-white/[0.08] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full transition-all"
                        style={{
                          width: `${item.count > 0 ? Math.max(8, (item.count / maxRoleCount) * 100) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-500 dark:text-neutral-400 space-y-1.5">
            <div className="font-semibold text-slate-700 dark:text-neutral-200">
              Built-In Safeguards
            </div>
            <div>• Primary owner ({primaryOwnerEmail}) cannot be demoted or revoked.</div>
            <div>• Operators cannot escalate roles above their own authority rank.</div>
            <div>• Every role grant, edit, and revocation is recorded in Audit Logs.</div>
          </div>
        </div>
      </div>

      {/* Active Operators Roster */}
      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
            Active Operator Roster ({operators.length})
          </h3>
          <span className="text-[11px] font-mono text-slate-400 dark:text-neutral-500">
            Enforced server-side on every /api/admin/* mutation
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                <th className="py-2.5 px-4 font-medium">Operator</th>
                <th className="py-2.5 px-4 font-medium">Assigned Role</th>
                <th className="py-2.5 px-4 font-medium">Capabilities</th>
                <th className="py-2.5 px-4 font-medium">Assigned By</th>
                <th className="py-2.5 px-4 font-medium text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
              {operators.map((op) => {
                const roleLabel =
                  roleDefinitions.find((r) => r.id === op.role)?.label || op.role;
                const hasOverrides =
                  op.customGrants.length > 0 || op.customRevokes.length > 0;
                const isSelf = op.email === data.actorEmail;
                return (
                  <tr
                    key={op.email}
                    className="hover:bg-slate-50/90 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-mono text-[11px] font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                        {op.isPrimaryOwner && (
                          <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        )}
                        <span>{op.email}</span>
                        {isSelf && (
                          <span className="text-[10px] text-indigo-600 dark:text-indigo-400">
                            (you)
                          </span>
                        )}
                      </div>
                      {op.notes && (
                        <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                          {op.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`font-semibold ${ROLE_ACCENT_STYLES[op.role]}`}>
                        {roleLabel}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-600 dark:text-neutral-300">
                      {op.effectivePermissions.length} / {permissionCatalog.length}
                      {hasOverrides && (
                        <span className="text-amber-600 dark:text-amber-400 ml-1.5">
                          (+{op.customGrants.length}/-{op.customRevokes.length})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-neutral-400">
                      <div>{op.assignedBy}</div>
                      <div className="text-[10px] text-slate-400 dark:text-neutral-500">
                        {new Date(op.updatedAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {op.isPrimaryOwner ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 dark:text-neutral-500">
                          <Lock className="w-3 h-3" />
                          <span>Protected Owner</span>
                        </span>
                      ) : confirmRevokeEmail === op.email ? (
                        <span className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={revokingEmail === op.email}
                            onClick={() => handleRevoke(op.email)}
                            className="h-7 px-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {revokingEmail === op.email ? 'Revoking...' : 'Confirm Revoke'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeEmail(null)}
                            className="h-7 px-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-[11px] text-slate-600 dark:text-neutral-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!canAssignRoles}
                            onClick={() => handleLoadOperatorForEdit(op)}
                            className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-indigo-400 text-[11px] font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={!canAssignRoles}
                              onClick={() => setConfirmRevokeEmail(op.email)}
                              className="h-7 px-2.5 rounded-lg border border-red-200 dark:border-red-500/30 hover:bg-red-50 dark:hover:bg-red-500/10 text-[11px] font-medium text-red-600 dark:text-red-400 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Revoke</span>
                            </button>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Role x Capability Authority Matrix */}
      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08]">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
            Role Authority &amp; Capability Matrix
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
            Default server-enforced permission matrix across all 5 operator roles
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[10px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                <th className="py-2.5 px-4 font-medium">Capability</th>
                <th className="py-2.5 px-3 font-medium">Risk</th>
                {roleDefinitions.map((r) => (
                  <th key={r.id} className="py-2.5 px-3 font-medium text-center">
                    {r.label.split(' ')[0]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
              {permissionCatalog.map((perm) => (
                <tr key={perm.key} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.02]">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900 dark:text-white">{perm.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                      {perm.description}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[10px] uppercase">
                    <span
                      className={
                        perm.riskLevel === 'high'
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : perm.riskLevel === 'medium'
                          ? 'text-amber-600 dark:text-amber-400 font-medium'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      {perm.riskLevel}
                    </span>
                  </td>
                  {roleDefinitions.map((roleDef) => {
                    const granted = roleDef.defaultPermissions.includes(perm.key);
                    return (
                      <td key={roleDef.id} className="py-2.5 px-3 text-center">
                        {granted ? (
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                        ) : (
                          <Minus className="w-3.5 h-3.5 text-slate-300 dark:text-neutral-700 mx-auto" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
