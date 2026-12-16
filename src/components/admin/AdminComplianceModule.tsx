import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import type {
  AdminCompliancePayload,
  DsarRequestType,
  DsarStatus,
} from '../../types/admin';
import { adminApi } from './adminApiClient';

interface AdminComplianceModuleProps {
  elevationToken: string;
  data: AdminCompliancePayload | null;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

function downloadJsonFile(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function getDaysRemaining(dueIso: string): number {
  return Math.ceil((Date.parse(dueIso) - Date.now()) / (24 * 60 * 60 * 1000));
}

export const AdminComplianceModule: React.FC<AdminComplianceModuleProps> = ({
  elevationToken,
  data,
  loading,
  onRefresh,
  onToast,
}) => {
  // Retention policy form state
  const [auditDays, setAuditDays] = useState(365);
  const [visitorDays, setVisitorDays] = useState(14);
  const [feedbackDays, setFeedbackDays] = useState(90);
  const [trashDays, setTrashDays] = useState(30);
  const [anonymizeIps, setAnonymizeIps] = useState(true);
  const [requireReconsent, setRequireReconsent] = useState(true);
  const [dpoEmail, setDpoEmail] = useState('');
  const [legalEntity, setLegalEntity] = useState('JottingLabs');
  const [savingPolicy, setSavingPolicy] = useState(false);

  // DSAR creation form
  const [dsarEmail, setDsarEmail] = useState('');
  const [dsarType, setDsarType] = useState<DsarRequestType>('access_export');
  const [dsarJurisdiction, setDsarJurisdiction] = useState<
    'GDPR' | 'CCPA/CPRA' | 'DPDP India' | 'General'
  >('GDPR');
  const [dsarNotes, setDsarNotes] = useState('');
  const [creatingDsar, setCreatingDsar] = useState(false);

  const [bumpingDocId, setBumpingDocId] = useState<string | null>(null);
  const [exportingDossier, setExportingDossier] = useState(false);
  const [exportingDsarId, setExportingDsarId] = useState<string | null>(null);
  const [updatingDsarId, setUpdatingDsarId] = useState<string | null>(null);

  useEffect(() => {
    if (!data?.retentionPolicy) return;
    const p = data.retentionPolicy;
    setAuditDays(p.auditLogRetentionDays);
    setVisitorDays(p.visitorTelemetryRetentionDays);
    setFeedbackDays(p.feedbackScreenshotRetentionDays);
    setTrashDays(p.trashedDocumentRetentionDays);
    setAnonymizeIps(p.anonymizeVisitorIps);
    setRequireReconsent(p.requireReconsentOnPolicyBump);
    setDpoEmail(p.dpoContactEmail);
    setLegalEntity(p.legalEntityName);
  }, [data?.retentionPolicy]);

  const handleSaveRetention = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await adminApi.updateRetentionPolicy(elevationToken, {
        auditLogRetentionDays: auditDays,
        visitorTelemetryRetentionDays: visitorDays,
        feedbackScreenshotRetentionDays: feedbackDays,
        trashedDocumentRetentionDays: trashDays,
        anonymizeVisitorIps: anonymizeIps,
        requireReconsentOnPolicyBump: requireReconsent,
        dpoContactEmail: dpoEmail.trim(),
        legalEntityName: legalEntity.trim(),
      });
      onToast('Saved data retention and privacy minimization policy.', 'success');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to save retention policy.', 'error');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCreateDsar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dsarEmail.trim().includes('@')) {
      onToast('Enter a valid subject email address.', 'error');
      return;
    }
    setCreatingDsar(true);
    try {
      await adminApi.createDsarRequest(elevationToken, {
        subjectEmail: dsarEmail.trim(),
        requestType: dsarType,
        jurisdiction: dsarJurisdiction,
        notes: dsarNotes.trim(),
      });
      onToast(`Logged ${dsarJurisdiction} DSAR ticket for ${dsarEmail.trim()}.`, 'success');
      setDsarEmail('');
      setDsarNotes('');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to log DSAR request.', 'error');
    } finally {
      setCreatingDsar(false);
    }
  };

  const handleUpdateDsarStatus = async (id: string, status: DsarStatus) => {
    setUpdatingDsarId(id);
    try {
      await adminApi.updateDsarRequest(elevationToken, id, { status });
      onToast(`Updated DSAR ticket to ${status.replace('_', ' ')}.`, 'success');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to update DSAR ticket.', 'error');
    } finally {
      setUpdatingDsarId(null);
    }
  };

  const handleExportDsarBundle = async (id: string, subjectEmail: string) => {
    setExportingDsarId(id);
    try {
      const bundle = await adminApi.exportDsarData(elevationToken, id);
      const safeName = subjectEmail.replace(/[^a-z0-9._-]/gi, '_');
      downloadJsonFile(`jottinglabs-dsar-${safeName}-${id}.json`, bundle);
      onToast(`Exported portable data package for ${subjectEmail}.`, 'success');
    } catch (err: any) {
      onToast(err?.message || 'Failed to export DSAR data package.', 'error');
    } finally {
      setExportingDsarId(null);
    }
  };

  const handleBumpDocVersion = async (docId: string, title: string) => {
    setBumpingDocId(docId);
    try {
      const res = await adminApi.bumpLegalDocVersion(elevationToken, docId, {});
      onToast(`Published ${title} v${res.document.version}.`, 'success');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to publish legal document revision.', 'error');
    } finally {
      setBumpingDocId(null);
    }
  };

  const handleExportDossier = async () => {
    setExportingDossier(true);
    try {
      const dossier = await adminApi.getComplianceDossier(elevationToken);
      const dateStamp = new Date().toISOString().slice(0, 10);
      downloadJsonFile(`jottinglabs-compliance-dossier-${dateStamp}.json`, dossier);
      onToast('Exported full Legal & Governance Compliance Dossier.', 'success');
    } catch (err: any) {
      onToast(err?.message || 'Failed to export compliance dossier.', 'error');
    } finally {
      setExportingDossier(false);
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
        Compliance protocol telemetry not loaded yet. Click Refresh to query controls.
      </div>
    );
  }

  const {
    controls,
    controlsSummary,
    dsarRequests,
    dsarSummary,
    legalDocuments,
    consentLogs,
    consentSourceMode,
    retentionPolicy,
    canManageCompliance,
  } = data;

  return (
    <div className="space-y-6">
      {/* Header Action Bar */}
      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div>
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Legal &amp; Data-Protection Compliance Center
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
            Active protocols: {retentionPolicy.activeFrameworks.join(' · ')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!canManageCompliance && (
            <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400 inline-flex items-center gap-1 mr-1">
              <Lock className="w-3 h-3" />
              <span>View-only</span>
            </span>
          )}
          <button
            type="button"
            disabled={exportingDossier}
            onClick={handleExportDossier}
            className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingDossier ? 'Generating...' : 'Export Compliance Dossier (JSON)'}</span>
          </button>
        </div>
      </div>

      {/* Compliance KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1.5">
            <span className="font-medium">Verified Legal Controls</span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {controlsSummary.passed}/{controlsSummary.total}
          </div>
          <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-1">
            {controlsSummary.warn === 0
              ? 'All baseline safeguards active'
              : `${controlsSummary.warn} item(s) need attention`}
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1.5">
            <span className="font-medium">Open DSAR Tickets</span>
            <Clock className="w-3.5 h-3.5 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {dsarSummary.pending + dsarSummary.inReview}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-neutral-400 mt-1">
            {dsarSummary.overdue > 0 ? (
              <span className="text-red-600 dark:text-red-400 font-semibold">
                {dsarSummary.overdue} overdue (30d SLA)
              </span>
            ) : (
              <span>{dsarSummary.fulfilled} fulfilled · 0 overdue</span>
            )}
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1.5">
            <span className="font-medium">IP Telemetry Privacy</span>
            <Lock className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div
            className={`text-2xl font-bold font-mono ${
              retentionPolicy.anonymizeVisitorIps
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {retentionPolicy.anonymizeVisitorIps ? 'MASKED' : 'RAW IP'}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 mt-1">
            GDPR Art. 5(1)(c) minimization
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1.5">
            <span className="font-medium">Published Agreements</span>
            <FileCheck2 className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {legalDocuments.length}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 mt-1">
            {consentLogs.length} consent log(s) ({consentSourceMode === 'supabase_live' ? 'live DB' : 'local'})
          </div>
        </div>
      </div>

      {/* Automated Protocol Checklist + Retention Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              Live Regulatory Protocol Verification
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
              Automated runtime checks mapped to GDPR, CCPA/CPRA, DPDP India, and SOC 2 controls
            </p>
          </div>
          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
            {controls.map((ctrl) => (
              <div key={ctrl.id} className="px-4 py-3 flex items-start gap-3 text-xs">
                {ctrl.status === 'pass' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {ctrl.title}
                    </span>
                    <span className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400">
                      {ctrl.framework} · {ctrl.articleRef}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                    {ctrl.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Retention & Privacy Policy Controls */}
        <form
          onSubmit={handleSaveRetention}
          className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 flex flex-col justify-between shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none"
        >
          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                Data Retention &amp; Minimization Policy
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                Server-enforced retention windows, IP anonymization, and designated DPO contact
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-300 mb-1">
                  Audit Log Retention (days)
                </label>
                <input
                  type="number"
                  min={30}
                  max={2555}
                  disabled={!canManageCompliance || savingPolicy}
                  value={auditDays}
                  onChange={(e) => setAuditDays(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-300 mb-1">
                  Visitor IP Telemetry TTL (days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  disabled={!canManageCompliance || savingPolicy}
                  value={visitorDays}
                  onChange={(e) => setVisitorDays(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-300 mb-1">
                  Bug Screenshots Retention (days)
                </label>
                <input
                  type="number"
                  min={7}
                  max={730}
                  disabled={!canManageCompliance || savingPolicy}
                  value={feedbackDays}
                  onChange={(e) => setFeedbackDays(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-300 mb-1">
                  Soft-Deleted Docs Purge (days)
                </label>
                <input
                  type="number"
                  min={7}
                  max={365}
                  disabled={!canManageCompliance || savingPolicy}
                  value={trashDays}
                  onChange={(e) => setTrashDays(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-300 mb-1">
                  DPO / Grievance Officer Email
                </label>
                <input
                  type="email"
                  required
                  disabled={!canManageCompliance || savingPolicy}
                  value={dpoEmail}
                  onChange={(e) => setDpoEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-300 mb-1">
                  Data Controller / Entity Name
                </label>
                <input
                  type="text"
                  required
                  disabled={!canManageCompliance || savingPolicy}
                  value={legalEntity}
                  onChange={(e) => setLegalEntity(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canManageCompliance || savingPolicy}
                  checked={anonymizeIps}
                  onChange={(e) => setAnonymizeIps(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  <strong className="text-slate-900 dark:text-white">
                    Anonymize Visitor &amp; Audit IP Addresses
                  </strong>
                  <span className="block text-[11px] text-slate-500 dark:text-neutral-400">
                    Masks IPv4 final octet (/24) and truncates IPv6 (/48) to satisfy GDPR Art. 5(1)(c).
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canManageCompliance || savingPolicy}
                  checked={requireReconsent}
                  onChange={(e) => setRequireReconsent(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  <strong className="text-slate-900 dark:text-white">
                    Require Re-Consent on Mandatory Policy Revisions
                  </strong>
                  <span className="block text-[11px] text-slate-500 dark:text-neutral-400">
                    Flags users for refreshed legal acknowledgment whenever Privacy Policy or Terms bump version.
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="mt-5 pt-3.5 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono text-slate-400 dark:text-neutral-500">
              Last saved by {retentionPolicy.updatedBy}
            </span>
            <button
              type="submit"
              disabled={!canManageCompliance || savingPolicy}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {savingPolicy ? 'Saving...' : 'Save Retention Policy'}
            </button>
          </div>
        </form>
      </div>

      {/* DSAR Processing Queue */}
      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              Data Subject Access &amp; Erasure Queue (DSAR · 30-Day Statutory SLA)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
              Log, track, export portable JSON bundles (GDPR Art. 15/20), and fulfill erasure tickets (Art. 17)
            </p>
          </div>
        </div>

        {/* Log New DSAR Ticket Bar */}
        {canManageCompliance && (
          <form
            onSubmit={handleCreateDsar}
            className="px-4 py-3 bg-slate-50/80 dark:bg-[#090b10] border-b border-slate-200 dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5"
          >
            <input
              type="email"
              required
              value={dsarEmail}
              onChange={(e) => setDsarEmail(e.target.value)}
              placeholder="subject@email.com"
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018] text-xs font-mono text-slate-900 dark:text-white"
            />
            <select
              value={dsarType}
              onChange={(e) => setDsarType(e.target.value as DsarRequestType)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018] text-xs text-slate-800 dark:text-neutral-200"
            >
              <option value="access_export">Access / Portability (Art. 15/20)</option>
              <option value="erasure">Right to Erasure (Art. 17)</option>
              <option value="rectification">Rectification (Art. 16)</option>
              <option value="restriction">Processing Restriction (Art. 18)</option>
            </select>
            <select
              value={dsarJurisdiction}
              onChange={(e) => setDsarJurisdiction(e.target.value as any)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018] text-xs text-slate-800 dark:text-neutral-200"
            >
              <option value="GDPR">GDPR (EU/UK)</option>
              <option value="CCPA/CPRA">CCPA / CPRA (US)</option>
              <option value="DPDP India">DPDP Act (India)</option>
              <option value="General">General Privacy</option>
            </select>
            <input
              type="text"
              value={dsarNotes}
              onChange={(e) => setDsarNotes(e.target.value)}
              placeholder="Ticket reference or verification note"
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018] text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={creatingDsar}
              className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{creatingDsar ? 'Logging...' : 'Log DSAR Ticket'}</span>
            </button>
          </form>
        )}

        {dsarRequests.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
            No Data Subject Access or Erasure requests logged yet. Use the bar above when a user
            emails your DPO requesting data export or account deletion.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                  <th className="py-2.5 px-4 font-medium">Subject</th>
                  <th className="py-2.5 px-4 font-medium">Type &amp; Framework</th>
                  <th className="py-2.5 px-4 font-medium">SLA Window</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
                {dsarRequests.map((req) => {
                  const daysLeft = getDaysRemaining(req.dueAt);
                  const isClosed = req.status === 'fulfilled' || req.status === 'rejected';
                  return (
                    <tr
                      key={req.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02]"
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-mono text-[11px] font-medium text-slate-900 dark:text-white">
                          {req.subjectEmail}
                        </div>
                        {req.notes && (
                          <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                            {req.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px]">
                        <div className="text-slate-800 dark:text-neutral-200">
                          {req.requestType.replace('_', ' ')}
                        </div>
                        <div className="text-[10px] text-indigo-600 dark:text-indigo-400">
                          {req.jurisdiction}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[11px]">
                        {isClosed ? (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Closed {req.fulfilledAt ? new Date(req.fulfilledAt).toLocaleDateString() : ''}
                          </span>
                        ) : daysLeft < 0 ? (
                          <span className="text-red-600 dark:text-red-400 font-semibold">
                            Overdue by {Math.abs(daysLeft)}d
                          </span>
                        ) : (
                          <span
                            className={
                              daysLeft <= 5
                                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                : 'text-slate-600 dark:text-neutral-300'
                            }
                          >
                            {daysLeft}d remaining
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <select
                          disabled={!canManageCompliance || updatingDsarId === req.id}
                          value={req.status}
                          onChange={(e) =>
                            handleUpdateDsarStatus(req.id, e.target.value as DsarStatus)
                          }
                          className="h-7 px-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#090b10] text-[11px] font-mono text-slate-800 dark:text-neutral-200 disabled:opacity-50"
                        >
                          <option value="pending">pending</option>
                          <option value="in_review">in_review</option>
                          <option value="fulfilled">fulfilled</option>
                          <option value="rejected">rejected</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={exportingDsarId === req.id}
                          onClick={() => handleExportDsarBundle(req.id, req.subjectEmail)}
                          className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-indigo-400 text-[11px] font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-3 h-3" />
                          <span>
                            {exportingDsarId === req.id ? 'Exporting...' : 'Export JSON'}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Legal Protocol Documents & Consent Logs */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                Legal Protocol &amp; Subprocessor Registry
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400 dark:text-neutral-500">
              Versioned &amp; audit-logged
            </span>
          </div>

          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
            {legalDocuments.map((doc) => (
              <div
                key={doc.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {doc.title}
                    </span>
                    <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
                      v{doc.version}
                    </span>
                    {doc.mandatoryConsent && (
                      <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 uppercase">
                        · Mandatory
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                    {doc.summary}
                  </p>
                  <div className="text-[10px] font-mono text-slate-400 dark:text-neutral-500 mt-1">
                    {doc.frameworks.join(' · ')} — Effective{' '}
                    {new Date(doc.effectiveAt).toLocaleDateString()}
                  </div>
                </div>

                {canManageCompliance && (
                  <button
                    type="button"
                    disabled={bumpingDocId === doc.id}
                    onClick={() => handleBumpDocVersion(doc.id, doc.title)}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-indigo-400 text-[11px] font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${bumpingDocId === doc.id ? 'animate-spin' : ''}`}
                    />
                    <span>Publish Revision</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Consent Ledger */}
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              Recorded User Consents
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
              Source: {consentSourceMode === 'supabase_live' ? 'Supabase legal_consent_logs' : 'Local Registry'}
            </p>
          </div>
          {consentLogs.length === 0 ? (
            <div className="p-5 text-xs text-slate-500 dark:text-neutral-400 leading-relaxed">
              No consent rows recorded in <code className="font-mono">legal_consent_logs</code> yet.
              When users sign up and accept your Terms &amp; Privacy Policy, timestamped consent
              records appear here with masked IP telemetry.
            </div>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] max-h-96 overflow-y-auto text-xs">
              {consentLogs.map((log) => (
                <div key={log.id} className="px-4 py-2.5">
                  <div className="font-mono text-[11px] font-medium text-slate-900 dark:text-white truncate">
                    {log.email}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-neutral-400 mt-0.5">
                    <span>
                      {log.documentSlug} v{log.documentVersion}
                    </span>
                    <span>{new Date(log.acceptedAt).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
