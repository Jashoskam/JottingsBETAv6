import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  Copy,
  Check,
  ChevronDown,
  Download,
  Printer,
  Sun,
  Moon,
  X,
  ArrowLeft,
  ArrowRight,
  Cookie,
  ShieldCheck,
  Trash2,
  FileText,
  AlertCircle,
  CheckCircle2,
  AlignLeft,
} from 'lucide-react';
import {
  UNISON_LEGAL_DOCUMENTS,
  LegalDocumentId,
  LegalGroupKey,
  renderLegalDocAsMarkdown,
  renderDpaCertificateMarkdown,
} from '../data/unisonLegalDocs';
import {
  LegalVerificationStatus,
  CookieConsentPreferences,
  getLocalCookieConsent,
  saveLocalCookieConsent,
  savePendingLegalConsent,
  fetchLegalStatus,
  recordLegalConsent,
  exportPersonalDataBundle,
  deleteAccountAndData,
} from '../lib/supabase';
import { UnisonUser } from '../types';
import { AppLogo } from './AppLogo';

interface LegalDocumentationPortalProps {
  initialDocId?: LegalDocumentId;
  user?: UnisonUser | null;
  onClose: () => void;
  onCookiePrefsChanged?: (prefs: CookieConsentPreferences) => void;
  onLegalStatusUpdated?: (status: LegalVerificationStatus | null) => void;
  onAccountDeleted?: () => void;
}

const GROUPS: LegalGroupKey[] = ['Core Policies', 'Rights & Governance', 'Security, IP & Billing'];

export const LegalDocumentationPortal: React.FC<LegalDocumentationPortalProps> = ({
  initialDocId = 'privacy-policy',
  user = null,
  onClose,
  onCookiePrefsChanged,
  onLegalStatusUpdated,
  onAccountDeleted,
}) => {
  const [selectedDocId, setSelectedDocId] = useState<LegalDocumentId>(initialDocId);
  const [portalTheme, setPortalTheme] = useState<'light' | 'dark'>('light');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [copiedDoc, setCopiedDoc] = useState(false);
  const [openMenuOpen, setOpenMenuOpen] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>('');

  // Live Legal Verification & GDPR State
  const [legalStatus, setLegalStatus] = useState<LegalVerificationStatus | null>(null);
  const [cookiePrefs, setCookiePrefs] = useState<CookieConsentPreferences>(() =>
    getLocalCookieConsent()
  );
  const [savingConsent, setSavingConsent] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Erasure Form State
  const [erasureEmail, setErasureEmail] = useState('');
  const [erasurePhrase, setErasurePhrase] = useState('');
  const [erasingAccount, setErasingAccount] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  const activeDocIndex = UNISON_LEGAL_DOCUMENTS.findIndex((d) => d.id === selectedDocId);
  const activeDoc =
    UNISON_LEGAL_DOCUMENTS[activeDocIndex >= 0 ? activeDocIndex : 0];
  const prevDoc = activeDocIndex > 0 ? UNISON_LEGAL_DOCUMENTS[activeDocIndex - 1] : null;
  const nextDoc =
    activeDocIndex >= 0 && activeDocIndex < UNISON_LEGAL_DOCUMENTS.length - 1
      ? UNISON_LEGAL_DOCUMENTS[activeDocIndex + 1]
      : null;

  const isDark = portalTheme === 'dark';

  useEffect(() => {
    setSelectedDocId(initialDocId);
  }, [initialDocId]);

  useEffect(() => {
    if (activeDoc.sections[0]) {
      setActiveSectionId(activeDoc.sections[0].id);
    }
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeDoc.id]);

  // Hydrate live legal status when authenticated
  useEffect(() => {
    let active = true;
    if (!user?.id) {
      setLegalStatus(null);
      return;
    }
    fetchLegalStatus().then((status) => {
      if (!active || !status) return;
      setLegalStatus(status);
      if (status.cookieConsent) {
        setCookiePrefs(status.cookieConsent);
      }
      onLegalStatusUpdated?.(status);
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Keyboard shortcut Cmd+K / Ctrl+K for legal search & Esc to close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.key === 'Escape') {
        if (searchOpen) {
          setSearchOpen(false);
        } else if (openMenuOpen) {
          setOpenMenuOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, openMenuOpen, onClose]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return UNISON_LEGAL_DOCUMENTS.map((doc) => ({
        doc,
        matchedSectionId: doc.sections[0]?.id || '',
        matchedSnippet: doc.summary,
      }));
    }
    const matches: Array<{
      doc: (typeof UNISON_LEGAL_DOCUMENTS)[number];
      matchedSectionId: string;
      matchedSnippet: string;
    }> = [];

    for (const doc of UNISON_LEGAL_DOCUMENTS) {
      if (
        doc.title.toLowerCase().includes(q) ||
        doc.code.includes(q) ||
        doc.summary.toLowerCase().includes(q)
      ) {
        matches.push({
          doc,
          matchedSectionId: doc.sections[0]?.id || '',
          matchedSnippet: doc.summary,
        });
        continue;
      }
      for (const sec of doc.sections) {
        const textBlob = [
          sec.heading,
          ...sec.paragraphs,
          ...(sec.bullets || []),
          ...(sec.table ? sec.table.rows.flat() : []),
        ]
          .join(' ')
          .toLowerCase();
        if (textBlob.includes(q)) {
          matches.push({
            doc,
            matchedSectionId: sec.id,
            matchedSnippet: `${sec.heading}: ${sec.paragraphs[0] || ''}`,
          });
          break;
        }
      }
    }
    return matches;
  }, [searchQuery]);

  const jumpToClause = (docId: LegalDocumentId, sectionId?: string) => {
    setSelectedDocId(docId);
    setSearchOpen(false);
    setSearchQuery('');
    if (sectionId) {
      window.setTimeout(() => {
        const el = document.getElementById(`legal-sec-${sectionId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          setActiveSectionId(sectionId);
        }
      }, 80);
    }
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(renderLegalDocAsMarkdown(activeDoc));
      setCopiedDoc(true);
      window.setTimeout(() => setCopiedDoc(false), 1800);
    } catch {}
  };

  const handleDownloadMarkdown = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const refreshStatus = async () => {
    if (!user?.id) return;
    const latest = await fetchLegalStatus();
    if (latest) {
      setLegalStatus(latest);
      onLegalStatusUpdated?.(latest);
    }
  };

  const handleVerifyCoreLegal = async () => {
    setSavingConsent(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      if (user?.id) {
        const res = await recordLegalConsent({
          termsAccepted: true,
          privacyAccepted: true,
          documentCode: activeDoc.code,
          action: 'PORTAL_TERMS_AND_PRIVACY_VERIFIED',
        });
        if (res?.verified) {
          await refreshStatus();
          setStatusNotice('UNISON Terms & Conditions and Privacy Policy verified and logged to your account.');
        } else {
          setStatusError('Unable to record consent in Supabase. Please check your connection.');
        }
      } else {
        savePendingLegalConsent({ termsAccepted: true, privacyAccepted: true });
        setStatusNotice('Legal acknowledgment recorded locally and will synchronize upon authentication.');
      }
    } finally {
      setSavingConsent(false);
    }
  };

  const handleSaveCookies = async (prefs: CookieConsentPreferences) => {
    setSavingConsent(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      const saved = saveLocalCookieConsent(prefs);
      setCookiePrefs(saved);
      onCookiePrefsChanged?.(saved);
      if (user?.id) {
        await recordLegalConsent({
          cookieConsent: saved,
          documentCode: '04',
          action: 'COOKIE_CONSENT_UPDATED',
        });
        await refreshStatus();
      }
      setStatusNotice('Cookie consent preferences updated under UNISON Section 04.');
    } finally {
      setSavingConsent(false);
    }
  };

  const handleToggleMarketing = async (nextOptIn: boolean) => {
    setSavingConsent(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      if (user?.id) {
        const res = await recordLegalConsent({
          marketingConsent: nextOptIn,
          documentCode: '06',
          action: nextOptIn ? 'MARKETING_OPT_IN' : 'MARKETING_OPT_OUT',
        });
        if (res?.verified) {
          await refreshStatus();
          setStatusNotice(
            nextOptIn
              ? 'Marketing consent enabled and recorded with UTC timestamp.'
              : 'Marketing consent withdrawn immediately and logged.'
          );
        }
      } else {
        savePendingLegalConsent({ marketingConsent: nextOptIn });
        setStatusNotice(
          nextOptIn
            ? 'Marketing opt-in saved locally for application upon sign-in.'
            : 'Marketing communications remain disabled.'
        );
      }
    } finally {
      setSavingConsent(false);
    }
  };

  const handleExecuteDpa = async () => {
    setSavingConsent(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      if (user?.id) {
        await recordLegalConsent({
          dpaAccepted: true,
          documentCode: '09',
          action: 'DPA_EXECUTED',
        });
        await refreshStatus();
      }
      handleDownloadMarkdown(
        renderDpaCertificateMarkdown(user?.email, legalStatus?.dpaAcceptedAt),
        `unison-dpa-2026-1.md`
      );
      setStatusNotice('UNISON Data Processing Addendum executed and certificate downloaded.');
    } finally {
      setSavingConsent(false);
    }
  };

  const handleExportPersonalData = async () => {
    if (!user?.id) {
      setStatusError('Sign in to your UNISON account to export authenticated personal workspace records.');
      return;
    }
    setExportingData(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      const ok = await exportPersonalDataBundle();
      if (ok) {
        setStatusNotice('GDPR Article 15/20 Subject Access Request JSON archive downloaded.');
      } else {
        setStatusError('Could not generate data export. Please verify your session.');
      }
    } finally {
      setExportingData(false);
    }
  };

  const handlePermanentDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) {
      setStatusError('Authenticate with your UNISON account before requesting permanent erasure.');
      return;
    }
    setErasingAccount(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      const res = await deleteAccountAndData(erasureEmail, erasurePhrase);
      if (res.deleted) {
        onAccountDeleted?.();
      } else {
        setStatusError(res.error || 'Account erasure verification failed.');
      }
    } finally {
      setErasingAccount(false);
    }
  };

  // Surface tokens aligned with clean reference light mode or toggleable dark mode
  const shellBg = isDark ? 'bg-[#090a0f] text-slate-100' : 'bg-white text-slate-900';
  const borderCol = isDark ? 'border-white/10' : 'border-slate-200';
  const mutedCol = isDark ? 'text-slate-400' : 'text-slate-500';
  const sidebarActive = isDark
    ? 'bg-white/10 text-white font-semibold'
    : 'bg-slate-100 text-slate-950 font-semibold';
  const sidebarIdle = isDark
    ? 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-50';

  return (
    <div
      className={`fixed inset-0 z-[70] flex flex-col font-sans ${shellBg}`}
      role="dialog"
      aria-modal="true"
      aria-label="UNISON Legal and Compliance Documentation"
    >
      {/* TOP NAVIGATION BAR (Matching Reference Portal Architecture) */}
      <header className={`border-b ${borderCol} shrink-0`}>
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Left: UNISON Logo & Legal Docs Title */}
          <div className="flex items-center gap-3 shrink-0">
            <AppLogo variant="wordmark" size="sm" theme={portalTheme} />
            <span className={`text-xs font-semibold tracking-wider uppercase ${mutedCol}`}>
              UNISON Legal
            </span>
          </div>

          {/* Center: Search Trigger Input */}
          <button
            type="button"
            onClick={() => {
              setSearchOpen(true);
              window.setTimeout(() => searchInputRef.current?.focus(), 40);
            }}
            className={`hidden sm:flex items-center justify-between w-full max-w-sm px-3.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
              isDark
                ? 'bg-white/[0.04] border-white/12 text-slate-400 hover:border-white/25'
                : 'bg-slate-50 border-slate-200 text-slate-500 hover:border-slate-300'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              <span>Search legal clauses &amp; policies...</span>
            </span>
            <kbd
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                isDark ? 'border-white/15 text-slate-400' : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              ⌘K
            </kbd>
          </button>

          {/* Right: Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPortalTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label="Toggle legal reader contrast"
              className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                isDark
                  ? 'border-white/10 hover:bg-white/10 text-slate-300'
                  : 'border-slate-200 hover:bg-slate-100 text-slate-700'
              }`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isDark
                  ? 'border-white/10 hover:bg-white/10 text-slate-200'
                  : 'border-slate-200 hover:bg-slate-100 text-slate-700'
              }`}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                isDark
                  ? 'bg-white text-slate-950 hover:bg-slate-200'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <X className="w-3.5 h-3.5" />
              <span>Return to App</span>
            </button>
          </div>
        </div>

        {/* Sub-Nav Bar matching Reference Tabs (Docs | Consent | Data Rights | Security) */}
        <div className={`max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center gap-6 text-xs sm:text-sm overflow-x-auto`}>
          {[
            { label: 'Legal Docs', docId: 'privacy-policy' as LegalDocumentId, groupMatch: activeDoc.group === 'Core Policies' },
            { label: 'Consent & Cookies', docId: 'cookie-consent' as LegalDocumentId, groupMatch: selectedDocId === 'cookie-consent' || selectedDocId === 'marketing-consent' },
            { label: 'GDPR Data Rights', docId: 'gdpr-compliance' as LegalDocumentId, groupMatch: selectedDocId === 'gdpr-compliance' || selectedDocId === 'data-deletion' || selectedDocId === 'data-processing-agreements' },
            { label: 'Security & Billing', docId: 'data-security' as LegalDocumentId, groupMatch: activeDoc.group === 'Security, IP & Billing' },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => jumpToClause(item.docId)}
              className={`py-2.5 border-b-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                item.groupMatch
                  ? isDark
                    ? 'border-white text-white'
                    : 'border-slate-950 text-slate-950'
                  : `border-transparent ${mutedCol} hover:text-current`
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* 3-COLUMN DOCUMENTATION BODY */}
      <div className="flex-1 min-h-0 max-w-[1440px] w-full mx-auto flex overflow-hidden">
        {/* LEFT SIDEBAR: Grouped 01-15 Index + Bottom Utility Strip */}
        <aside
          className={`hidden md:flex flex-col w-64 lg:w-72 border-r ${borderCol} shrink-0 justify-between overflow-hidden`}
        >
          <nav className="flex-1 overflow-y-auto p-4 space-y-6 custom-scrollbar" aria-label="UNISON Legal Index">
            {GROUPS.map((groupName) => (
              <div key={groupName} className="space-y-1">
                <div className={`px-3 pb-1 text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                  {groupName}
                </div>
                {UNISON_LEGAL_DOCUMENTS.filter((d) => d.group === groupName).map((doc) => {
                  const isActive = doc.id === activeDoc.id;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => jumpToClause(doc.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-[13px] transition-colors cursor-pointer ${
                        isActive ? sidebarActive : sidebarIdle
                      }`}
                    >
                      <span className="truncate">
                        <span className="font-mono text-[11px] opacity-65 mr-2">{doc.code}</span>
                        {doc.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Bottom-Left 3 Utility Action Tiles (Matching Reference Bottom-Left Bar) */}
          <div className={`p-3 border-t ${borderCol} grid grid-cols-3 gap-2`}>
            <button
              type="button"
              onClick={() => jumpToClause('cookie-consent')}
              className={`p-2 rounded-lg border text-[11px] font-medium flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                isDark ? 'border-white/10 hover:bg-white/[0.06]' : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Cookie className="w-3.5 h-3.5" />
              <span className="truncate w-full text-center">Cookies</span>
            </button>
            <button
              type="button"
              onClick={handleExportPersonalData}
              className={`p-2 rounded-lg border text-[11px] font-medium flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                isDark ? 'border-white/10 hover:bg-white/[0.06]' : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span className="truncate w-full text-center">Export</span>
            </button>
            <button
              type="button"
              onClick={() => jumpToClause('data-deletion')}
              className={`p-2 rounded-lg border text-[11px] font-medium flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                isDark ? 'border-white/10 hover:bg-white/[0.06]' : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="truncate w-full text-center">Erasure</span>
            </button>
          </div>
        </aside>

        {/* CENTER COLUMN: Formal Legal Document Content + Interactive Verification Console */}
        <main
          ref={contentScrollRef}
          className="flex-1 overflow-y-auto px-5 sm:px-10 lg:px-14 py-8 sm:py-10 custom-scrollbar"
        >
          <div className="max-w-3xl mx-auto space-y-8">
            {/* Mobile Section Selector */}
            <div className="md:hidden">
              <label htmlFor="mobile-legal-select" className={`block text-xs font-medium mb-1.5 ${mutedCol}`}>
                Select Legal Instrument
              </label>
              <select
                id="mobile-legal-select"
                value={activeDoc.id}
                onChange={(e) => jumpToClause(e.target.value as LegalDocumentId)}
                className={`w-full px-3 py-2 rounded-lg border text-sm ${
                  isDark ? 'bg-slate-900 border-white/15 text-white' : 'bg-white border-slate-300 text-slate-900'
                }`}
              >
                {UNISON_LEGAL_DOCUMENTS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} - {d.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Document Header (Title, Lead Summary, Copy Markdown + Open Actions) */}
            <div className={`space-y-4 pb-6 border-b ${borderCol}`}>
              <div className={`flex flex-wrap items-center gap-2 text-xs font-mono ${mutedCol}`}>
                <span>UNISON DOCUMENT {activeDoc.code}</span>
                <span aria-hidden="true">/</span>
                <span>VERSION {activeDoc.version}</span>
                <span aria-hidden="true">/</span>
                <span>EFFECTIVE {activeDoc.effectiveDate.toUpperCase()}</span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
                {activeDoc.code}. {activeDoc.title}
              </h1>

              <p className={`text-base sm:text-lg leading-relaxed ${mutedCol}`}>
                {activeDoc.summary}
              </p>

              {/* Action Row matching Reference "Copy Markdown | Open v" */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1 relative">
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    isDark
                      ? 'border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-slate-200'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  {copiedDoc ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedDoc ? 'Copied Markdown' : 'Copy Markdown'}</span>
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenuOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      isDark
                        ? 'border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-slate-200'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <span>Open</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>

                  {openMenuOpen && (
                    <div
                      className={`absolute left-0 mt-1.5 w-56 rounded-xl border shadow-xl py-1.5 z-30 text-xs ${
                        isDark ? 'bg-[#12141c] border-white/15 text-slate-200' : 'bg-white border-slate-200 text-slate-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          handleDownloadMarkdown(
                            renderLegalDocAsMarkdown(activeDoc),
                            `unison-${activeDoc.code}-${activeDoc.id}.md`
                          );
                          setOpenMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-indigo-500/10 flex items-center gap-2 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Markdown (.md)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleDownloadMarkdown(
                            renderDpaCertificateMarkdown(user?.email, legalStatus?.dpaAcceptedAt),
                            'unison-dpa-certificate.md'
                          );
                          setOpenMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-indigo-500/10 flex items-center gap-2 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Download DPA Certificate (.md)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuOpen(false);
                          window.print();
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-indigo-500/10 flex items-center gap-2 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print Official Copy</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Formal Legal Sections */}
            <div className="space-y-9">
              {activeDoc.sections.map((section) => (
                <section
                  key={section.id}
                  id={`legal-sec-${section.id}`}
                  className="space-y-3.5 scroll-mt-6"
                >
                  <h2 className="text-xl font-semibold tracking-tight">{section.heading}</h2>

                  {section.paragraphs.map((p, idx) => (
                    <p
                      key={idx}
                      className={`text-[15px] leading-relaxed ${
                        isDark ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      {p}
                    </p>
                  ))}

                  {section.bullets && (
                    <ul
                      className={`list-disc pl-5 space-y-2 text-[14.5px] leading-relaxed ${
                        isDark ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      {section.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}

                  {section.table && (
                    <div className={`overflow-x-auto rounded-xl border ${borderCol} mt-3`}>
                      <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                        <thead>
                          <tr className={isDark ? 'bg-white/[0.04]' : 'bg-slate-50'}>
                            {section.table.headers.map((h) => (
                              <th
                                key={h}
                                className={`px-4 py-3 font-semibold border-b ${borderCol}`}
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                          {section.table.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className={`px-4 py-3 align-top ${
                                    cIdx === 0 ? 'font-medium' : mutedCol
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              ))}
            </div>

            {/* EMBEDDED LIVE COMPLIANCE & VERIFICATION CONSOLE (Styled after reference bottom dark card) */}
            <div className="rounded-2xl bg-[#0e1015] text-slate-100 border border-white/12 p-6 sm:p-7 shadow-xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
                    <ShieldCheck className="w-4 h-4" />
                    <span>UNISON COMPLIANCE VERIFICATION LEDGER</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-semibold text-white">
                    Live Verification &amp; Data Subject Controls — Document {activeDoc.code}
                  </h3>
                </div>
                <div className="text-xs font-mono text-slate-400">
                  {user?.email ? `Authenticated: ${user.email}` : 'Pre-Authentication Mode'}
                </div>
              </div>

              {/* Status Feedback */}
              {statusNotice && (
                <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{statusNotice}</span>
                </div>
              )}
              {statusError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{statusError}</span>
                </div>
              )}

              {/* Live Metrics / Status Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
                  <div className="text-slate-400">Terms v{legalStatus?.termsVersion || '2026.1'}</div>
                  <div className="font-semibold text-white">
                    {legalStatus?.termsAcceptedAt
                      ? `Verified ${new Date(legalStatus.termsAcceptedAt).toLocaleDateString()}`
                      : 'Pending Auth Sync'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
                  <div className="text-slate-400">Privacy Policy</div>
                  <div className="font-semibold text-white">
                    {legalStatus?.privacyAcceptedAt
                      ? `Verified ${new Date(legalStatus.privacyAcceptedAt).toLocaleDateString()}`
                      : 'Pending Auth Sync'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
                  <div className="text-slate-400">Cookie Prefs</div>
                  <div className="font-semibold text-white">
                    {cookiePrefs.diagnostics ? 'All Accepted' : cookiePrefs.preferences ? 'Essential + Prefs' : 'Essential Only'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
                  <div className="text-slate-400">Marketing Opt-In</div>
                  <div className="font-semibold text-white">
                    {legalStatus?.marketingConsent ? 'Opted In' : 'Opted Out'}
                  </div>
                </div>
              </div>

              {/* Document-Specific Live Interactive Action */}
              {activeDoc.interactiveWidget === 'cookie-manager' ? (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                      <span>Strictly Necessary</span>
                      <span className="text-emerald-400 font-semibold">Locked On</span>
                    </div>
                    <label className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between cursor-pointer">
                      <span>Workspace Preferences</span>
                      <input
                        type="checkbox"
                        checked={cookiePrefs.preferences}
                        onChange={(e) =>
                          setCookiePrefs((p) => ({ ...p, preferences: e.target.checked }))
                        }
                        className="h-4 w-4 accent-white cursor-pointer"
                      />
                    </label>
                    <label className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between cursor-pointer">
                      <span>Optional Diagnostics</span>
                      <input
                        type="checkbox"
                        checked={cookiePrefs.diagnostics}
                        onChange={(e) =>
                          setCookiePrefs((p) => ({ ...p, diagnostics: e.target.checked }))
                        }
                        className="h-4 w-4 accent-white cursor-pointer"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={savingConsent}
                      onClick={() => handleSaveCookies(cookiePrefs)}
                      className="px-4 py-2 rounded-lg bg-white hover:bg-slate-200 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Save Cookie Consent
                    </button>
                    <button
                      type="button"
                      disabled={savingConsent}
                      onClick={() =>
                        handleSaveCookies({ essential: true, preferences: false, diagnostics: false })
                      }
                      className="px-4 py-2 rounded-lg border border-white/15 hover:bg-white/10 text-white text-xs font-medium cursor-pointer disabled:opacity-60"
                    >
                      Reject Non-Essential Cookies
                    </button>
                  </div>
                </div>
              ) : activeDoc.interactiveWidget === 'marketing-opt-in' ? (
                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <div className="text-xs text-slate-300 max-w-md">
                    Marketing Consent is strictly optional and unbundled. Toggle your explicit opt-in status at any time under UNISON Section 06.
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={savingConsent}
                      onClick={() => handleToggleMarketing(true)}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                        legalStatus?.marketingConsent
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-white text-slate-950 hover:bg-slate-200'
                      }`}
                    >
                      Opt In to Updates
                    </button>
                    <button
                      type="button"
                      disabled={savingConsent}
                      onClick={() => handleToggleMarketing(false)}
                      className="px-4 py-2 rounded-lg border border-white/15 hover:bg-white/10 text-white text-xs font-medium cursor-pointer disabled:opacity-60"
                    >
                      Withdraw Consent
                    </button>
                  </div>
                </div>
              ) : activeDoc.interactiveWidget === 'dpa-execution' ? (
                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <div className="text-xs text-slate-300 max-w-md">
                    Record formal Article 28 DPA execution for your UNISON workspace and download a verifiable Markdown certificate.
                  </div>
                  <button
                    type="button"
                    disabled={savingConsent}
                    onClick={handleExecuteDpa}
                    className="px-4 py-2 rounded-lg bg-white hover:bg-slate-200 text-slate-950 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Execute &amp; Download DPA (.md)</span>
                  </button>
                </div>
              ) : activeDoc.interactiveWidget === 'erasure-workflow' ? (
                <form onSubmit={handlePermanentDelete} className="space-y-3 pt-1">
                  <div className="text-xs text-rose-200">
                    GDPR Article 17 Right to Erasure: Enter your authenticated email and type <strong className="font-mono">DELETE MY ACCOUNT</strong> to permanently erase all UNISON workspace records.
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="email"
                      value={erasureEmail}
                      onChange={(e) => setErasureEmail(e.target.value)}
                      placeholder={user?.email || 'Registered account email'}
                      required
                      className="px-3.5 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-400"
                    />
                    <input
                      type="text"
                      value={erasurePhrase}
                      onChange={(e) => setErasurePhrase(e.target.value)}
                      placeholder="Type DELETE MY ACCOUNT"
                      required
                      className="px-3.5 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-400 font-mono"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleExportPersonalData}
                      disabled={exportingData}
                      className="px-4 py-2 rounded-lg border border-white/15 hover:bg-white/10 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Data First (Recommended)</span>
                    </button>
                    <button
                      type="submit"
                      disabled={erasingAccount || !user?.id}
                      className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{erasingAccount ? 'Erasing All Records...' : 'Permanently Delete Account'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="text-xs text-slate-300">
                    Record explicit acceptance of UNISON legal terms or download your complete GDPR data archive.
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={exportingData}
                      onClick={handleExportPersonalData}
                      className="px-3.5 py-2 rounded-lg border border-white/15 hover:bg-white/10 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{exportingData ? 'Exporting...' : 'GDPR JSON Export'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingConsent}
                      onClick={handleVerifyCoreLegal}
                      className="px-4 py-2 rounded-lg bg-white hover:bg-slate-200 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Verify &amp; Record Consent</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Pagination */}
            <div className={`pt-6 border-t ${borderCol} flex items-center justify-between gap-4 text-sm`}>
              {prevDoc ? (
                <button
                  type="button"
                  onClick={() => jumpToClause(prevDoc.id)}
                  className={`flex items-center gap-2 font-medium transition-colors cursor-pointer ${mutedCol} hover:text-current`}
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>
                    {prevDoc.code}. {prevDoc.title}
                  </span>
                </button>
              ) : (
                <span />
              )}

              {nextDoc && (
                <button
                  type="button"
                  onClick={() => jumpToClause(nextDoc.id)}
                  className={`flex items-center gap-2 font-medium transition-colors cursor-pointer ${mutedCol} hover:text-current text-right`}
                >
                  <span>
                    {nextDoc.code}. {nextDoc.title}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </main>

        {/* RIGHT COLUMN: Sticky "On this page" Outline */}
        <aside className="hidden xl:block w-64 shrink-0 p-6 overflow-y-auto">
          <div className="sticky top-0 space-y-3">
            <div className={`flex items-center gap-2 text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
              <AlignLeft className="w-3.5 h-3.5" />
              <span>On this page</span>
            </div>
            <ul className={`border-l ${borderCol} space-y-1 text-xs`}>
              {activeDoc.sections.map((sec) => {
                const active = sec.id === activeSectionId;
                return (
                  <li key={sec.id}>
                    <button
                      type="button"
                      onClick={() => jumpToClause(activeDoc.id, sec.id)}
                      className={`w-full text-left pl-3.5 py-1.5 -ml-px border-l-2 transition-colors cursor-pointer ${
                        active
                          ? isDark
                            ? 'border-white text-white font-semibold'
                            : 'border-slate-950 text-slate-950 font-semibold'
                          : `border-transparent ${mutedCol} hover:text-current`
                      }`}
                    >
                      {sec.heading}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>

      {/* Cmd+K Legal Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-start justify-center pt-20 p-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden ${
              isDark ? 'bg-[#111218] border-white/15 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className={`flex items-center gap-2.5 px-4 py-3 border-b ${borderCol}`}>
              <Search className={`w-4 h-4 ${mutedCol}`} />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search across UNISON Privacy Policy, GDPR, Cookie Consent, Retention, IP..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className={`text-xs px-2 py-0.5 rounded border ${borderCol} ${mutedCol} cursor-pointer`}
              >
                ESC
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1 custom-scrollbar">
              {searchResults.length === 0 ? (
                <div className={`p-6 text-center text-xs ${mutedCol}`}>
                  No legal clauses matched &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                searchResults.map(({ doc, matchedSectionId, matchedSnippet }) => (
                  <button
                    key={`${doc.id}-${matchedSectionId}`}
                    type="button"
                    onClick={() => jumpToClause(doc.id, matchedSectionId)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors cursor-pointer ${
                      isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-xs font-semibold">
                      {doc.code}. {doc.title}
                    </div>
                    <div className={`text-xs truncate mt-0.5 ${mutedCol}`}>{matchedSnippet}</div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
