import { isHostedStudioOwner } from './productionRuntime';
import { stateDirectory } from './stateDirectory';
import express, { Express, Request, Response, NextFunction } from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { distributedRateLimit } from "./distributedRateLimit";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ContentBlock,
  CmsApiKey,
  CmsApiRequestLog,
  CmsApiScope,
  CmsCollection,
  CmsEntry,
  CmsEntryStatus,
  CmsTocItem,
  PublicApiCatalogSnapshot,
  PublicApiRealtimeEvent,
} from "../types";

export interface CmsAuthenticatedRequest extends Request {
  authUser?: { id: string; email?: string };
  authToken?: string;
}

interface StoredApiKeyRecord extends CmsApiKey {
  ownerId: string;
  keyHash: string;
}

interface StoredCmsEntryRecord extends CmsEntry {
  ownerId: string;
}

interface CmsPersistedStore {
  entries: StoredCmsEntryRecord[];
  apiKeys: StoredApiKeyRecord[];
  recentRequests: CmsApiRequestLog[];
}

interface RegisterCmsOptions {
  requireAuth: (req: CmsAuthenticatedRequest, res: Response, next: NextFunction) => void;
  isDeveloperAccount: (email?: string | null) => boolean;
  getSupabaseServerClient: (userJwt?: string) => SupabaseClient | null;
}

const VALID_COLLECTIONS = new Set<CmsCollection>(["blog", "research", "case-study", "changelog"]);
const VALID_STATUSES = new Set<CmsEntryStatus>(["draft", "published", "archived"]);
const VALID_SCOPES = new Set<CmsApiScope>(["content:read", "blog:read", "research:read"]);

const CMS_STORE_DIR = stateDirectory(".jottinglabs-cms");
const CMS_STORE_FILE = path.join(CMS_STORE_DIR, "store.json");

let memoryStore: CmsPersistedStore | null = null;
let supabaseCmsTablesChecked = false;
let supabaseCmsTablesAvailable = false;

// Authoritative real-time SSE subscriber registry for /api/v1/stream
const publicApiSseClients = new Set<Response>();
let lastRequestBroadcastAt = 0;

function buildPublicCatalogSnapshot(lastEvent?: PublicApiRealtimeEvent): PublicApiCatalogSnapshot {
  const store = loadLocalStore();
  const published = store.entries
    .filter((e) => e.status === "published")
    .sort(
      (a, b) =>
        new Date(b.publishedAt || b.updatedAt || b.createdAt).getTime() -
        new Date(a.publishedAt || a.updatedAt || a.createdAt).getTime()
    );
  const activeKeys = store.apiKeys
    .filter((k) => k.isActive && !k.revokedAt)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const totalApiRequests = store.apiKeys.reduce((acc, k) => acc + (k.requestCount || 0), 0);

  return {
    apiVersion: "1.0.0",
    status: "operational",
    rateLimitPerMinute: 120,
    publishedCount: published.length,
    collectionCounts: {
      blog: published.filter((e) => e.collection === "blog").length,
      research: published.filter((e) => e.collection === "research").length,
      "case-study": published.filter((e) => e.collection === "case-study").length,
      changelog: published.filter((e) => e.collection === "changelog").length,
    },
    activeApiKeysCount: activeKeys.length,
    totalApiRequests,
    // Public catalog must never expose credential metadata, even masked names or prefixes.
    latestKeys: [],
    // Strictly published posts only — NEVER expose drafts or archived entries
    latestPosts: published.slice(0, 6).map((e) => ({
      id: e.id,
      slug: e.slug,
      title: e.title,
      collection: e.collection,
      excerpt: e.excerpt,
      tags: e.tags,
      readingTimeMinutes: e.readingTimeMinutes,
      publishedAt: e.publishedAt || e.createdAt,
      authorName: e.authorName,
    })),
    lastEvent: lastEvent || {
      type: "snapshot",
      label: "Synchronized live JottingLabs API v1 state",
      timestamp: new Date().toISOString(),
    },
  };
}

function broadcastPublicCatalogEvent(type: PublicApiRealtimeEvent["type"], _privateLabel: string): void {
  if (publicApiSseClients.size === 0) return;
  const event: PublicApiRealtimeEvent = {
    type,
    label: type === "api:request" ? "API activity updated" : type.startsWith("apikey:") ? "API credential inventory updated" : "Published content catalog updated",
    timestamp: new Date().toISOString(),
  };
  const payload = JSON.stringify(buildPublicCatalogSnapshot(event));
  const frame = `event: catalog\ndata: ${payload}\n\n`;
  for (const client of Array.from(publicApiSseClients)) {
    try {
      client.write(frame);
    } catch {
      publicApiSseClients.delete(client);
    }
  }
}

function loadLocalStore(): CmsPersistedStore {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(CMS_STORE_FILE)) {
      const raw = fs.readFileSync(CMS_STORE_FILE, "utf8");
      const parsed = JSON.parse(raw);
      memoryStore = {
        entries: Array.isArray(parsed?.entries) ? parsed.entries : [],
        apiKeys: Array.isArray(parsed?.apiKeys) ? parsed.apiKeys : [],
        recentRequests: Array.isArray(parsed?.recentRequests) ? parsed.recentRequests : [],
      };
      return memoryStore;
    }
  } catch (err) {
    console.warn("[CMS] Local store load notice:", err);
  }
  memoryStore = { entries: [], apiKeys: [], recentRequests: [] };
  return memoryStore;
}

function saveLocalStore(store: CmsPersistedStore): void {
  memoryStore = store;
  try {
    if (!fs.existsSync(CMS_STORE_DIR)) {
      fs.mkdirSync(CMS_STORE_DIR, { recursive: true, mode: 0o700 });
    }
    const tmpFile = `${CMS_STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmpFile, CMS_STORE_FILE);
  } catch (err) {
    console.warn("[CMS] Local store write notice:", err);
  }
}

async function hydrateFromSupabaseOnce(sb: SupabaseClient | null): Promise<void> {
  if (!sb || supabaseCmsTablesChecked) return;
  supabaseCmsTablesChecked = true;
  try {
    const [entriesRes, keysRes] = await Promise.all([
      sb.from("cms_entries").select("*").order("updated_at", { ascending: false }).limit(500),
      sb.from("cms_api_keys").select("*").order("created_at", { ascending: false }).limit(200),
    ]);
    if (entriesRes.error || keysRes.error) {
      supabaseCmsTablesAvailable = false;
      return;
    }
    supabaseCmsTablesAvailable = true;
    const store = loadLocalStore();
    if (Array.isArray(entriesRes.data) && entriesRes.data.length > 0) {
      const mergedEntries = new Map<string, StoredCmsEntryRecord>();
      for (const e of store.entries) mergedEntries.set(e.id, e);
      for (const row of entriesRes.data as any[]) {
        mergedEntries.set(row.id, {
          id: row.id,
          ownerId: row.owner_id,
          documentId: row.document_id,
          workspaceId: row.workspace_id || undefined,
          slug: row.slug,
          title: row.title,
          subtitle: row.subtitle || undefined,
          excerpt: row.excerpt || "",
          collection: VALID_COLLECTIONS.has(row.collection) ? row.collection : "blog",
          status: VALID_STATUSES.has(row.status) ? row.status : "draft",
          featured: Boolean(row.featured),
          coverImage: row.cover_image || undefined,
          authorName: row.author_name || "Author",
          authorRole: row.author_role || undefined,
          tags: Array.isArray(row.tags) ? row.tags : [],
          seoTitle: row.seo_title || undefined,
          seoDescription: row.seo_description || undefined,
          canonicalUrl: row.canonical_url || undefined,
          wordCount: Number(row.word_count || 0),
          readingTimeMinutes: Number(row.reading_time_minutes || 1),
          toc: Array.isArray(row.toc) ? row.toc : [],
          markdown: row.markdown || "",
          blocks: Array.isArray(row.blocks) ? row.blocks : [],
          publishedAt: row.published_at || null,
          sourceUpdatedAt: row.source_updated_at || undefined,
          createdAt: row.created_at || new Date().toISOString(),
          updatedAt: row.updated_at || new Date().toISOString(),
        });
      }
      store.entries = Array.from(mergedEntries.values());
    }
    if (Array.isArray(keysRes.data) && keysRes.data.length > 0) {
      const mergedKeys = new Map<string, StoredApiKeyRecord>();
      for (const k of store.apiKeys) mergedKeys.set(k.id, k);
      for (const row of keysRes.data as any[]) {
        mergedKeys.set(row.id, {
          id: row.id,
          ownerId: row.owner_id,
          name: row.name,
          keyPrefix: row.key_prefix,
          lastFour: row.last_four,
          keyHash: row.key_hash,
          scopes: Array.isArray(row.scopes) ? row.scopes : ["content:read"],
          allowedOrigins: Array.isArray(row.allowed_origins) ? row.allowed_origins : [],
          requestCount: Number(row.request_count || 0),
          lastUsedAt: row.last_used_at || null,
          createdAt: row.created_at || new Date().toISOString(),
          revokedAt: row.revoked_at || null,
          isActive: !row.revoked_at,
        });
      }
      store.apiKeys = Array.from(mergedKeys.values());
    }
    saveLocalStore(store);
  } catch {
    supabaseCmsTablesAvailable = false;
  }
}

async function mirrorEntryToSupabase(sb: SupabaseClient | null, entry: StoredCmsEntryRecord): Promise<void> {
  if (!sb) return;
  if (supabaseCmsTablesAvailable) {
    try {
      await sb.from("cms_entries").upsert(
        {
          id: entry.id,
          owner_id: entry.ownerId,
          document_id: entry.documentId,
          workspace_id: entry.workspaceId || null,
          slug: entry.slug,
          title: entry.title,
          subtitle: entry.subtitle || null,
          excerpt: entry.excerpt,
          collection: entry.collection,
          status: entry.status,
          featured: entry.featured,
          cover_image: entry.coverImage || null,
          author_name: entry.authorName,
          author_role: entry.authorRole || null,
          tags: entry.tags,
          seo_title: entry.seoTitle || null,
          seo_description: entry.seoDescription || null,
          canonical_url: entry.canonicalUrl || null,
          word_count: entry.wordCount,
          reading_time_minutes: entry.readingTimeMinutes,
          toc: entry.toc,
          markdown: entry.markdown,
          blocks: entry.blocks,
          published_at: entry.publishedAt || null,
          source_updated_at: entry.sourceUpdatedAt || null,
          created_at: entry.createdAt,
          updated_at: entry.updatedAt,
        },
        { onConflict: "id" }
      );
    } catch {
      // Non-blocking cloud mirror
    }
  }
}

async function deleteEntryFromSupabase(sb: SupabaseClient | null, id: string, ownerId: string): Promise<void> {
  if (!sb || !supabaseCmsTablesAvailable) return;
  try {
    await sb.from("cms_entries").delete().eq("id", id).eq("owner_id", ownerId);
  } catch {
    // Non-blocking
  }
}

async function mirrorApiKeyToSupabase(sb: SupabaseClient | null, keyRec: StoredApiKeyRecord): Promise<void> {
  if (!sb || !supabaseCmsTablesAvailable) return;
  try {
    await sb.from("cms_api_keys").upsert(
      {
        id: keyRec.id,
        owner_id: keyRec.ownerId,
        name: keyRec.name,
        key_prefix: keyRec.keyPrefix,
        last_four: keyRec.lastFour,
        key_hash: keyRec.keyHash,
        scopes: keyRec.scopes,
        allowed_origins: keyRec.allowedOrigins,
        request_count: keyRec.requestCount,
        last_used_at: keyRec.lastUsedAt || null,
        revoked_at: keyRec.revokedAt || null,
        created_at: keyRec.createdAt,
      },
      { onConflict: "id" }
    );
  } catch {
    // Non-blocking
  }
}

function slugifyText(input: string): string {
  const base = (input || "")
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return base || `post-${crypto.randomBytes(3).toString("hex")}`;
}

function stripMarkupToPlainText(raw: string): string {
  return (raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target, alias) => alias || target)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$([^$]+)\$/g, "$1")
    .replace(/[*_~#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function compileBlocksForCms(blocks: ContentBlock[], fallbackTitle: string): {
  markdown: string;
  toc: CmsTocItem[];
  wordCount: number;
  readingTimeMinutes: number;
  autoExcerpt: string;
} {
  const safeBlocks = Array.isArray(blocks) ? blocks : [];
  const toc: CmsTocItem[] = [];
  const mdParts: string[] = [];
  const plainParagraphs: string[] = [];
  const usedHeadingIds = new Map<string, number>();

  const uniqueHeadingId = (text: string) => {
    const base = slugifyText(text);
    const count = usedHeadingIds.get(base) || 0;
    usedHeadingIds.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  };

  for (const block of safeBlocks) {
    if (!block || !block.type) continue;
    const content = typeof block.content === "string" ? block.content.trim() : "";

    switch (block.type) {
      case "heading": {
        const level = (block.headingLevel === 1 || block.headingLevel === 2 || block.headingLevel === 3
          ? block.headingLevel
          : 2) as 1 | 2 | 3;
        const cleanHeading = stripMarkupToPlainText(content);
        if (cleanHeading) {
          toc.push({ id: uniqueHeadingId(cleanHeading), level, text: cleanHeading });
          mdParts.push(`${"#".repeat(level)} ${cleanHeading}`);
        }
        break;
      }
      case "paragraph": {
        if (content) {
          mdParts.push(content);
          const pt = stripMarkupToPlainText(content);
          if (pt.length > 20) plainParagraphs.push(pt);
        }
        break;
      }
      case "code": {
        const lang = block.language || "text";
        mdParts.push(`\`\`\`${lang}\n${block.content || ""}\n\`\`\``);
        break;
      }
      case "latex": {
        if (content) {
          mdParts.push(`$$\n${content}\n$$`);
        }
        break;
      }
      case "quote": {
        if (content) {
          const quoteLines = content.split("\n").map((l) => `> ${l}`).join("\n");
          const attr = block.quoteAuthor ? `\n> — ${block.quoteAuthor}` : "";
          mdParts.push(`${quoteLines}${attr}`);
          const pt = stripMarkupToPlainText(content);
          if (pt) plainParagraphs.push(pt);
        }
        break;
      }
      case "callout": {
        const kind = (block.calloutType || "note").toUpperCase();
        if (content) {
          mdParts.push(`> [!${kind}]\n> ${content.replace(/\n/g, "\n> ")}`);
          const pt = stripMarkupToPlainText(content);
          if (pt) plainParagraphs.push(pt);
        }
        break;
      }
      case "image": {
        if (block.imageUrl) {
          const alt = (block.caption || "Figure").replace(/[\[\]]/g, "");
          mdParts.push(`![${alt}](${block.imageUrl})${block.caption ? `\n*${block.caption}*` : ""}`);
        }
        break;
      }
      case "todo": {
        if (content) {
          mdParts.push(`- [${block.checked || block.todoChecked ? "x" : " "}] ${content}`);
        }
        break;
      }
      case "table": {
        const td = block.tableData;
        if (td && Array.isArray(td.headers) && td.headers.length > 0) {
          const headerLine = `| ${td.headers.map((h) => String(h || "").replace(/\|/g, "\\|")).join(" | ")} |`;
          const sepLine = `| ${td.headers.map(() => "---").join(" | ")} |`;
          const rowLines = (td.rows || []).map(
            (r) => `| ${td.headers.map((_, idx) => String(r?.[idx] || "").replace(/\|/g, "\\|")).join(" | ")} |`
          );
          mdParts.push([headerLine, sepLine, ...rowLines].join("\n"));
        }
        break;
      }
      case "question": {
        const items = block.questionItems || [];
        if (items.length > 0) {
          const qMd = items
            .map((q) => `### Q: ${q.question}\n\n${q.answer}${q.moreDetails ? `\n\n${q.moreDetails}` : ""}`)
            .join("\n\n");
          mdParts.push(qMd);
        }
        break;
      }
      case "diagram": {
        if (block.diagramCode) {
          mdParts.push(`\`\`\`mermaid\n${block.diagramCode}\n\`\`\``);
        }
        break;
      }
      case "interactive": {
        break;
      }
      case "pagebreak": {
        mdParts.push("---");
        break;
      }
      default: {
        if (content) {
          mdParts.push(content);
          const pt = stripMarkupToPlainText(content);
          if (pt.length > 20) plainParagraphs.push(pt);
        }
        break;
      }
    }
  }

  const markdown = mdParts.join("\n\n").trim();
  const allPlain = stripMarkupToPlainText(markdown);
  const words = allPlain ? allPlain.split(/\s+/).filter(Boolean).length : 0;
  const readingTimeMinutes = Math.max(1, Math.ceil(words / 210));
  const rawExcerpt = plainParagraphs.join(" ").trim() || allPlain || fallbackTitle;
  const autoExcerpt = rawExcerpt.length > 210 ? `${rawExcerpt.slice(0, 207).trimEnd()}…` : rawExcerpt;

  return { markdown, toc, wordCount: words, readingTimeMinutes, autoExcerpt };
}

function hashApiKey(secret: string): string {
  return crypto.createHash("sha256").update(secret).digest("hex");
}

function getBaseUrl(req: Request): string {
  if (process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL)) {
    try {
      return new URL(process.env.APP_URL).origin;
    } catch {
      // fall through
    }
  }
  const rawProto = ((req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https").toLowerCase();
  const proto = rawProto === "http" || rawProto === "https" ? rawProto : "https";
  const rawHost = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim() || req.get("host") || "localhost:3000";
  const host = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost) ? rawHost : "localhost:3000";
  return `${proto}://${host}`;
}

function sanitizeKeyForClient(k: StoredApiKeyRecord): CmsApiKey {
  const { keyHash: _h, ownerId: _o, ...safe } = k;
  return safe;
}

function sanitizeEntryForPublicApi(entry: StoredCmsEntryRecord, baseUrl: string, includeContent: boolean) {
  const base: Record<string, any> = {
    id: entry.id,
    documentId: entry.documentId,
    slug: entry.slug,
    title: entry.title,
    subtitle: entry.subtitle || null,
    excerpt: entry.excerpt,
    collection: entry.collection,
    featured: entry.featured,
    coverImage: entry.coverImage || null,
    author: {
      name: entry.authorName,
      role: entry.authorRole || null,
    },
    tags: entry.tags,
    readingTimeMinutes: entry.readingTimeMinutes,
    wordCount: entry.wordCount,
    publishedAt: entry.publishedAt || entry.createdAt,
    updatedAt: entry.updatedAt,
    seo: {
      title: entry.seoTitle || entry.title,
      description: entry.seoDescription || entry.excerpt,
      canonicalUrl: entry.canonicalUrl || `${baseUrl}/api/v1/posts/${entry.slug}`,
    },
    apiUrl: `${baseUrl}/api/v1/posts/${entry.slug}`,
    markdownUrl: `${baseUrl}/api/v1/posts/${entry.slug}?format=markdown`,
  };

  if (includeContent) {
    base.toc = entry.toc;
    base.markdown = entry.markdown;
    base.blocks = entry.blocks;
  }

  return base;
}

function formatEntryAsFrontmatterMarkdown(entry: StoredCmsEntryRecord): string {
  const tagsYaml = entry.tags.length > 0 ? `\n${entry.tags.map((t) => `  - ${JSON.stringify(t)}`).join("\n")}` : " []";
  return [
    "---",
    `id: ${JSON.stringify(entry.id)}`,
    `slug: ${JSON.stringify(entry.slug)}`,
    `title: ${JSON.stringify(entry.title)}`,
    entry.subtitle ? `subtitle: ${JSON.stringify(entry.subtitle)}` : null,
    `collection: ${JSON.stringify(entry.collection)}`,
    `excerpt: ${JSON.stringify(entry.excerpt)}`,
    `author: ${JSON.stringify(entry.authorName)}`,
    entry.coverImage ? `coverImage: ${JSON.stringify(entry.coverImage)}` : null,
    `featured: ${entry.featured}`,
    `readingTimeMinutes: ${entry.readingTimeMinutes}`,
    `wordCount: ${entry.wordCount}`,
    `publishedAt: ${JSON.stringify(entry.publishedAt || entry.createdAt)}`,
    `updatedAt: ${JSON.stringify(entry.updatedAt)}`,
    `tags:${tagsYaml}`,
    "---",
    "",
    entry.markdown || "",
    "",
  ]
    .filter((line) => line !== null)
    .join("\n");
}

function escapeXml(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function allowedCollectionsForScopes(scopes: CmsApiScope[]): Set<CmsCollection> {
  if (scopes.includes("content:read")) {
    return new Set<CmsCollection>(["blog", "research", "case-study", "changelog"]);
  }
  const set = new Set<CmsCollection>();
  if (scopes.includes("blog:read")) {
    set.add("blog");
    set.add("changelog");
  }
  if (scopes.includes("research:read")) {
    set.add("research");
    set.add("case-study");
  }
  return set;
}

export function registerCmsRoutes(app: Express, options: RegisterCmsOptions): void {
  const { requireAuth, isDeveloperAccount, getSupabaseServerClient } = options;

  const requireDeveloper = (req: CmsAuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!isDeveloperAccount(req.authUser?.email)) {
      return res.status(403).json({
        error: "Developer Pro preview required. CMS & API Console is currently restricted to developer accounts.",
      });
    }
    if (!isHostedStudioOwner(req.authUser?.id)) {
      return res.status(403).json({ error: "Hosted CMS is restricted to its designated workspace owner.", code: "STUDIO_OWNER_REQUIRED" });
    }
    return next();
  };

  // =========================================================================
  // 1. DEVELOPER CMS MANAGEMENT API (/api/cms/*)
  // =========================================================================

  app.get("/api/cms/overview", requireAuth, requireDeveloper, async (req: CmsAuthenticatedRequest, res: Response) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      await hydrateFromSupabaseOnce(sb);
      const store = loadLocalStore();

      const entries = [...store.entries].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      const apiKeys = [...store.apiKeys]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map(sanitizeKeyForClient);

      const publishedEntries = entries.filter((e) => e.status === "published");
      const draftEntries = entries.filter((e) => e.status === "draft");
      const totalApiRequests = store.apiKeys.reduce((acc, k) => acc + (k.requestCount || 0), 0);

      return res.json({
        entries: entries.map(({ ownerId: _o, ...rest }) => rest),
        apiKeys,
        recentRequests: store.recentRequests.slice(0, 40),
        stats: {
          totalEntries: entries.length,
          publishedEntries: publishedEntries.length,
          draftEntries: draftEntries.length,
          blogCount: entries.filter((e) => e.collection === "blog").length,
          researchCount: entries.filter((e) => e.collection === "research").length,
          caseStudyCount: entries.filter((e) => e.collection === "case-study").length,
          changelogCount: entries.filter((e) => e.collection === "changelog").length,
          activeApiKeys: apiKeys.filter((k) => k.isActive).length,
          totalApiRequests,
        },
        apiBaseUrl: `${getBaseUrl(req)}/api/v1`,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to load CMS overview." });
    }
  });

  app.post("/api/cms/entries/publish", requireAuth, requireDeveloper, async (req: CmsAuthenticatedRequest, res: Response) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      await hydrateFromSupabaseOnce(sb);
      const store = loadLocalStore();
      const ownerId = req.authUser?.id || "developer";

      const {
        documentId,
        workspaceId,
        title,
        subtitle,
        slug: requestedSlug,
        excerpt,
        collection = "blog",
        status = "published",
        featured = false,
        coverImage,
        authorName,
        authorRole,
        tags,
        seoTitle,
        seoDescription,
        canonicalUrl,
        blocks = [],
        sourceUpdatedAt,
      } = req.body || {};

      if (!documentId || !title || !String(title).trim()) {
        return res.status(400).json({ error: "Fields 'documentId' and 'title' are required to publish to CMS." });
      }

      const cleanCollection: CmsCollection = VALID_COLLECTIONS.has(collection) ? collection : "blog";
      const cleanStatus: CmsEntryStatus = VALID_STATUSES.has(status) ? status : "published";
      const compiled = compileBlocksForCms(Array.isArray(blocks) ? blocks : [], String(title).trim());

      const existingIdx = store.entries.findIndex((e) => e.documentId === String(documentId));
      const existing = existingIdx >= 0 ? store.entries[existingIdx] : null;

      let candidateSlug = slugifyText(requestedSlug || existing?.slug || String(title));
      const slugConflict = (s: string) =>
        store.entries.some((e) => e.slug === s && e.documentId !== String(documentId));
      if (slugConflict(candidateSlug)) {
        candidateSlug = `${candidateSlug}-${crypto.randomBytes(2).toString("hex")}`;
      }

      const now = new Date().toISOString();
      const cleanTags = Array.isArray(tags)
        ? Array.from(new Set(tags.map((t: any) => String(t || "").trim()).filter(Boolean))).slice(0, 16)
        : [];

      const sanitizeSafeCmsUrl = (val: unknown): { valid: boolean; value?: string } => {
        if (typeof val !== "string" || !val.trim()) return { valid: true, value: undefined };
        const trimmed = val.trim();
        if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return { valid: true, value: trimmed };
        try {
          const parsed = new URL(trimmed);
          if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return { valid: true, value: trimmed };
          }
        } catch {}
        return { valid: false };
      };

      const cleanCoverImage = sanitizeSafeCmsUrl(coverImage);
      const cleanCanonicalUrl = sanitizeSafeCmsUrl(canonicalUrl);
      if (!cleanCoverImage.valid || !cleanCanonicalUrl.valid) {
        return res.status(400).json({ error: "URLs must use http://, https://, or a safe relative path." });
      }

      const record: StoredCmsEntryRecord = {
        id: existing?.id || `cms_${crypto.randomBytes(8).toString("hex")}`,
        ownerId,
        documentId: String(documentId),
        workspaceId: workspaceId ? String(workspaceId) : existing?.workspaceId,
        slug: candidateSlug,
        title: String(title).trim(),
        subtitle: typeof subtitle === "string" && subtitle.trim() ? subtitle.trim() : undefined,
        excerpt: typeof excerpt === "string" && excerpt.trim() ? excerpt.trim() : compiled.autoExcerpt,
        collection: cleanCollection,
        status: cleanStatus,
        featured: Boolean(featured),
        coverImage: cleanCoverImage.value,
        authorName:
          typeof authorName === "string" && authorName.trim()
            ? authorName.trim()
            : existing?.authorName || req.authUser?.email?.split("@")[0] || "Author",
        authorRole: typeof authorRole === "string" && authorRole.trim() ? authorRole.trim() : undefined,
        tags: cleanTags,
        seoTitle: typeof seoTitle === "string" && seoTitle.trim() ? seoTitle.trim() : undefined,
        seoDescription:
          typeof seoDescription === "string" && seoDescription.trim() ? seoDescription.trim() : undefined,
        canonicalUrl: cleanCanonicalUrl.value,
        wordCount: compiled.wordCount,
        readingTimeMinutes: compiled.readingTimeMinutes,
        toc: compiled.toc,
        markdown: compiled.markdown,
        blocks: Array.isArray(blocks) ? blocks : [],
        publishedAt:
          cleanStatus === "published" ? existing?.publishedAt || now : existing?.publishedAt || null,
        sourceUpdatedAt: sourceUpdatedAt || now,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      if (existingIdx >= 0) {
        store.entries[existingIdx] = record;
      } else {
        store.entries.unshift(record);
      }

      saveLocalStore(store);
      await mirrorEntryToSupabase(sb, record);
      broadcastPublicCatalogEvent(
        "cms:published",
        record.status === "published"
          ? `Published "${record.title}" to ${record.collection}`
          : `Updated CMS entry "${record.title}"`
      );

      const { ownerId: _o, ...safeEntry } = record;
      return res.status(existing ? 200 : 201).json({ entry: safeEntry });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to publish document to CMS." });
    }
  });

  app.patch("/api/cms/entries/:id", requireAuth, requireDeveloper, async (req: CmsAuthenticatedRequest, res: Response) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      await hydrateFromSupabaseOnce(sb);
      const store = loadLocalStore();
      const idx = store.entries.findIndex((e) => e.id === req.params.id);
      if (idx < 0) return res.status(404).json({ error: "CMS entry not found." });

      const current = store.entries[idx];
      const patch = req.body || {};
      const now = new Date().toISOString();

      let nextSlug = current.slug;
      if (typeof patch.slug === "string" && patch.slug.trim()) {
        const candidate = slugifyText(patch.slug);
        if (store.entries.some((e) => e.slug === candidate && e.id !== current.id)) {
          return res.status(409).json({ error: `Slug "${candidate}" is already in use by another CMS entry.` });
        }
        nextSlug = candidate;
      }

      const nextStatus: CmsEntryStatus =
        patch.status && VALID_STATUSES.has(patch.status) ? patch.status : current.status;
      const nextCollection: CmsCollection =
        patch.collection && VALID_COLLECTIONS.has(patch.collection) ? patch.collection : current.collection;

      let compiledPatch: Partial<StoredCmsEntryRecord> = {};
      if (Array.isArray(patch.blocks)) {
        const compiled = compileBlocksForCms(patch.blocks, patch.title || current.title);
        compiledPatch = {
          blocks: patch.blocks,
          markdown: compiled.markdown,
          toc: compiled.toc,
          wordCount: compiled.wordCount,
          readingTimeMinutes: compiled.readingTimeMinutes,
          sourceUpdatedAt: patch.sourceUpdatedAt || now,
        };
      }

      const sanitizeSafeCmsUrl = (val: unknown): { valid: boolean; value?: string } => {
        if (typeof val !== "string" || !val.trim()) return { valid: true, value: undefined };
        const trimmed = val.trim();
        if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return { valid: true, value: trimmed };
        try {
          const parsed = new URL(trimmed);
          if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return { valid: true, value: trimmed };
          }
        } catch {}
        return { valid: false };
      };

      let nextCoverImage = current.coverImage;
      if (typeof patch.coverImage === "string") {
        const checked = sanitizeSafeCmsUrl(patch.coverImage);
        if (!checked.valid) {
          return res.status(400).json({ error: "coverImage must use http://, https://, or a safe relative path." });
        }
        nextCoverImage = checked.value;
      }

      let nextCanonicalUrl = current.canonicalUrl;
      if (typeof patch.canonicalUrl === "string") {
        const checked = sanitizeSafeCmsUrl(patch.canonicalUrl);
        if (!checked.valid) {
          return res.status(400).json({ error: "canonicalUrl must use http://, https://, or a safe relative path." });
        }
        nextCanonicalUrl = checked.value;
      }

      const updated: StoredCmsEntryRecord = {
        ...current,
        ...compiledPatch,
        slug: nextSlug,
        title: typeof patch.title === "string" && patch.title.trim() ? patch.title.trim() : current.title,
        subtitle: typeof patch.subtitle === "string" ? patch.subtitle.trim() || undefined : current.subtitle,
        excerpt: typeof patch.excerpt === "string" ? patch.excerpt.trim() : current.excerpt,
        collection: nextCollection,
        status: nextStatus,
        featured: typeof patch.featured === "boolean" ? patch.featured : current.featured,
        coverImage: nextCoverImage,
        authorName:
          typeof patch.authorName === "string" && patch.authorName.trim()
            ? patch.authorName.trim()
            : current.authorName,
        authorRole: typeof patch.authorRole === "string" ? patch.authorRole.trim() || undefined : current.authorRole,
        tags: Array.isArray(patch.tags)
          ? Array.from(new Set<string>(patch.tags.map((t: unknown) => String(t || "").trim()).filter(Boolean))).slice(0, 16)
          : current.tags,
        seoTitle: typeof patch.seoTitle === "string" ? patch.seoTitle.trim() || undefined : current.seoTitle,
        seoDescription:
          typeof patch.seoDescription === "string" ? patch.seoDescription.trim() || undefined : current.seoDescription,
        canonicalUrl: nextCanonicalUrl,
        publishedAt:
          nextStatus === "published" ? current.publishedAt || now : current.publishedAt || null,
        updatedAt: now,
      };

      store.entries[idx] = updated;
      saveLocalStore(store);
      await mirrorEntryToSupabase(sb, updated);
      broadcastPublicCatalogEvent(
        "cms:updated",
        `Updated "${updated.title}" (${updated.status})`
      );

      const { ownerId: _o, ...safeEntry } = updated;
      return res.json({ entry: safeEntry });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to update CMS entry." });
    }
  });

  app.delete("/api/cms/entries/:id", requireAuth, requireDeveloper, async (req: CmsAuthenticatedRequest, res: Response) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      await hydrateFromSupabaseOnce(sb);
      const store = loadLocalStore();
      const existing = store.entries.find((e) => e.id === req.params.id);
      if (!existing) return res.status(404).json({ error: "CMS entry not found." });

      store.entries = store.entries.filter((e) => e.id !== req.params.id);
      saveLocalStore(store);
      await deleteEntryFromSupabase(sb, existing.id, existing.ownerId);
      broadcastPublicCatalogEvent("cms:deleted", `Removed "${existing.title}" from CMS`);

      return res.json({ deleted: true, id: req.params.id });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to remove CMS entry." });
    }
  });

  app.get("/api/cms/keys", requireAuth, requireDeveloper, async (req: CmsAuthenticatedRequest, res: Response) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      await hydrateFromSupabaseOnce(sb);
      const store = loadLocalStore();
      return res.json({
        apiKeys: store.apiKeys
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .map(sanitizeKeyForClient),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to load API keys." });
    }
  });

  app.post("/api/cms/keys", requireAuth, requireDeveloper, async (req: CmsAuthenticatedRequest, res: Response) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      await hydrateFromSupabaseOnce(sb);
      const store = loadLocalStore();
      const ownerId = req.authUser?.id || "developer";

      const { name, scopes, allowedOrigins } = req.body || {};
      const cleanName = typeof name === "string" && name.trim() ? name.trim().slice(0, 80) : "External App Key";
      if (scopes !== undefined && (!Array.isArray(scopes) || !scopes.length || scopes.some((scope: any) => !VALID_SCOPES.has(scope)))) {
        return res.status(400).json({ error: "Choose valid API key scopes." });
      }
      const finalScopes: CmsApiScope[] = Array.isArray(scopes) ? Array.from(new Set(scopes as CmsApiScope[])) : ["content:read"];
      const cleanOrigins: string[] = Array.isArray(allowedOrigins)
        ? allowedOrigins
            .map((o: any) => String(o || "").trim().replace(/\/+$/, ""))
            .filter(Boolean)
            .slice(0, 20)
        : [];

      const randomSecret = crypto.randomBytes(24).toString("base64url");
      const rawKey = `jl_live_${randomSecret}`;
      const keyPrefix = rawKey.slice(0, 14);
      const lastFour = rawKey.slice(-4);
      const now = new Date().toISOString();

      const keyRecord: StoredApiKeyRecord = {
        id: `key_${crypto.randomBytes(8).toString("hex")}`,
        ownerId,
        name: cleanName,
        keyPrefix,
        lastFour,
        keyHash: hashApiKey(rawKey),
        scopes: finalScopes,
        allowedOrigins: cleanOrigins,
        requestCount: 0,
        lastUsedAt: null,
        createdAt: now,
        revokedAt: null,
        isActive: true,
      };

      store.apiKeys.unshift(keyRecord);
      saveLocalStore(store);
      await mirrorApiKeyToSupabase(sb, keyRecord);
      broadcastPublicCatalogEvent(
        "apikey:created",
        `Provisioned API key "${keyRecord.name}" (${keyRecord.keyPrefix}••••${keyRecord.lastFour})`
      );

      return res.status(201).json({
        apiKey: sanitizeKeyForClient(keyRecord),
        secretKey: rawKey,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to generate API key." });
    }
  });

  app.delete("/api/cms/keys/:id", requireAuth, requireDeveloper, async (req: CmsAuthenticatedRequest, res: Response) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      await hydrateFromSupabaseOnce(sb);
      const store = loadLocalStore();
      const idx = store.apiKeys.findIndex((k) => k.id === req.params.id);
      if (idx < 0) return res.status(404).json({ error: "API key not found." });

      const now = new Date().toISOString();
      store.apiKeys[idx] = {
        ...store.apiKeys[idx],
        revokedAt: now,
        isActive: false,
      };
      saveLocalStore(store);
      await mirrorApiKeyToSupabase(sb, store.apiKeys[idx]);
      broadcastPublicCatalogEvent(
        "apikey:revoked",
        `Revoked API key "${store.apiKeys[idx].name}"`
      );

      return res.json({ revoked: true, apiKey: sanitizeKeyForClient(store.apiKeys[idx]) });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to revoke API key." });
    }
  });

  // =========================================================================
  // 2. PUBLIC EXTERNAL APP CONTENT DELIVERY API v1 (/api/v1/*)
  // =========================================================================

  const v1Router = express.Router();

  const v1RateLimiter = distributedRateLimit("cmsRoutes:v1RateLimiter", {
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Rate limit exceeded (120 requests/minute). Please back off and retry." },
  });

  // Permissive CORS for third-party web apps, portfolios, blogs & research portals
  v1Router.use((req: Request, res: Response, next: NextFunction) => {
    const reqOrigin = req.headers.origin;
    res.setHeader("Access-Control-Allow-Origin", reqOrigin || "*");
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, X-API-Key, Content-Type, Accept");
    res.setHeader("Access-Control-Expose-Headers", "X-RateLimit-Limit, X-RateLimit-Remaining, X-JottingLabs-API-Version");
    res.setHeader("X-JottingLabs-API-Version", "1.0");
    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    return next();
  });

  const streamConnectLimiter = distributedRateLimit("cmsRoutes:streamConnectLimiter", {
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many stream connection attempts. Please retry shortly." },
  });

  // Real-time Server-Sent Events stream (bounded by connection rate limit & max concurrent clients)
  v1Router.get("/stream", streamConnectLimiter, async (req: Request, res: Response) => {
    if (publicApiSseClients.size >= 100) {
      return res.status(503).json({ error: "Public event stream capacity reached. Please retry later." });
    }
    const sb = getSupabaseServerClient();
    await hydrateFromSupabaseOnce(sb);

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    publicApiSseClients.add(res);

    const initialPayload = JSON.stringify(buildPublicCatalogSnapshot());
    res.write(`event: catalog\ndata: ${initialPayload}\n\n`);

    const keepAliveTimer = setInterval(() => {
      try {
        res.write(`: keepalive ${Date.now()}\n\n`);
      } catch {
        clearInterval(keepAliveTimer);
        publicApiSseClients.delete(res);
      }
    }, 25_000);

    req.on("close", () => {
      clearInterval(keepAliveTimer);
      publicApiSseClients.delete(res);
    });
  });

  // Public Discovery: Sanitized Live Catalog Snapshot (no secrets, no drafts)
  v1Router.get("/public-catalog", async (_req: Request, res: Response) => {
    const sb = getSupabaseServerClient();
    await hydrateFromSupabaseOnce(sb);
    res.setHeader("Cache-Control", "no-cache");
    return res.json(buildPublicCatalogSnapshot());
  });

  v1Router.use(v1RateLimiter);

  interface V1Request extends Request {
    apiKeyRecord?: StoredApiKeyRecord;
    v1StartMs?: number;
  }

  const recordV1Request = (req: V1Request, status: number) => {
    const store = loadLocalStore();
    const latencyMs = Math.max(1, Date.now() - (req.v1StartMs || Date.now()));
    const logItem: CmsApiRequestLog = {
      id: `req_${crypto.randomBytes(5).toString("hex")}`,
      timestamp: new Date().toISOString(),
      method: req.method,
      path: `/api/v1${req.path}`,
      status,
      latencyMs,
      keyId: req.apiKeyRecord?.id,
      keyName: req.apiKeyRecord?.name,
      origin: (req.headers.origin as string) || undefined,
    };
    store.recentRequests = [logItem, ...store.recentRequests].slice(0, 100);
    saveLocalStore(store);
  };

  const requireV1ApiKey = async (req: V1Request, res: Response, next: NextFunction) => {
    req.v1StartMs = Date.now();
    const sb = getSupabaseServerClient();
    await hydrateFromSupabaseOnce(sb);
    const store = loadLocalStore();

    const authHeader = req.headers.authorization || "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const headerKey = typeof req.headers["x-api-key"] === "string" ? req.headers["x-api-key"].trim() : "";
    const queryKey = typeof req.query.api_key === "string" ? req.query.api_key.trim() : "";
    const providedKey = bearer || headerKey || queryKey;

    if (!providedKey) {
      recordV1Request(req, 401);
      return res.status(401).json({
        error: "Missing API key. Supply Authorization: Bearer <jl_live_...> or X-API-Key header.",
        docs: `${getBaseUrl(req)}/api/v1/openapi.json`,
      });
    }

    const hashed = hashApiKey(providedKey);
    const matched = store.apiKeys.find((k) => k.keyHash === hashed);
    if (!matched || !matched.isActive || matched.revokedAt) {
      recordV1Request(req, 401);
      return res.status(401).json({
        error: "Invalid or revoked JottingLabs API key.",
      });
    }

    // Optional per-key Allowed Origins enforcement
    const reqOrigin = (req.headers.origin || "").replace(/\/+$/, "");
    if (matched.allowedOrigins.length > 0 && reqOrigin) {
      const originAllowed = matched.allowedOrigins.some(
        (allowed) => allowed === "*" || allowed.toLowerCase() === reqOrigin.toLowerCase()
      );
      if (!originAllowed) {
        recordV1Request(req, 403);
        return res.status(403).json({
          error: `Origin "${reqOrigin}" is not permitted by this API key's allowedOrigins policy.`,
        });
      }
    }

    matched.requestCount = (matched.requestCount || 0) + 1;
    matched.lastUsedAt = new Date().toISOString();
    req.apiKeyRecord = matched;
    saveLocalStore(store);
    mirrorApiKeyToSupabase(sb, matched).catch(() => {});

    res.on("finish", () => {
      recordV1Request(req, res.statusCode);
      const nowMs = Date.now();
      if (nowMs - lastRequestBroadcastAt > 1500) {
        lastRequestBroadcastAt = nowMs;
        broadcastPublicCatalogEvent(
          "api:request",
          `${req.method} /api/v1${req.path} (${res.statusCode})`
        );
      }
    });

    return next();
  };

  // Public Discovery: Health
  v1Router.get("/health", async (req: Request, res: Response) => {
    const sb = getSupabaseServerClient();
    await hydrateFromSupabaseOnce(sb);
    const store = loadLocalStore();
    const publishedCount = store.entries.filter((e) => e.status === "published").length;
    return res.json({
      status: "ok",
      service: "JottingLabs Content Delivery API",
      version: "1.0.0",
      publishedDocuments: publishedCount,
      collections: ["blog", "research", "case-study", "changelog"],
      openapi: `${getBaseUrl(req)}/api/v1/openapi.json`,
    });
  });

  // Public Discovery: OpenAPI 3.1 Specification
  v1Router.get("/openapi.json", (req: Request, res: Response) => {
    const baseUrl = getBaseUrl(req);
    return res.json({
      openapi: "3.1.0",
      info: {
        title: "JottingLabs Content Delivery API",
        version: "1.0.0",
        description:
          "Headless CMS API for integrating JottingLabs project documents, blog posts, research findings, case studies, and changelogs into external websites and applications.",
      },
      servers: [{ url: `${baseUrl}/api/v1`, description: "Live JottingLabs API v1" }],
      components: {
        securitySchemes: {
          BearerAuth: { type: "http", scheme: "bearer", bearerFormat: "jl_live_key" },
          ApiKeyHeader: { type: "apiKey", in: "header", name: "X-API-Key" },
        },
      },
      security: [{ BearerAuth: [] }, { ApiKeyHeader: [] }],
      paths: {
        "/health": {
          get: {
            summary: "API health & capability discovery",
            security: [],
            responses: { "200": { description: "Healthy API status" } },
          },
        },
        "/public-catalog": {
          get: {
            summary: "Public real-time catalog of published counts, latest published slugs, and masked active key channels",
            security: [],
            responses: { "200": { description: "Sanitized public API catalog snapshot" } },
          },
        },
        "/stream": {
          get: {
            summary: "Server-Sent Events (SSE) real-time stream for API key provisioning and CMS publish events",
            security: [],
            responses: { "200": { description: "text/event-stream catalog updates" } },
          },
        },
        "/posts": {
          get: {
            summary: "List published blog posts and research findings",
            parameters: [
              { name: "collection", in: "query", schema: { type: "string", enum: ["all", "blog", "research", "case-study", "changelog"] } },
              { name: "tag", in: "query", schema: { type: "string" } },
              { name: "featured", in: "query", schema: { type: "boolean" } },
              { name: "search", in: "query", schema: { type: "string" } },
              { name: "sort", in: "query", schema: { type: "string", enum: ["published_desc", "published_asc", "updated_desc", "title_asc"] } },
              { name: "limit", in: "query", schema: { type: "integer", default: 20, maximum: 100 } },
              { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
              { name: "include_content", in: "query", schema: { type: "boolean", default: false } },
            ],
            responses: { "200": { description: "Paginated published posts" } },
          },
        },
        "/posts/{slugOrId}": {
          get: {
            summary: "Fetch a single published post with full Markdown, TOC, and structured ContentBlocks",
            parameters: [
              { name: "slugOrId", in: "path", required: true, schema: { type: "string" } },
              { name: "format", in: "query", schema: { type: "string", enum: ["json", "markdown"], default: "json" } },
            ],
            responses: {
              "200": { description: "Full document payload (JSON or raw Markdown with YAML frontmatter)" },
              "404": { description: "Published post not found" },
            },
          },
        },
        "/collections": {
          get: { summary: "List CMS collections and published counts", responses: { "200": { description: "Collections summary" } } },
        },
        "/tags": {
          get: { summary: "List published tags with usage counts", responses: { "200": { description: "Tags summary" } } },
        },
        "/feed.json": {
          get: { summary: "JSON Feed 1.1 of published blog posts and research findings", responses: { "200": { description: "JSON Feed 1.1" } } },
        },
        "/rss.xml": {
          get: { summary: "RSS 2.0 XML syndication feed", responses: { "200": { description: "RSS 2.0 XML" } } },
        },
      },
    });
  });

  // List Published Posts
  v1Router.get("/posts", requireV1ApiKey, (req: V1Request, res: Response) => {
    const store = loadLocalStore();
    const baseUrl = getBaseUrl(req);
    const allowedCols = allowedCollectionsForScopes(req.apiKeyRecord?.scopes || ["content:read"]);

    const collectionParam = typeof req.query.collection === "string" ? req.query.collection.trim().toLowerCase() : "all";
    const tagParam = typeof req.query.tag === "string" ? req.query.tag.trim().toLowerCase() : "";
    const searchParam = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    const featuredParam = typeof req.query.featured === "string" ? req.query.featured.trim().toLowerCase() : "";
    const sortParam = typeof req.query.sort === "string" ? req.query.sort.trim() : "published_desc";
    const includeContent = String(req.query.include_content || "false").toLowerCase() === "true";
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || "20"), 10) || 20));
    const offset = Math.max(0, parseInt(String(req.query.offset || "0"), 10) || 0);

    let items = store.entries.filter((e) => e.status === "published" && allowedCols.has(e.collection));

    if (collectionParam && collectionParam !== "all") {
      items = items.filter((e) => e.collection === collectionParam);
    }
    if (tagParam) {
      items = items.filter((e) => e.tags.some((t) => t.toLowerCase() === tagParam));
    }
    if (featuredParam === "true") {
      items = items.filter((e) => e.featured);
    } else if (featuredParam === "false") {
      items = items.filter((e) => !e.featured);
    }
    if (searchParam) {
      items = items.filter(
        (e) =>
          e.title.toLowerCase().includes(searchParam) ||
          e.excerpt.toLowerCase().includes(searchParam) ||
          e.tags.some((t) => t.toLowerCase().includes(searchParam))
      );
    }

    items.sort((a, b) => {
      if (sortParam === "published_asc") {
        return new Date(a.publishedAt || a.createdAt).getTime() - new Date(b.publishedAt || b.createdAt).getTime();
      }
      if (sortParam === "updated_desc") {
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
      if (sortParam === "title_asc") {
        return a.title.localeCompare(b.title);
      }
      return new Date(b.publishedAt || b.createdAt).getTime() - new Date(a.publishedAt || a.createdAt).getTime();
    });

    const total = items.length;
    const paged = items.slice(offset, offset + limit);

    res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
    return res.json({
      data: paged.map((entry) => sanitizeEntryForPublicApi(entry, baseUrl, includeContent)),
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + paged.length < total,
      },
      meta: {
        apiVersion: "1.0",
        collection: collectionParam,
      },
    });
  });

  // Single Published Post (JSON or Raw Frontmatter Markdown)
  v1Router.get("/posts/:slugOrId", requireV1ApiKey, (req: V1Request, res: Response) => {
    const store = loadLocalStore();
    const baseUrl = getBaseUrl(req);
    const allowedCols = allowedCollectionsForScopes(req.apiKeyRecord?.scopes || ["content:read"]);
    const lookup = String(req.params.slugOrId || "").trim();

    const entry = store.entries.find(
      (e) =>
        e.status === "published" &&
        allowedCols.has(e.collection) &&
        (e.slug === lookup || e.id === lookup || e.documentId === lookup)
    );

    if (!entry) {
      return res.status(404).json({ error: `Published post "${lookup}" not found.` });
    }

    const format = String(req.query.format || "json").toLowerCase();
    res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=60");

    if (format === "markdown" || format === "md") {
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      return res.status(200).send(formatEntryAsFrontmatterMarkdown(entry));
    }

    return res.json({
      data: sanitizeEntryForPublicApi(entry, baseUrl, true),
    });
  });

  // Collections Summary
  v1Router.get("/collections", requireV1ApiKey, (req: V1Request, res: Response) => {
    const store = loadLocalStore();
    const allowedCols = allowedCollectionsForScopes(req.apiKeyRecord?.scopes || ["content:read"]);
    const published = store.entries.filter((e) => e.status === "published" && allowedCols.has(e.collection));

    const defs: Array<{ id: CmsCollection; name: string; description: string }> = [
      { id: "blog", name: "Blog Posts", description: "Engineering essays, tutorials, and product stories" },
      { id: "research", name: "Research Findings", description: "Technical papers, experiments, derivations, and notes" },
      { id: "case-study", name: "Case Studies", description: "Architecture deep dives and project breakdowns" },
      { id: "changelog", name: "Changelogs", description: "Release announcements and platform updates" },
    ];

    const data = defs
      .filter((d) => allowedCols.has(d.id))
      .map((d) => {
        const colItems = published.filter((e) => e.collection === d.id);
        return {
          ...d,
          count: colItems.length,
          latestPublishedAt: colItems[0]?.publishedAt || null,
        };
      });

    return res.json({ data });
  });

  // Tags Summary
  v1Router.get("/tags", requireV1ApiKey, (req: V1Request, res: Response) => {
    const store = loadLocalStore();
    const allowedCols = allowedCollectionsForScopes(req.apiKeyRecord?.scopes || ["content:read"]);
    const counts = new Map<string, number>();

    for (const e of store.entries) {
      if (e.status !== "published" || !allowedCols.has(e.collection)) continue;
      for (const tag of e.tags) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }

    const data = Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, slug: slugifyText(tag), count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

    return res.json({ data });
  });

  // JSON Feed 1.1
  v1Router.get("/feed.json", requireV1ApiKey, (req: V1Request, res: Response) => {
    const store = loadLocalStore();
    const baseUrl = getBaseUrl(req);
    const allowedCols = allowedCollectionsForScopes(req.apiKeyRecord?.scopes || ["content:read"]);
    const published = store.entries
      .filter((e) => e.status === "published" && allowedCols.has(e.collection))
      .sort((a, b) => new Date(b.publishedAt || b.createdAt).getTime() - new Date(a.publishedAt || a.createdAt).getTime())
      .slice(0, 50);

    res.setHeader("Content-Type", "application/feed+json; charset=utf-8");
    return res.json({
      version: "https://jsonfeed.org/version/1.1",
      title: "JottingLabs Publications",
      home_page_url: baseUrl,
      feed_url: `${baseUrl}/api/v1/feed.json`,
      description: "Published blog posts and research findings authored in JottingLabs.",
      items: published.map((e) => ({
        id: e.id,
        url: e.canonicalUrl || `${baseUrl}/api/v1/posts/${e.slug}`,
        title: e.title,
        summary: e.excerpt,
        content_text: e.markdown,
        image: e.coverImage || undefined,
        date_published: e.publishedAt || e.createdAt,
        date_modified: e.updatedAt,
        authors: [{ name: e.authorName }],
        tags: [e.collection, ...e.tags],
      })),
    });
  });

  // RSS 2.0 XML Feed
  v1Router.get("/rss.xml", requireV1ApiKey, (req: V1Request, res: Response) => {
    const store = loadLocalStore();
    const baseUrl = getBaseUrl(req);
    const allowedCols = allowedCollectionsForScopes(req.apiKeyRecord?.scopes || ["content:read"]);
    const published = store.entries
      .filter((e) => e.status === "published" && allowedCols.has(e.collection))
      .sort((a, b) => new Date(b.publishedAt || b.createdAt).getTime() - new Date(a.publishedAt || a.createdAt).getTime())
      .slice(0, 50);

    const itemsXml = published
      .map(
        (e) => `    <item>
      <guid isPermaLink="false">${escapeXml(e.id)}</guid>
      <title>${escapeXml(e.title)}</title>
      <link>${escapeXml(e.canonicalUrl || `${baseUrl}/api/v1/posts/${e.slug}`)}</link>
      <description>${escapeXml(e.excerpt)}</description>
      <category>${escapeXml(e.collection)}</category>
      <pubDate>${new Date(e.publishedAt || e.createdAt).toUTCString()}</pubDate>
    </item>`
      )
      .join("\n");

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>JottingLabs Publications</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>Published blog posts and research findings from JottingLabs.</description>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${itemsXml}
  </channel>
</rss>`;

    res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
    return res.status(200).send(xml);
  });

  app.use("/api/v1", v1Router);
}

// ============================================================================
// Admin Operations Console Governance Hooks
// ============================================================================

export function getCmsAdminSnapshot() {
  const store = loadLocalStore();
  const entries = store.entries
    .slice()
    .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt))
    .map((e) => ({
      id: e.id,
      title: e.title,
      slug: e.slug,
      collection: e.collection,
      status: e.status,
      authorName: e.authorName,
      updatedAt: e.updatedAt || e.createdAt,
      publishedAt: e.publishedAt || null,
    }));

  const apiKeys = store.apiKeys
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((k) => ({
      id: k.id,
      name: k.name,
      maskedKey: `${k.keyPrefix}••••${k.lastFour}`,
      scopes: k.scopes,
      isActive: Boolean(k.isActive && !k.revokedAt),
      requestCount: k.requestCount || 0,
      createdAt: k.createdAt,
      lastUsedAt: k.lastUsedAt || null,
    }));

  return {
    totalEntries: entries.length,
    publishedEntries: entries.filter((e) => e.status === "published").length,
    draftEntries: entries.filter((e) => e.status === "draft").length,
    archivedEntries: entries.filter((e) => e.status === "archived").length,
    activeApiKeys: apiKeys.filter((k) => k.isActive).length,
    entries,
    apiKeys,
  };
}

export function adminUpdateCmsEntryStatus(
  entryId: string,
  status: CmsEntryStatus
): { ok: boolean; title?: string } {
  if (!VALID_STATUSES.has(status)) return { ok: false };
  const store = loadLocalStore();
  const target = store.entries.find((e) => e.id === entryId);
  if (!target) return { ok: false };
  target.status = status;
  target.updatedAt = new Date().toISOString();
  if (status === "published" && !target.publishedAt) {
    target.publishedAt = new Date().toISOString();
  }
  saveLocalStore(store);
  broadcastPublicCatalogEvent("cms:updated", `Admin updated "${target.title}" to ${status}`);
  return { ok: true, title: target.title };
}

export function adminRevokeCmsKey(keyId: string): { ok: boolean; name?: string } {
  const store = loadLocalStore();
  const target = store.apiKeys.find((k) => k.id === keyId);
  if (!target) return { ok: false };
  target.isActive = false;
  target.revokedAt = new Date().toISOString();
  saveLocalStore(store);
  broadcastPublicCatalogEvent("apikey:revoked", `Admin revoked CMS key "${target.name}"`);
  return { ok: true, name: target.name };
}

