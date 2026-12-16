import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BookOpen,
  Check,
  Code2,
  Copy,
  Database,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  KeyRound,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Star,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CmsApiKey,
  CmsApiRequestLog,
  CmsApiScope,
  CmsCollection,
  CmsEntry,
  CmsEntryStatus,
  CmsOverviewResponse,
  JotDocument,
  UnisonUser,
  Workspace,
} from '../types';
import {
  createCmsApiKey,
  deleteCmsEntry,
  fetchCmsOverview,
  publishCmsEntry,
  revokeCmsApiKey,
  updateCmsEntry,
} from '../lib/cmsApi';

type ConsoleTab = 'content' | 'keys' | 'playground' | 'docs';
type DocSnippetLang = 'nextjs' | 'typescript' | 'astro' | 'curl';

interface CmsConsoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  documents: JotDocument[];
  workspaces: Workspace[];
  activeWorkspaceId?: string;
  user: UnisonUser | null;
  onSelectDocument?: (docId: string) => void;
  onShowToast?: (message: string) => void;
}

const COLLECTION_OPTIONS: Array<{ id: CmsCollection; label: string; description: string }> = [
  { id: 'blog', label: 'Blog Post', description: 'Articles, essays & announcements' },
  { id: 'research', label: 'Research Finding', description: 'Papers, benchmarks & lab notes' },
  { id: 'case-study', label: 'Case Study', description: 'Engineering architecture breakdowns' },
  { id: 'changelog', label: 'Changelog', description: 'Product releases & version notes' },
];

const COLLECTION_LABELS: Record<CmsCollection, string> = {
  blog: 'Blog Post',
  research: 'Research Finding',
  'case-study': 'Case Study',
  changelog: 'Changelog',
};

const SCOPE_OPTIONS: Array<{ id: CmsApiScope; label: string; desc: string }> = [
  { id: 'content:read', label: 'content:read', desc: 'Read all published collections (blog, research, case studies, changelogs)' },
  { id: 'blog:read', label: 'blog:read', desc: 'Read only Blog Posts and Changelogs' },
  { id: 'research:read', label: 'research:read', desc: 'Read only Research Findings and Case Studies' },
];

function slugifyLocal(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function formatDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTimeShort(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const CmsConsoleModal: React.FC<CmsConsoleModalProps> = ({
  isOpen,
  onClose,
  documents,
  workspaces,
  user,
  onSelectDocument,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<ConsoleTab>('content');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [overview, setOverview] = useState<CmsOverviewResponse | null>(null);

  // Content Library filters
  const [searchQuery, setSearchQuery] = useState('');
  const [collectionFilter, setCollectionFilter] = useState<'all' | CmsCollection>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CmsEntryStatus>('all');

  // Publish / Edit Drawer state
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [formTitle, setFormTitle] = useState('');
  const [formSubtitle, setFormSubtitle] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formCollection, setFormCollection] = useState<CmsCollection>('blog');
  const [formStatus, setFormStatus] = useState<CmsEntryStatus>('published');
  const [formFeatured, setFormFeatured] = useState(false);
  const [formExcerpt, setFormExcerpt] = useState('');
  const [formCoverImage, setFormCoverImage] = useState('');
  const [formAuthorName, setFormAuthorName] = useState('');
  const [formAuthorRole, setFormAuthorRole] = useState('');
  const [formTagsInput, setFormTagsInput] = useState('');
  const [formSeoTitle, setFormSeoTitle] = useState('');
  const [formSeoDescription, setFormSeoDescription] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  // Preview modal state
  const [previewEntry, setPreviewEntry] = useState<CmsEntry | null>(null);
  const [previewFormat, setPreviewFormat] = useState<'rendered' | 'json' | 'markdown'>('rendered');

  // API Key creation state
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyScopes, setNewKeyScopes] = useState<CmsApiScope[]>(['content:read']);
  const [newKeyOrigins, setNewKeyOrigins] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);
  const [revealedSecretKey, setRevealedSecretKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Live API Playground state
  const [pgEndpoint, setPgEndpoint] = useState<
    '/posts' | '/posts/:slug' | '/collections' | '/tags' | '/feed.json' | '/rss.xml' | '/health' | '/openapi.json'
  >('/posts');
  const [pgApiKey, setPgApiKey] = useState('');
  const [pgSlug, setPgSlug] = useState('');
  const [pgCollection, setPgCollection] = useState<'all' | CmsCollection>('all');
  const [pgIncludeContent, setPgIncludeContent] = useState(true);
  const [pgFormat, setPgFormat] = useState<'json' | 'markdown'>('json');
  const [pgRunning, setPgRunning] = useState(false);
  const [pgResponse, setPgResponse] = useState<{
    status: number;
    latencyMs: number;
    contentType: string;
    body: string;
    url: string;
  } | null>(null);

  // Integration Docs snippet selector
  const [docLang, setDocLang] = useState<DocSnippetLang>('nextjs');

  const liveBaseUrl = useMemo(() => {
    if (overview?.apiBaseUrl) return overview.apiBaseUrl;
    if (typeof window !== 'undefined') return `${window.location.origin}/api/v1`;
    return '/api/v1';
  }, [overview?.apiBaseUrl]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchCmsOverview();
      setOverview(data);
      if (!pgSlug && data.entries.some((e) => e.status === 'published')) {
        const firstPub = data.entries.find((e) => e.status === 'published');
        if (firstPub) setPgSlug(firstPub.slug);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load CMS overview.');
    } finally {
      setLoading(false);
    }
  }, [pgSlug]);

  useEffect(() => {
    if (isOpen) {
      loadOverview();
    }
  }, [isOpen, loadOverview]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewEntry) setPreviewEntry(null);
        else if (isEditorOpen) setIsEditorOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, previewEntry, isEditorOpen, onClose]);

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onShowToast?.('Copied to clipboard');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      onShowToast?.('Clipboard unavailable in this context');
    }
  };

  const entries = overview?.entries || [];
  const apiKeys = overview?.apiKeys || [];
  const recentRequests = overview?.recentRequests || [];
  const stats = overview?.stats || {
    totalEntries: 0,
    publishedEntries: 0,
    draftEntries: 0,
    blogCount: 0,
    researchCount: 0,
    caseStudyCount: 0,
    changelogCount: 0,
    activeApiKeys: 0,
    totalApiRequests: 0,
  };

  const workspaceMap = useMemo(() => {
    const map = new Map<string, string>();
    workspaces.forEach((w) => map.set(w.id, w.name));
    return map;
  }, [workspaces]);

  const docMap = useMemo(() => {
    const map = new Map<string, JotDocument>();
    documents.forEach((d) => map.set(d.id, d));
    return map;
  }, [documents]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (collectionFilter !== 'all' && entry.collection !== collectionFilter) return false;
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
      if (q) {
        const matches =
          entry.title.toLowerCase().includes(q) ||
          entry.slug.toLowerCase().includes(q) ||
          entry.excerpt.toLowerCase().includes(q) ||
          entry.tags.some((t) => t.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [entries, collectionFilter, statusFilter, searchQuery]);

  const extractDocCoverImage = (doc?: JotDocument): string => {
    if (!doc) return '';
    const blockWithImg = (doc.blocks || []).find(
      (b) => (b.type === 'banner' || b.type === 'image') && typeof b.imageUrl === 'string' && b.imageUrl.trim()
    );
    return blockWithImg?.imageUrl || '';
  };

  const openPublishNewDrawer = (preselectDoc?: JotDocument) => {
    const doc = preselectDoc || documents[0];
    setEditingEntryId(null);
    setSelectedDocId(doc?.id || '');
    setFormTitle(doc?.title || '');
    setFormSubtitle('');
    setFormSlug(slugifyLocal(doc?.title || ''));
    setFormCollection('blog');
    setFormStatus('published');
    setFormFeatured(false);
    setFormExcerpt('');
    setFormCoverImage(extractDocCoverImage(doc));
    setFormAuthorName(doc?.author || user?.name || user?.email?.split('@')[0] || 'Developer');
    setFormAuthorRole('Engineering');
    setFormTagsInput((doc?.tags || []).filter((t) => t.toLowerCase() !== 'jotting').join(', '));
    setFormSeoTitle('');
    setFormSeoDescription('');
    setIsEditorOpen(true);
  };

  const openEditDrawer = (entry: CmsEntry) => {
    setEditingEntryId(entry.id);
    setSelectedDocId(entry.documentId);
    setFormTitle(entry.title);
    setFormSubtitle(entry.subtitle || '');
    setFormSlug(entry.slug);
    setFormCollection(entry.collection);
    setFormStatus(entry.status);
    setFormFeatured(entry.featured);
    setFormExcerpt(entry.excerpt);
    setFormCoverImage(entry.coverImage || '');
    setFormAuthorName(entry.authorName);
    setFormAuthorRole(entry.authorRole || '');
    setFormTagsInput(entry.tags.join(', '));
    setFormSeoTitle(entry.seoTitle || '');
    setFormSeoDescription(entry.seoDescription || '');
    setIsEditorOpen(true);
  };

  const handleSelectSourceDoc = (docId: string) => {
    setSelectedDocId(docId);
    const doc = docMap.get(docId);
    if (!doc) return;
    setFormTitle(doc.title || 'Untitled Document');
    setFormSlug(slugifyLocal(doc.title || ''));
    setFormCoverImage(extractDocCoverImage(doc));
    setFormAuthorName(doc.author || user?.name || user?.email?.split('@')[0] || 'Developer');
    setFormTagsInput((doc.tags || []).filter((t) => t.toLowerCase() !== 'jotting').join(', '));
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setErrorMsg('Title is required.');
      return;
    }
    const sourceDoc = docMap.get(selectedDocId);
    const parsedTags = formTagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setSavingEntry(true);
    setErrorMsg(null);
    try {
      if (editingEntryId) {
        await updateCmsEntry(editingEntryId, {
          title: formTitle.trim(),
          subtitle: formSubtitle.trim(),
          slug: formSlug.trim() || slugifyLocal(formTitle),
          collection: formCollection,
          status: formStatus,
          featured: formFeatured,
          excerpt: formExcerpt.trim(),
          coverImage: formCoverImage.trim(),
          authorName: formAuthorName.trim() || 'Developer',
          authorRole: formAuthorRole.trim(),
          tags: parsedTags,
          seoTitle: formSeoTitle.trim(),
          seoDescription: formSeoDescription.trim(),
        });
        onShowToast?.('CMS entry updated.');
      } else {
        if (!sourceDoc) {
          setErrorMsg('Select a workspace document to publish.');
          setSavingEntry(false);
          return;
        }
        await publishCmsEntry({
          documentId: sourceDoc.id,
          workspaceId: sourceDoc.workspaceId,
          title: formTitle.trim(),
          subtitle: formSubtitle.trim(),
          slug: formSlug.trim() || slugifyLocal(formTitle),
          collection: formCollection,
          status: formStatus,
          featured: formFeatured,
          excerpt: formExcerpt.trim(),
          coverImage: formCoverImage.trim(),
          authorName: formAuthorName.trim() || sourceDoc.author || 'Developer',
          authorRole: formAuthorRole.trim(),
          tags: parsedTags,
          seoTitle: formSeoTitle.trim(),
          seoDescription: formSeoDescription.trim(),
          blocks: sourceDoc.blocks || [],
          sourceUpdatedAt: sourceDoc.updatedAt,
        });
        onShowToast?.(`Published "${formTitle.trim()}" to CMS.`);
      }
      setIsEditorOpen(false);
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save CMS entry.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleSyncLatestFromWorkspace = async (entry: CmsEntry) => {
    const sourceDoc = docMap.get(entry.documentId);
    if (!sourceDoc) {
      onShowToast?.('Source document is not in the currently loaded workspace.');
      return;
    }
    try {
      await updateCmsEntry(entry.id, {
        title: sourceDoc.title || entry.title,
        blocks: sourceDoc.blocks || [],
        sourceUpdatedAt: sourceDoc.updatedAt,
      });
      onShowToast?.(`Synced latest content for "${entry.title}".`);
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to sync document content.');
    }
  };

  const handleToggleStatus = async (entry: CmsEntry) => {
    const nextStatus: CmsEntryStatus = entry.status === 'published' ? 'draft' : 'published';
    try {
      await updateCmsEntry(entry.id, { status: nextStatus });
      onShowToast?.(nextStatus === 'published' ? 'Published to API v1.' : 'Moved back to Draft.');
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update status.');
    }
  };

  const handleDeleteEntry = async (entry: CmsEntry) => {
    try {
      await deleteCmsEntry(entry.id);
      onShowToast?.(`Removed "${entry.title}" from CMS (workspace note untouched).`);
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete CMS entry.');
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) {
      setErrorMsg('Enter a name for the API key (e.g. "Portfolio Blog").');
      return;
    }
    setCreatingKey(true);
    setErrorMsg(null);
    try {
      const origins = newKeyOrigins
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const { secretKey } = await createCmsApiKey({
        name: newKeyName.trim(),
        scopes: newKeyScopes.length > 0 ? newKeyScopes : ['content:read'],
        allowedOrigins: origins,
      });
      setRevealedSecretKey(secretKey);
      setPgApiKey(secretKey);
      setNewKeyName('');
      setNewKeyOrigins('');
      onShowToast?.('API key created. Copy it now—it will only be shown once.');
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to generate API key.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (key: CmsApiKey) => {
    try {
      await revokeCmsApiKey(key.id);
      onShowToast?.(`Revoked API key "${key.name}".`);
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to revoke API key.');
    }
  };

  const buildPlaygroundUrl = useCallback(() => {
    let pathPart: string = pgEndpoint;
    const params = new URLSearchParams();

    if (pgEndpoint === '/posts/:slug') {
      const slugValue = pgSlug.trim() || entries.find((e) => e.status === 'published')?.slug || 'my-first-post';
      pathPart = `/posts/${encodeURIComponent(slugValue)}`;
      if (pgFormat === 'markdown') params.set('format', 'markdown');
    } else if (pgEndpoint === '/posts') {
      if (pgCollection !== 'all') params.set('collection', pgCollection);
      if (pgIncludeContent) params.set('include_content', 'true');
      params.set('limit', '10');
    }

    const qs = params.toString();
    return `${liveBaseUrl}${pathPart}${qs ? `?${qs}` : ''}`;
  }, [pgEndpoint, pgSlug, pgFormat, pgCollection, pgIncludeContent, liveBaseUrl, entries]);

  const handleRunPlayground = async () => {
    const url = buildPlaygroundUrl();
    setPgRunning(true);
    const t0 = performance.now();
    try {
      const headers: Record<string, string> = {};
      if (pgApiKey.trim()) {
        headers.Authorization = `Bearer ${pgApiKey.trim()}`;
      }
      const resp = await fetch(url, { method: 'GET', headers });
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      const contentType = resp.headers.get('content-type') || 'text/plain';
      const rawText = await resp.text();
      let formattedBody = rawText;
      if (contentType.includes('json')) {
        try {
          formattedBody = JSON.stringify(JSON.parse(rawText), null, 2);
        } catch {}
      }
      setPgResponse({
        status: resp.status,
        latencyMs,
        contentType,
        body: formattedBody,
        url,
      });
      // Refresh overview stats/logs silently
      fetchCmsOverview().then(setOverview).catch(() => {});
    } catch (err: any) {
      setPgResponse({
        status: 0,
        latencyMs: 0,
        contentType: 'text/plain',
        body: err?.message || 'Network request failed.',
        url,
      });
    } finally {
      setPgRunning(false);
    }
  };

  const sampleKeyPlaceholder = revealedSecretKey || pgApiKey.trim() || 'jl_live_YOUR_API_KEY';

  const integrationSnippets: Record<DocSnippetLang, { title: string; filename: string; code: string }> = useMemo(
    () => ({
      nextjs: {
        title: 'Next.js App Router (Blog & Research Page)',
        filename: 'app/research/page.tsx',
        code: `// Fetch published blog posts & research findings from JottingLabs CMS
const API_BASE = "${liveBaseUrl}";
const API_KEY = process.env.JOTTINGLABS_API_KEY!; // ${sampleKeyPlaceholder}

export async function getPublications(collection: "all" | "blog" | "research" = "research") {
  const res = await fetch(\`\${API_BASE}/posts?collection=\${collection}&limit=20\`, {
    headers: { Authorization: \`Bearer \${API_KEY}\` },
    next: { revalidate: 60 },
  });
  if (!res.ok) throw new Error(\`JottingLabs API error: \${res.status}\`);
  return res.json();
}

export default async function ResearchPage() {
  const { data: posts } = await getPublications("research");
  return (
    <main className="max-w-4xl mx-auto py-12 space-y-6">
      {posts.map((post: any) => (
        <article key={post.id} className="border-b pb-6">
          <p className="text-xs text-slate-500">
            {post.collection} · {post.readingTimeMinutes} min read
          </p>
          <h2 className="text-xl font-semibold mt-1">{post.title}</h2>
          <p className="text-sm text-slate-600 mt-2">{post.excerpt}</p>
        </article>
      ))}
    </main>
  );
}`,
      },
      typescript: {
        title: 'Framework-Agnostic TypeScript SDK',
        filename: 'lib/jottinglabs.ts',
        code: `export class JottingLabsClient {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = "${liveBaseUrl}"
  ) {}

  private async request<T>(path: string): Promise<T> {
    const res = await fetch(\`\${this.baseUrl}\${path}\`, {
      headers: {
        Authorization: \`Bearer \${this.apiKey}\`,
        Accept: "application/json",
      },
    });
    if (!res.ok) throw new Error(\`JottingLabs API \${res.status}: \${await res.text()}\`);
    return res.json();
  }

  listPosts(opts: { collection?: "blog" | "research" | "case-study" | "changelog"; tag?: string; limit?: number } = {}) {
    const qs = new URLSearchParams();
    if (opts.collection) qs.set("collection", opts.collection);
    if (opts.tag) qs.set("tag", opts.tag);
    if (opts.limit) qs.set("limit", String(opts.limit));
    return this.request<{ data: any[]; pagination: { total: number; hasMore: boolean } }>(
      \`/posts\${qs.toString() ? \`?\${qs}\` : ""}\`
    );
  }

  getPost(slug: string) {
    return this.request<{ data: any }>(\`/posts/\${encodeURIComponent(slug)}\`);
  }

  listCollections() {
    return this.request<{ data: any[] }>("/collections");
  }
}

// Usage:
// const cms = new JottingLabsClient("${sampleKeyPlaceholder}");
// const { data } = await cms.listPosts({ collection: "blog", limit: 10 });`,
      },
      astro: {
        title: 'Pull Raw Frontmatter Markdown (Astro / Hugo / SSG)',
        filename: 'scripts/sync-jottinglabs.mjs',
        code: `// Fetch a published JottingLabs post directly as YAML-frontmatter Markdown
const res = await fetch(
  "${liveBaseUrl}/posts/your-post-slug?format=markdown",
  {
    headers: { "X-API-Key": "${sampleKeyPlaceholder}" },
  }
);

const markdownWithFrontmatter = await res.text();
console.log(markdownWithFrontmatter);`,
      },
      curl: {
        title: 'cURL Quick Verification',
        filename: 'terminal.sh',
        code: `# 1. List published Blog Posts & Research Findings
curl -s "${liveBaseUrl}/posts?limit=10" \\
  -H "Authorization: Bearer ${sampleKeyPlaceholder}"

# 2. Fetch a single post with full Markdown, TOC, and structured ContentBlocks
curl -s "${liveBaseUrl}/posts/${entries.find((e) => e.status === 'published')?.slug || 'your-post-slug'}" \\
  -H "X-API-Key: ${sampleKeyPlaceholder}"

# 3. Pull RSS 2.0 or JSON Feed 1.1
curl -s "${liveBaseUrl}/feed.json" -H "X-API-Key: ${sampleKeyPlaceholder}"`,
      },
    }),
    [liveBaseUrl, sampleKeyPlaceholder, entries]
  );

  if (!isOpen) return null;

  const publishedEntries = entries.filter((e) => e.status === 'published');
  const activeTabTitle =
    activeTab === 'content'
      ? 'Content Library'
      : activeTab === 'keys'
      ? 'API Keys & Access'
      : activeTab === 'playground'
      ? 'API Playground'
      : 'Integration Docs & SDK';

  return (
    <div
      className="fixed inset-0 z-[115] bg-[#020612]/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 font-sans"
      role="dialog"
      aria-modal="true"
      aria-label="JottingLabs Developer CMS and API Console"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1380px] h-[92vh] rounded-2xl bg-[#070d1a] border border-sky-200/15 shadow-[0_32px_96px_rgba(0,0,0,0.85)] flex overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left Navigation Rail (240px) */}
        <aside className="w-[232px] shrink-0 border-r border-slate-800/90 bg-[#050914] flex flex-col justify-between p-4">
          <div className="space-y-6">
            <div className="space-y-1 px-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Database className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="truncate">JottingLabs CMS</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Developer Pro Preview · API v1
              </p>
            </div>

            <nav className="space-y-1">
              {(
                [
                  { id: 'content', label: 'Content Library', icon: Layers, count: stats.totalEntries },
                  { id: 'keys', label: 'API Keys', icon: KeyRound, count: stats.activeApiKeys },
                  { id: 'playground', label: 'API Playground', icon: Play, count: null },
                  { id: 'docs', label: 'Integration Docs', icon: Code2, count: null },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 text-white border border-sky-400/25'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-300' : 'text-slate-500'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count !== null && (
                      <span className="font-mono tabular-nums text-[11px] text-slate-400">{item.count}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-slate-800/80 space-y-2.5">
            <div className="text-[11px] text-slate-400 font-medium">Base API Endpoint</div>
            <button
              type="button"
              onClick={() => copyText(liveBaseUrl, 'base-url')}
              className="w-full px-2.5 py-2 rounded-lg bg-[#0b1326] border border-slate-800 hover:border-sky-400/35 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
              title="Copy API v1 base URL"
            >
              <span className="font-mono text-[10px] text-sky-300 truncate">{liveBaseUrl}</span>
              {copiedId === 'base-url' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
            </button>
            <div className="text-[11px] text-slate-500">
              Signed in as <span className="text-slate-300 truncate block">{user?.email || 'Developer'}</span>
            </div>
          </div>
        </aside>

        {/* Main Console Area */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Top Breadcrumb Bar */}
          <header className="h-14 shrink-0 px-6 border-b border-slate-800/90 flex items-center justify-between gap-4 bg-[#070d1a]">
            <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
              <span className="text-slate-500">Developer Console</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-white truncate">{activeTabTitle}</span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={loadOverview}
                disabled={loading}
                className="px-3 py-1.5 rounded-lg border border-slate-700/80 hover:border-slate-600 bg-slate-900/70 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>

              {activeTab === 'content' && (
                <button
                  type="button"
                  onClick={() => openPublishNewDrawer()}
                  className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-sky-50 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Publish Document</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close CMS Console"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {errorMsg && (
            <div className="mx-6 mt-4 px-4 py-2.5 rounded-lg bg-rose-950/50 border border-rose-500/35 text-xs text-rose-200 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{errorMsg}</span>
              </span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-rose-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
            {/* TAB 1: CONTENT LIBRARY */}
            {activeTab === 'content' && (
              <>
                {/* Clean Single-Elevation Stat Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-5 border border-slate-800/90 rounded-xl bg-[#0a1224]/70 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/90">
                  <div className="p-4">
                    <div className="text-xs text-slate-400">Published</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                      {stats.publishedEntries}
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-slate-400">Drafts</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-amber-300 mt-1">
                      {stats.draftEntries}
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-slate-400">Blog &amp; Changelog</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                      {stats.blogCount + stats.changelogCount}
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-slate-400">Research &amp; Case Studies</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-sky-300 mt-1">
                      {stats.researchCount + stats.caseStudyCount}
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-slate-400">API v1 Requests</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                      {stats.totalApiRequests}
                    </div>
                  </div>
                </div>

                {/* Search & Segmented Filters */}
                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by title, slug, or tag…"
                      className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-[#050914] border border-slate-800 text-xs">
                      {(['all', 'blog', 'research', 'case-study', 'changelog'] as const).map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setCollectionFilter(col)}
                          className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            collectionFilter === col
                              ? 'bg-sky-500/20 text-sky-200'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {col === 'all' ? 'All Collections' : COLLECTION_LABELS[col]}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex items-center p-0.5 rounded-lg bg-[#050914] border border-slate-800 text-xs">
                      {(['all', 'published', 'draft', 'archived'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setStatusFilter(st)}
                          className={`px-2.5 py-1.5 rounded-md font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                            statusFilter === st ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* High-Density CMS Entries Table */}
                <div className="border border-slate-800/90 rounded-xl bg-[#0a1224]/50 overflow-hidden">
                  {loading && entries.length === 0 ? (
                    <div className="p-10 text-center text-xs text-slate-400">Loading CMS publications…</div>
                  ) : filteredEntries.length === 0 ? (
                    <div className="p-12 text-center space-y-3">
                      <div className="text-sm font-semibold text-white">
                        {entries.length === 0
                          ? 'No project documents published to the CMS yet'
                          : 'No publications match your current filter'}
                      </div>
                      <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                        Publish any workspace note, derivation, or engineering doc to expose it via your JottingLabs Content Delivery API as a blog post or research finding.
                      </p>
                      <button
                        type="button"
                        onClick={() => openPublishNewDrawer()}
                        className="px-4 py-2 rounded-lg bg-white hover:bg-sky-50 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Publish First Document</span>
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800/90 text-slate-400 bg-[#050914]/70">
                            <th className="py-2.5 px-4 font-medium">Document &amp; Slug</th>
                            <th className="py-2.5 px-3 font-medium">Collection</th>
                            <th className="py-2.5 px-3 font-medium">Status</th>
                            <th className="py-2.5 px-3 font-medium text-right">Length</th>
                            <th className="py-2.5 px-3 font-medium text-right">Updated</th>
                            <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredEntries.map((entry) => {
                            const sourceDoc = docMap.get(entry.documentId);
                            const hasNewerWorkspaceEdits =
                              Boolean(sourceDoc?.updatedAt && entry.sourceUpdatedAt) &&
                              new Date(sourceDoc!.updatedAt).getTime() > new Date(entry.sourceUpdatedAt!).getTime();

                            return (
                              <tr key={entry.id} className="hover:bg-sky-400/[0.04] transition-colors">
                                <td className="py-3 px-4 max-w-[360px]">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {entry.featured && (
                                      <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                                    )}
                                    <span className="font-semibold text-white truncate">{entry.title}</span>
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex items-center gap-2 truncate">
                                    <span className="truncate">/api/v1/posts/{entry.slug}</span>
                                    {entry.tags.length > 0 && (
                                      <span className="text-slate-500 truncate">
                                        · {entry.tags.slice(0, 3).join(', ')}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                                  {COLLECTION_LABELS[entry.collection]}
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStatus(entry)}
                                    className={`font-medium cursor-pointer hover:underline ${
                                      entry.status === 'published'
                                        ? 'text-emerald-400'
                                        : entry.status === 'draft'
                                        ? 'text-amber-300'
                                        : 'text-slate-400'
                                    }`}
                                    title="Click to toggle Published / Draft"
                                  >
                                    {entry.status === 'published'
                                      ? 'Published'
                                      : entry.status === 'draft'
                                      ? 'Draft'
                                      : 'Archived'}
                                  </button>
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                                  {entry.wordCount} w · {entry.readingTimeMinutes}m
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                                  {formatDateShort(entry.updatedAt)}
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    {hasNewerWorkspaceEdits && (
                                      <button
                                        type="button"
                                        onClick={() => handleSyncLatestFromWorkspace(entry)}
                                        className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-[11px] font-medium cursor-pointer"
                                        title="Workspace document has newer edits — click to sync"
                                      >
                                        Sync
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPreviewFormat('rendered');
                                        setPreviewEntry(entry);
                                      }}
                                      className="p-1.5 rounded hover:bg-white/[0.06] text-slate-300 hover:text-white cursor-pointer"
                                      title="Preview article & API JSON"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openEditDrawer(entry)}
                                      className="px-2 py-1 rounded border border-slate-700/80 hover:border-slate-500 text-slate-200 text-[11px] font-medium cursor-pointer"
                                    >
                                      Edit
                                    </button>
                                    {onSelectDocument && sourceDoc && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onSelectDocument(sourceDoc.id);
                                          onClose();
                                        }}
                                        className="p-1.5 rounded hover:bg-white/[0.06] text-slate-400 hover:text-sky-300 cursor-pointer"
                                        title="Open in JottingLabs Editor"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteEntry(entry)}
                                      className="p-1.5 rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 cursor-pointer"
                                      title="Remove from CMS"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Quick Publish From Workspace Documents */}
                {documents.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-300">
                        Available Workspace Documents ({documents.length})
                      </h3>
                      <span className="text-[11px] text-slate-500">
                        Select any document to publish or sync to your external API
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      {documents.slice(0, 9).map((doc) => {
                        const existing = entries.find((e) => e.documentId === doc.id);
                        return (
                          <div
                            key={doc.id}
                            className="p-3.5 rounded-xl border border-slate-800/90 bg-[#0a1224]/45 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                <span className="truncate">{doc.title || 'Untitled Document'}</span>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                                {workspaceMap.get(doc.workspaceId || '') || 'Workspace'} ·{' '}
                                {existing ? `${COLLECTION_LABELS[existing.collection]} (${existing.status})` : 'Not in CMS'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => (existing ? openEditDrawer(existing) : openPublishNewDrawer(doc))}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                                existing
                                  ? 'border border-slate-700 text-slate-200 hover:border-sky-400/50'
                                  : 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/30'
                              }`}
                            >
                              {existing ? 'Manage' : 'Publish'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* TAB 2: API KEYS & ACCESS */}
            {activeTab === 'keys' && (
              <div className="space-y-6">
                {/* Newly Generated Secret Key Banner */}
                {revealedSecretKey && (
                  <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-400/35 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-xs font-semibold text-emerald-300">
                        New API Secret Key Generated — Save this now (shown only once)
                      </div>
                      <button
                        type="button"
                        onClick={() => setRevealedSecretKey(null)}
                        className="text-emerald-300/70 hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="flex-1 min-w-[240px] px-3 py-2 rounded-lg bg-[#040915] border border-emerald-500/30 font-mono text-xs text-emerald-200 break-all">
                        {revealedSecretKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText(revealedSecretKey, 'secret-key')}
                        className="px-3 py-2 rounded-lg bg-white hover:bg-emerald-50 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {copiedId === 'secret-key' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>Copy Key</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPgApiKey(revealedSecretKey);
                          setActiveTab('playground');
                        }}
                        className="px-3 py-2 rounded-lg border border-emerald-400/40 hover:bg-emerald-400/10 text-emerald-200 text-xs font-medium cursor-pointer whitespace-nowrap"
                      >
                        Test in Playground
                      </button>
                    </div>
                  </div>
                )}

                {/* Mint New Key Form */}
                <form
                  onSubmit={handleCreateKey}
                  className="p-5 rounded-xl border border-slate-800/90 bg-[#0a1224]/60 space-y-4"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-white">Generate External App API Key</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Keys authenticate external websites, Next.js/React blogs, or research portals against <span className="font-mono text-sky-300">/api/v1/*</span>.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-300 block">Key Name</label>
                      <input
                        type="text"
                        value={newKeyName}
                        onChange={(e) => setNewKeyName(e.target.value)}
                        placeholder="e.g. Portfolio Site, Research Portal, Mobile App"
                        className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-xs text-white focus:outline-none focus:border-sky-400/50"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-300 block">
                        Allowed Origins <span className="text-slate-500">(optional, comma-separated)</span>
                      </label>
                      <input
                        type="text"
                        value={newKeyOrigins}
                        onChange={(e) => setNewKeyOrigins(e.target.value)}
                        placeholder="Leave blank for any origin, or https://mysite.com"
                        className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-xs text-white focus:outline-none focus:border-sky-400/50"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-300">Scopes</div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      {SCOPE_OPTIONS.map((sc) => {
                        const checked = newKeyScopes.includes(sc.id);
                        return (
                          <label
                            key={sc.id}
                            className={`p-3 rounded-lg border cursor-pointer flex items-start gap-2.5 transition-colors ${
                              checked
                                ? 'bg-sky-500/10 border-sky-400/35'
                                : 'bg-[#050914] border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setNewKeyScopes((prev) => Array.from(new Set([...prev, sc.id])));
                                } else {
                                  setNewKeyScopes((prev) => prev.filter((item) => item !== sc.id));
                                }
                              }}
                              className="mt-0.5 accent-sky-400 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="font-mono text-xs text-white">{sc.label}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{sc.desc}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={creatingKey}
                      className="px-4 py-2 rounded-lg bg-white hover:bg-sky-50 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{creatingKey ? 'Generating…' : 'Create API Key'}</span>
                    </button>
                  </div>
                </form>

                {/* API Keys Table */}
                <div className="border border-slate-800/90 rounded-xl bg-[#0a1224]/50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-white">Issued API Keys</h3>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {stats.activeApiKeys} active · {apiKeys.length} total
                    </span>
                  </div>
                  {apiKeys.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No API keys created yet. Mint your first key above to start calling <span className="font-mono text-sky-300">/api/v1/posts</span>.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800/90 text-slate-400 bg-[#050914]/70">
                            <th className="py-2.5 px-4 font-medium">Name</th>
                            <th className="py-2.5 px-3 font-medium">Key Token</th>
                            <th className="py-2.5 px-3 font-medium">Scopes</th>
                            <th className="py-2.5 px-3 font-medium text-right">Requests</th>
                            <th className="py-2.5 px-3 font-medium text-right">Last Used</th>
                            <th className="py-2.5 px-3 font-medium">Status</th>
                            <th className="py-2.5 px-4 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {apiKeys.map((k) => (
                            <tr key={k.id} className="hover:bg-sky-400/[0.03]">
                              <td className="py-3 px-4">
                                <div className="font-semibold text-white">{k.name}</div>
                                {k.allowedOrigins.length > 0 && (
                                  <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate max-w-[220px]">
                                    Origins: {k.allowedOrigins.join(', ')}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 font-mono text-sky-300 whitespace-nowrap">
                                {k.keyPrefix}••••{k.lastFour}
                              </td>
                              <td className="py-3 px-3 font-mono text-[11px] text-slate-300">
                                {k.scopes.join(', ')}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                                {k.requestCount}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                                {formatTimeShort(k.lastUsedAt)}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span className={k.isActive ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'}>
                                  {k.isActive ? 'Active' : 'Revoked'}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                {k.isActive ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeKey(k)}
                                    className="px-2.5 py-1 rounded border border-rose-500/35 hover:bg-rose-500/15 text-rose-300 text-[11px] font-medium cursor-pointer"
                                  >
                                    Revoke
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-500">Disabled</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Recent Real API Request Activity */}
                <div className="border border-slate-800/90 rounded-xl bg-[#0a1224]/50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-white">Recent Content Delivery API Requests</h3>
                    <span className="text-[11px] text-slate-400">Live /api/v1/* access log</span>
                  </div>
                  {recentRequests.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No external API requests recorded yet. Try sending a request in the API Playground.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800/90 text-slate-400 bg-[#050914]/70">
                            <th className="py-2 px-4 font-medium">Timestamp</th>
                            <th className="py-2 px-3 font-medium">Request</th>
                            <th className="py-2 px-3 font-medium">API Key</th>
                            <th className="py-2 px-3 font-medium text-right">Status</th>
                            <th className="py-2 px-4 font-medium text-right">Latency</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                          {recentRequests.slice(0, 15).map((r: CmsApiRequestLog) => (
                            <tr key={r.id}>
                              <td className="py-2 px-4 text-slate-400 tabular-nums whitespace-nowrap">
                                {formatTimeShort(r.timestamp)}
                              </td>
                              <td className="py-2 px-3 text-slate-200 truncate max-w-[340px]">
                                <span className="text-sky-300 mr-2">{r.method}</span>
                                {r.path}
                              </td>
                              <td className="py-2 px-3 text-slate-400">{r.keyName || 'Unauthenticated'}</td>
                              <td
                                className={`py-2 px-3 text-right tabular-nums ${
                                  r.status >= 200 && r.status < 300
                                    ? 'text-emerald-400'
                                    : r.status >= 400
                                    ? 'text-rose-400'
                                    : 'text-amber-300'
                                }`}
                              >
                                {r.status}
                              </td>
                              <td className="py-2 px-4 text-right text-slate-400 tabular-nums">
                                {r.latencyMs}ms
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: LIVE API PLAYGROUND */}
            {activeTab === 'playground' && (
              <div className="space-y-5">
                <div className="p-5 rounded-xl border border-slate-800/90 bg-[#0a1224]/60 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-white">Live Content Delivery API Playground</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Execute real HTTP requests against your live JottingLabs API v1 endpoints.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRunPlayground}
                      disabled={pgRunning}
                      className="px-4 py-2 rounded-lg bg-white hover:bg-sky-50 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{pgRunning ? 'Sending…' : 'Send Request'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-300 block">Endpoint</label>
                      <select
                        value={pgEndpoint}
                        onChange={(e) => setPgEndpoint(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-sky-400/50"
                      >
                        <option value="/posts">GET /api/v1/posts</option>
                        <option value="/posts/:slug">GET /api/v1/posts/:slug</option>
                        <option value="/collections">GET /api/v1/collections</option>
                        <option value="/tags">GET /api/v1/tags</option>
                        <option value="/feed.json">GET /api/v1/feed.json</option>
                        <option value="/rss.xml">GET /api/v1/rss.xml</option>
                        <option value="/health">GET /api/v1/health (public)</option>
                        <option value="/openapi.json">GET /api/v1/openapi.json (public)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-xs font-medium text-slate-300 block">
                        API Key Header <span className="text-slate-500">(Authorization: Bearer)</span>
                      </label>
                      <input
                        type="text"
                        value={pgApiKey}
                        onChange={(e) => setPgApiKey(e.target.value)}
                        placeholder="Paste a jl_live_… key from the API Keys tab"
                        className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-xs font-mono text-sky-200 focus:outline-none focus:border-sky-400/50"
                      />
                    </div>

                    {pgEndpoint === '/posts' && (
                      <>
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-slate-300 block">Collection</label>
                          <select
                            value={pgCollection}
                            onChange={(e) => setPgCollection(e.target.value as any)}
                            className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-xs text-white"
                          >
                            <option value="all">all</option>
                            <option value="blog">blog</option>
                            <option value="research">research</option>
                            <option value="case-study">case-study</option>
                            <option value="changelog">changelog</option>
                          </select>
                        </div>
                        <label className="flex items-center gap-2 text-xs text-slate-300 pt-5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pgIncludeContent}
                            onChange={(e) => setPgIncludeContent(e.target.checked)}
                            className="accent-sky-400"
                          />
                          <span>include_content=true (markdown + blocks)</span>
                        </label>
                      </>
                    )}

                    {pgEndpoint === '/posts/:slug' && (
                      <>
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-slate-300 block">Published Slug</label>
                          {publishedEntries.length > 0 ? (
                            <select
                              value={pgSlug}
                              onChange={(e) => setPgSlug(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-xs font-mono text-white"
                            >
                              {publishedEntries.map((pe) => (
                                <option key={pe.id} value={pe.slug}>
                                  {pe.slug} ({COLLECTION_LABELS[pe.collection]})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={pgSlug}
                              onChange={(e) => setPgSlug(e.target.value)}
                              placeholder="my-post-slug"
                              className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-xs font-mono text-white"
                            />
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-slate-300 block">Response Format</label>
                          <select
                            value={pgFormat}
                            onChange={(e) => setPgFormat(e.target.value as 'json' | 'markdown')}
                            className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-xs text-white"
                          >
                            <option value="json">JSON (structured + TOC + blocks)</option>
                            <option value="markdown">Markdown (YAML frontmatter)</option>
                          </select>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="px-3 py-2 rounded-lg bg-[#040812] border border-slate-800 flex items-center justify-between gap-2 font-mono text-[11px] text-sky-300">
                    <span className="truncate">GET {buildPlaygroundUrl()}</span>
                    <button
                      type="button"
                      onClick={() => copyText(buildPlaygroundUrl(), 'pg-url')}
                      className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                      title="Copy request URL"
                    >
                      {copiedId === 'pg-url' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Response Viewer */}
                <div className="border border-slate-800/90 rounded-xl bg-[#050914] overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-800/90 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-3">
                      <Terminal className="w-3.5 h-3.5 text-sky-400" />
                      <span className="font-semibold text-white">Response</span>
                      {pgResponse && (
                        <>
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              pgResponse.status >= 200 && pgResponse.status < 300
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            HTTP {pgResponse.status || 'ERR'}
                          </span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {pgResponse.latencyMs}ms
                          </span>
                          <span className="text-slate-500 hidden sm:inline">{pgResponse.contentType}</span>
                        </>
                      )}
                    </div>
                    {pgResponse && (
                      <button
                        type="button"
                        onClick={() => copyText(pgResponse.body, 'pg-body')}
                        className="text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === 'pg-body' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>Copy</span>
                      </button>
                    )}
                  </div>
                  <pre className="p-4 font-mono text-[11px] leading-relaxed text-sky-100/90 overflow-x-auto max-h-[420px] custom-scrollbar">
                    {pgResponse
                      ? pgResponse.body
                      : '// Click "Send Request" to inspect the live response from JottingLabs API v1.'}
                  </pre>
                </div>
              </div>
            )}

            {/* TAB 4: INTEGRATION DOCS & SDK */}
            {activeTab === 'docs' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl border border-slate-800/90 bg-[#0a1224]/55 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Globe className="w-4 h-4 text-sky-400" />
                      <span>CORS-Enabled Public API v1</span>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Call <span className="font-mono text-sky-300">/api/v1/*</span> from any Next.js, React, Astro, Vue, or mobile app using <span className="font-mono text-slate-200">Authorization: Bearer &lt;key&gt;</span> or <span className="font-mono text-slate-200">X-API-Key</span>.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-800/90 bg-[#0a1224]/55 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <BookOpen className="w-4 h-4 text-sky-400" />
                      <span>Rich Markdown + Structured Blocks</span>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Every published document returns compiled Markdown (with KaTeX math, tables &amp; fenced code), extracted Table of Contents, SEO metadata, and raw structured blocks.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-800/90 bg-[#0a1224]/55 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Code2 className="w-4 h-4 text-sky-400" />
                      <span>OpenAPI 3.1 &amp; Syndication</span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs font-mono">
                      <a
                        href={`${liveBaseUrl}/openapi.json`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sky-300 hover:underline inline-flex items-center gap-1"
                      >
                        <span>openapi.json</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={`${liveBaseUrl}/health`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sky-300 hover:underline inline-flex items-center gap-1"
                      >
                        <span>health</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>

                {/* Code Integration Examples */}
                <div className="border border-slate-800/90 rounded-xl bg-[#050914] overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#0a1224] border border-slate-800 text-xs">
                      {(
                        [
                          { id: 'nextjs', label: 'Next.js (App Router)' },
                          { id: 'typescript', label: 'TypeScript SDK' },
                          { id: 'astro', label: 'Astro / Markdown' },
                          { id: 'curl', label: 'cURL' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setDocLang(tab.id)}
                          className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors whitespace-nowrap ${
                            docLang === tab.id ? 'bg-white text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => copyText(integrationSnippets[docLang].code, `doc-${docLang}`)}
                      className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedId === `doc-${docLang}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Copy Snippet</span>
                    </button>
                  </div>

                  <div className="px-4 py-2 border-b border-slate-800/70 bg-[#081020] flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-slate-200">{integrationSnippets[docLang].title}</span>
                    <span className="font-mono">{integrationSnippets[docLang].filename}</span>
                  </div>

                  <pre className="p-4 font-mono text-[11px] leading-relaxed text-sky-100/90 overflow-x-auto custom-scrollbar">
                    {integrationSnippets[docLang].code}
                  </pre>
                </div>

                {/* Endpoint Reference Table */}
                <div className="border border-slate-800/90 rounded-xl bg-[#0a1224]/45 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-800/90 text-xs font-semibold text-white">
                    REST Endpoint Reference
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800/90 text-slate-400 bg-[#050914]/70">
                          <th className="py-2.5 px-4 font-medium">Endpoint</th>
                          <th className="py-2.5 px-3 font-medium">Auth</th>
                          <th className="py-2.5 px-4 font-medium">Description</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {[
                          ['/api/v1/posts', 'API Key', 'Paginated list of published blog posts, research findings, case studies & changelogs. Supports collection, tag, featured, search, sort, limit, offset, include_content.'],
                          ['/api/v1/posts/:slugOrId', 'API Key', 'Single published document with full Markdown, TOC, blocks, SEO & author metadata. Add ?format=markdown for raw YAML-frontmatter Markdown.'],
                          ['/api/v1/collections', 'API Key', 'Summary of available CMS collections with published post counts.'],
                          ['/api/v1/tags', 'API Key', 'All tags used across published documents with counts.'],
                          ['/api/v1/feed.json', 'API Key', 'Standard JSON Feed 1.1 for external readers and aggregators.'],
                          ['/api/v1/rss.xml', 'API Key', 'Standard RSS 2.0 XML syndication feed.'],
                          ['/api/v1/openapi.json', 'Public', 'Machine-readable OpenAPI 3.1 schema for Swagger, Postman, and typed SDK generation.'],
                          ['/api/v1/health', 'Public', 'Health check and published document count.'],
                        ].map(([ep, auth, desc]) => (
                          <tr key={ep}>
                            <td className="py-2.5 px-4 font-mono text-sky-300 whitespace-nowrap">GET {ep}</td>
                            <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">{auth}</td>
                            <td className="py-2.5 px-4 text-slate-400 leading-relaxed">{desc}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* PUBLISH / EDIT CMS ENTRY DRAWER */}
      {isEditorOpen && (
        <div
          className="fixed inset-0 z-[125] bg-black/65 backdrop-blur-sm flex justify-end"
          onClick={() => setIsEditorOpen(false)}
        >
          <form
            onSubmit={handleSaveEntry}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl h-full bg-[#070d1a] border-l border-sky-200/15 flex flex-col overflow-hidden text-slate-100 shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {editingEntryId ? 'Edit CMS Publication' : 'Publish Workspace Document to CMS'}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Configure slug, collection, SEO &amp; visibility for external apps
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-4 text-xs">
              {!editingEntryId && (
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-300 block">Source Workspace Document</label>
                  <select
                    value={selectedDocId}
                    onChange={(e) => handleSelectSourceDoc(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white focus:outline-none focus:border-sky-400/50"
                  >
                    <option value="" disabled>
                      Select a document…
                    </option>
                    {documents.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.title || 'Untitled Document'} ({workspaceMap.get(doc.workspaceId || '') || 'Workspace'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="font-medium text-slate-300 block">Public Title</label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => {
                    setFormTitle(e.target.value);
                    if (!editingEntryId && !formSlug) {
                      setFormSlug(slugifyLocal(e.target.value));
                    }
                  }}
                  required
                  className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white focus:outline-none focus:border-sky-400/50"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-300 block">URL Slug</label>
                <div className="flex items-center rounded-lg bg-[#050914] border border-slate-800 overflow-hidden focus-within:border-sky-400/50">
                  <span className="px-2.5 py-2 text-[11px] font-mono text-slate-500 border-r border-slate-800">
                    /posts/
                  </span>
                  <input
                    type="text"
                    value={formSlug}
                    onChange={(e) => setFormSlug(slugifyLocal(e.target.value))}
                    placeholder="auto-generated-from-title"
                    className="flex-1 px-2.5 py-2 bg-transparent font-mono text-sky-200 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-300 block">Collection</label>
                  <select
                    value={formCollection}
                    onChange={(e) => setFormCollection(e.target.value as CmsCollection)}
                    className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white"
                  >
                    {COLLECTION_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="font-medium text-slate-300 block">Publication Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as CmsEntryStatus)}
                    className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white"
                  >
                    <option value="published">Published (Live in API v1)</option>
                    <option value="draft">Draft (Hidden from API v1)</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formFeatured}
                  onChange={(e) => setFormFeatured(e.target.checked)}
                  className="accent-sky-400"
                />
                <span>Mark as Featured (filterable via <span className="font-mono text-sky-300">?featured=true</span>)</span>
              </label>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-300 block">Subtitle <span className="text-slate-500">(optional)</span></label>
                <input
                  type="text"
                  value={formSubtitle}
                  onChange={(e) => setFormSubtitle(e.target.value)}
                  placeholder="Optional deck or subheadline"
                  className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-300 block">
                  Excerpt / Abstract <span className="text-slate-500">(auto-generated if blank)</span>
                </label>
                <textarea
                  rows={3}
                  value={formExcerpt}
                  onChange={(e) => setFormExcerpt(e.target.value)}
                  placeholder="Brief summary shown on external blog cards and research lists…"
                  className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-300 block">Author Name</label>
                  <input
                    type="text"
                    value={formAuthorName}
                    onChange={(e) => setFormAuthorName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-300 block">Author Role</label>
                  <input
                    type="text"
                    value={formAuthorRole}
                    onChange={(e) => setFormAuthorRole(e.target.value)}
                    placeholder="e.g. Systems Researcher"
                    className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-300 block">Tags <span className="text-slate-500">(comma-separated)</span></label>
                <input
                  type="text"
                  value={formTagsInput}
                  onChange={(e) => setFormTagsInput(e.target.value)}
                  placeholder="systems, distributed, latex, rust"
                  className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-300 block">Cover Image URL <span className="text-slate-500">(optional)</span></label>
                <input
                  type="url"
                  value={formCoverImage}
                  onChange={(e) => setFormCoverImage(e.target.value)}
                  placeholder="https://…"
                  className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 space-y-3">
                <div className="text-[11px] font-semibold text-slate-400">SEO &amp; Social Metadata</div>
                <input
                  type="text"
                  value={formSeoTitle}
                  onChange={(e) => setFormSeoTitle(e.target.value)}
                  placeholder="SEO Title override (defaults to Public Title)"
                  className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white"
                />
                <textarea
                  rows={2}
                  value={formSeoDescription}
                  onChange={(e) => setFormSeoDescription(e.target.value)}
                  placeholder="SEO Meta Description override (defaults to Excerpt)"
                  className="w-full px-3 py-2 rounded-lg bg-[#050914] border border-slate-800 text-white resize-none"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-800 bg-[#050914] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEntry}
                className="px-4 py-2 rounded-lg bg-white hover:bg-sky-50 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingEntry ? 'Saving…' : editingEntryId ? 'Save Changes' : 'Publish to CMS'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PREVIEW RENDERED / JSON / MARKDOWN MODAL */}
      {previewEntry && (
        <div
          className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setPreviewEntry(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[86vh] rounded-2xl bg-[#070d1a] border border-sky-200/15 flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{previewEntry.title}</div>
                <div className="text-[11px] font-mono text-slate-400 truncate">
                  /api/v1/posts/{previewEntry.slug} · {COLLECTION_LABELS[previewEntry.collection]} · {previewEntry.readingTimeMinutes} min read
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex p-0.5 rounded-lg bg-[#050914] border border-slate-800 text-[11px]">
                  {(['rendered', 'markdown', 'json'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setPreviewFormat(fmt)}
                      className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                        previewFormat === fmt ? 'bg-white text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewEntry(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar p-6">
              {previewFormat === 'rendered' && (
                <article className="max-w-2xl mx-auto space-y-5">
                  <div className="space-y-2 border-b border-slate-800 pb-4">
                    <div className="text-xs text-sky-300">
                      {COLLECTION_LABELS[previewEntry.collection]} · {previewEntry.authorName}
                      {previewEntry.authorRole ? ` (${previewEntry.authorRole})` : ''} ·{' '}
                      {formatDateShort(previewEntry.publishedAt || previewEntry.updatedAt)}
                    </div>
                    <h1 className="text-2xl font-bold text-white tracking-tight">{previewEntry.title}</h1>
                    {previewEntry.subtitle && (
                      <p className="text-sm text-slate-300">{previewEntry.subtitle}</p>
                    )}
                    <p className="text-xs text-slate-400 leading-relaxed">{previewEntry.excerpt}</p>
                  </div>
                  {previewEntry.coverImage && (
                    <img
                      src={previewEntry.coverImage}
                      alt={previewEntry.title}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-72 object-cover rounded-xl border border-slate-800"
                    />
                  )}
                  <div className="prose dark:prose-invert prose-sm max-w-none prose-pre:bg-[#050914] prose-pre:border prose-pre:border-slate-800">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {previewEntry.markdown || '*No body content yet.*'}
                    </ReactMarkdown>
                  </div>
                </article>
              )}

              {previewFormat === 'markdown' && (
                <pre className="p-4 rounded-xl bg-[#050914] border border-slate-800 font-mono text-xs text-sky-100/90 whitespace-pre-wrap">
                  {previewEntry.markdown || '(Empty Markdown)'}
                </pre>
              )}

              {previewFormat === 'json' && (
                <pre className="p-4 rounded-xl bg-[#050914] border border-slate-800 font-mono text-[11px] text-sky-100/90 overflow-x-auto">
                  {JSON.stringify(previewEntry, null, 2)}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
