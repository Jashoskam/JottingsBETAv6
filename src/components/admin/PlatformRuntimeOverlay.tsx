import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Info,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import type { PlatformRuntimePublicConfig } from '../../types/admin';
import { validateSafeHttpUrl } from '../../utils/adminRouting';
import { AppLogo } from '../AppLogo';
import { fetchPlatformRuntimeConfig } from './adminApiClient';

interface PlatformRuntimeOverlayProps {
  isAdminUser: boolean;
  onOpenAdminPortal: () => void;
}

export const PlatformRuntimeOverlay: React.FC<PlatformRuntimeOverlayProps> = ({
  isAdminUser,
  onOpenAdminPortal,
}) => {
  const [config, setConfig] = useState<PlatformRuntimePublicConfig | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const next = await fetchPlatformRuntimeConfig();
      if (active && next) setConfig(next);
    };
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (!config) return null;

  const showMaintenanceLock =
    config.maintenanceMode.enabled && !(config.maintenanceMode.allowAdmins && isAdminUser);

  if (showMaintenanceLock) {
    return (
      <div className="fixed inset-0 z-[100] bg-[#f8f9fc] dark:bg-[#06070a] text-slate-900 dark:text-neutral-100 flex flex-col items-center justify-center p-6">
        <div className="mb-5">
          <AppLogo variant="wordmark" size="md" />
        </div>
        <div className="max-w-lg w-full border border-amber-300 dark:border-amber-500/35 bg-white dark:bg-[#0d1018] rounded-2xl p-7 space-y-4 shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:shadow-none">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Scheduled Maintenance
              </h1>
              {config.maintenanceMode.scheduledWindow && (
                <p className="text-xs font-mono text-amber-700 dark:text-amber-300 mt-0.5">
                  Window: {config.maintenanceMode.scheduledWindow}
                </p>
              )}
            </div>
          </div>

          <p className="text-sm text-slate-600 dark:text-neutral-300 leading-relaxed">
            {config.maintenanceMode.message ||
              'JottingLabs is temporarily offline for maintenance. Please check back soon.'}
          </p>

          <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-500 dark:text-neutral-400">
              Your documents and workspaces remain safely stored.
            </span>
            <button
              type="button"
              onClick={onOpenAdminPortal}
              className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 font-mono font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Operator Access</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const banner = config.broadcastBanner;
  if (!banner.enabled || !banner.message.trim() || bannerDismissed) {
    return null;
  }

  const safeHref = banner.ctaUrl && validateSafeHttpUrl(banner.ctaUrl) ? banner.ctaUrl : '';
  const severityClasses =
    banner.severity === 'incident'
      ? 'bg-red-50 dark:bg-red-950/90 border-red-200 dark:border-red-500/40 text-red-900 dark:text-red-100'
      : banner.severity === 'warning'
      ? 'bg-amber-50 dark:bg-amber-950/90 border-amber-200 dark:border-amber-500/40 text-amber-950 dark:text-amber-100'
      : 'bg-indigo-50 dark:bg-indigo-950/90 border-indigo-200 dark:border-indigo-500/40 text-indigo-950 dark:text-indigo-100';

  const Icon =
    banner.severity === 'incident'
      ? ShieldAlert
      : banner.severity === 'warning'
      ? AlertTriangle
      : Info;

  return (
    <div
      className={`w-full border-b px-4 py-2 text-xs flex items-center justify-between gap-3 z-40 shrink-0 ${severityClasses}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate font-medium">{banner.message}</span>
        {banner.ctaLabel && safeHref && (
          <a
            href={safeHref}
            target={safeHref.startsWith('http') ? '_blank' : undefined}
            rel={safeHref.startsWith('http') ? 'noreferrer' : undefined}
            className="inline-flex items-center gap-1 underline font-semibold shrink-0 ml-1"
          >
            {banner.ctaLabel}
            {safeHref.startsWith('http') ? (
              <ExternalLink className="w-3 h-3" />
            ) : (
              <ArrowRight className="w-3 h-3" />
            )}
          </a>
        )}
      </div>
      <button
        type="button"
        onClick={() => setBannerDismissed(true)}
        className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
        aria-label="Dismiss notice"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
