import { useEffect } from 'react';

export interface PageMetaConfig {
  title: string;
  description: string;
  canonicalPath?: string;
  robots?: string;
  ogImage?: string;
}

const DEFAULT_META: PageMetaConfig = {
  title: 'JottingLabs by UNISON | Engineering & Developer Workspace',
  description:
    'Turn AI responses into editable Markdown vaults, KaTeX derivations, knowledge graphs, and runnable code with JottingLabs by UNISON.',
  canonicalPath: '/',
  robots: 'index, follow',
  ogImage: '/og-image.jpg',
};

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  if (typeof document === 'undefined') return;
  let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  if (typeof document === 'undefined') return;
  let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function applyPageMeta(config: Partial<PageMetaConfig>) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const title = config.title || DEFAULT_META.title;
  const description = config.description || DEFAULT_META.description;
  const robots = config.robots || DEFAULT_META.robots || 'index, follow';
  const origin = window.location.origin;
  const pathname = config.canonicalPath || window.location.pathname || '/';
  const canonicalUrl = `${origin}${pathname}`;
  const rawOgImage = config.ogImage || DEFAULT_META.ogImage || '/og-image.jpg';
  const resolvedOgImage = rawOgImage.startsWith('http') ? rawOgImage : `${origin}${rawOgImage}`;

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'robots', robots);

  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('property', 'og:image', resolvedOgImage);

  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', resolvedOgImage);

  upsertCanonical(canonicalUrl);
}

export function usePageMeta(config: Partial<PageMetaConfig>, deps: ReadonlyArray<unknown> = []) {
  useEffect(() => {
    applyPageMeta(config);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.title, config.description, config.canonicalPath, config.robots, config.ogImage, ...deps]);
}

export const ROUTE_META_MAP: Record<string, PageMetaConfig> = {
  '/': DEFAULT_META,
  '/login': {
    title: 'Sign In | JottingLabs Workspace',
    description:
      'Sign in to your JottingLabs engineering workspace to access synced Markdown vaults, KaTeX notes, and runnable code blocks.',
    canonicalPath: '/login',
  },
  '/signup': {
    title: 'Create Free Account | JottingLabs Workspace',
    description:
      'Create a free JottingLabs account for local-first Markdown notes, knowledge graphs, and optional Pro cloud sync.',
    canonicalPath: '/signup',
  },
  '/privacy': {
    title: 'Privacy Policy | JottingLabs by UNISON',
    description:
      'Read how UNISON Technologies collects, protects, and minimizes personal data across JottingLabs under GDPR and Indian DPDP principles.',
    canonicalPath: '/privacy',
  },
  '/terms': {
    title: 'Terms & Conditions | JottingLabs by UNISON',
    description:
      'Review the binding Terms & Conditions, acceptable use policy, VAT/GST pricing, and cancellation rights for JottingLabs.',
    canonicalPath: '/terms',
  },
  '/cookies': {
    title: 'Cookie Policy & Preferences | JottingLabs by UNISON',
    description:
      'Inspect every essential and optional storage key used by JottingLabs and manage your analytics consent preferences anytime.',
    canonicalPath: '/cookies',
  },
  '/gdpr': {
    title: 'GDPR Compliance & Data Rights | JottingLabs by UNISON',
    description:
      'Exercise your GDPR rights to access, export, rectify, or erase your JottingLabs personal data and review cross-border safeguards.',
    canonicalPath: '/gdpr',
  },
  '/dpa': {
    title: 'Data Processing Agreement | JottingLabs by UNISON',
    description:
      'Review and execute the UNISON GDPR Article 28 Data Processing Addendum for JottingLabs Team workspaces.',
    canonicalPath: '/dpa',
  },
  '/contact': {
    title: 'Contact & Support | JottingLabs by UNISON',
    description:
      'Reach the JottingLabs engineering and compliance team in Bengaluru for workspace support, Team licensing, or privacy requests.',
    canonicalPath: '/contact',
  },
  '/thank-you': {
    title: 'Thank You | JottingLabs by UNISON',
    description:
      'Your submission has been received by JottingLabs. Review your confirmation details and continue to your workspace.',
    canonicalPath: '/thank-you',
    robots: 'noindex, follow',
  },
  '/workspace': {
    title: 'Workspace | JottingLabs',
    description:
      'Your active JottingLabs Markdown vault, knowledge graph, KaTeX math studio, and multi-language code runner.',
    canonicalPath: '/workspace',
    robots: 'noindex, nofollow',
  },
  '/404': {
    title: 'Page Not Found (404) | JottingLabs by UNISON',
    description:
      'The requested JottingLabs page could not be found. Return to the workspace home, documentation, or contact support.',
    canonicalPath: '/404',
    robots: 'noindex, nofollow',
  },
};
