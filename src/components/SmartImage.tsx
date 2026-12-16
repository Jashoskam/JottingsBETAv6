import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  ImageOff,
  Link2,
  Globe,
} from 'lucide-react';
import {
  getProxiedImageUrl,
  identifyLinkInfo,
  isSafeExternalUrl,
  isSafeImageUrl,
} from '../utils/linkUtils';

interface SmartImageProps {
  src?: string;
  alt?: string;
  className?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
}

export const SmartImage: React.FC<SmartImageProps> = ({
  src,
  alt,
  className = 'w-full h-auto object-cover rounded-2xl',
  sourceUrl,
  sourceTitle,
  onClick,
}) => {
  const rawSrc = (src || '').trim();
  const isHttpExternal = /^https?:\/\//i.test(rawSrc);
  const [stage, setStage] = useState<'direct' | 'proxy' | 'failed'>('direct');
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    setStage('direct');
    setRetryNonce(0);
  }, [rawSrc]);

  if (!rawSrc || !isSafeImageUrl(rawSrc)) {
    return (
      <div
        onClick={onClick}
        className="w-full p-5 rounded-2xl border border-dashed border-neutral-700/80 bg-neutral-950/80 flex flex-col items-center justify-center gap-2 text-center"
      >
        <ImageOff className="w-6 h-6 text-neutral-500" />
        <p className="text-xs text-neutral-400 font-medium">
          {alt || 'Image source unavailable'}
        </p>
      </div>
    );
  }

  const effectiveSrc =
    stage === 'proxy' && isHttpExternal
      ? `${getProxiedImageUrl(rawSrc)}${retryNonce > 0 ? `&r=${retryNonce}` : ''}`
      : rawSrc;

  if (stage === 'failed') {
    const linkTarget =
      (sourceUrl && isSafeExternalUrl(sourceUrl) ? sourceUrl : null) ||
      (isHttpExternal ? rawSrc : null);
    const linkInfo = linkTarget ? identifyLinkInfo(linkTarget, sourceTitle || alt) : null;

    return (
      <div
        onClick={onClick}
        className="w-full p-5 rounded-2xl border border-neutral-800 bg-neutral-950/90 flex flex-col items-center justify-center gap-3 text-center"
      >
        <div className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-amber-400">
          <ImageOff className="w-5 h-5" />
        </div>
        <div className="space-y-1 max-w-md">
          <p className="text-xs font-semibold text-neutral-200">
            {alt && alt !== 'Image' ? alt : 'External Image Preview Restricted'}
          </p>
          <p className="text-[11px] text-neutral-400">
            The remote host blocked cross-origin preview or the signed ChatGPT link expired. You can retry or open the linked image directly.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRetryNonce((n) => n + 1);
              setStage(isHttpExternal ? 'proxy' : 'direct');
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-semibold cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
          {linkTarget && linkInfo && (
            <a
              href={linkTarget}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Open on {linkInfo.hostname}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <img
      src={effectiveSrc}
      alt={alt || 'Document Image'}
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage === 'direct' && isHttpExternal) {
          setStage('proxy');
        } else {
          setStage('failed');
        }
      }}
      className={className}
    />
  );
};

interface ImageSourceBadgeProps {
  sourceUrl?: string;
  sourceTitle?: string;
  imageUrl?: string;
  className?: string;
}

export const ImageSourceBadge: React.FC<ImageSourceBadgeProps> = ({
  sourceUrl,
  sourceTitle,
  imageUrl,
  className = '',
}) => {
  const [copied, setCopied] = useState(false);

  const primaryUrl =
    (sourceUrl && isSafeExternalUrl(sourceUrl) ? sourceUrl.trim() : '') ||
    (imageUrl && /^https?:\/\//i.test(imageUrl.trim()) && isSafeExternalUrl(imageUrl) ? imageUrl.trim() : '');

  if (!primaryUrl) return null;

  const info = identifyLinkInfo(primaryUrl, sourceTitle);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      navigator.clipboard?.writeText(primaryUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`mt-2 flex items-center justify-center gap-1.5 flex-wrap text-[11px] ${className}`}
    >
      <a
        href={primaryUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={primaryUrl}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-neutral-900/90 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors max-w-full"
      >
        <Link2 className="w-3 h-3 text-indigo-400 shrink-0" />
        <span className="px-1.5 py-0.2 rounded bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 font-semibold text-[10px] shrink-0">
          {info.hostname}
        </span>
        {!info.isGenericLabel && info.displayLabel !== info.hostname && (
          <span className="truncate max-w-[240px]">{info.displayLabel}</span>
        )}
        <ExternalLink className="w-3 h-3 opacity-70 shrink-0" />
      </a>
      <button
        type="button"
        onClick={handleCopy}
        title="Copy image source link"
        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-neutral-900/90 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
      >
        {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
      </button>
    </div>
  );
};
