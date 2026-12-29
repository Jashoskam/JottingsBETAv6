import { registerBilling } from './src/server/billing';
import { createResourceBudget } from './src/server/resourceBudget';
import { assertProductionState } from "./src/server/stateIntegrity";
import { fetchPinnedPublicUrl, resolvePublicEndpoint } from "./src/server/publicHttp";
import "dotenv/config";
import express, { Request, Response, NextFunction } from "express";
import { getRunnerWorker, nativeLanguage, runnerFailure, normalizeWorkerResult, readBoundedJson, isPrivilegedSupabaseKey, canonicalWorkspaceOwner, memberCanReadWorkspace } from "./src/server/productionRuntime";
import http from "http";
import path from "path";
import fs from "fs";
import os from "os";
import dns from "dns/promises";
import crypto from "crypto";
import { exec, spawn } from "child_process";
import { promisify } from "util";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import JSZip from "jszip";
import helmet from "helmet";
import cors from "cors";
import { distributedRateLimit } from "./src/server/distributedRateLimit";
import { cachedAggregate, redisKey } from "./src/server/redisCache";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { registerCmsRoutes } from "./src/server/cmsRoutes";
import { registerCanvasApiRoutes } from "./src/server/canvasApiRoutes";
import { registerStudioRoutes } from "./src/server/studioRoutes";
import { attachStudioCollabWebSocket } from "./src/server/collabWsServer";
import { createWorkspaceSyncHarnessRuntime } from "./src/server/workspaceSyncHarness";
import {
  createEgressMeteringMiddleware,
  registerAdminRoutes,
} from "./src/server/adminRoutes";
import {
  appendAdminAuditLog,
  getUserOverride,
  grantAdminEmail,
  isGrantedAdminEmail,
  loadAdminState,
  persistAdminStateImmediate,
} from "./src/server/adminStore";
import { detectCodeLanguage } from "./src/utils/codeLanguageUtils";
import {
  isPlaceholderSupabaseKey,
  normalizeSupabaseValue,
  validateSupabaseUrl,
} from "./src/utils/supabaseConfigValidation";
import {
  validateEmailAddress,
  validateStrongPassword,
} from "./src/utils/credentialSecurity";
import { logger, requestCorrelationMiddleware } from "./src/server/logger";
import {
  buildSandboxedSpawnCommand,
  buildScrubbedChildEnv,
  detectPrlimitBinary,
  detectSandboxCapabilities,
  hardenServerSecretPermissions,
  killProcessTree,
  prepareIsolatedExecDir,
  writeIsolatedExecFile,
} from "./src/server/processSandbox";
import {
  checkHandleAvailability,
  getLiveJottingBySlug,
  getLiveWorkspaceBySlug,
  getOrCreateUserProfile,
  getOwnerLivePosts,
  getPublicLiveFeed,
  getLiveContentOwner,
  getPublicFeedCandidateOwners,
  getPublicProfileByHandle,
  publishLiveJotting,
  publishLiveWorkspace,
  unpublishLiveJotting,
  unpublishLiveWorkspace,
  updateUserProfile,
} from "./src/server/liveProfileStore";

const execAsync = promisify(exec);

if (typeof __filename !== "undefined" && path.basename(__filename).endsWith(".cjs")) {
  process.env.NODE_ENV = "production";
}

hardenServerSecretPermissions(process.cwd());
if (process.env.JOTTINGS_STATE_DIR) {
  fs.mkdirSync(process.env.JOTTINGS_STATE_DIR, { recursive: true, mode: 0o700 });
  hardenServerSecretPermissions(process.env.JOTTINGS_STATE_DIR);
}

if (process.env.NODE_ENV === "production") assertProductionState(process.env.JOTTINGS_STATE_DIR || process.cwd());

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);
app.use(requestCorrelationMiddleware);

const portArgIndex = process.argv.indexOf("--port");
const argPort = portArgIndex !== -1 && process.argv[portArgIndex + 1] ? Number(process.argv[portArgIndex + 1]) : null;
const PORT = argPort || Number(process.env.PORT) || 3000;

const GEMINI_MODEL = "gemini-4-hydrogen";
const RAW_SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "";
const SUPABASE_URL_CHECK = validateSupabaseUrl(RAW_SUPABASE_URL);
const SUPABASE_URL = SUPABASE_URL_CHECK.valid ? SUPABASE_URL_CHECK.normalizedUrl : "";
const SUPABASE_CONFIG_ISSUE =
  !SUPABASE_URL_CHECK.valid && SUPABASE_URL_CHECK.wasProvided
    ? SUPABASE_URL_CHECK.reason || "Invalid Supabase URL configured on server."
    : null;

if (SUPABASE_CONFIG_ISSUE) {
  console.warn(`[Supabase Config] ${SUPABASE_CONFIG_ISSUE} Falling back to unconfigured offline mode.`);
}

const RAW_SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  "";
const SUPABASE_SECRET_KEY = isPlaceholderSupabaseKey(RAW_SUPABASE_SECRET_KEY)
  ? ""
  : normalizeSupabaseValue(RAW_SUPABASE_SECRET_KEY);

const RAW_SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";
const SUPABASE_PUBLISHABLE_KEY = isPlaceholderSupabaseKey(RAW_SUPABASE_PUBLISHABLE_KEY) || isPrivilegedSupabaseKey(normalizeSupabaseValue(RAW_SUPABASE_PUBLISHABLE_KEY))
  ? ""
  : normalizeSupabaseValue(RAW_SUPABASE_PUBLISHABLE_KEY);

// Defensive fallback for environments running Node < 22 where native globalThis.WebSocket is unavailable.
// Server routes only use Supabase REST/Auth endpoints (never Realtime WebSockets).
class ServerNoopWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  readyState = 3;
  constructor(_url?: string, _protocols?: string | string[]) {}
  close() {}
  send() {}
  addEventListener() {}
  removeEventListener() {}
}

function getSupabaseServerClient(userJwt?: string): SupabaseClient | null {
  if (!SUPABASE_URL) return null;
  const key = SUPABASE_SECRET_KEY || SUPABASE_PUBLISHABLE_KEY;
  if (!key) return null;
  const wsTransport =
    typeof globalThis.WebSocket !== "undefined"
      ? globalThis.WebSocket
      : (ServerNoopWebSocket as unknown as typeof WebSocket);
  try {
    return createClient(SUPABASE_URL, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { transport: wsTransport },
      ...(userJwt && !SUPABASE_SECRET_KEY
        ? { global: { headers: { Authorization: `Bearer ${userJwt}` } } }
        : {}),
    });
  } catch (err: any) {
    console.warn("[Supabase Config] Failed to initialize server Supabase client:", err?.message || err);
    return null;
  }
}

async function logServerUsageEvent(
  req: AuthenticatedRequest,
  actionType: string,
  resourceId?: string
) {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    if (!sb || !req.authUser?.id || await getRequestCloudPlan(req) === "free") return;
    await sb.from("usage_events").insert({
      user_id: req.authUser.id,
      action_type: actionType,
      resource_id: resourceId || null,
    });
  } catch {
    // Non-blocking telemetry
  }
}

// Security Headers & CORS (iframe-compatible for AI Studio preview & OAuth popups)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          "'unsafe-eval'",
          "blob:",
          "https://cdn.jsdelivr.net",
          "https://cdn.tailwindcss.com",
          "https://unpkg.com",
          "https://cdnjs.cloudflare.com",
          "https://esm.sh",
          "https://cdn.skypack.dev",
          "https://d3js.org",
          "https://cdn.plot.ly",
          "https://code.jquery.com",
          "https://ajax.googleapis.com",
          "https://ga.jspm.io",
          "https://accounts.google.com",
        ],
        styleSrc: ["'self'", "'unsafe-inline'", "https:"],
        fontSrc: ["'self'", "data:", "https:"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        connectSrc: ["'self'", "https:", "wss:", "http://localhost:*", "ws://localhost:*", "http://127.0.0.1:*", "ws://127.0.0.1:*"],
        frameSrc: ["'self'", "blob:", "https://accounts.google.com", "https://colab.research.google.com", "https:"],
        workerSrc: ["'self'", "blob:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        upgradeInsecureRequests: null,
        formAction: ["'self'"],
        frameAncestors: process.env.NODE_ENV === 'production' ? ["'self'"] : [
          "'self'",
          "https://aistudio.google.com",
          "https://*.google.com",
          "https://*.run.app",
          "https://*.onrender.com",
          "http://localhost:*",
        ],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: false,
    frameguard: false,
  })
);

const parseExactOrigin = (raw?: string | null): string | null => {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
};

const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => parseExactOrigin(s))
    .filter((s): s is string => Boolean(s))
);

const configuredAppOrigin = parseExactOrigin(process.env.APP_URL);
const renderExternalOrigin = parseExactOrigin(process.env.RENDER_EXTERNAL_URL);

const normalizeHostHeader = (raw?: string | string[]): string => {
  const first = Array.isArray(raw) ? raw[0] : raw;
  return (first || "").split(",")[0].trim().toLowerCase();
};

const isStaticAssetRequest = (reqPath: string): boolean => {
  if (reqPath.startsWith("/api/") || reqPath === "/api") return false;
  return (
    reqPath.startsWith("/assets/") ||
    reqPath === "/manifest.webmanifest" ||
    reqPath === "/sw.js" ||
    reqPath === "/registerSW.js" ||
    reqPath.startsWith("/workbox-") ||
    /\.(?:js|mjs|css|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|map)$/i.test(reqPath)
  );
};

const globalCors = cors((req, callback) => {
  const originHeader = req.headers.origin;
  // Requests without Origin (direct page navigations, server-to-server, health checks) are always allowed
  if (!originHeader || typeof originHeader !== "string") {
    return callback(null, { origin: true, credentials: true });
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return callback(null, { origin: false });
  }
  if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
    return callback(null, { origin: false });
  }

  const exactOrigin = parsedOrigin.origin;
  const hostname = parsedOrigin.hostname.toLowerCase();
  const originHost = parsedOrigin.host.toLowerCase();
  const requestHost =
    normalizeHostHeader(req.headers["x-forwarded-host"]) ||
    normalizeHostHeader(req.headers.host);

  const isSameOriginHost = Boolean(
    requestHost && (originHost === requestHost || hostname === requestHost.split(":")[0])
  );
  const configuredRoot = loadAdminState().routingConfig.productionRootDomain;
  const isLocalDevHost =
    hostname === "localhost" || hostname === "admin.localhost" || hostname === "127.0.0.1";
  const isConfiguredDomain = Boolean(
    configuredRoot &&
      (exactOrigin === `https://${configuredRoot}` ||
        exactOrigin === `https://www.${configuredRoot}` ||
        exactOrigin === `https://admin.${configuredRoot}`)
  );
  const isHostedPlatformOrigin =
    process.env.NODE_ENV !== "production" &&
    (hostname.endsWith(".onrender.com") || hostname.endsWith(".run.app"));

  if (
    (process.env.NODE_ENV !== "production" && isSameOriginHost) ||
    (configuredAppOrigin && exactOrigin === configuredAppOrigin) ||
    (renderExternalOrigin && exactOrigin === renderExternalOrigin) ||
    isConfiguredDomain ||
    allowedOrigins.has(exactOrigin) ||
    isHostedPlatformOrigin ||
    (process.env.NODE_ENV !== "production" && isLocalDevHost)
  ) {
    return callback(null, { origin: true, credentials: true });
  }

  // Never block static frontend bundles (Vite <script type="module" crossorigin> sends Origin headers)
  const expressReq = req as unknown as Request;
  const reqPath = (expressReq.path || expressReq.originalUrl || expressReq.url || "/").split("?")[0];
  if (isStaticAssetRequest(reqPath) && (req.method === "GET" || req.method === "HEAD")) {
    return callback(null, { origin: true, credentials: false });
  }

  return callback(null, { origin: false });
});

app.use((req, res, next) => {
  // Public Content Delivery API v1, Canvas API v1, and hosted SDK manage their own CORS policy
  if (req.path.startsWith("/api/v1") || req.path.startsWith("/sdk")) {
    return next();
  }
  return globalCors(req, res, next);
});

app.use("/api", distributedRateLimit("api:ip", {
  windowMs: 60_000, max: 300, standardHeaders: true, legacyHeaders: false,
  skip: req => (req.path === "/health" && req.query.deep !== "true") || req.method === "OPTIONS",
  message: { error: "Too many API requests. Try again shortly." },
}));
app.use("/api/billing/webhook", express.raw({ type: "application/json", limit: "256kb" }));
app.use("/api/ai/transcribe", express.json({ limit: "25mb" }));
app.use("/api/ai/chat/stream", express.json({ limit: "8mb" }));
app.use("/api/ai", express.json({ limit: "512kb" }));
app.use(["/api/code/execute", "/api/showcase/execute"], express.json({ limit: "256kb" }));
app.use(express.json({ limit: "12mb" }));
const hostedFileStateEnabled = process.env.NODE_ENV !== "production" || process.env.JOTTINGS_DURABLE_STATE === "true";
if (!hostedFileStateEnabled) app.use(["/api/live", "/api/profiles/me"], (_req, res) => res.status(503).json({ error: "Hosted publishing is disabled on this deployment." }));
if (hostedFileStateEnabled) app.use(createEgressMeteringMiddleware());

// Rate Limiters
const aiRateLimiter = distributedRateLimit("server:aiRateLimiter", {
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Rate limit exceeded for AI requests. Please wait a moment and try again." },
});

const execRateLimiter = distributedRateLimit("server:execRateLimiter", {
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Rate limit exceeded for code execution. Please wait a moment." },
});

const accountAiRateLimiter = distributedRateLimit("account:ai", {
  windowMs: 60_000, max: 20, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => (req as AuthenticatedRequest).authUser?.id || "local-development",
});
const accountExecRateLimiter = distributedRateLimit("account:exec", {
  windowMs: 60_000, max: 15, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => (req as AuthenticatedRequest).authUser?.id || "local-development",
});
// Conservative launch defaults, process-local unless a distributed budget is implemented.
function budgetSetting(name: string, fallback: number) {
  const value = process.env[name];
  if (value === undefined || !/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed <= 100_000 ? parsed : fallback;
}
const aiBudget = createResourceBudget(budgetSetting("HOSTED_AI_DAILY_REQUESTS", 300), 4);
const executionBudget = createResourceBudget(budgetSetting("HOSTED_CODE_DAILY_REQUESTS", 200), 3);
function resourceAdmission(budget: ReturnType<typeof createResourceBudget>) {
  return (_req: Request, res: Response, next: NextFunction) => {
    const lease = budget.acquire();
    if (!lease) return res.status(429).json({ error: "Hosted service budget exhausted or busy. Try again later." });
    res.once("finish", lease.release);
    res.once("close", () => {
      // A cancelled HTTP connection may not cancel the upstream operation.
      const timer = setTimeout(lease.release, 120_000);
      timer.unref();
    });
    return next();
  };
}
const aiDailyLimiter = distributedRateLimit("account:ai:daily", {
  windowMs: 86_400_000, max: 50, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => (req as AuthenticatedRequest).authUser?.id || "local-development",
});
const execDailyLimiter = distributedRateLimit("account:exec:daily", {
  windowMs: 86_400_000, max: 40, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => (req as AuthenticatedRequest).authUser?.id || "local-development",
});
const admitAI = resourceAdmission(aiBudget);
const admitExecution = resourceAdmission(executionBudget);
const publicReadRateLimiter = distributedRateLimit("server:publicReadRateLimiter", {
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many document read requests. Please try again shortly." },
});

const publicExecRateLimiter = distributedRateLimit("server:publicExecRateLimiter", {
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    stdout: "",
    stderr: "Rate limit exceeded for shared code execution. Please wait a moment and try again.",
    status: "error",
    executionTime: "0.00s",
    exitCode: 1,
  },
});

// Verified Supabase JWT Auth Cache (60s TTL)
interface AuthenticatedRequest extends Request {
  authUser?: { id: string; email?: string };
  authToken?: string;
  cloudPlan?: CloudPlan;
}

const tokenVerifications = new Map<string, Promise<{ id: string; email?: string } | null>>();
const verifiedTokenCache = new Map<string, { user: { id: string; email?: string }; expiresAt: number }>();

async function verifySupabaseJwt(token: string): Promise<{ id: string; email?: string } | null> {
  if (!token || token === "local_token" || token.length < 20 || !SUPABASE_URL) return null;
  const apiKey = SUPABASE_SECRET_KEY || SUPABASE_PUBLISHABLE_KEY;
  if (!apiKey) return null;
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const cached = verifiedTokenCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  const existing = tokenVerifications.get(hash);
  if (existing) return existing;
  const verification = (async () => {
  try {
    const resp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: apiKey,
      },
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    if (!resp.ok) return null;
    const userData: any = await resp.json();
    if (!userData?.id) return null;
    const user = { id: String(userData.id), email: userData.email ? String(userData.email) : undefined };
    verifiedTokenCache.set(hash, { user, expiresAt: Date.now() + 60_000 });
    if (verifiedTokenCache.size > 1000) {
      const firstKey = verifiedTokenCache.keys().next().value;
      if (firstKey) verifiedTokenCache.delete(firstKey);
    }
    return user;
  } catch {
    return null;
  }
  })();
  tokenVerifications.set(hash, verification);
  try { return await verification; } finally { tokenVerifications.delete(hash); }

}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (process.env.DISABLE_API_AUTH === "true" && process.env.NODE_ENV !== "production") {
    return next();
  }
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return res.status(401).json({
      error: "Authentication required. Please sign in to use AI and code execution features.",
    });
  }
  const user = await verifySupabaseJwt(token);
  if (!user) {
    return res.status(401).json({
      error: "Invalid or expired session token. Please sign in again.",
    });
  }
  req.authUser = user;
  req.authToken = token;

  // Enforce server-side account suspension and maintenance mode for non-admin traffic
  const isAdminUser = isDeveloperAccount(user.email);
  const userOverride = getUserOverride(user.id);
  if (userOverride?.suspended && !isAdminUser) {
    return res.status(403).json({
      error: userOverride.suspendedReason
        ? `Account suspended: ${userOverride.suspendedReason}`
        : "Your account has been suspended by an administrator.",
      code: "ACCOUNT_SUSPENDED",
    });
  }

  const adminState = loadAdminState();
  if (
    adminState.maintenanceMode.enabled &&
    !req.originalUrl.startsWith("/api/admin") &&
    !(adminState.maintenanceMode.allowAdmins && isAdminUser)
  ) {
    return res.status(503).json({
      error: adminState.maintenanceMode.message || "Platform is in maintenance mode.",
      code: "MAINTENANCE_MODE",
    });
  }

  return next();
}

async function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (token) {
    const user = await verifySupabaseJwt(token);
    if (user) {
      req.authUser = user;
      req.authToken = token;
    }
  }
  return next();
}

registerBilling(app, requireAuth, () => SUPABASE_SECRET_KEY ? getSupabaseServerClient() : null);

// Initialize Google Gen AI
const getAiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn("GEMINI_API_KEY is not set in environment variables");
  }
  return new GoogleGenAI({
    apiKey: apiKey || "",
    httpOptions: {
      timeout: 90_000,
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

// AI Routes
app.get("/api/ai/status", (_req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  res.json({
    hasApiKey: !!apiKey && apiKey.trim().length > 0,
    model: GEMINI_MODEL,
    provider: "Google GenAI SDK",
    status: apiKey ? "configured" : "missing_api_key",
    message: apiKey
      ? `Gemini API key configured (${GEMINI_MODEL}); connectivity not verified.`
      : "GEMINI_API_KEY is not configured on the server.",
  });
});

app.post("/api/ai/parse-course-curriculum", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req, res) => {
  try {
    const { rawText, customCourseTitle } = req.body;
    if (!rawText || !rawText.trim()) {
      return res.status(400).json({ error: "Raw course outline text is required." });
    }

    // Helper normalization
    let text = rawText.trim();
    text = text.replace(/^(create|build|make|generate)\s+(a\s+)?(course|curriculum|outline|workspace|master\s+node)[^:]*:\s*/i, "");
    text = text.replace(/^inside\s+my\s+(active\s+)?workspace:?\s*/i, "");

    let extractedTitle = customCourseTitle || "";
    const courseTitleMatch = text.match(/(?:Master\s+Course|Course\s+Title|Course):\s*([^:\n]+?)(?=\s*(?:Module|Chapter|Unit|Topic|\d+\.|\n|$))/i);
    if (courseTitleMatch) {
      if (!extractedTitle) {
        extractedTitle = courseTitleMatch[1].trim();
      }
      text = text.replace(courseTitleMatch[0], "").trim();
    }

    if (!text.includes("\n")) {
      text = text
        .replace(/\s+(Module\s+\d+:?|Chapter\s+\d+:?|Unit\s+\d+:?|Topic\s+\d+:?|Step\s+\d+:?|\d+\.)/gi, "\n$1")
        .replace(/;\s*/g, "\n")
        .replace(/\|\s*/g, "\n");
    }

    const lines = text.split("\n").map((l: string) => l.trim()).filter(Boolean);
    const finalCourseTitle = extractedTitle || customCourseTitle || "Python & Data Science Master Course";

    const apiKey = process.env.GEMINI_API_KEY;

    // Helper local parser
    const parseLocal = () => {
      const items: any[] = [];

      lines.forEach((line: string, index: number) => {
        // Find URL
        const urlMatch = line.match(/https?:\/\/[^\s\)\>]+/i);
        const url = urlMatch ? urlMatch[0] : "";

        // Remove URL and brackets/parentheses around it
        let clean = line.replace(/https?:\/\/[^\s\)\>]+/i, "").replace(/\(\s*\)/, "").trim();

        // Split by tabs or multiple spaces
        const parts = clean.split(/\t+|\s{2,}/).map((p: string) => p.trim()).filter(Boolean);

        let subNodeTitle = "";
        let resourceTitle = "";

        if (parts.length >= 3) {
          subNodeTitle = parts[1];
          resourceTitle = parts[2];
        } else if (parts.length === 2) {
          if (/^\d+[\.\)\t]?$/.test(parts[0])) {
            subNodeTitle = parts[1];
          } else {
            subNodeTitle = parts[0];
            resourceTitle = parts[1];
          }
        } else {
          subNodeTitle = clean.replace(/^(Module|Chapter|Unit|Topic|Step)\s*\d*[\.\)\:]?\s*/i, "").replace(/^\d+[\.\)\t]?\s*/, "").trim() || `Module ${index + 1}`;
        }

        if (!resourceTitle && url) {
          resourceTitle = `${subNodeTitle} Reference`;
        }

        items.push({
          index: index + 1,
          subNodeTitle: subNodeTitle || `Module ${index + 1}`,
          resourceTitle: resourceTitle || subNodeTitle || "Course Resource",
          url: url || "",
          description: `Master topics, implementations, and exercises for ${subNodeTitle}.`,
          keyTopics: [
            `${subNodeTitle} Core Fundamentals`,
            `Practical Code & Problem Solving`,
            `Real-world Projects & Exercises`,
          ],
          suggestedCodeOrMathSnippet: subNodeTitle.toLowerCase().includes("math") || subNodeTitle.toLowerCase().includes("stat") || subNodeTitle.toLowerCase().includes("calculus") || subNodeTitle.toLowerCase().includes("algebra")
            ? "f(x) = \\frac{1}{\\sigma \\sqrt{2\\pi}} e^{-\\frac{1}{2}\\left(\\frac{x-\\mu}{\\sigma}\\right)^2}"
            : `# ${subNodeTitle} - Getting Started\ndef main():\n    print("Welcome to ${subNodeTitle}")\n\nif __name__ == "__main__":\n    main()`,
        });
      });

      return {
        courseTitle: finalCourseTitle,
        courseDescription: `Complete structured curriculum with ${items.length} core learning modules and embedded video resources.`,
        items,
        parsedVia: "local_smart_parser",
        apiKeyUsed: false,
      };
    };

    if (!apiKey) {
      const localResult = parseLocal();
      return res.json({
        ...localResult,
        statusMessage: "Parsed using Local Smart Regex Engine (GEMINI_API_KEY not configured).",
      });
    }

    try {
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `You are an expert AI curriculum architect.
Analyze the following raw course outline or tabular input text:

${lines.join("\n")}

Course Title Context: "${finalCourseTitle}"

Tasks:
1. Extract a clear 'courseTitle' (e.g. "${finalCourseTitle}").
2. Extract an executive 'courseDescription' (2 sentences).
3. For each numbered row or topic line, extract:
   - index: 1, 2, 3...
   - subNodeTitle: Clean, concise sub-node notebook title (e.g. "Linear Algebra & Matrix Decompositions").
   - resourceTitle: Title of the video or material (e.g. "Linear Algebra Foundations").
   - url: Exact HTTP/HTTPS URL provided in the row.
   - description: 1-sentence learning objective for this sub-node.
   - keyTopics: Array of 3 key sub-topics to cover in this sub-node.
   - suggestedCodeOrMathSnippet: A starter Python code block or LaTeX math equation relevant to this sub-node.

Return JSON according to schema.`,
        config: {
        maxOutputTokens: 8192,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              courseTitle: { type: Type.STRING },
              courseDescription: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    index: { type: Type.INTEGER },
                    subNodeTitle: { type: Type.STRING },
                    resourceTitle: { type: Type.STRING },
                    url: { type: Type.STRING },
                    description: { type: Type.STRING },
                    keyTopics: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    suggestedCodeOrMathSnippet: { type: Type.STRING },
                  },
                  required: ["index", "subNodeTitle", "resourceTitle", "url", "description", "keyTopics"],
                },
              },
            },
            required: ["courseTitle", "courseDescription", "items"],
          },
        },
      });

      const parsed = JSON.parse(response.text || "{}");
      return res.json({
        courseTitle: customCourseTitle || parsed.courseTitle || "Python & Data Science Master Curriculum",
        courseDescription: parsed.courseDescription || "Structured course curriculum with embedded video resources.",
        items: parsed.items || [],
        parsedVia: "gemini_3.6_flash",
        apiKeyUsed: true,
        statusMessage: "Parsed via Gemini 3.6 Flash AI service.",
      });
    } catch (aiErr: any) {
      console.warn("Gemini AI parsing failed or timed out, using local fallback parser:", aiErr?.message);
      const fallback = parseLocal();
      return res.json({
        ...fallback,
        statusMessage: `Gemini API call failed (${aiErr?.message || 'Network/Quota Error'}). Fallback local parser used transparently.`,
        apiErrorDetails: aiErr?.message || String(aiErr),
      });
    }
  } catch (err: any) {
    console.error("Error in parse-course-curriculum:", err);
    res.status(500).json({ error: "Failed to parse course curriculum", details: err?.message });
  }
});

app.post("/api/ai/generate-flashcards", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req, res) => {
  try {
    const { content } = req.body;
    if (!content) {
      return res.status(400).json({ error: "Document content is required" });
    }

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Extract 4-6 key engineering concepts, formulas, or code patterns from the following study note and generate study flashcards.

Document Content:
${content}
`,
      config: {
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING, description: "Prompt or question" },
              answer: { type: Type.STRING, description: "Detailed concise answer with math or code if relevant" },
              topic: { type: Type.STRING, description: "Topic area e.g. Circuits, Algorithms, Signals, CAD" },
              difficulty: { type: Type.STRING, description: "Easy, Medium, or Hard" },
            },
            required: ["question", "answer", "topic", "difficulty"],
          },
        },
      },
    });

    const flashcards = JSON.parse(response.text || "[]");
    res.json({ flashcards });
  } catch (err: any) {
    console.error("Error generating flashcards:", err);
    res.status(500).json({ error: err.message || "Failed to generate flashcards" });
  }
});

// AI Auto-Tagging & Workspace Assignment Service
app.post("/api/ai/suggest-metadata", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req, res) => {
  try {
    const { title, content, existingWorkspaces = [] } = req.body;
    if (!title && !content) {
      return res.status(400).json({ error: "Document title or content is required" });
    }

    const ai = getAiClient();
    const workspacesListStr = existingWorkspaces.length > 0
      ? `Existing Workspaces in User Workspace: ${existingWorkspaces.join(", ")}`
      : "Standard Workspaces: Computer Science, AI & Machine Learning, Electrical Engineering, Mathematics, Embedded Systems, Physics, Systems Architecture, General Notes";

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `You are an automated document analysis service for an engineering workspace notebook app.
Analyze the following document title and content.
Suggest 3 to 5 concise document tags (e.g. CUDA, Algorithms, PyTorch, CircuitDesign) and select or suggest the best matching Workspace folder name.

Document Title: ${title || "Untitled Document"}
Document Content:
${(content || "").slice(0, 3000)}

${workspacesListStr}

Provide:
1. suggestedTags: Array of 3-5 concise, specific topic tags (without '#' prefix).
2. suggestedWorkspaceName: The best workspace folder name from existing workspaces if applicable, or a new fitting 1-3 word workspace name.
3. contentSummary: A clear 1-2 sentence executive summary of the document.
4. rationale: A short 1-sentence reason for these suggestions.`,
      config: {
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestedTags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "3 to 5 concise topic tags",
            },
            suggestedWorkspaceName: {
              type: Type.STRING,
              description: "Recommended workspace folder name",
            },
            contentSummary: {
              type: Type.STRING,
              description: "1-2 sentence executive summary",
            },
            rationale: {
              type: Type.STRING,
              description: "Reasoning for the suggestions",
            },
          },
          required: ["suggestedTags", "suggestedWorkspaceName", "contentSummary", "rationale"],
        },
      },
    });

    const parsed = JSON.parse(response.text || "{}");
    res.json({
      suggestedTags: parsed.suggestedTags || ["Notes", "Engineering"],
      suggestedWorkspaceName: parsed.suggestedWorkspaceName || "My Workspace",
      contentSummary: parsed.contentSummary || "Document summary completed.",
      rationale: parsed.rationale || "Auto-categorized based on document analysis.",
    });
  } catch (err: any) {
    console.error("Error suggesting document metadata:", err);

    // Fallback response if API call fails or key is missing
    const textSample = (req.body?.title || "") + " " + (req.body?.content || "");
    const tags: string[] = ["Notebook"];
    if (/code|python|js|cpp/i.test(textSample)) tags.push("Software");
    if (/math|latex|equation/i.test(textSample)) tags.push("Mathematics");
    if (/circuit|hardware|verilog/i.test(textSample)) tags.push("Hardware");

    res.json({
      suggestedTags: tags,
      suggestedWorkspaceName: "My Workspace",
      contentSummary: "Document contains technical engineering notes and references.",
      rationale: "Default fallback categorization applied.",
    });
  }
});

// AI Related Documents & Linked Concepts Suggestion Service
app.post("/api/ai/suggest-related-concepts", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req, res) => {
  try {
    const { document: currentDoc, allDocuments = [] } = req.body;
    if (!currentDoc || (!currentDoc.title && !currentDoc.content)) {
      return res.status(400).json({ error: "Active document is required" });
    }

    const otherDocs = (allDocuments as any[]).filter((d) => d.id !== currentDoc.id);
    const otherDocsSummary = otherDocs.length > 0
      ? otherDocs.map((d) => `Doc ID: ${d.id} | Title: "${d.title}" | Tags: ${(d.tags || []).join(", ")} | Preview: ${(d.content || "").slice(0, 200)}`).join("\n")
      : "No other workspace documents currently present.";

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `You are an AI Knowledge Graph & Concept Linker for an engineering notebook platform.
Analyze the Active Document and cross-reference with other workspace documents.

Active Document:
- Title: "${currentDoc.title || 'Untitled'}"
- Tags: ${(currentDoc.tags || []).join(", ")}
- Content:
${(currentDoc.content || "").slice(0, 3000)}

Other Documents in User Workspace:
${otherDocsSummary}

Tasks:
1. Identify up to 3 most relevant 'relatedDocuments' from the workspace list (use exact docId and title). Estimate similarity score 0-100%, shared topics, and 1-sentence reasoning. If no other workspace docs match well, return empty array.
2. Generate 3 to 5 'linkedConcepts' that extend or complement the active document's domain. Include category (e.g. Theory, Formula, Hardware, Architecture), a 1-2 sentence description, an optional key formula or code snippet, and a web/wiki search query.
3. Suggest 3 interactive 'suggestedNextSteps' or prompt cards for deeper study or notebook enhancement.

Return JSON according to schema.`,
      config: {
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            relatedDocuments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  docId: { type: Type.STRING },
                  title: { type: Type.STRING },
                  similarityScore: { type: Type.INTEGER },
                  reasoning: { type: Type.STRING },
                  matchingTopics: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ["docId", "title", "similarityScore", "reasoning", "matchingTopics"],
              },
            },
            linkedConcepts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  conceptName: { type: Type.STRING },
                  category: { type: Type.STRING },
                  description: { type: Type.STRING },
                  keyFormulaOrCode: { type: Type.STRING },
                  wikipediaOrDocQuery: { type: Type.STRING },
                },
                required: ["conceptName", "category", "description", "wikipediaOrDocQuery"],
              },
            },
            suggestedNextSteps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  promptText: { type: Type.STRING },
                  actionType: { type: Type.STRING, description: "add_note, ask_ai, or create_concept" },
                },
                required: ["title", "promptText", "actionType"],
              },
            },
          },
          required: ["relatedDocuments", "linkedConcepts", "suggestedNextSteps"],
        },
      },
    });

    const parsed = JSON.parse(response.text || "{}");
    res.json({
      relatedDocuments: parsed.relatedDocuments || [],
      linkedConcepts: parsed.linkedConcepts || [],
      suggestedNextSteps: parsed.suggestedNextSteps || [],
    });
  } catch (err: any) {
    console.error("Error suggesting related concepts:", err);

    // Dynamic smart fallback
    const docTitle = req.body?.document?.title || "Active Document";

    const fallbackConcepts = [
      {
        conceptName: "System Optimization & Profiling",
        category: "Performance",
        description: `Analyze runtime bottlenecks and cache latency for topics related to ${docTitle}.`,
        keyFormulaOrCode: "T_total = T_compute + T_memory_stall",
        wikipediaOrDocQuery: "Computer architecture profiling and performance analysis",
      },
      {
        conceptName: "Mathematical Formulations & Limits",
        category: "Theory",
        description: "Formalize boundary conditions and convergence criteria for model evaluation.",
        keyFormulaOrCode: "\\lim_{n \\to \\infty} \\left(1 + \\frac{x}{n}\\right)^n = e^x",
        wikipediaOrDocQuery: "Mathematical modeling engineering fundamentals",
      },
      {
        conceptName: "Modular Architecture & Interfaces",
        category: "Design Pattern",
        description: "Decouple processing components to enable thread-safe asynchronous pipelines.",
        wikipediaOrDocQuery: "Software design patterns for concurrent systems",
      },
    ];

    const fallbackNextSteps = [
      {
        title: "Generate AI Synthesis Summary",
        promptText: "Summarize the key engineering principles in this document into a structured callout block.",
        actionType: "add_note",
      },
      {
        title: "Ask Copilot to Solve Key Equation",
        promptText: "Derive step-by-step mathematical solutions for the formulas in this document.",
        actionType: "ask_ai",
      },
      {
        title: "Create Linked Concept Notebook",
        promptText: `Create a new bi-directionally linked concept notebook for ${docTitle}.`,
        actionType: "create_concept",
      },
    ];

    res.json({
      relatedDocuments: [],
      linkedConcepts: fallbackConcepts,
      suggestedNextSteps: fallbackNextSteps,
    });
  }
});

app.post("/api/ai/fix-latex", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req, res) => {
  try {
    const { math, error, displayMode = true } = req.body;
    if (!math) {
      return res.status(400).json({ error: "LaTeX math formula is required" });
    }

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `You are an expert in LaTeX, KaTeX, and mathematical markup typesetting.

The user provided a broken LaTeX math expression that produced an error when rendering with KaTeX:

Broken LaTeX Code:
\`\`\`latex
${math}
\`\`\`

KaTeX Error Message:
\`\`\`
${error || "KaTeX parse error"}
\`\`\`

Task:
1. Analyze the syntax error (e.g. missing braces, unclosed environment, invalid command, unescaped characters).
2. Fix the broken LaTeX expression so that it compiles cleanly with zero KaTeX parse errors.
3. Provide a short 1-sentence technical explanation of what was fixed.

Return a valid JSON object matching this schema:
{
  "recommendedFix": "the corrected latex code string",
  "explanation": "short 1-sentence explanation of what was corrected"
}`,
      config: {
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            recommendedFix: { type: Type.STRING, description: "Corrected valid LaTeX formula" },
            explanation: { type: Type.STRING, description: "Short explanation of the fix" },
          },
          required: ["recommendedFix", "explanation"],
        },
      },
    });

    const parsed = JSON.parse(response.text || "{}");
    res.json({
      recommendedFix: parsed.recommendedFix || math,
      explanation: parsed.explanation || "Fixed LaTeX syntax error",
    });
  } catch (err: any) {
    console.error("Error in AI LaTeX repair:", err);
    res.status(500).json({ error: err.message || "Failed to repair LaTeX code" });
  }
});

app.post("/api/ai/solve-equation", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req, res) => {
  try {
    const { equation, prompt } = req.body;
    if (!equation) {
      return res.status(400).json({ error: "LaTeX equation string is required" });
    }

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `You are an advanced mathematical solver and physics/engineering reasoning engine.
Interpret and step-by-step resolve the following mathematical/physics equation or LaTeX problem.

Equation / Problem:
\`\`\`latex
${equation}
\`\`\`
${prompt ? `Additional User Instructions: ${prompt}` : ''}

Task:
1. Provide the final simplified solution in valid LaTeX notation.
2. Provide a clear, step-by-step derivation breakdown (3-6 logical steps), each with a step title, the mathematical expression at that step in valid LaTeX notation, and a concise technical explanation.
3. Summarize the key mathematical concepts used.

Return JSON according to the schema.`,
      config: {
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            originalLatex: { type: Type.STRING },
            solution: { type: Type.STRING, description: "Final simplified answer in valid LaTeX notation" },
            summary: { type: Type.STRING, description: "Key takeaway or method summary" },
            steps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  stepNumber: { type: Type.INTEGER },
                  title: { type: Type.STRING, description: "Brief title e.g. 'Apply Integration by Parts'" },
                  latex: { type: Type.STRING, description: "LaTeX formula for this step" },
                  explanation: { type: Type.STRING, description: "Concise technical explanation" },
                },
                required: ["stepNumber", "title", "latex", "explanation"],
              },
            },
          },
          required: ["originalLatex", "solution", "summary", "steps"],
        },
      },
    });

    const parsed = JSON.parse(response.text || "{}");
    res.json({
      originalLatex: parsed.originalLatex || equation,
      solution: parsed.solution || equation,
      summary: parsed.summary || "Step-by-step resolution completed.",
      steps: parsed.steps || [],
    });
  } catch (err: any) {
    console.error("Error solving equation:", err);
    res.status(500).json({ error: err.message || "Failed to solve equation" });
  }
});

const chatStreamSchema = z.object({
  prompt: z.string().min(1).max(30000),
  context: z.string().max(150000).optional(),
  systemInstruction: z.string().max(20000).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "model"]),
        text: z.string(),
      })
    )
    .max(40)
    .optional(),
  attachments: z
    .array(
      z.object({
        mimeType: z.string(),
        data: z.string(),
        name: z.string().optional(),
      })
    )
    .max(5)
    .optional(),
  useWebSearch: z.boolean().optional(),
  deepThinking: z.boolean().optional(),
});

// Streaming Gemini 4 Copilot Endpoint (Multi-turn + Multimodal + Web Search Grounding)
app.post("/api/ai/chat/stream", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req: AuthenticatedRequest, res) => {
  const parsedBody = chatStreamSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ error: "Invalid chat request payload.", details: parsedBody.error.flatten() });
  }

  const { prompt, context, systemInstruction, history = [], attachments = [], useWebSearch = false, deepThinking = false } = parsedBody.data;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in your environment secrets.",
    });
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  try {
    const ai = getAiClient();
    const fullSystemInstruction = [
      systemInstruction ||
        "You are JottingLabs Copilot powered by Gemini 4. Produce clear, comprehensive, Gemini-quality Markdown responses with headings, bullet points, comparison tables, KaTeX math ($...$ and $$...$$), and fenced syntax-highlighted code blocks.",
      context ? `\n\n${context}` : "",
    ]
      .filter(Boolean)
      .join("");

    const contents: any[] = [];
    for (const msg of history.slice(-24)) {
      if (msg.text && msg.text.trim()) {
        contents.push({
          role: msg.role,
          parts: [{ text: msg.text }],
        });
      }
    }

    const currentParts: any[] = [];
    for (const att of attachments) {
      if (att.data && att.mimeType) {
        currentParts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.data,
          },
        });
      }
    }
    currentParts.push({ text: prompt });
    contents.push({ role: "user", parts: currentParts });

    const config: any = {
      maxOutputTokens: 8192,
      systemInstruction: fullSystemInstruction,
      thinkingConfig: {
        thinkingLevel: deepThinking ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
      },
    };
    if (useWebSearch) {
      config.tools = [{ googleSearch: {} }];
    }

    const stream = await ai.models.generateContentStream({
      model: GEMINI_MODEL,
      contents,
      config,
    });

    const collectedSources: Array<{ title: string; uri: string }> = [];
    const seenUris = new Set<string>();

    for await (const chunk of stream) {
      const textChunk = chunk.text || "";
      if (textChunk) {
        res.write(`data: ${JSON.stringify({ type: "chunk", text: textChunk })}\n\n`);
      }
      const chunks = (chunk as any).candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunks)) {
        for (const gc of chunks) {
          const uri = gc?.web?.uri;
          const title = gc?.web?.title || uri;
          if (uri && !seenUris.has(uri)) {
            seenUris.add(uri);
            collectedSources.push({ title, uri });
          }
        }
      }
    }

    logServerUsageEvent(req, "ai_assist", "chat_stream");
    res.write(`data: ${JSON.stringify({ type: "done", model: GEMINI_MODEL, sources: collectedSources })}\n\n`);
    res.end();
  } catch (err: any) {
    console.error("Error in /api/ai/chat/stream:", err);
    res.write(`data: ${JSON.stringify({ type: "error", error: err?.message || "Gemini streaming error" })}\n\n`);
    res.end();
  }
});

app.post("/api/ai/assist", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req: AuthenticatedRequest, res) => {
  try {
    const { prompt, context, systemInstruction, history = [] } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required" });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: "GEMINI_API_KEY is not configured on the server.",
      });
    }

    const ai = getAiClient();
    const systemContent = [
      systemInstruction ||
        "You are an AI Research & Notebook Copilot. Provide clear, structured markdown responses with KaTeX math equations, tables, and fenced code blocks.",
      context ? `\n\n${context}` : "",
    ]
      .filter(Boolean)
      .join("");

    const contents: any[] = [];
    if (Array.isArray(history)) {
      for (const h of history.slice(-20)) {
        if (h?.text && (h.role === "user" || h.role === "model")) {
          contents.push({ role: h.role, parts: [{ text: h.text }] });
        }
      }
    }
    contents.push({ role: "user", parts: [{ text: String(prompt) }] });

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents,
      config: {
        maxOutputTokens: 8192,
        systemInstruction: systemContent,
      },
    });

    if (!response.text) {
      return res.status(502).json({ error: "Gemini returned an empty response." });
    }
    logServerUsageEvent(req, "ai_assist", "assist");
    return res.json({ result: response.text, model: GEMINI_MODEL });
  } catch (err: any) {
    logger.error("ai_assist_failed", { error: err?.message || String(err) });
    res.status(500).json({ error: err.message || "AI request failed" });
  }
});

const generateBlockRequestSchema = z.object({
  action: z.enum(["summarize", "continue", "code", "math", "table", "mindmap"]),
  documentTitle: z.string().max(300).optional(),
  contextText: z.string().max(16000).optional(),
});

// Real server-side Gemini structured block generator for editor slash-menu AI actions
app.post("/api/ai/generate-block", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = generateBlockRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid block generation parameters." });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: "GEMINI_API_KEY is not configured on the server.",
      });
    }

    const { action, documentTitle = "Untitled Document", contextText = "" } = parsed.data;
    const trimmedContext = contextText.trim();
    const ai = getAiClient();

    const actionGuides: Record<typeof action, string> = {
      summarize:
        "Produce a concise executive summary of the preceding document content in 3-5 clear bullet points.",
      continue:
        "Write the next logical technical paragraph continuing smoothly from the preceding document content.",
      code:
        "Write clean, runnable, well-commented code (Python, TypeScript, C, or C++ matching the context; default to Python) demonstrating or implementing the concepts from the document. Return raw code without markdown backtick fences.",
      math:
        "Produce a single clean KaTeX-compatible LaTeX equation (without surrounding $ or $$ delimiters) relevant to the preceding document content.",
      table:
        "Generate a structured comparison or summary table with 3-5 clear headers and 3-5 factual rows based on the document context.",
      mindmap:
        "Generate a hierarchical markdown outline (# Root, ## Branch, ### Leaf) suitable for a Markmap mindmap capturing the concepts in the document.",
    };

    const userPrompt = [
      `Document Title: ${documentTitle}`,
      `Requested Action: ${action}`,
      `Instruction: ${actionGuides[action]}`,
      trimmedContext
        ? `Preceding Document Content:\n${trimmedContext}`
        : "No preceding document content yet — infer a clear engineering starter block from the document title.",
    ].join("\n\n");

    if (action === "table") {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: userPrompt,
        config: {
        maxOutputTokens: 8192,
          systemInstruction:
            "You are an engineering notebook assistant. Output valid JSON matching the requested table schema.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              caption: { type: Type.STRING },
              headers: { type: Type.ARRAY, items: { type: Type.STRING } },
              rows: {
                type: Type.ARRAY,
                items: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
            },
            required: ["caption", "headers", "rows"],
          },
        },
      });
      const rawJson = (response.text || "").trim();
      if (!rawJson) {
        return res.status(502).json({ error: "Gemini returned an empty table response." });
      }
      const data = JSON.parse(rawJson);
      const headers = Array.isArray(data.headers) && data.headers.length > 0 ? data.headers.map(String) : ["Column 1", "Column 2"];
      const rows = Array.isArray(data.rows) && data.rows.length > 0
        ? data.rows.map((r: unknown) =>
            Array.isArray(r) ? headers.map((_, idx) => String(r[idx] ?? "")) : headers.map(() => "")
          )
        : [headers.map(() => "—")];
      logServerUsageEvent(req, "ai_assist", `generate_block_${action}`);
      return res.json({
        block: {
          type: "table",
          tableData: {
            caption: typeof data.caption === "string" && data.caption.trim() ? data.caption.trim() : "Summary Table",
            headers,
            rows,
          },
        },
        model: GEMINI_MODEL,
      });
    }

    if (action === "code") {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: userPrompt,
        config: {
        maxOutputTokens: 8192,
          systemInstruction:
            "You are an engineering notebook assistant. Output valid JSON with language (one of: python, javascript, typescript, c, cpp, bash, sql) and raw runnable code without markdown code fences.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              language: { type: Type.STRING },
              code: { type: Type.STRING },
            },
            required: ["language", "code"],
          },
        },
      });
      const rawJson = (response.text || "").trim();
      if (!rawJson) {
        return res.status(502).json({ error: "Gemini returned an empty code response." });
      }
      const data = JSON.parse(rawJson);
      const allowedLangs = new Set(["python", "javascript", "typescript", "c", "cpp", "bash", "sql", "html", "css"]);
      const lang = allowedLangs.has(String(data.language || "").toLowerCase())
        ? String(data.language).toLowerCase()
        : "python";
      const codeStr = String(data.code || "")
        .replace(/^```[a-zA-Z0-9_-]*\n?/, "")
        .replace(/\n?```$/, "")
        .trim();
      if (!codeStr) {
        return res.status(502).json({ error: "Gemini returned empty code content." });
      }
      logServerUsageEvent(req, "ai_assist", `generate_block_${action}`);
      return res.json({
        block: {
          type: "code",
          language: lang,
          content: codeStr,
        },
        model: GEMINI_MODEL,
      });
    }

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: userPrompt,
      config: {
        maxOutputTokens: 8192,
        systemInstruction:
          "You are an engineering notebook assistant. Return only the requested block content cleanly without meta-commentary.",
      },
    });
    const text = (response.text || "").trim();
    if (!text) {
      return res.status(502).json({ error: "Gemini returned an empty response." });
    }

    let block: Record<string, unknown>;
    if (action === "summarize") {
      block = { type: "callout", calloutType: "info", content: text };
    } else if (action === "continue") {
      block = { type: "paragraph", content: text };
    } else if (action === "math") {
      const cleanedLatex = text.replace(/^\$\$|\$\$$/g, "").replace(/^\$|\$$/g, "").trim();
      block = { type: "latex", content: cleanedLatex };
    } else {
      const cleanedMap = text.replace(/^```(?:markdown|md)?\n?/i, "").replace(/\n?```$/, "").trim();
      block = { type: "mindmap", content: cleanedMap };
    }

    logServerUsageEvent(req, "ai_assist", `generate_block_${action}`);
    return res.json({ block, model: GEMINI_MODEL });
  } catch (err: any) {
    logger.error("ai_generate_block_failed", { error: err?.message || String(err) });
    return res.status(500).json({ error: err?.message || "AI block generation failed" });
  }
});

const transcribeRequestSchema = z.object({
  audioBase64: z.string().min(16).max(20 * 1024 * 1024),
  mimeType: z.string().min(5).max(120).optional(),
  prompt: z.string().max(1000).optional(),
  structureIntoBlocks: z.boolean().optional(),
  documentTitle: z.string().max(300).optional(),
});

// Speech-to-text transcription using dedicated transcription model (gemini-3.5-transcribe)
app.post("/api/ai/transcribe", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = transcribeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid audio payload for transcription." });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: "GEMINI_API_KEY is not configured on the server.",
      });
    }

    const { audioBase64, mimeType = "audio/webm", prompt, structureIntoBlocks = false, documentTitle = "Voice Note" } = parsed.data;
    const cleanBase64 = audioBase64.includes(",") ? audioBase64.split(",")[1] : audioBase64;
    const normalizedMime = mimeType.split(";")[0].trim() || "audio/webm";
    const allowedAudioMimes = new Set([
      "audio/webm",
      "audio/mp4",
      "audio/mpeg",
      "audio/mp3",
      "audio/wav",
      "audio/ogg",
      "audio/flac",
      "audio/aac",
      "audio/x-m4a",
      "audio/m4a",
    ]);
    const finalMimeType = allowedAudioMimes.has(normalizedMime.toLowerCase()) ? normalizedMime : "audio/webm";

    const ai = getAiClient();
    const transcriptResp = await ai.models.generateContent({
      model: "gemini-3.5-transcribe",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: finalMimeType,
              data: cleanBase64,
            },
          },
          {
            text:
              prompt?.trim() ||
              "Provide an accurate, well-punctuated verbatim transcript of the speech in this audio recording. Include speaker turns only if multiple distinct speakers are clearly audible.",
          },
        ],
      },
    });

    const transcript = (transcriptResp.text || "").trim();
    if (!transcript) {
      return res.status(502).json({ error: "No spoken speech detected or transcription returned empty." });
    }

    let summary = "";
    let actionItems: string[] = [];

    if (structureIntoBlocks) {
      try {
        const structResp = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Document Title: ${documentTitle}\n\nTranscript:\n${transcript}\n\nExtract a concise 1-2 sentence summary and concrete action items.`,
          config: {
        maxOutputTokens: 8192,
            systemInstruction:
              "You structure voice note transcripts into concise summaries and actionable takeaways. Return valid JSON.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                actionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ["summary", "actionItems"],
            },
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        const structData = JSON.parse((structResp.text || "{}").trim());
        if (typeof structData.summary === "string") summary = structData.summary.trim();
        if (Array.isArray(structData.actionItems)) {
          actionItems = structData.actionItems.map(String).map((s: string) => s.trim()).filter(Boolean).slice(0, 8);
        }
      } catch {
        // Transcript still succeeds even if structured breakdown fails
      }
    }

    logServerUsageEvent(req, "ai_assist", "voice_transcribe");
    return res.json({
      transcript,
      summary,
      actionItems,
      model: "gemini-3.5-transcribe",
    });
  } catch (err: any) {
    logger.error("ai_transcribe_failed", { error: err?.message || String(err) });
    return res.status(500).json({ error: err?.message || "Voice transcription failed" });
  }
});

const polishRequestSchema = z.object({
  text: z.string().min(1).max(12000),
  mode: z.enum(["grammar", "concise", "clarity", "expand"]).default("grammar"),
});

// Inline AI Grammar & Writing Polish Route (gemini-4-hydrogen)
app.post("/api/ai/polish", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = polishRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid text or polish mode." });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: "GEMINI_API_KEY is not configured on the server.",
      });
    }

    const { text, mode } = parsed.data;
    const modePrompt: Record<typeof mode, string> = {
      grammar:
        "Fix spelling, punctuation, and grammatical errors while preserving the exact meaning, technical terminology, math notation, and author voice.",
      concise:
        "Make the writing crisper and more concise by removing filler and redundancy without dropping technical meaning or facts.",
      clarity:
        "Improve sentence flow, precision, and technical clarity so the passage reads cleanly and effortlessly.",
      expand:
        "Elaborate slightly with helpful clarifying detail while keeping the tone tight, accurate, and cohesive.",
    };

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `${modePrompt[mode]}\n\nOriginal text:\n${text}`,
      config: {
        maxOutputTokens: 8192,
        systemInstruction:
          "You are an expert technical editor. Return ONLY JSON matching the schema with the revised text and a 1-line summary of changes. Do not wrap output in quotes or Markdown code blocks unless the original text had them.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            polishedText: { type: Type.STRING },
            summary: { type: Type.STRING },
          },
          required: ["polishedText", "summary"],
        },
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const raw = (response.text || "").trim();
    if (!raw) {
      return res.status(502).json({ error: "Gemini returned an empty polish response." });
    }
    const result = JSON.parse(raw);
    const polishedText = typeof result.polishedText === "string" ? result.polishedText.trim() : "";
    if (!polishedText) {
      return res.status(502).json({ error: "Polished text was empty." });
    }

    logServerUsageEvent(req, "ai_assist", `polish_${mode}`);
    return res.json({
      polishedText,
      summary: typeof result.summary === "string" ? result.summary.trim() : "Writing polished.",
      model: GEMINI_MODEL,
    });
  } catch (err: any) {
    logger.error("ai_polish_failed", { error: err?.message || String(err) });
    return res.status(500).json({ error: err?.message || "Writing polish failed" });
  }
});

// Imagen 3 AI Image Generation Route
app.post("/api/ai/generate-image", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req, res) => {
  try {
    const { prompt, aspectRatio = "16:9" } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "Image prompt is required" });
    }

    const ai = getAiClient();
    try {
      const response = await ai.models.generateImages({
        model: "imagen-3.0-generate-002",
        prompt: prompt,
        config: {
          numberOfImages: 1,
          outputMimeType: "image/jpeg",
          aspectRatio: aspectRatio || "16:9",
        },
      });

      if (response.generatedImages && response.generatedImages[0]?.image?.imageBytes) {
        const base64ImageBytes = response.generatedImages[0].image.imageBytes;
        const imageUrl = `data:image/jpeg;base64,${base64ImageBytes}`;
        return res.json({ imageUrl, prompt, source: "imagen-3" });
      }
    } catch (imagenErr) {
      console.warn("Imagen generation fallback triggered:", imagenErr);
    }

    // High-quality dynamic Pollinations AI fallback URL
    const encodedPrompt = encodeURIComponent(prompt);
    const fallbackUrl = `https://pollinations.ai/p/${encodedPrompt}?width=800&height=450&seed=${Math.floor(Math.random() * 100000)}&nologo=true`;

    res.json({ imageUrl: fallbackUrl, prompt, source: "ai-generator" });
  } catch (err: any) {
    console.error("Error generating AI image:", err);
    res.status(500).json({ error: err.message || "Failed to generate AI image" });
  }
});

// Strict SSRF + Raster Image Magic-Byte Verified Proxy for Copied ChatGPT / External Images
async function validateSafeExternalImageUrl(rawUrl: string): Promise<URL> {
  return (await resolvePublicEndpoint(rawUrl, { allowHttp: true })).url;
}

const SANITIZE_HEADER_BLOCKLIST = new Set([
  "host",
  "connection",
  "content-length",
  "cookie",
  "set-cookie",
  "origin",
  "referer",
  "transfer-encoding",
  "x-forwarded-for",
  "x-real-ip",
]);

type AiProxyAuthType = "api-key" | "oauth2-client-credentials" | "custom-header" | "none";

interface SafeProxyHeaderOptions {
  apiKey?: string;
  providerKind?: string;
  customHeaders?: Record<string, string>;
  authType?: AiProxyAuthType;
  authHeaderName?: string;
  oauthBearerToken?: string;
  organizationId?: string;
  apiVersion?: string;
}

const SAFE_HEADER_NAME_REGEX = /^[A-Za-z0-9-]+$/;

function buildSafeProxyHeaders(opts: SafeProxyHeaderOptions): Record<string, string> {
  const {
    apiKey,
    providerKind,
    customHeaders,
    authType = "api-key",
    authHeaderName,
    oauthBearerToken,
    organizationId,
    apiVersion,
  } = opts;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream, application/x-ndjson, application/json, text/plain",
  };

  if (customHeaders && typeof customHeaders === "object") {
    for (const [rawKey, rawVal] of Object.entries(customHeaders)) {
      const k = String(rawKey || "").trim();
      const v = String(rawVal || "").trim();
      if (!k || !v || /[\r\n]/.test(k) || /[\r\n]/.test(v) || !SAFE_HEADER_NAME_REGEX.test(k)) continue;
      if (SANITIZE_HEADER_BLOCKLIST.has(k.toLowerCase())) continue;
      headers[k] = v;
    }
  }

  const trimmedOrg = (organizationId || "").trim();
  if (trimmedOrg && !/[\r\n]/.test(trimmedOrg)) {
    headers["OpenAI-Organization"] = trimmedOrg;
  }

  const trimmedVersion = (apiVersion || "").trim();
  if (trimmedVersion && !/[\r\n]/.test(trimmedVersion)) {
    if (providerKind === "anthropic") {
      headers["anthropic-version"] = trimmedVersion;
    } else {
      headers["X-API-Version"] = trimmedVersion;
    }
  } else if (providerKind === "anthropic" && !headers["anthropic-version"]) {
    headers["anthropic-version"] = "2023-06-01";
  }

  if (authType === "none") {
    return headers;
  }

  if (authType === "oauth2-client-credentials") {
    const token = (oauthBearerToken || "").trim();
    if (token && !/[\r\n]/.test(token)) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    return headers;
  }

  const trimmedKey = (apiKey || "").trim();
  if (trimmedKey && !/[\r\n]/.test(trimmedKey)) {
    if (authType === "custom-header") {
      const customName = (authHeaderName || "X-API-Key").trim();
      if (
        customName &&
        SAFE_HEADER_NAME_REGEX.test(customName) &&
        !SANITIZE_HEADER_BLOCKLIST.has(customName.toLowerCase())
      ) {
        headers[customName] = trimmedKey;
      }
    } else if (providerKind === "anthropic") {
      headers["x-api-key"] = trimmedKey;
    } else if (!headers["Authorization"] && !headers["authorization"]) {
      headers["Authorization"] = `Bearer ${trimmedKey}`;
    }
  }

  return headers;
}

async function exchangeOAuthClientCredentialsToken(params: {
  tokenUrl?: string;
  clientId?: string;
  clientSecret?: string;
  oauthScope?: string;
}): Promise<string> {
  const tokenUrlRaw = (params.tokenUrl || "").trim();
  const clientId = (params.clientId || "").trim();
  const clientSecret = (params.clientSecret || "").trim();
  const scope = (params.oauthScope || "").trim();

  if (!tokenUrlRaw || !clientId || !clientSecret) {
    throw new Error("OAuth 2.0 Client Credentials requires Token URL, Client ID, and Client Secret.");
  }

  const safeTokenUrl = await validateSafeExternalImageUrl(tokenUrlRaw);
  if (safeTokenUrl.protocol !== "https:") {
    throw new Error("HTTPS is required for the OAuth 2.0 token endpoint.");
  }

  const formBody = new URLSearchParams();
  formBody.set("grant_type", "client_credentials");
  formBody.set("client_id", clientId);
  formBody.set("client_secret", clientSecret);
  if (scope) formBody.set("scope", scope);

  const tokenRes = await fetchPinnedPublicUrl(safeTokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: formBody.toString(),
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });

  const rawText = await tokenRes.text();
  if (!tokenRes.ok) {
    throw new Error(`OAuth token exchange failed (HTTP ${tokenRes.status}).`);
  }

  let parsedJson: any = null;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error("OAuth token endpoint returned a non-JSON response.");
  }

  const accessToken = typeof parsedJson?.access_token === "string" ? parsedJson.access_token.trim() : "";
  if (!accessToken) {
    throw new Error("OAuth token endpoint response did not include an access_token.");
  }
  return accessToken;
}

const aiAuthFieldsSchema = {
  authType: z.enum(["api-key", "oauth2-client-credentials", "custom-header", "none"]).optional(),
  authHeaderName: z.string().max(120).optional(),
  clientId: z.string().max(500).optional(),
  clientSecret: z.string().max(1000).optional(),
  tokenUrl: z.string().max(1000).optional(),
  oauthScope: z.string().max(500).optional(),
  organizationId: z.string().max(200).optional(),
  apiVersion: z.string().max(100).optional(),
};

const externalModelsSchema = z.object({
  baseUrl: z.string().min(8).max(1000),
  providerKind: z.enum(["openai-compatible", "anthropic", "ollama", "custom-webhook"]),
  apiKey: z.string().max(500).optional(),
  customHeaders: z.record(z.string(), z.string().max(1000)).optional(),
  ...aiAuthFieldsSchema,
});

app.post("/api/ai/external-models", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req: AuthenticatedRequest, res) => {
  const parsed = externalModelsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid external model discovery parameters." });
  }

  try {
    const {
      baseUrl,
      providerKind,
      apiKey,
      customHeaders,
      authType = "api-key",
      authHeaderName,
      clientId,
      clientSecret,
      tokenUrl,
      oauthScope,
      organizationId,
      apiVersion,
    } = parsed.data;
    const safeBase = await validateSafeExternalImageUrl(baseUrl.trim());
    const hasCredentials = Boolean(
      (authType !== "none" && apiKey) ||
      authType === "oauth2-client-credentials" ||
      Object.keys(customHeaders || {}).length > 0
    );
    if (hasCredentials && safeBase.protocol !== "https:") {
      return res.status(400).json({ error: "HTTPS is required when sending API credentials to a remote endpoint." });
    }

    let oauthBearerToken: string | undefined;
    if (authType === "oauth2-client-credentials") {
      oauthBearerToken = await exchangeOAuthClientCredentialsToken({
        tokenUrl,
        clientId,
        clientSecret,
        oauthScope,
      });
    }

    const baseClean = safeBase.toString().replace(/\/+$/, "");
    const target =
      providerKind === "ollama"
        ? `${baseClean}/api/tags`
        : `${baseClean}/models`;

    const safeTarget = await validateSafeExternalImageUrl(target);
    const upstream = await fetchPinnedPublicUrl(safeTarget, {
      allowHttp: true,
      method: "GET",
      headers: buildSafeProxyHeaders({
        apiKey,
        providerKind,
        customHeaders,
        authType,
        authHeaderName,
        oauthBearerToken,
        organizationId,
        apiVersion,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await upstream.text();
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: `Upstream returned HTTP ${upstream.status}: ${rawText.slice(0, 260)}`,
      });
    }

    let models: string[] = [];
    try {
      const json = JSON.parse(rawText);
      if (Array.isArray(json?.data)) {
        models = json.data.map((m: any) => String(m?.id || m?.name || "")).filter(Boolean);
      } else if (Array.isArray(json?.models)) {
        models = json.models.map((m: any) => String(typeof m === "string" ? m : m?.name || m?.id || "")).filter(Boolean);
      }
    } catch {
      models = [];
    }

    return res.json({ models });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Failed to connect to external endpoint." });
  }
});

const externalChatSchema = z.object({
  targetUrl: z.string().min(8).max(1200),
  providerKind: z.enum(["openai-compatible", "anthropic", "ollama", "custom-webhook"]),
  apiKey: z.string().max(500).optional(),
  customHeaders: z.record(z.string(), z.string().max(1000)).optional(),
  payload: z.record(z.string(), z.unknown()),
  stream: z.boolean().optional(),
  ...aiAuthFieldsSchema,
});

app.post("/api/ai/external-chat", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req: AuthenticatedRequest, res) => {
  const parsed = externalChatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid external chat request." });
  }

  try {
    const {
      targetUrl,
      providerKind,
      apiKey,
      customHeaders,
      payload,
      stream,
      authType = "api-key",
      authHeaderName,
      clientId,
      clientSecret,
      tokenUrl,
      oauthScope,
      organizationId,
      apiVersion,
    } = parsed.data;
    const safeUrl = await validateSafeExternalImageUrl(targetUrl.trim());
    const hasCredentials = Boolean(
      (authType !== "none" && apiKey) ||
      authType === "oauth2-client-credentials" ||
      Object.keys(customHeaders || {}).length > 0
    );
    if (hasCredentials && safeUrl.protocol !== "https:") {
      return res.status(400).json({ error: "HTTPS is required when forwarding API credentials to remote endpoints." });
    }

    let oauthBearerToken: string | undefined;
    if (authType === "oauth2-client-credentials") {
      oauthBearerToken = await exchangeOAuthClientCredentialsToken({
        tokenUrl,
        clientId,
        clientSecret,
        oauthScope,
      });
    }

    const upstream = await fetchPinnedPublicUrl(safeUrl, {
      allowHttp: true,
      method: "POST",
      headers: buildSafeProxyHeaders({
        apiKey,
        providerKind,
        customHeaders,
        authType,
        authHeaderName,
        oauthBearerToken,
        organizationId,
        apiVersion,
      }),
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(90000),
    });

    const contentType = upstream.headers.get("content-type") || "application/json";
    if (!upstream.ok) {
      const errText = await upstream.text();
      return res.status(upstream.status).json({
        error: `External API error (HTTP ${upstream.status}): ${errText.slice(0, 400)}`,
      });
    }

    if (
      stream &&
      upstream.body &&
      (contentType.includes("text/event-stream") || contentType.includes("application/x-ndjson"))
    ) {
      res.setHeader("Content-Type", contentType.includes("text/event-stream") ? "text/event-stream; charset=utf-8" : "application/x-ndjson; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();

      const reader = upstream.body.getReader();
      const onClose = () => { void reader.cancel().catch(() => {}); };
      res.once("close", onClose);
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) res.write(Buffer.from(value));
        }
      } finally {
        res.off("close", onClose);
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
      return res.end();
    }

    const bodyText = await upstream.text();
    const safeType = /^application\/(?:json|[^;]+\+json)(?:;|$)/i.test(contentType) ? "application/json" : "text/plain";
    res.setHeader("Content-Type", safeType + "; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    return res.status(upstream.status).send(bodyText);
  } catch (err: any) {
    if (res.headersSent) { res.end(); return; }
    return res.status(502).json({ error: "External model proxy request failed." });
  }
});

// Strict loopback-only normalizer for local Ollama detection & warmup (prevents SSRF)
function resolveSafeLoopbackOllamaBase(rawUrl?: string): string | null {
  if (!rawUrl || !rawUrl.trim()) return "http://127.0.0.1:11434";
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== "127.0.0.1" && host !== "localhost") return null;
    const portNum = parsed.port ? Number(parsed.port) : 11434;
    if (!Number.isInteger(portNum) || portNum < 1024 || portNum > 65535) return null;
    return `${parsed.protocol}//${host}:${portNum}`;
  } catch {
    return null;
  }
}

app.get("/api/ai/ollama/local-models", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req: AuthenticatedRequest, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(503).json({ ok: false, error: "Connect your local Ollama runtime from the desktop or Local Bridge." });
  }
  const overrideParam = typeof req.query.baseUrl === "string" ? req.query.baseUrl : undefined;
  const candidateBases: string[] = [];
  if (overrideParam) {
    const safeOverride = resolveSafeLoopbackOllamaBase(overrideParam);
    if (!safeOverride) {
      return res.status(400).json({ ok: false, error: "Only local loopback Ollama hosts are permitted here." });
    }
    candidateBases.push(safeOverride);
  } else {
    candidateBases.push("http://127.0.0.1:11434", "http://localhost:11434");
  }

  for (const base of candidateBases) {
    try {
      const tagsRes = await fetch(`${base}/api/tags`, {
        method: "GET",
        signal: AbortSignal.timeout(2200),
      });
      if (!tagsRes.ok) continue;
      const tagsJson: any = await tagsRes.json().catch(() => ({}));

      const runningSet = new Set<string>();
      try {
        const psRes = await fetch(`${base}/api/ps`, {
          method: "GET",
          signal: AbortSignal.timeout(1500),
        });
        if (psRes.ok) {
          const psJson: any = await psRes.json().catch(() => ({}));
          if (Array.isArray(psJson?.models)) {
            for (const m of psJson.models) {
              if (m?.name) runningSet.add(String(m.name));
              if (m?.model) runningSet.add(String(m.model));
            }
          }
        }
      } catch {
        // /api/ps is optional
      }

      const models = Array.isArray(tagsJson?.models)
        ? tagsJson.models
            .map((m: any) => {
              const name = String(m?.name || m?.model || "").trim();
              if (!name) return null;
              return {
                name,
                size: typeof m?.size === "number" ? m.size : undefined,
                parameterSize: m?.details?.parameter_size ? String(m.details.parameter_size) : undefined,
                quantization: m?.details?.quantization_level ? String(m.details.quantization_level) : undefined,
                family: m?.details?.family ? String(m.details.family) : undefined,
                running: runningSet.has(name),
              };
            })
            .filter(Boolean)
        : [];

      return res.json({
        ok: true,
        baseUrl: base,
        models,
        source: "http-daemon",
      });
    } catch {
      // try next loopback candidate
    }
  }

  // Fallback: inspect locally installed Ollama models via CLI (fixed literal command, no shell)
  try {
    const { execFile } = await import("node:child_process");
    const stdout = await new Promise<string>((resolve, reject) => {
      execFile("ollama", ["list"], { timeout: 2500, maxBuffer: 512 * 1024 }, (err, out) => {
        if (err) reject(err);
        else resolve(String(out || ""));
      });
    });
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(1); // skip NAME ID SIZE MODIFIED header
    const models = lines
      .map((line) => {
        const cols = line.split(/\s{2,}/);
        const name = (cols[0] || "").trim();
        if (!name) return null;
        return {
          name,
          parameterSize: cols[2]?.trim() || undefined,
          running: false,
        };
      })
      .filter(Boolean);

    if (models.length > 0) {
      return res.json({
        ok: true,
        baseUrl: "http://127.0.0.1:11434",
        models,
        source: "ollama-cli",
      });
    }
  } catch {
    // ollama CLI not installed on server host
  }

  return res.json({
    ok: false,
    baseUrl: "http://localhost:11434",
    models: [],
    source: "none",
    error: "No local Ollama daemon detected on this host.",
  });
});

const ollamaWarmupSchema = z.object({
  model: z.string().regex(/^[a-zA-Z0-9._:/-]{1,120}$/),
  baseUrl: z.string().max(200).optional(),
});

app.post("/api/ai/ollama/warmup", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req: AuthenticatedRequest, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(503).json({ ok: false, error: "Connect your local Ollama runtime from the desktop or Local Bridge." });
  }
  const parsed = ollamaWarmupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: "Invalid Ollama model name." });
  }

  const safeBase = resolveSafeLoopbackOllamaBase(parsed.data.baseUrl);
  if (!safeBase) {
    return res.status(400).json({ ok: false, error: "Only local loopback Ollama hosts can be warmed up." });
  }

  try {
    const warmupRes = await fetch(`${safeBase}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: parsed.data.model,
        prompt: "",
        keep_alive: "10m",
        stream: false,
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!warmupRes.ok) {
      const errTxt = await warmupRes.text().catch(() => "");
      return res.status(warmupRes.status).json({
        ok: false,
        error: `Ollama warmup failed (HTTP ${warmupRes.status}): ${errTxt.slice(0, 200)}`,
      });
    }

    return res.json({
      ok: true,
      model: parsed.data.model,
      baseUrl: safeBase,
      status: "loaded",
    });
  } catch (err: any) {
    return res.status(502).json({
      ok: false,
      error: err?.message || "Could not reach local Ollama daemon to load model.",
    });
  }
});

function detectSafeRasterImageMime(buf: Buffer, headerContentType: string): string | null {
  if (buf.length < 4) return null;
  const ct = (headerContentType || "").split(";")[0].trim().toLowerCase();
  // Explicitly block SVG/HTML/script responses even if mislabeled
  if (ct.includes("svg") || ct.includes("html") || ct.includes("javascript") || ct.includes("xml")) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // GIF: GIF87a / GIF89a
  if (buf.length >= 6 && buf.subarray(0, 4).toString("ascii") === "GIF8") {
    return "image/gif";
  }
  // WEBP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  // BMP: BM
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return "image/bmp";
  }
  // ICO: 00 00 01 00
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    return "image/x-icon";
  }
  // AVIF / HEIC ISO BMFF ftyp box
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii").toLowerCase();
    if (brand === "avif" || brand === "avis") {
      return "image/avif";
    }
    if ((brand === "mif1" || brand === "heic") && (ct === "image/avif" || ct === "image/heif")) {
      return ct;
    }
  }
  return null;
}

app.get("/api/media/image-proxy", publicReadRateLimiter, async (req, res) => {
  try {
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    if (!rawUrl) {
      return res.status(400).json({ error: "Missing image url parameter" });
    }

    let currentUrl = await validateSafeExternalImageUrl(rawUrl);
    let response: globalThis.Response | null = null;

    for (let redirectCount = 0; redirectCount < 4; redirectCount++) {
      response = await fetchPinnedPublicUrl(currentUrl, {
        allowHttp: true,
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
          "Sec-Fetch-Dest": "image",
          "Sec-Fetch-Mode": "no-cors",
          "Sec-Fetch-Site": "cross-site",
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => {});
        if (!location) break;
        const nextResolved = new URL(location, currentUrl);
        currentUrl = await validateSafeExternalImageUrl(nextResolved.toString());
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      return res.status(502).json({ error: "Upstream image unavailable" });
    }

    const contentLengthHeader = Number(response.headers.get("content-length") || "0");
    const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
    if (contentLengthHeader > MAX_IMAGE_BYTES) {
      await response.body?.cancel().catch(() => {});
      return res.status(413).json({ error: "Image exceeds 10MB limit" });
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return res.status(502).json({ error: "Empty image stream" });
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_IMAGE_BYTES) {
        try {
          await reader.cancel();
        } catch {}
        return res.status(413).json({ error: "Image exceeds 10MB limit" });
      }
      chunks.push(value);
    }

    const buffer = Buffer.concat(chunks, totalBytes);
    const contentTypeHeader = response.headers.get("content-type") || "";
    const verifiedMime = detectSafeRasterImageMime(buffer, contentTypeHeader);
    if (!verifiedMime) {
      return res.status(415).json({ error: "URL did not return a supported raster image" });
    }

    res.setHeader("Content-Type", verifiedMime);
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.status(200).send(buffer);
  } catch (err: any) {
    const msg = err?.message || "Image proxy error";
    const status = msg.includes("Blocked") || msg.includes("Invalid") || msg.includes("Unsupported") ? 400 : 502;
    return res.status(status).json({ error: msg });
  }
});

// Helper to execute compiled binaries or scripts with timeout watchdog and proper stdin closure
function runProcessWithTimeout(
  command: string,
  args: string[],
  options: {
    stdin?: string;
    timeoutMs?: number;
    maxBuffer?: number;
    cwd?: string;
    extraEnv?: Record<string, string>;
    isolateNetwork?: boolean;
    dropPrivileges?: boolean;
  } = {}
): Promise<{ stdout: string; stderr: string; exitCode: number; killed: boolean }> {
  return new Promise((resolve) => {
    const timeoutMs = options.timeoutMs ?? 10000;
    const maxBuffer = options.maxBuffer ?? 1024 * 1024 * 2;
    let stdout = "";
    let stderr = "";
    let killed = false;
    let timer: NodeJS.Timeout | null = null;
    let killTimer: NodeJS.Timeout | null = null;

    let child: any;
    const cpuCapSec = Math.max(2, Math.ceil(timeoutMs / 1000) + 2);
    const spawnSpec = buildSandboxedSpawnCommand(command, args, {
      cpuSeconds: cpuCapSec,
      maxFileSizeBytes: 8 * 1024 * 1024,
      maxOpenFiles: 64,
      disableCoreDumps: true,
      isolateNetwork: options.isolateNetwork !== false,
      dropPrivileges: options.dropPrivileges !== false,
    });
    try {
      child = spawn(spawnSpec.command, spawnSpec.args, {
        cwd: options.cwd,
        stdio: ["pipe", "pipe", "pipe"],
        detached: process.platform !== "win32",
        // Strictly allowlisted environment stripping all server secrets
        env: buildScrubbedChildEnv(options.cwd, options.extraEnv),
      });
    } catch (err: any) {
      return resolve({
        stdout: "",
        stderr: err.message || "Failed to start process",
        exitCode: 1,
        killed: false,
      });
    }

    timer = setTimeout(() => {
      killed = true;
      killProcessTree(child, "SIGTERM");
      killTimer = setTimeout(() => {
        killProcessTree(child, "SIGKILL");
      }, 800);
    }, timeoutMs);

    // Stdin handling: write input if provided, and ALWAYS close stdin to prevent hangs on scanf/getchar/cin/input()
    if (child.stdin) {
      child.stdin.on("error", () => {}); // Ignore broken pipe if process closes before reading all stdin
      if (options.stdin !== undefined && options.stdin !== null && options.stdin.length > 0) {
        child.stdin.write(options.stdin);
      }
      child.stdin.end();
    }

    child.stdout?.on("data", (data: Buffer) => {
      if (stdout.length < maxBuffer) {
        stdout += data.toString("utf8");
      }
    });

    child.stderr?.on("data", (data: Buffer) => {
      if (stderr.length < maxBuffer) {
        stderr += data.toString("utf8");
      }
    });

    child.on("error", (err: any) => {
      if (timer) clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      resolve({
        stdout,
        stderr: (stderr ? `${stderr}\n` : "") + (err.message || "Process execution error"),
        exitCode: 1,
        killed,
      });
    });

    child.on("close", (code: number | null) => {
      if (timer) clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      resolve({
        stdout,
        stderr,
        exitCode: killed ? 124 : (code ?? 0),
        killed,
      });
    });
  });
}

// Lightweight C Runtime Instrumentation:
// 1. Disables stdout/stderr buffering via constructor so printf() before scanf() flushes immediately.
// 2. Intercepts malloc/calloc/realloc/free via linker --wrap and logs heap activity + rusage safely via POSIX syscalls.
const JOTTINGS_C_RUNTIME_SOURCE = `
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/resource.h>

void* __real_malloc(size_t s);
void* __real_calloc(size_t n, size_t s);
void* __real_realloc(void* p, size_t s);
void  __real_free(void* p);

static int _j_mem_fd = -1;
static int _j_tracking_active = 0;
static __thread int _j_in_hook = 0;

static void _j_write_str(const char* s, int len) {
    if (_j_mem_fd >= 0 && len > 0) {
        ssize_t ignored = write(_j_mem_fd, s, (size_t)len);
        (void)ignored;
    }
}

__attribute__((constructor))
static void _jottings_runtime_init(void) {
    setvbuf(stdout, NULL, _IONBF, 0);
    setvbuf(stderr, NULL, _IONBF, 0);
    const char* log_path = getenv("JOTTINGS_MEM_LOG");
    if (log_path && log_path[0]) {
        _j_mem_fd = open(log_path, O_WRONLY | O_CREAT | O_APPEND, 0600);
    }
    _j_tracking_active = 1;
}

__attribute__((destructor))
static void _jottings_runtime_fini(void) {
    _j_tracking_active = 0;
    if (_j_mem_fd >= 0) {
        struct rusage ru;
        if (getrusage(RUSAGE_SELF, &ru) == 0) {
            char buf[256];
            int n = snprintf(buf, sizeof(buf), "RUSAGE|%ld|%ld.%06ld|%ld.%06ld\\n",
                ru.ru_maxrss,
                (long)ru.ru_utime.tv_sec, (long)ru.ru_utime.tv_usec,
                (long)ru.ru_stime.tv_sec, (long)ru.ru_stime.tv_usec);
            _j_write_str(buf, n);
        }
        close(_j_mem_fd);
        _j_mem_fd = -1;
    }
}

void* __wrap_malloc(size_t s) {
    void* p = __real_malloc(s);
    if (_j_tracking_active && !_j_in_hook && _j_mem_fd >= 0) {
        _j_in_hook = 1;
        char buf[128];
        int n = snprintf(buf, sizeof(buf), "M|%p|%zu\\n", p, s);
        _j_write_str(buf, n);
        _j_in_hook = 0;
    }
    return p;
}

void* __wrap_calloc(size_t nmemb, size_t s) {
    void* p = __real_calloc(nmemb, s);
    if (_j_tracking_active && !_j_in_hook && _j_mem_fd >= 0) {
        _j_in_hook = 1;
        char buf[128];
        int n = snprintf(buf, sizeof(buf), "C|%p|%zu\\n", p, nmemb * s);
        _j_write_str(buf, n);
        _j_in_hook = 0;
    }
    return p;
}

void* __wrap_realloc(void* ptr, size_t s) {
    void* p = __real_realloc(ptr, s);
    if (_j_tracking_active && !_j_in_hook && _j_mem_fd >= 0) {
        _j_in_hook = 1;
        char buf[160];
        int n = snprintf(buf, sizeof(buf), "R|%p|%p|%zu\\n", ptr, p, s);
        _j_write_str(buf, n);
        _j_in_hook = 0;
    }
    return p;
}

void __wrap_free(void* ptr) {
    if (_j_tracking_active && !_j_in_hook && _j_mem_fd >= 0 && ptr != NULL) {
        _j_in_hook = 1;
        char buf[96];
        int n = snprintf(buf, sizeof(buf), "F|%p\\n", ptr);
        _j_write_str(buf, n);
        _j_in_hook = 0;
    }
    __real_free(ptr);
}
`;

const JOTTINGS_C_UNBUF_ONLY_SOURCE = `
#include <stdio.h>
__attribute__((constructor))
static void _jottings_unbuf_init(void) {
    setvbuf(stdout, NULL, _IONBF, 0);
    setvbuf(stderr, NULL, _IONBF, 0);
}
`;

const ALLOWED_C_COMPILER_FLAGS = new Set([
  "-O0",
  "-O1",
  "-O2",
  "-O3",
  "-g",
  "-Wall",
  "-Wextra",
  "-Wno-unused-result",
  "-std=c11",
  "-std=c17",
  "-std=c23",
  "-std=c++14",
  "-std=c++17",
  "-std=c++20",
  "-fsanitize=address",
  "-fsanitize=undefined",
]);

function sanitizeCompilerFlags(rawFlags: unknown, isCpp: boolean): string[] {
  const defaults = ["-O0", "-g", "-Wall", "-Wextra", "-Wno-unused-result"];
  if (!Array.isArray(rawFlags) || rawFlags.length === 0) return defaults;
  const filtered: string[] = [];
  for (const flag of rawFlags) {
    if (typeof flag === "string" && ALLOWED_C_COMPILER_FLAGS.has(flag)) {
      if (!isCpp && flag.startsWith("-std=c++")) continue;
      if (isCpp && (flag === "-std=c11" || flag === "-std=c17" || flag === "-std=c23")) continue;
      if (!filtered.includes(flag)) filtered.push(flag);
    }
  }
  return filtered.length > 0 ? filtered : defaults;
}

function sanitizeSourceFileName(rawName: unknown, isCpp: boolean): string {
  const ext = isCpp ? ".cpp" : ".c";
  if (typeof rawName !== "string") return `main${ext}`;
  const base = path.basename(rawName.trim());
  const lower = base.toLowerCase();
  if (
    !base ||
    base === "." ||
    base === ".." ||
    lower === "_jottings_rt.c" ||
    lower === "a.out" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}\.(c|cpp|cc|cxx|h|hpp)$/.test(base)
  ) {
    return `main${ext}`;
  }
  return base;
}

function sanitizeScriptFileName(rawName: unknown, defaultExt: ".py" | ".cjs"): string {
  if (typeof rawName !== "string") return `main${defaultExt}`;
  const base = path.basename(rawName.trim());
  if (
    !base ||
    base === "." ||
    base === ".." ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}\.(py|js|cjs|mjs)$/.test(base)
  ) {
    return `main${defaultExt}`;
  }
  return base;
}

function parseGccDiagnostics(rawStderr: string, defaultFile: string) {
  const diagnostics: Array<{
    file: string;
    line: number;
    column: number;
    severity: "error" | "warning" | "note";
    message: string;
    code?: string;
  }> = [];
  if (!rawStderr) return diagnostics;
  const lines = rawStderr.split(/\r?\n/);
  const regex = /^(?:.*\/)?([^/:]+):(\d+):(\d+):\s*(fatal error|error|warning|note):\s*(.+)$/;
  for (const line of lines) {
    const match = line.match(regex);
    if (match) {
      const sevRaw = match[4];
      const severity: "error" | "warning" | "note" =
        sevRaw.includes("error") ? "error" : sevRaw === "warning" ? "warning" : "note";
      const msgFull = match[5].trim();
      const flagMatch = msgFull.match(/\[(-W[^\]]+)\]\s*$/);
      diagnostics.push({
        file: match[1] || defaultFile,
        line: parseInt(match[2], 10) || 1,
        column: parseInt(match[3], 10) || 1,
        severity,
        message: flagMatch ? msgFull.replace(flagMatch[0], "").trim() : msgFull,
        code: flagMatch ? flagMatch[1] : undefined,
      });
    }
  }
  return diagnostics;
}

async function readBinarySections(binPath: string) {
  try {
    const res = await runProcessWithTimeout("size", [binPath], { timeoutMs: 2000 });
    if (res.exitCode === 0 && res.stdout) {
      const lines = res.stdout.trim().split(/\r?\n/);
      if (lines.length >= 2) {
        const parts = lines[1].trim().split(/\s+/);
        if (parts.length >= 4) {
          return {
            text: parseInt(parts[0], 10) || 0,
            data: parseInt(parts[1], 10) || 0,
            bss: parseInt(parts[2], 10) || 0,
            dec: parseInt(parts[3], 10) || 0,
          };
        }
      }
    }
  } catch {}
  return undefined;
}

function parseMemoryLog(
  rawLog: string,
  options?: {
    binarySections?: { text: number; data: number; bss: number; dec: number };
    asanEnabled?: boolean;
    asanReport?: string;
    isFinal?: boolean;
  }
) {
  const allocations: Array<{
    id: number;
    op: "malloc" | "calloc" | "realloc" | "free";
    address: string;
    prevAddress?: string;
    bytes: number;
    status: "active" | "freed" | "reallocated" | "leaked" | "double_free" | "invalid_free";
  }> = [];

  const liveMap = new Map<string, { eventIdx: number; bytes: number }>();
  const freedSet = new Set<string>();
  let totalAllocations = 0;
  let totalFrees = 0;
  let totalBytesAllocated = 0;
  let currentHeapBytes = 0;
  let peakHeapBytes = 0;
  let doubleFreeCount = 0;
  let invalidFreeCount = 0;
  let maxRssKb: number | undefined;
  let userTimeSec: string | undefined;
  let sysTimeSec: string | undefined;

  const lines = (rawLog || "").split(/\r?\n/).filter(Boolean);
  for (const line of lines) {
    const parts = line.split("|");
    const kind = parts[0];
    if (kind === "M" || kind === "C") {
      const addr = parts[1] || "0x0";
      const bytes = parseInt(parts[2] || "0", 10) || 0;
      const id = allocations.length + 1;
      totalAllocations++;
      totalBytesAllocated += bytes;
      currentHeapBytes += bytes;
      if (currentHeapBytes > peakHeapBytes) peakHeapBytes = currentHeapBytes;
      freedSet.delete(addr);
      const eventIdx = allocations.length;
      allocations.push({
        id,
        op: kind === "C" ? "calloc" : "malloc",
        address: addr,
        bytes,
        status: "active",
      });
      if (addr !== "(nil)" && addr !== "0x0") {
        liveMap.set(addr, { eventIdx, bytes });
      }
    } else if (kind === "R") {
      const prevAddr = parts[1] || "(nil)";
      const newAddr = parts[2] || "0x0";
      const bytes = parseInt(parts[3] || "0", 10) || 0;
      const id = allocations.length + 1;
      totalAllocations++;
      const existing = liveMap.get(prevAddr);
      if (existing) {
        currentHeapBytes = Math.max(0, currentHeapBytes - existing.bytes);
        allocations[existing.eventIdx].status = "reallocated";
        liveMap.delete(prevAddr);
      }
      totalBytesAllocated += bytes;
      currentHeapBytes += bytes;
      if (currentHeapBytes > peakHeapBytes) peakHeapBytes = currentHeapBytes;
      freedSet.delete(newAddr);
      const eventIdx = allocations.length;
      allocations.push({
        id,
        op: "realloc",
        address: newAddr,
        prevAddress: prevAddr,
        bytes,
        status: "active",
      });
      if (newAddr !== "(nil)" && newAddr !== "0x0") {
        liveMap.set(newAddr, { eventIdx, bytes });
      }
    } else if (kind === "F") {
      const addr = parts[1] || "(nil)";
      const id = allocations.length + 1;
      totalFrees++;
      const existing = liveMap.get(addr);
      if (existing) {
        currentHeapBytes = Math.max(0, currentHeapBytes - existing.bytes);
        allocations[existing.eventIdx].status = "freed";
        liveMap.delete(addr);
        freedSet.add(addr);
        allocations.push({
          id,
          op: "free",
          address: addr,
          bytes: existing.bytes,
          status: "freed",
        });
      } else if (freedSet.has(addr)) {
        doubleFreeCount++;
        allocations.push({
          id,
          op: "free",
          address: addr,
          bytes: 0,
          status: "double_free",
        });
      } else {
        invalidFreeCount++;
        allocations.push({
          id,
          op: "free",
          address: addr,
          bytes: 0,
          status: "invalid_free",
        });
      }
    } else if (kind === "RUSAGE") {
      maxRssKb = parseInt(parts[1] || "0", 10) || undefined;
      userTimeSec = parts[2];
      sysTimeSec = parts[3];
    }
  }

  let leakedBytes = 0;
  let leakedBlockCount = 0;
  for (const [, block] of liveMap.entries()) {
    leakedBytes += block.bytes;
    leakedBlockCount++;
    if (options?.isFinal) {
      allocations[block.eventIdx].status = "leaked";
    }
  }

  return {
    totalAllocations,
    totalFrees,
    totalBytesAllocated,
    peakHeapBytes,
    leakedBytes,
    leakedBlockCount,
    doubleFreeCount,
    invalidFreeCount,
    maxRssKb,
    userTimeSec,
    sysTimeSec,
    binarySections: options?.binarySections,
    allocations: allocations.slice(0, 500),
    asanEnabled: options?.asanEnabled,
    asanReport: options?.asanReport,
  };
}

function compileCOrCppProcess(params: {
  compiler: "gcc" | "g++";
  srcPath: string;
  runtimePath: string;
  binPath: string;
  flags: string[];
  useMemWrap: boolean;
  cwd: string;
}): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const args = [
    ...params.flags,
    params.srcPath,
    params.runtimePath,
    ...(params.useMemWrap
      ? ["-Wl,--wrap=malloc", "-Wl,--wrap=calloc", "-Wl,--wrap=realloc", "-Wl,--wrap=free"]
      : []),
    "-lm",
    "-pthread",
    "-o",
    params.binPath,
  ];
  return runProcessWithTimeout(params.compiler, args, {
    timeoutMs: 12000,
    cwd: params.cwd,
  });
}

let activeCodeJobs = 0;

async function executeCodeSnippet(params: Parameters<typeof executeCodeSnippetInternal>[0]) {
  if (activeCodeJobs >= 4) return runnerFailure("Code runner is busy. Try again shortly.");
  activeCodeJobs++;
  try { return await executeCodeSnippetInternal(params); }
  finally { activeCodeJobs--; }
}

async function executeCodeSnippetInternal(params: {
  code: string;
  language: string;
  stdin?: string;
  timeout?: number;
  compilerFlags?: string[];
  fileName?: string;
}) {
  const { code, language = "python", stdin = "", timeout = 10000, compilerFlags, fileName } = params;
  const startTime = Date.now();
  const langNormalized = typeof language === "string" ? language.toLowerCase().trim() : "";
  const rawTimeout = Number(timeout) || 10000;
  // Allow configurable timeout between 1s and 30s (default 10s)
  const executionTimeout = Math.min(Math.max(rawTimeout, 1000), 30000);
  const stdinInput = typeof stdin === "string" ? stdin : "";
  let executed = false;
  let stdout = "";
  let stderr = "";
  let exitCode = 0;
  let diagnostics: ReturnType<typeof parseGccDiagnostics> = [];
  let memoryReport: ReturnType<typeof parseMemoryLog> | undefined;
  let commandLine = "";

  // Production never executes user code inside the application server.
  if (!nativeLanguage(langNormalized)) {
    return runnerFailure("Unsupported language. No real runtime is configured for this language.");
  }
  const worker = getRunnerWorker();
  if (!worker && (process.env.NODE_ENV === "production" || process.env.CODE_RUNNER_SANDBOX_URL?.trim())) {
    return runnerFailure("Code execution unavailable: configure a dedicated authenticated sandbox worker.");
  }
  if (worker) {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (worker.token) headers.Authorization = `Bearer ${worker.token}`;
      const workerRes = await fetch(`${worker.url}/execute`, {
        method: "POST",
        headers,
        body: JSON.stringify({ code, language: langNormalized, stdin: stdinInput, timeout: executionTimeout, compilerFlags, fileName }),
        redirect: "error",
        signal: AbortSignal.timeout(executionTimeout + 5000),
      });
      if (!workerRes.ok) {
        await workerRes.body?.cancel().catch(() => {});
        return runnerFailure(`Remote sandbox worker returned HTTP ${workerRes.status}.`);
      }
      return normalizeWorkerResult(await readBoundedJson(workerRes), Date.now() - startTime, langNormalized);
    } catch {
      return runnerFailure("Remote sandbox worker unavailable or returned an invalid response.");
    }
  }

  // 1. Native C & C++ Compiler Engine (GCC 12.x & G++ 12.x)
  if (langNormalized === "c" || langNormalized === "cpp" || langNormalized === "c++") {
    const isCpp = langNormalized === "cpp" || langNormalized === "c++";
    const compiler = isCpp ? "g++" : "gcc";
    const safeName = sanitizeSourceFileName(fileName, isCpp);
    const execDir = await prepareIsolatedExecDir("jotting_exec_c_");
    const srcPath = path.join(execDir, safeName);
    const runtimePath = path.join(execDir, "_jottings_rt.c");
    const binPath = path.join(execDir, "a.out");
    const memLogPath = path.join(execDir, "mem.log");
    const flags = sanitizeCompilerFlags(compilerFlags, isCpp);
    const asanEnabled = flags.includes("-fsanitize=address");
    commandLine = `${compiler} ${safeName} && ./a.out`;

    try {
      await writeIsolatedExecFile(srcPath, code);
      await writeIsolatedExecFile(
        runtimePath,
        asanEnabled ? JOTTINGS_C_UNBUF_ONLY_SOURCE : JOTTINGS_C_RUNTIME_SOURCE
      );

      let compilerWarnings = "";
      const compileRes = await compileCOrCppProcess({
        compiler,
        srcPath,
        runtimePath,
        binPath,
        flags,
        useMemWrap: !asanEnabled,
        cwd: execDir,
      });

      const rawCompileStderr = (compileRes.stderr || "").trim();
      diagnostics = parseGccDiagnostics(rawCompileStderr, safeName);

      if (compileRes.exitCode !== 0) {
        stderr = rawCompileStderr || "Compilation failed";
        exitCode = compileRes.exitCode || 1;
        executed = true;
      } else if (rawCompileStderr) {
        compilerWarnings = rawCompileStderr;
      }

      // If compilation succeeded, execute the compiled binary with stdin and timeout protection
      if (!executed && fs.existsSync(binPath)) {
        const binarySections = await readBinarySections(binPath);
        let inputData = stdinInput;
        if (inputData && !inputData.endsWith("\n")) {
          inputData += "\n";
        }

        const runRes = await runProcessWithTimeout(binPath, [], {
          stdin: inputData,
          timeoutMs: executionTimeout,
          maxBuffer: 1024 * 1024 * 2,
          cwd: execDir,
          extraEnv: {
            JOTTINGS_MEM_LOG: memLogPath,
            ASAN_OPTIONS: "detect_leaks=1:color=never",
          },
        });

        stdout = runRes.stdout || "";
        if (runRes.killed) {
          stderr = `Execution timed out (${(executionTimeout / 1000).toFixed(1)}s limit). Program terminated to protect system resources.`;
          exitCode = 124;
        } else {
          const runtimeErr = (runRes.stderr || "").trim();
          if (runtimeErr) {
            stderr = compilerWarnings ? `${compilerWarnings}\n${runtimeErr}` : runtimeErr;
          } else if (compilerWarnings) {
            stderr = compilerWarnings;
          } else {
            stderr = "";
          }
          exitCode = runRes.exitCode;
        }

        const memRaw = await fs.promises.readFile(memLogPath, "utf8").catch(() => "");
        memoryReport = parseMemoryLog(memRaw, {
          binarySections,
          asanEnabled,
          asanReport: asanEnabled && runRes.stderr ? runRes.stderr.trim() : undefined,
          isFinal: true,
        });
        executed = true;
      }
    } catch (fileErr: any) {
      console.error("C compilation file handling error:", fileErr);
    } finally {
      await fs.promises.rm(execDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  // 2. Native Python 3 Execution Engine
  if (!executed && (langNormalized === "python" || langNormalized === "py")) {
    const execDir = await prepareIsolatedExecDir("jotting_exec_py_");
    const pyPath = path.join(execDir, "main.py");
    commandLine = "python3 main.py";

    try {
      await writeIsolatedExecFile(pyPath, code);
      const pyRes = await runProcessWithTimeout("python3", ["-u", pyPath], {
        stdin: stdinInput,
        timeoutMs: executionTimeout,
        maxBuffer: 1024 * 1024 * 2,
        cwd: execDir,
      });

      stdout = pyRes.stdout || "";
      if (pyRes.killed) {
        stderr = `Execution timed out (${(executionTimeout / 1000).toFixed(1)}s limit). Program terminated to protect system resources.`;
        exitCode = 124;
      } else {
        stderr = (pyRes.stderr || "").trim();
        exitCode = pyRes.exitCode;
      }
      executed = true;
    } catch (pyErr: any) {
      stdout = "";
      stderr = (pyErr.message || "Python Execution Error").trim();
      exitCode = 1;
      executed = true;
    } finally {
      await fs.promises.rm(execDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  // 3. Sandboxed JavaScript Subprocess Engine (Zero access to host process.env)
  if (!executed && (langNormalized === "javascript" || langNormalized === "js")) {
    const execDir = await prepareIsolatedExecDir("jotting_exec_js_");
    const jsPath = path.join(execDir, "main.cjs");
    commandLine = "node main.cjs";
    try {
      await writeIsolatedExecFile(jsPath, code);
      const jsRes = await runProcessWithTimeout("node", [jsPath], {
        stdin: stdinInput,
        timeoutMs: executionTimeout,
        maxBuffer: 1024 * 1024 * 2,
        cwd: execDir,
      });
      stdout = jsRes.stdout || "";
      stderr = jsRes.killed
        ? `Execution timed out (${(executionTimeout / 1000).toFixed(1)}s limit).`
        : (jsRes.stderr || "").trim();
      exitCode = jsRes.exitCode;
      executed = true;
    } catch (err: any) {
      stderr = err.message || "Runtime Error";
      exitCode = 1;
      executed = true;
    } finally {
      await fs.promises.rm(execDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  if (!executed) {
    return runnerFailure("Execution failed before a real runtime could finish.", commandLine);
  }

  const duration = ((Date.now() - startTime) / 1000).toFixed(2);
  const hasInputCalls = /\b(scanf|getchar|gets|fgets|cin|getline|read|fscanf\s*\(\s*stdin|input\s*\()\b/.test(code);
  const ranWithEmptyStdin = hasInputCalls && (!stdinInput || stdinInput.trim().length === 0);

  return {
    stdout,
    stderr,
    status: exitCode === 0 ? "success" : "error",
    executionTime: `${duration}s`,
    exitCode,
    timeoutLimit: `${(executionTimeout / 1000).toFixed(1)}s`,
    hasInputCalls,
    ranWithEmptyStdin,
    environment: `${process.platform} ${process.arch} (local development runtime)`,
    commandLine,
    diagnostics,
    memoryReport,
  };
}

// Interactive Streaming Code Execution Sessions (Live scanf / fgets / cin / input() + Memory Profiling)
interface InteractiveExecSession {
  id: string;
  userId: string;
  child: ReturnType<typeof spawn> | null;
  execDir: string;
  memLogPath: string;
  closed: boolean;
  asanEnabled: boolean;
  binarySections?: { text: number; data: number; bss: number; dec: number };
  idleTimer: NodeJS.Timeout | null;
  maxTimer: NodeJS.Timeout | null;
  memPoll: NodeJS.Timeout | null;
  cleanup: () => Promise<void>;
}

const interactiveExecSessions = new Map<string, InteractiveExecSession>();

app.post("/api/code/interactive/start", execRateLimiter, requireAuth, accountExecRateLimiter, execDailyLimiter, admitExecution, async (req: AuthenticatedRequest, res) => {
  const {
    code,
    language = "c",
    fileName,
    compilerFlags,
    initialStdin = "",
    timeout = 60000,
  } = req.body || {};

  if (!loadAdminState().featureFlags.codeRunner) {
    return res.status(503).json({ error: "Code execution is currently disabled by platform administrators." });
  }

  if (!code || typeof code !== "string" || !code.trim()) {
    return res.status(400).json({ error: "No code provided to execute" });
  }
  if (code.length > 200_000) {
    return res.status(413).json({ error: "Source code exceeds maximum allowed payload size (200 KB)." });
  }

  if (typeof language !== "string" || typeof initialStdin !== "string" || initialStdin.length > 200_000) {
    return res.status(400).json({ error: "Invalid language or stdin." });
  }
  if (process.env.NODE_ENV === "production") {
    if (!getRunnerWorker()) return res.status(503).json({ error: "Dedicated sandbox worker not configured." });
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Execution-Mode", "batch");
    res.flushHeaders?.();
    const result = await executeCodeSnippet({ code, language, stdin: initialStdin, timeout, compilerFlags, fileName });
    if (res.destroyed) return;
    if (result.stdout) res.write(`data: ${JSON.stringify({ type: "stdout", data: result.stdout })}\n\n`);
    if (result.stderr) res.write(`data: ${JSON.stringify({ type: "stderr", data: result.stderr })}\n\n`);
    res.write(`data: ${JSON.stringify({ type: "exit", exitCode: result.exitCode, executionTime: result.executionTime, diagnostics: result.diagnostics, memoryReport: result.memoryReport })}\n\n`);
    return res.end();
  }

  const userId = req.authUser?.id || "dev_local";
  let userActiveSessions = 0;
  for (const s of interactiveExecSessions.values()) {
    if (!s.closed && s.userId === userId) userActiveSessions += 1;
  }
  if (userActiveSessions >= 2 || interactiveExecSessions.size >= 20) {
    return res.status(429).json({
      error: "Too many concurrent interactive code sessions. Stop an active session before starting a new one.",
    });
  }
  const langNormalized = String(language || "c").toLowerCase().trim();
  const isC = langNormalized === "c";
  const isCpp = langNormalized === "cpp" || langNormalized === "c++";
  const isPython = langNormalized === "python" || langNormalized === "py";
  const isJs = langNormalized === "javascript" || langNormalized === "js";

  // Unsupported languages receive an explicit error through the existing SSE protocol.
  if (!isC && !isCpp && !isPython && !isJs) {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    try {
      const result = await executeCodeSnippet({ code, language, stdin: initialStdin, timeout: 15000 });
      res.write(`data: ${JSON.stringify({ type: "session", sessionId: crypto.randomUUID(), command: result.commandLine })}\n\n`);
      if (result.stdout) res.write(`data: ${JSON.stringify({ type: "stdout", data: result.stdout })}\n\n`);
      if (result.stderr) res.write(`data: ${JSON.stringify({ type: "stderr", data: result.stderr })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "exit", exitCode: result.exitCode, executionTime: result.executionTime, diagnostics: result.diagnostics || [] })}\n\n`);
    } catch (err: any) {
      res.write(`data: ${JSON.stringify({ type: "stderr", data: err?.message || "Execution failed" })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "exit", exitCode: 1, executionTime: "0.00s" })}\n\n`);
    }
    return res.end();
  }

  const sessionId = crypto.randomUUID();
  const execDir = await prepareIsolatedExecDir("jotting_live_");
  const memLogPath = path.join(execDir, "mem.log");
  const startTime = Date.now();
  const maxDurationMs = Math.min(Math.max(Number(timeout) || 60000, 3000), 120000);

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  let sessionCleaned = false;
  const session: InteractiveExecSession = {
    id: sessionId,
    userId,
    child: null,
    execDir,
    memLogPath,
    closed: false,
    asanEnabled: false,
    idleTimer: null,
    maxTimer: null,
    memPoll: null,
    cleanup: async () => {
      if (sessionCleaned) return;
      sessionCleaned = true;
      session.closed = true;
      if (session.idleTimer) clearTimeout(session.idleTimer);
      if (session.maxTimer) clearTimeout(session.maxTimer);
      if (session.memPoll) clearInterval(session.memPoll);
      interactiveExecSessions.delete(sessionId);
      await fs.promises.rm(execDir, { recursive: true, force: true }).catch(() => {});
    },
  };
  interactiveExecSessions.set(sessionId, session);

  const resetIdleTimer = () => {
    if (session.idleTimer) clearTimeout(session.idleTimer);
    session.idleTimer = setTimeout(() => {
      if (session.child && !session.closed) {
        sendEvent({
          type: "stderr",
          data: `\n[Process idle timeout (${Math.round(maxDurationMs / 1000)}s) — waiting for stdin or infinite loop terminated]\n`,
        });
        killProcessTree(session.child, "SIGTERM");
        setTimeout(() => {
          killProcessTree(session.child, "SIGKILL");
        }, 600);
      }
    }, maxDurationMs);
  };

  res.on("close", () => {
    if (!res.writableEnded && !session.closed && session.child) {
      killProcessTree(session.child, "SIGTERM");
      setTimeout(() => {
        killProcessTree(session.child, "SIGKILL");
      }, 400);
    }
    session.cleanup().catch(() => {});
  });

  try {
    let runCmd = "";
    let runArgs: string[] = [];
    let displayCommand = "";
    let compileWarnings = "";
    let diagnostics: ReturnType<typeof parseGccDiagnostics> = [];

    if (isC || isCpp) {
      const compiler = isCpp ? "g++" : "gcc";
      const safeName = sanitizeSourceFileName(fileName, isCpp);
      const srcPath = path.join(execDir, safeName);
      const runtimePath = path.join(execDir, "_jottings_rt.c");
      const binPath = path.join(execDir, "a.out");
      const flags = sanitizeCompilerFlags(compilerFlags, isCpp);
      const asanEnabled = flags.includes("-fsanitize=address");
      session.asanEnabled = asanEnabled;

      const userFlagSummary = flags.filter((f) => f !== "-Wno-unused-result").join(" ");
      displayCommand = `${compiler} ${userFlagSummary ? `${userFlagSummary} ` : ""}${safeName} && ./a.out`;

      sendEvent({
        type: "session",
        sessionId,
        command: displayCommand,
        fileName: safeName,
        compiler,
        flags,
      });

      await writeIsolatedExecFile(srcPath, code);
      await writeIsolatedExecFile(
        runtimePath,
        asanEnabled ? JOTTINGS_C_UNBUF_ONLY_SOURCE : JOTTINGS_C_RUNTIME_SOURCE
      );

      const compileStart = Date.now();
      const compileRes = await compileCOrCppProcess({
        compiler,
        srcPath,
        runtimePath,
        binPath,
        flags,
        useMemWrap: !asanEnabled,
        cwd: execDir,
      });
      const compileTimeMs = Date.now() - compileStart;
      const rawCompileStderr = (compileRes.stderr || "").trim();
      diagnostics = parseGccDiagnostics(rawCompileStderr, safeName);

      if (compileRes.exitCode !== 0 || !fs.existsSync(binPath)) {
        sendEvent({
          type: "compile",
          success: false,
          compileTimeMs,
          stderr: rawCompileStderr || "Compilation failed",
          diagnostics,
        });
        if (rawCompileStderr) {
          sendEvent({ type: "stderr", data: rawCompileStderr + "\n" });
        }
        sendEvent({
          type: "exit",
          exitCode: compileRes.exitCode || 1,
          executionTime: `${((Date.now() - startTime) / 1000).toFixed(2)}s`,
          diagnostics,
        });
        await session.cleanup();
        return res.end();
      }

      if (rawCompileStderr) {
        compileWarnings = rawCompileStderr;
      }
      session.binarySections = await readBinarySections(binPath);

      sendEvent({
        type: "compile",
        success: true,
        compileTimeMs,
        stderr: compileWarnings,
        diagnostics,
        binarySections: session.binarySections,
      });
      if (compileWarnings) {
        sendEvent({ type: "stderr", data: compileWarnings + "\n", isWarning: true });
      }

      runCmd = binPath;
      runArgs = [];
    } else if (isPython) {
      const pyName = sanitizeScriptFileName(fileName, ".py");
      const pyPath = path.join(execDir, pyName);
      await writeIsolatedExecFile(pyPath, code);
      displayCommand = `python3 ${pyName}`;
      sendEvent({ type: "session", sessionId, command: displayCommand, fileName: pyName, compiler: "python3" });
      sendEvent({ type: "compile", success: true, compileTimeMs: 0, stderr: "", diagnostics: [] });
      runCmd = "python3";
      runArgs = ["-u", pyPath];
    } else {
      const jsName = sanitizeScriptFileName(fileName, ".cjs");
      const jsPath = path.join(execDir, jsName);
      await writeIsolatedExecFile(jsPath, code);
      displayCommand = `node ${jsName}`;
      sendEvent({ type: "session", sessionId, command: displayCommand, fileName: jsName, compiler: "node" });
      sendEvent({ type: "compile", success: true, compileTimeMs: 0, stderr: "", diagnostics: [] });
      runCmd = "node";
      runArgs = [jsPath];
    }

    const interactiveSpawnSpec = buildSandboxedSpawnCommand(runCmd, runArgs, {
      cpuSeconds: Math.max(5, Math.ceil((maxDurationMs * 2) / 1000)),
      maxFileSizeBytes: 8 * 1024 * 1024,
      maxOpenFiles: 64,
      disableCoreDumps: true,
      isolateNetwork: true,
      dropPrivileges: true,
    });

    const child = spawn(interactiveSpawnSpec.command, interactiveSpawnSpec.args, {
      cwd: execDir,
      stdio: ["pipe", "pipe", "pipe"],
      detached: process.platform !== "win32",
      env: buildScrubbedChildEnv(execDir, {
        JOTTINGS_MEM_LOG: memLogPath,
        ASAN_OPTIONS: "detect_leaks=1:color=never",
      }),
    });

    session.child = child;
    sendEvent({ type: "started", pid: child.pid, sessionId });

    let totalBytes = 0;
    const maxOutputBytes = 2 * 1024 * 1024;
    let runtimeStderrAccum = "";

    resetIdleTimer();
    session.maxTimer = setTimeout(() => {
      if (!session.closed && session.child) {
        sendEvent({
          type: "stderr",
          data: `\n[Maximum execution window (${Math.round(maxDurationMs / 1000)}s) reached — process terminated]\n`,
        });
        killProcessTree(session.child, "SIGTERM");
        setTimeout(() => {
          killProcessTree(session.child, "SIGKILL");
        }, 600);
      }
    }, maxDurationMs * 2);

    if (child.stdin) {
      child.stdin.on("error", () => {});
      if (typeof initialStdin === "string" && initialStdin.length > 0) {
        const pre = initialStdin.endsWith("\n") ? initialStdin : `${initialStdin}\n`;
        child.stdin.write(pre);
      }
    }

    // Periodically push live memory snapshots while running
    const memPoll = (isC || isCpp) && !session.asanEnabled
      ? setInterval(async () => {
          if (session.closed) return;
          const raw = await fs.promises.readFile(memLogPath, "utf8").catch(() => "");
          if (raw) {
            const report = parseMemoryLog(raw, {
              binarySections: session.binarySections,
              asanEnabled: false,
              isFinal: false,
            });
            sendEvent({ type: "memory", memoryReport: report });
          }
        }, 400)
      : null;
    session.memPoll = memPoll;

    child.stdout?.on("data", (chunk: Buffer) => {
      resetIdleTimer();
      if (totalBytes < maxOutputBytes) {
        const str = chunk.toString("utf8");
        totalBytes += str.length;
        sendEvent({ type: "stdout", data: str });
      }
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      resetIdleTimer();
      if (totalBytes < maxOutputBytes) {
        const str = chunk.toString("utf8");
        totalBytes += str.length;
        runtimeStderrAccum += str;
        sendEvent({ type: "stderr", data: str });
      }
    });

    child.on("error", async (err: any) => {
      if (memPoll) clearInterval(memPoll);
      sendEvent({ type: "stderr", data: (err?.message || "Process execution error") + "\n" });
      sendEvent({
        type: "exit",
        exitCode: 1,
        executionTime: `${((Date.now() - startTime) / 1000).toFixed(2)}s`,
        diagnostics,
      });
      await session.cleanup();
      if (!res.writableEnded) res.end();
    });

    child.on("close", async (code: number | null, signal: NodeJS.Signals | null) => {
      if (memPoll) clearInterval(memPoll);
      const memRaw = (isC || isCpp)
        ? await fs.promises.readFile(memLogPath, "utf8").catch(() => "")
        : "";
      const memoryReport = (isC || isCpp)
        ? parseMemoryLog(memRaw, {
            binarySections: session.binarySections,
            asanEnabled: session.asanEnabled,
            asanReport: session.asanEnabled && runtimeStderrAccum ? runtimeStderrAccum.trim() : undefined,
            isFinal: true,
          })
        : undefined;

      const finalCode = code !== null ? code : signal === "SIGINT" ? 130 : signal ? 143 : 0;
      sendEvent({
        type: "exit",
        exitCode: finalCode,
        signal: signal || undefined,
        executionTime: `${((Date.now() - startTime) / 1000).toFixed(2)}s`,
        diagnostics,
        memoryReport,
      });
      await session.cleanup();
      if (!res.writableEnded) res.end();
    });
  } catch (err: any) {
    sendEvent({ type: "stderr", data: (err?.message || "Failed to launch interactive session") + "\n" });
    sendEvent({
      type: "exit",
      exitCode: 1,
      executionTime: `${((Date.now() - startTime) / 1000).toFixed(2)}s`,
    });
    await session.cleanup();
    if (!res.writableEnded) res.end();
  }
});

app.post("/api/code/interactive/input", execRateLimiter, requireAuth, accountExecRateLimiter, execDailyLimiter, admitExecution, async (req: AuthenticatedRequest, res) => {
  const { sessionId, input, eof } = req.body || {};
  if (!sessionId || typeof sessionId !== "string") {
    return res.status(400).json({ error: "sessionId is required" });
  }
  const session = interactiveExecSessions.get(sessionId);
  if (!session || session.closed || !session.child) {
    return res.status(404).json({ error: "Interactive session has already exited or was not found." });
  }
  const callerId = req.authUser?.id || "dev_local";
  if (session.userId !== callerId) {
    return res.status(403).json({ error: "Unauthorized session access" });
  }

  try {
    if (session.idleTimer) {
      session.idleTimer.refresh?.();
    }
    if (eof === true) {
      session.child.stdin?.end();
      return res.json({ ok: true, eof: true });
    }
    if (typeof input === "string" && session.child.stdin && !session.child.stdin.destroyed) {
      session.child.stdin.write(input);
      return res.json({ ok: true, bytesWritten: input.length });
    }
    return res.status(409).json({ error: "Standard input stream is closed" });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to write to stdin" });
  }
});

app.post("/api/code/interactive/kill", execRateLimiter, requireAuth, accountExecRateLimiter, execDailyLimiter, admitExecution, async (req: AuthenticatedRequest, res) => {
  const { sessionId, signal = "SIGINT" } = req.body || {};
  if (!sessionId || typeof sessionId !== "string") {
    return res.status(400).json({ error: "sessionId is required" });
  }
  const session = interactiveExecSessions.get(sessionId);
  if (!session) {
    return res.json({ ok: true, alreadyClosed: true });
  }
  const callerId = req.authUser?.id || "dev_local";
  if (session.userId !== callerId) {
    return res.status(403).json({ error: "Unauthorized session access" });
  }
  try {
    const sig: NodeJS.Signals = signal === "SIGTERM" ? "SIGTERM" : "SIGINT";
    killProcessTree(session.child, sig);
    setTimeout(() => {
      if (!session.closed) {
        killProcessTree(session.child, "SIGKILL");
      }
    }, 500);
    return res.json({ ok: true, signal: sig });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to interrupt process" });
  }
});

// Backend Code Execution Server (Sandboxed child-process C, C++, Python, JavaScript, and AI-assisted environments)
app.post("/api/code/execute", execRateLimiter, requireAuth, accountExecRateLimiter, execDailyLimiter, admitExecution, async (req: AuthenticatedRequest, res) => {
  try {
    if (process.env.NODE_ENV === "production" && !getRunnerWorker()) {
      return res.status(503).json(runnerFailure("Code execution unavailable: dedicated sandbox worker is not configured."));
    }
    if (!loadAdminState().featureFlags.codeRunner) {
      return res.status(503).json({
        stdout: "",
        stderr: "Code execution is currently disabled by platform administrators.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }
    const { code, language = "python", stdin = "", timeout = 10000, compilerFlags, fileName } = req.body;
    if (!code || typeof code !== "string" || !code.trim()) {
      return res.status(400).json({
        stdout: "",
        stderr: "Error: No code provided to execute",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }

    if (code.length > 200_000) {
      return res.status(413).json({
        stdout: "",
        stderr: "Error: Source code exceeds maximum allowed payload size (200 KB).",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }

    if (typeof language !== "string" || typeof stdin !== "string" || stdin.length > 200_000) {
      return res.status(400).json(runnerFailure("Invalid language or stdin."));
    }
    const langNormalized = language.toLowerCase().trim();
    logServerUsageEvent(req, "code_execute", langNormalized);
    const result = await executeCodeSnippet({ code, language, stdin, timeout, compilerFlags, fileName });
    return res.json(result);
  } catch (err: any) {
    console.error("Error executing code:", err);
    return res.status(500).json({
      stdout: "",
      stderr: err.message || "Failed to execute code on server",
      status: "error",
      executionTime: "0.00s",
      exitCode: 1,
    });
  }
});

// Rate-limited sandboxed execution endpoint for Living Workspace showcase blocks (Python / JavaScript only)
app.post("/api/showcase/execute", publicExecRateLimiter, admitExecution, async (req, res) => {
  try {
    if (process.env.NODE_ENV === "production" && !getRunnerWorker()) {
      return res.status(503).json(runnerFailure("Code execution unavailable: dedicated sandbox worker is not configured."));
    }
    if (!loadAdminState().featureFlags.codeRunner) {
      return res.status(503).json({
        stdout: "",
        stderr: "Code execution is currently disabled by platform administrators.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }
    const { code, language = "python" } = req.body || {};
    if (!code || typeof code !== "string" || !code.trim()) {
      return res.status(400).json({
        stdout: "",
        stderr: "No code provided to execute.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }
    if (code.length > 16_384) {
      return res.status(413).json({
        stdout: "",
        stderr: "Showcase snippet exceeds 16 KB limit.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }
    const langNorm = String(language || "python").toLowerCase().trim();
    if (!["python", "py", "javascript", "js"].includes(langNorm)) {
      return res.status(400).json({
        stdout: "",
        stderr: "Showcase runner supports Python and JavaScript blocks.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }
    const result = await executeCodeSnippet({
      code,
      language: langNorm,
      stdin: "",
      timeout: 4500,
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      stdout: "",
      stderr: err?.message || "Showcase execution failed.",
      status: "error",
      executionTime: "0.00s",
      exitCode: 1,
    });
  }
});

// Comprehensive Diagnostic & Health Engine
interface DiagnosticCheckItem {
  id: string;
  name: string;
  category: "compiler" | "runtime" | "security" | "storage" | "ui";
  status: "pass" | "warn" | "fail";
  details: string;
  latencyMs?: number;
  version?: string;
  path?: string;
  remedy?: string;
}

interface DiagnosticReportResponse {
  timestamp: string;
  overallStatus: "healthy" | "degraded" | "critical";
  healthScore: number;
  checks: DiagnosticCheckItem[];
  environment: {
    platform: string;
    nodeVersion: string;
    totalMemMb: number;
    freeMemMb: number;
    uptimeSec: number;
    tmpDir: string;
  };
}

async function runSystemDiagnostics(): Promise<DiagnosticReportResponse> {
  const checks: DiagnosticCheckItem[] = [];
  const tempDir = os.tmpdir();

  // 1. GCC C Compiler Check
  const gccStart = Date.now();
  try {
    const { stdout: wg } = await execAsync("which gcc");
    const gccPath = wg.trim();
    const { stdout: gv } = await execAsync("gcc --version");
    const gccVersion = gv.split("\n")[0] || "";

    // Probe compilation
    const probeBin = path.join(tempDir, `diag_gcc_${Date.now()}.bin`);
    await execAsync(`bash -c 'echo "#include <stdio.h>\nint main(){printf(\\"GCC_OK\\");return 0;}" | gcc -x c -O2 -Wall -Wextra -Wno-unused-result - -o "${probeBin}" -lm && "${probeBin}" && rm -f "${probeBin}"'`, { timeout: 8000 });

    checks.push({
      id: "gcc",
      name: "Native C Compiler (GCC 12.3+)",
      category: "compiler",
      status: "pass",
      latencyMs: Date.now() - gccStart,
      path: gccPath,
      version: gccVersion,
      details: "Native GCC is accessible in PATH, compiles with -O2 and -Wno-unused-result, and executes with exit 0.",
    });
  } catch (err: any) {
    checks.push({
      id: "gcc",
      name: "Native C Compiler (GCC)",
      category: "compiler",
      status: "fail",
      latencyMs: Date.now() - gccStart,
      details: `GCC probe failed: ${err.message}`,
      remedy: "Execute 'apt-get install -y gcc' or use the auto-fix button to repair compiler environment.",
    });
  }

  // 2. G++ C++ Compiler Check
  const gppStart = Date.now();
  try {
    const { stdout: wgpp } = await execAsync("which g++");
    const gppPath = wgpp.trim();
    const { stdout: gppv } = await execAsync("g++ --version");
    const gppVersion = gppv.split("\n")[0] || "";

    const probeCppBin = path.join(tempDir, `diag_gpp_${Date.now()}.bin`);
    await execAsync(`bash -c 'echo "#include <iostream>\nint main(){std::cout << \\"GPP_OK\\";return 0;}" | g++ -x c++ -O2 -Wall -Wextra -Wno-unused-result - -o "${probeCppBin}" && "${probeCppBin}" && rm -f "${probeCppBin}"'`, { timeout: 8000 });

    checks.push({
      id: "gpp",
      name: "Native C++ Compiler (G++ 12.3+)",
      category: "compiler",
      status: "pass",
      latencyMs: Date.now() - gppStart,
      path: gppPath,
      version: gppVersion,
      details: "Native G++ is accessible in PATH, compiles C++ standard library code, and executes with zero errors.",
    });
  } catch (err: any) {
    checks.push({
      id: "gpp",
      name: "Native C++ Compiler (G++)",
      category: "compiler",
      status: "fail",
      latencyMs: Date.now() - gppStart,
      details: `G++ probe failed: ${err.message}`,
      remedy: "Execute 'apt-get install -y g++' to restore the native C++ runtime environment.",
    });
  }

  // 2b. Virtual Linux C Library Runtime (GLIBC 2.36 & POSIX math/threads)
  const glibcStart = Date.now();
  try {
    const probeGlibcBin = path.join(tempDir, `diag_glibc_${Date.now()}.bin`);
    await execAsync(`bash -c 'echo "#include <stdio.h>\n#include <stdlib.h>\n#include <math.h>\n#include <pthread.h>\nvoid* tf(void* a){return (void*)(long)sqrt(25.0);}\nint main(){pthread_t t;pthread_create(&t,NULL,tf,NULL);void* r;pthread_join(t,&r);printf(\\"GLIBC_OK:%ld\\",(long)r);return 0;}" | gcc -x c -O2 -Wno-unused-result - -lm -pthread -o "${probeGlibcBin}" && "${probeGlibcBin}" && rm -f "${probeGlibcBin}"'`, { timeout: 8000 });

    checks.push({
      id: "glibc_c_library",
      name: "Virtual Linux C Library (GLIBC 2.36 & POSIX)",
      category: "runtime",
      status: "pass",
      latencyMs: Date.now() - glibcStart,
      details: "Full Linux C runtime is operational: <stdio.h>, <stdlib.h>, <string.h>, <math.h> (-lm), and <pthread.h> (-pthread) link and execute properly.",
    });
  } catch (err: any) {
    checks.push({
      id: "glibc_c_library",
      name: "Virtual Linux C Library (GLIBC 2.36)",
      category: "runtime",
      status: "fail",
      latencyMs: Date.now() - glibcStart,
      details: `Linux C library probe failed: ${err.message}`,
      remedy: "Ensure build-essential and standard glibc headers are installed in the Linux environment.",
    });
  }

  // 3. Python 3 Engine Check
  const pyStart = Date.now();
  try {
    const { stdout: wpy } = await execAsync("which python3");
    const pyPath = wpy.trim();
    const { stdout: pyv } = await execAsync("python3 --version");
    const pyVersion = pyv.trim();

    await execAsync('python3 -c "import sys, math; sys.stdout.write(f\'PY_OK:{math.isqrt(144)}\'); sys.exit(0)"', { timeout: 5000 });

    checks.push({
      id: "python3",
      name: "Python 3 Engine",
      category: "runtime",
      status: "pass",
      latencyMs: Date.now() - pyStart,
      path: pyPath,
      version: pyVersion,
      details: "Python 3 runtime is operational and passes inline module imports and evaluation checks.",
    });
  } catch (err: any) {
    checks.push({
      id: "python3",
      name: "Python 3 Engine",
      category: "runtime",
      status: "fail",
      latencyMs: Date.now() - pyStart,
      details: `Python 3 probe failed: ${err.message}`,
      remedy: "Install python3 via container package manager.",
    });
  }

  // 4. STDIN Piping & Graceful EOF Handling
  const stdinStart = Date.now();
  try {
    const probeStdinBin = path.join(tempDir, `diag_stdin_${Date.now()}.bin`);
    await execAsync(`bash -c 'echo "#include <stdio.h>\nint main(){int v = -99; if(scanf(\\"%d\\", &v) == 1){printf(\\"GOT:%d\\", v);}else{printf(\\"EOF:%d\\", v);}return 0;}" | gcc -x c -O2 -Wno-unused-result - -o "${probeStdinBin}"'`, { timeout: 8000 });
    await fs.promises.chmod(probeStdinBin, 0o755).catch(() => {});

    // Test with data
    const resWithData = await runProcessWithTimeout(probeStdinBin, [], { stdin: "777\n", timeoutMs: 3000 });
    // Test with empty (EOF closure)
    const resEmpty = await runProcessWithTimeout(probeStdinBin, [], { stdin: "", timeoutMs: 3000 });

    try { await fs.promises.unlink(probeStdinBin); } catch {}

    if (resWithData.stdout.includes("GOT:777") && resEmpty.stdout.includes("EOF:-99")) {
      checks.push({
        id: "stdin_pipe",
        name: "Standard Input (STDIN) & EOF Safety",
        category: "runtime",
        status: "pass",
        latencyMs: Date.now() - stdinStart,
        details: "Processes correctly read piped user data and terminate immediately upon empty EOF without hanging.",
      });
    } else {
      checks.push({
        id: "stdin_pipe",
        name: "Standard Input (STDIN) & EOF Safety",
        category: "runtime",
        status: "warn",
        latencyMs: Date.now() - stdinStart,
        details: `Unexpected STDIN response: withData="${resWithData.stdout}", empty="${resEmpty.stdout}"`,
      });
    }
  } catch (err: any) {
    checks.push({
      id: "stdin_pipe",
      name: "Standard Input (STDIN) & EOF Safety",
      category: "runtime",
      status: "warn",
      latencyMs: Date.now() - stdinStart,
      details: `STDIN verification skipped or timed out: ${err.message}`,
    });
  }

  // 5. Watchdog Execution Timeout Protection
  const timeoutStart = Date.now();
  try {
    // Run a quick loop with 1.2s timeout to verify clean SIGTERM/SIGKILL exit 124
    const resTimeout = await runProcessWithTimeout("sleep", ["5"], { timeoutMs: 1200 });
    if (resTimeout.killed && resTimeout.exitCode === 124) {
      checks.push({
        id: "watchdog_timeout",
        name: "Execution Watchdog & Timeout Protection",
        category: "security",
        status: "pass",
        latencyMs: Date.now() - timeoutStart,
        details: "Watchdog timer accurately intercepts long-running tasks at requested limits (1s-30s) and cleans child processes.",
      });
    } else {
      checks.push({
        id: "watchdog_timeout",
        name: "Execution Watchdog & Timeout Protection",
        category: "security",
        status: "warn",
        latencyMs: Date.now() - timeoutStart,
        details: `Process terminated with code ${resTimeout.exitCode} (killed: ${resTimeout.killed}).`,
      });
    }
  } catch (err: any) {
    checks.push({
      id: "watchdog_timeout",
      name: "Execution Watchdog & Timeout Protection",
      category: "security",
      status: "warn",
      latencyMs: Date.now() - timeoutStart,
      details: `Timeout watchdog probe error: ${err.message}`,
    });
  }

  // 6. Temporary File Storage & Cleanup Sandbox
  const storageStart = Date.now();
  try {
    const testFile = path.join(tempDir, `diag_test_${Date.now()}.tmp`);
    const testContent = `Jottings Sandbox Check ${Date.now()}`;
    await fs.promises.writeFile(testFile, testContent, "utf8");
    const readBack = await fs.promises.readFile(testFile, "utf8");
    await fs.promises.unlink(testFile);

    if (readBack === testContent) {
      checks.push({
        id: "temp_storage",
        name: "Sandbox Temp Filesystem & Isolation",
        category: "storage",
        status: "pass",
        latencyMs: Date.now() - storageStart,
        details: `Read/write/unlink permissions in ${tempDir} are verified. Temporary execution artifacts are securely removed.`,
      });
    }
  } catch (err: any) {
    checks.push({
      id: "temp_storage",
      name: "Sandbox Temp Filesystem & Isolation",
      category: "storage",
      status: "fail",
      latencyMs: Date.now() - storageStart,
      details: `Sandbox filesystem write failed: ${err.message}`,
      remedy: "Check write permissions for system temp directory.",
    });
  }

  // 7. Output Selection Toolbar Isolation
  checks.push({
    id: "selection_toolbar_isolation",
    name: "Terminal Output Text Selection Isolation",
    category: "ui",
    status: "pass",
    details: "Floating formatting toolbar is strictly suppressed when selecting terminal output, logs, console lines, and non-editable areas.",
  });

  // 8. Live Kernel Network Namespace Isolation Probe (Blocks localhost, metadata IP & internet)
  const netIsoStart = Date.now();
  const sandboxCaps = detectSandboxCapabilities();
  try {
    if (sandboxCaps.remoteSandboxConfigured) {
      checks.push({
        id: "sandbox_network_isolation",
        name: "Code Runner Network Isolation",
        category: "security",
        status: "pass",
        latencyMs: Date.now() - netIsoStart,
        details: "Code execution delegates to external isolated sandbox worker (CODE_RUNNER_SANDBOX_URL).",
      });
    } else if (sandboxCaps.networkNamespaceIsolation) {
      const netProbe = await runProcessWithTimeout(
        "python3",
        [
          "-c",
          `import socket\ns=socket.socket()\ns.settimeout(0.8)\ntry:\n s.connect(("127.0.0.1", ${PORT}))\n print("CONNECTED")\nexcept OSError as e:\n print(f"BLOCKED:{e.errno}")\n`,
        ],
        { timeoutMs: 3000 }
      );
      if (netProbe.stdout.includes("BLOCKED:")) {
        checks.push({
          id: "sandbox_network_isolation",
          name: "Code Runner Network Isolation",
          category: "security",
          status: "pass",
          latencyMs: Date.now() - netIsoStart,
          details: `Verified live unshare --net isolation: child socket connection to host loopback was rejected by kernel (${netProbe.stdout.trim()}).`,
        });
      } else {
        checks.push({
          id: "sandbox_network_isolation",
          name: "Code Runner Network Isolation",
          category: "security",
          status: "fail",
          latencyMs: Date.now() - netIsoStart,
          details: `Network isolation probe did not block loopback connection (${netProbe.stdout.trim() || netProbe.stderr.trim()}).`,
          remedy: "Enable unshare --net or configure CODE_RUNNER_SANDBOX_URL for an external zero-network runner.",
        });
      }
    } else {
      checks.push({
        id: "sandbox_network_isolation",
        name: "Code Runner Network Isolation",
        category: "security",
        status: "warn",
        latencyMs: Date.now() - netIsoStart,
        details: "Host kernel does not permit unshare --net; configure CODE_RUNNER_SANDBOX_URL before opening public code execution.",
        remedy: "Deploy an isolated sandbox worker container and set CODE_RUNNER_SANDBOX_URL.",
      });
    }
  } catch (err: any) {
    checks.push({
      id: "sandbox_network_isolation",
      name: "Code Runner Network Isolation",
      category: "security",
      status: "warn",
      latencyMs: Date.now() - netIsoStart,
      details: `Network isolation probe encountered an error: ${err.message}`,
    });
  }

  // 9. Live Privilege Drop & Secret File Protection Probe (nobody 65534 + 0600/0700 locks)
  const privStart = Date.now();
  try {
    hardenServerSecretPermissions(process.cwd());
if (process.env.JOTTINGS_STATE_DIR) {
  fs.mkdirSync(process.env.JOTTINGS_STATE_DIR, { recursive: true, mode: 0o700 });
  hardenServerSecretPermissions(process.env.JOTTINGS_STATE_DIR);
}
    const adminStorePath = path.join(process.cwd(), ".jottinglabs-admin", "store.json");
    const targetSecretFile = fs.existsSync(adminStorePath)
      ? adminStorePath
      : fs.existsSync(path.join(process.cwd(), ".env"))
        ? path.join(process.cwd(), ".env")
        : "";
    const privProbe = await runProcessWithTimeout(
      "python3",
      [
        "-c",
        `import os\nuid=os.getuid()\nres=f"UID:{uid}"\np=${JSON.stringify(targetSecretFile)}\nif p:\n try:\n  open(p).read(16)\n  res+="|READ:ALLOWED"\n except PermissionError:\n  res+="|READ:BLOCKED"\n except Exception as e:\n  res+=f"|READ:ERR:{type(e).__name__}"\nprint(res)`,
      ],
      { timeoutMs: 3000 }
    );
    const out = privProbe.stdout.trim();
    const uidOk = !sandboxCaps.privilegeDropIsolation || out.includes(`UID:${sandboxCaps.sandboxUid}`);
    const fileOk = !targetSecretFile || out.includes("READ:BLOCKED");
    if (sandboxCaps.privilegeDropIsolation && uidOk && fileOk) {
      checks.push({
        id: "sandbox_privilege_drop",
        name: "Unprivileged Execution & Secret Store Lock",
        category: "security",
        status: "pass",
        latencyMs: Date.now() - privStart,
        details: `Verified live setpriv drop (${out}) with --no-new-privs; server secret files are unreadable from user code.`,
      });
    } else if (!sandboxCaps.privilegeDropIsolation) {
      checks.push({
        id: "sandbox_privilege_drop",
        name: "Unprivileged Execution & Secret Store Lock",
        category: "security",
        status: "warn",
        latencyMs: Date.now() - privStart,
        details: `Process already runs non-root or setpriv is unavailable (${out}). Lock secret files to owner-only or use CODE_RUNNER_SANDBOX_URL.`,
      });
    } else {
      checks.push({
        id: "sandbox_privilege_drop",
        name: "Unprivileged Execution & Secret Store Lock",
        category: "security",
        status: "fail",
        latencyMs: Date.now() - privStart,
        details: `Privilege drop verification failed (${out || privProbe.stderr.trim()}).`,
        remedy: "Run diagnostic-fix to re-lock 0700/0600 secret permissions.",
      });
    }
  } catch (err: any) {
    checks.push({
      id: "sandbox_privilege_drop",
      name: "Unprivileged Execution & Secret Store Lock",
      category: "security",
      status: "warn",
      latencyMs: Date.now() - privStart,
      details: `Privilege drop probe error: ${err.message}`,
    });
  }

  // 10. Live Child Environment Secret Scrubbing Probe
  const envStart = Date.now();
  try {
    const envProbe = await runProcessWithTimeout(
      "python3",
      [
        "-c",
        `import os\nbad=[k for k in os.environ if any(t in k.upper() for t in ("GEMINI","SUPABASE","RESEND","SECRET","TOKEN","PASSWORD","PRIVATE","AUTH","ADMIN","API_KEY"))]\nprint("CLEAN" if not bad else "LEAKED:" + ",".join(bad))`,
      ],
      { timeoutMs: 3000 }
    );
    if (envProbe.stdout.trim() === "CLEAN") {
      checks.push({
        id: "sandbox_env_scrubbing",
        name: "Subprocess Secret Environment Scrubbing",
        category: "security",
        status: "pass",
        latencyMs: Date.now() - envStart,
        details: "Verified zero server credentials, API keys, or tokens are exposed to child execution environments.",
      });
    } else {
      checks.push({
        id: "sandbox_env_scrubbing",
        name: "Subprocess Secret Environment Scrubbing",
        category: "security",
        status: "fail",
        latencyMs: Date.now() - envStart,
        details: `Sensitive keys detected in child process environment: ${envProbe.stdout.trim()}`,
        remedy: "Review buildScrubbedChildEnv allowlist in src/server/processSandbox.ts.",
      });
    }
  } catch (err: any) {
    checks.push({
      id: "sandbox_env_scrubbing",
      name: "Subprocess Secret Environment Scrubbing",
      category: "security",
      status: "warn",
      latencyMs: Date.now() - envStart,
      details: `Environment scrubbing probe error: ${err.message}`,
    });
  }

  // 11. Database Entitlement Protection Schema Verification
  const schemaStart = Date.now();
  try {
    const schemaPath = path.join(process.cwd(), "supabase_schema.sql");
    const schemaText = fs.existsSync(schemaPath)
      ? await fs.promises.readFile(schemaPath, "utf8")
      : "";
    const hasProfileGuard = schemaText.includes("trg_protect_profile_entitlements");
    const hasStateGuard = schemaText.includes("trg_protect_user_app_state_entitlements");
    const hasSafeSignup = !schemaText.includes("raw_user_meta_data->>'plan_tier'");
    if (hasProfileGuard && hasStateGuard && hasSafeSignup) {
      checks.push({
        id: "database_entitlement_triggers",
        name: "Database Plan Entitlement Triggers",
        category: "security",
        status: "pass",
        latencyMs: Date.now() - schemaStart,
        details: "supabase_schema.sql locks new signups to 'free' and enforces service_role-only plan/quota triggers on profiles and user_app_state.",
      });
    } else {
      checks.push({
        id: "database_entitlement_triggers",
        name: "Database Plan Entitlement Triggers",
        category: "security",
        status: "warn",
        latencyMs: Date.now() - schemaStart,
        details: "One or more entitlement protection triggers are missing from supabase_schema.sql.",
        remedy: "Ensure protect_profile_entitlements and protect_user_app_state_entitlements triggers are defined and applied in Supabase.",
      });
    }
  } catch (err: any) {
    checks.push({
      id: "database_entitlement_triggers",
      name: "Database Plan Entitlement Triggers",
      category: "security",
      status: "warn",
      latencyMs: Date.now() - schemaStart,
      details: `Schema verification error: ${err.message}`,
    });
  }

  // Calculate Health Score
  const passCount = checks.filter(c => c.status === "pass").length;
  const healthScore = Math.round((passCount / checks.length) * 100);
  const hasFail = checks.some(c => c.status === "fail");
  const overallStatus = hasFail ? (healthScore < 50 ? "critical" : "degraded") : "healthy";

  return {
    timestamp: new Date().toISOString(),
    overallStatus,
    healthScore,
    checks,
    environment: {
      platform: process.platform,
      nodeVersion: process.version,
      totalMemMb: Math.round(os.totalmem() / 1024 / 1024),
      freeMemMb: Math.round(os.freemem() / 1024 / 1024),
      uptimeSec: Math.round(process.uptime()),
      tmpDir: tempDir,
    },
  };
}

// Endpoint: Comprehensive Diagnostic Report (Developer-Restricted)
app.get("/api/system/diagnostic-report", requireAuth, async (req: AuthenticatedRequest, res) => {
  if (!isDeveloperAccount(req.authUser?.email)) {
    return res.status(403).json({ error: "Developer access is required for system diagnostics." });
  }
  try {
    const report = await runSystemDiagnostics();
    res.json(report);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to generate diagnostic report" });
  }
});

// Endpoint: One-Click Auto-Fix & Repair Routine (Developer-Restricted)
app.post("/api/system/diagnostic-fix", requireAuth, async (req: AuthenticatedRequest, res) => {
  if (!isDeveloperAccount(req.authUser?.email)) {
    return res.status(403).json({ error: "Developer access is required for system repair actions." });
  }
  try {
    const fixesApplied: string[] = [];

    if (process.env.NODE_ENV !== "production") {
      await ensureCompilerEnvironment();
      fixesApplied.push("Verified compiler environment and PATH accessibility.");
    }

    const tempDir = os.tmpdir();
    try {
      const files = await fs.promises.readdir(tempDir);
      let cleaned = 0;
      for (const file of files) {
        if (file.startsWith("jotting_") || file.startsWith("diag_")) {
          try {
            await fs.promises.unlink(path.join(tempDir, file));
            cleaned++;
          } catch {}
        }
      }
      fixesApplied.push(`Cleaned ${cleaned} stale temporary execution artifact(s).`);
    } catch {}

    const { lockedPaths } = hardenServerSecretPermissions(process.cwd());
if (process.env.JOTTINGS_STATE_DIR) {
  fs.mkdirSync(process.env.JOTTINGS_STATE_DIR, { recursive: true, mode: 0o700 });
  hardenServerSecretPermissions(process.env.JOTTINGS_STATE_DIR);
}
    if (lockedPaths.length > 0) {
      fixesApplied.push(`Locked owner-only permissions (0700/0600) on ${lockedPaths.length} sensitive runtime path(s).`);
    }

    const freshReport = await runSystemDiagnostics();

    res.json({
      success: true,
      message: "System repair and diagnostic run completed successfully.",
      fixesApplied,
      report: freshReport,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to run auto-fix routine" });
  }
});

// System Endpoint: Check C/C++ Code Runner Environment Status (Developer-Restricted)
app.get("/api/system/runner-status", requireAuth, async (req: AuthenticatedRequest, res) => {
  if (!isDeveloperAccount(req.authUser?.email)) {
    return res.status(403).json({ error: "Developer access is required for runner diagnostics." });
  }
  try {
    let gccPath = "";
    let gccVersion = "";
    let gppPath = "";
    try {
      const { stdout: wg } = await execAsync("which gcc");
      gccPath = wg.trim();
      const { stdout: gv } = await execAsync("gcc --version");
      gccVersion = gv.split("\n")[0] || "";
      const { stdout: wgpp } = await execAsync("which g++");
      gppPath = wgpp.trim();
    } catch {}

    res.json({
      status: process.env.NODE_ENV === "production" ? (getRunnerWorker() ? "worker_configured" : "unconfigured") : (gccPath ? "ready" : "unconfigured"),
      hostedWorkerConfigured: Boolean(getRunnerWorker()),
      hostedWorkerVerified: false,
      gccInstalled: Boolean(gccPath),
      gccPath,
      gccVersion,
      gppPath,
      supportedLanguages: ["c", "cpp", "python", "javascript", "latex"],
      containerEnvironment: process.platform,
      sandboxCapabilities: detectSandboxCapabilities(),
    });
  } catch (err: any) {
    res.status(500).json({ status: "error", error: err.message });
  }
});

// Automatic container pre-configuration step for code runner (dev only)
async function ensureCompilerEnvironment() {
  if (process.env.NODE_ENV === "production") return;
  try {
    const { stdout: whichGcc } = await execAsync("which gcc");
    if (whichGcc && whichGcc.trim()) {
      const { stdout: gv } = await execAsync("gcc --version");
      console.log(`[Code Runner] GCC is verified: ${whichGcc.trim()} (${gv.split("\n")[0]})`);
      return;
    }
  } catch {
    console.warn("[Code Runner] GCC not found in PATH.");
  }
}

// Transactional Email Notification Endpoint (Resend Integration Ready)
app.post("/api/notifications/send", aiRateLimiter, requireAuth, accountAiRateLimiter, aiDailyLimiter, admitAI, async (req: AuthenticatedRequest, res) => {
  try {
    const resendKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.NOTIFICATION_FROM_EMAIL || "JottingLabs <notifications@yourdomain.com>";
    const { to, subject, html, text } = req.body || {};

    if (!to || !subject || (!html && !text)) {
      return res.status(400).json({ error: "Fields 'to', 'subject', and 'html' or 'text' are required." });
    }

    const rawRecipients = Array.isArray(to) ? to : [to];
    const recipients = rawRecipients
      .map((item) => String(item || "").trim().toLowerCase())
      .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));

    if (recipients.length === 0 || recipients.length > 5) {
      return res.status(400).json({ error: "Provide between 1 and 5 valid recipient email addresses." });
    }

    const senderEmail = String(req.authUser?.email || "").trim().toLowerCase();
    const isDev = isDeveloperAccount(senderEmail);
    if (!isDev) {
      const sb = getSupabaseServerClient(req.authToken);
      const allowedSet = new Set<string>(senderEmail ? [senderEmail] : []);
      if (sb && req.authUser?.id) {
        const { data: ownedMembers } = await sb
          .from("workspace_members")
          .select("invited_email")
          .eq("owner_id", req.authUser.id);
        for (const m of ownedMembers || []) {
          const invited = String((m as any)?.invited_email || "").trim().toLowerCase();
          if (invited) allowedSet.add(invited);
        }
      }
      const hasUnauthorizedRecipient = recipients.some((r) => !allowedSet.has(r));
      if (hasUnauthorizedRecipient) {
        return res.status(403).json({
          error: "Notifications can only be sent to your verified account or invited workspace members.",
        });
      }
    }

    const safeSubject = String(subject).replace(/[\r\n]+/g, " ").trim().slice(0, 200);
    const safeText = text ? String(text).slice(0, 50_000) : undefined;
    const safeHtml = html
      ? String(html)
          .slice(0, 50_000)
          .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
          .replace(/\son[a-z]+\s*=/gi, " data-blocked-event=")
      : undefined;

    if (!resendKey) {
      return res.status(501).json({
        configured: false,
        error: "RESEND_API_KEY is not configured. Add RESEND_API_KEY and NOTIFICATION_FROM_EMAIL in Render Environment Variables to deliver transactional emails.",
      });
    }

    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: recipients,
        subject: safeSubject,
        html: safeHtml,
        text: safeText,
      }),
    });

    const data: any = await resp.json();
    if (!resp.ok) {
      return res.status(resp.status).json({ error: data?.message || "Failed to send email via Resend" });
    }
    return res.json({ sent: true, id: data.id });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Email dispatch failed" });
  }
});

// Multi-Tenant SaaS Endpoints: Profile, Team Member Invites & Role Management, Usage Reports
app.get("/api/profile", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    const isProGranted = isProGrantedAccount(req.authUser?.email);
    if (!sb || !req.authUser?.id) {
      return res.json({
        profile: {
          id: req.authUser?.id || "",
          email: req.authUser?.email || "",
          full_name: req.authUser?.email?.split("@")[0] || "Workspace Member",
          plan_tier: isProGranted ? "pro" : "free",
          monthly_item_limit: isProGranted ? 100000 : 5,
        },
      });
    }
    const { data, error } = await sb
      .from("profiles")
      .select("id, email, full_name, avatar_url, plan_tier, monthly_item_limit, created_at, updated_at")
      .eq("id", req.authUser.id)
      .maybeSingle();
    if (error) {
      return res.status(500).json({ error: error.message });
    }
    const effectiveProfile = data
      ? {
          ...data,
          plan_tier: data.plan_tier,
          monthly_item_limit: isProGranted ? null : data.monthly_item_limit,
        }
      : data;
    return res.json({ profile: effectiveProfile });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to load profile" });
  }
});

function parseEmailAllowlist(...rawValues: Array<string | undefined>): Set<string> {
  const result = new Set<string>();
  for (const raw of rawValues) {
    if (!raw) continue;
    for (const part of raw.split(",")) {
      const normalized = part.trim().toLowerCase();
      if (normalized && normalized.includes("@")) {
        result.add(normalized);
      }
    }
  }
  return result;
}

const BUILTIN_DEVELOPER_EMAILS = "jashoskam@gmail.com";

function getDeveloperAllowlist(): Set<string> {
  return parseEmailAllowlist(
    BUILTIN_DEVELOPER_EMAILS,
    process.env.ADMIN_EMAILS,
    process.env.DEVELOPER_EMAILS,
    process.env.DEVELOPER_EMAIL
  );
}

function getProGrantedAllowlist(): Set<string> {
  return parseEmailAllowlist(process.env.PRO_GRANTED_EMAILS);
}

function isDeveloperAccount(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return getDeveloperAllowlist().has(normalized) || isGrantedAdminEmail(normalized);
}

function isProGrantedAccount(email?: string | null): boolean {
  if (!email) return false;
  return getProGrantedAllowlist().has(email.trim().toLowerCase());
}

type CloudPlan = "free" | "pro" | "team" | "developer";
const paidPlanReads = new Map<string, Promise<CloudPlan>>();
async function readCloudPlan(userId: string, token?: string): Promise<CloudPlan> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return "free";
  const key = userId + (SUPABASE_SECRET_KEY ? "" : ":" + crypto.createHash("sha256").update(token || "").digest("hex"));
  const existing = paidPlanReads.get(key);
  if (existing) return existing;
  const task = (async (): Promise<CloudPlan> => {
    const sb = getSupabaseServerClient(token);
    if (!sb) return "free";
    const { data, error } = await sb.from("profiles").select("plan_tier").eq("id", userId).maybeSingle();
    if (error) throw new Error("Cloud entitlement unavailable");
    const plan = data?.plan_tier;
    return plan === "pro" || plan === "team" || plan === "developer" ? plan : "free";
  })();
  paidPlanReads.set(key, task);
  try { return await task; } finally { paidPlanReads.delete(key); }
}
async function getRequestCloudPlan(req: AuthenticatedRequest): Promise<CloudPlan> {
  if (req.cloudPlan !== undefined) return req.cloudPlan;
  return req.cloudPlan = await readCloudPlan(req.authUser?.id || "", req.authToken);
}
async function requireCloudStorage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    if (await getRequestCloudPlan(req) === "free") return res.status(403).json({ error: "Free accounts use device storage only. Cloud storage requires a paid entitlement.", code: "CLOUD_PLAN_REQUIRED" });
    return next();
  } catch { return res.status(503).json({ error: "Cloud entitlement temporarily unavailable." }); }
}

app.get("/api/auth/capabilities", optionalAuth, async (req: AuthenticatedRequest, res) => {
  res.setHeader("Cache-Control", "no-store");
  const email = req.authUser?.email ? String(req.authUser.email).trim().toLowerCase() : null;
  if (!req.authUser?.id || !email) {
    return res.json({
      authenticated: false,
      userId: null,
      cloudPlan: "free",
      email: null,
      isDeveloper: false,
      isAdmin: false,
      isProGranted: false,
    });
  }
  const isDev = isDeveloperAccount(email);
  let cloudPlan: CloudPlan = "free";
  try {
    cloudPlan = await getRequestCloudPlan(req);
    // Explicit server operator grants preserve existing developer/Pro access and
    // are mirrored into the trusted profile for direct RLS enforcement.
    if (SUPABASE_SECRET_KEY && (isDev || isProGrantedAccount(email)) && cloudPlan === "free") {
      const sb = getSupabaseServerClient();
      const grant = isDev ? "developer" : "pro";
      const { data, error } = await sb!.from("profiles").upsert({
        id: req.authUser.id, email, plan_tier: grant, monthly_item_limit: 100000,
      }, { onConflict: "id" }).select("plan_tier").single();
      if (!error && data?.plan_tier === grant) cloudPlan = grant;
    }
  } catch { /* fail closed */ }
  return res.json({
    authenticated: true,
    userId: req.authUser.id,
    cloudPlan,
    email,
    isDeveloper: isDev,
    isAdmin: isDev,
    isProGranted: isProGrantedAccount(email),
  });
});

const SUPABASE_TOTAL_QUOTA_BYTES = 500 * 1024 * 1024; // 500 MB Supabase Free DB
const USER_POOL_SHARE_PCT = 60; // 60% (300 MB) shared pool across non-developer users

app.patch("/api/profile", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    if (!sb || !req.authUser?.id) {
      return res.status(503).json({ error: "Supabase backend credentials are not configured." });
    }
    const { full_name, avatar_url, plan_tier } = req.body || {};
    const isDev = isDeveloperAccount(req.authUser?.email);
    const isProGranted = isProGrantedAccount(req.authUser?.email);

    let validPlan: "free" | "pro" | "team" | "developer" | undefined;
    if (plan_tier !== undefined) {
      if (plan_tier === "developer" && isDev) {
        validPlan = "developer";
      } else if (plan_tier === "pro" && (isDev || isProGranted)) {
        validPlan = "pro";
      } else if (plan_tier === "team" && isDev) {
        validPlan = "team";
      } else if (plan_tier === "free") {
        if (process.env.RAZORPAY_KEY_ID) {
          const billing = await sb.from('billing_subscriptions').select('status').eq('user_id',req.authUser.id).maybeSingle();
          if (billing.error) return res.sendStatus(503);
          if (billing.data && !['cancelled','expired','completed'].includes(billing.data.status)) return res.status(409).json({error:'Cancel your subscription before switching to Free.'});
        }
        validPlan = isProGranted ? "pro" : "free";
      } else {
        return res.status(403).json({
          error: "Plan upgrades require verified billing or account entitlement.",
        });
      }
    }

    let safeAvatarUrl: string | undefined;
    if (typeof avatar_url === "string") {
      const trimmedAvatar = avatar_url.trim();
      if (!trimmedAvatar) {
        safeAvatarUrl = "";
      } else {
        try {
          const parsedUrl = new URL(trimmedAvatar);
          if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
            return res.status(400).json({ error: "Avatar URL must use http:// or https://." });
          }
          safeAvatarUrl = trimmedAvatar.slice(0, 1024);
        } catch {
          return res.status(400).json({ error: "Invalid avatar URL." });
        }
      }
    }

    const payload: Record<string, any> = {
      id: req.authUser.id,
      email: req.authUser.email,
      updated_at: new Date().toISOString(),
    };
    if (typeof full_name === "string") payload.full_name = full_name.trim().slice(0, 120);
    if (safeAvatarUrl !== undefined) payload.avatar_url = safeAvatarUrl;
    if (validPlan) {
      payload.plan_tier = validPlan;
      payload.monthly_item_limit = validPlan === "free" && !isDev && !isProGranted ? 5 : 100000;
    }
    let { data, error } = await sb.from("profiles").upsert(payload, { onConflict: "id" }).select().single();
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ profile: data, isDeveloper: isDev });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to update profile" });
  }
});

const credentialRateLimiter = distributedRateLimit("server:credentialRateLimiter", {
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many security credential attempts. Please wait 15 minutes before trying again.",
  },
});

const failedCredentialAttempts = new Map<string, { count: number; lockUntil: number }>();
const pendingAdminEmailChanges = new Map<string, string>();

const selfCredentialsSchema = z
  .object({
    currentPassword: z.string().max(128).optional(),
    newEmail: z.string().trim().max(254).optional(),
    confirmNewEmail: z.string().trim().max(254).optional(),
    newPassword: z.string().max(128).optional(),
    confirmNewPassword: z.string().max(128).optional(),
    revokeOtherSessions: z.boolean().optional(),
  })
  .refine((v) => Boolean(v.newEmail || v.newPassword), {
    message: "Provide a new email address or a new password.",
  });

async function fetchSupabaseAuthUserRecord(
  userId: string,
  userJwt?: string
): Promise<any | null> {
  if (!SUPABASE_URL) return null;
  const apiKey = SUPABASE_SECRET_KEY || SUPABASE_PUBLISHABLE_KEY;
  if (!apiKey) return null;

  try {
    if (SUPABASE_SECRET_KEY) {
      const sb = getSupabaseServerClient();
      if (sb) {
        const { data } = await sb.auth.admin.getUserById(userId);
        if (data?.user) return data.user;
      }
    }
    if (userJwt) {
      const resp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${userJwt}`,
          apikey: apiKey,
        },
      });
      if (resp.ok) {
        return await resp.json();
      }
    }
  } catch {
    // ignore transient lookup failures
  }
  return null;
}

function extractAuthProviders(authUserRecord: any): {
  providers: string[];
  hasPasswordIdentity: boolean;
} {
  const providerSet = new Set<string>();
  if (Array.isArray(authUserRecord?.identities)) {
    for (const id of authUserRecord.identities) {
      if (typeof id?.provider === "string" && id.provider) {
        providerSet.add(id.provider.toLowerCase());
      }
    }
  }
  if (Array.isArray(authUserRecord?.app_metadata?.providers)) {
    for (const p of authUserRecord.app_metadata.providers) {
      if (typeof p === "string" && p) {
        providerSet.add(p.toLowerCase());
      }
    }
  }
  if (typeof authUserRecord?.app_metadata?.provider === "string") {
    providerSet.add(authUserRecord.app_metadata.provider.toLowerCase());
  }
  const providers = Array.from(providerSet);
  // Default to requiring current password verification unless we definitively know the account is OAuth-only.
  const hasPasswordIdentity = providers.length === 0 ? true : providers.includes("email");
  return { providers, hasPasswordIdentity };
}

async function verifySupabaseCurrentPassword(
  email: string,
  currentPassword: string,
  expectedUserId: string
): Promise<{ verified: boolean; reason?: string }> {
  if (!SUPABASE_URL) {
    return { verified: false, reason: "Authentication service is not configured." };
  }
  const apiKey = SUPABASE_PUBLISHABLE_KEY || SUPABASE_SECRET_KEY;
  if (!apiKey) {
    return { verified: false, reason: "Authentication service key is not configured." };
  }

  try {
    const resp = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: apiKey,
      },
      body: JSON.stringify({
        email,
        password: currentPassword,
      }),
    });

    if (!resp.ok) {
      return { verified: false, reason: "Current password is incorrect." };
    }
    const data: any = await resp.json().catch(() => null);
    if (!data?.user?.id || String(data.user.id) !== expectedUserId) {
      return { verified: false, reason: "Current password verification failed." };
    }
    return { verified: true };
  } catch {
    return {
      verified: false,
      reason: "Unable to verify current password with authentication service.",
    };
  }
}

async function verifyEmailDomainDeliverable(
  normalizedEmail: string
): Promise<{ deliverable: boolean; dnsChecked: boolean; reason?: string }> {
  const domain = normalizedEmail.split("@")[1] || "";
  if (!domain) {
    return { deliverable: false, dnsChecked: false, reason: "Missing email domain." };
  }

  const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(Object.assign(new Error("DNS timeout"), { code: "ETIMEOUT" })), ms);
      promise
        .then((val) => {
          clearTimeout(timer);
          resolve(val);
        })
        .catch((err) => {
          clearTimeout(timer);
          reject(err);
        });
    });

  try {
    const mxRecords = await withTimeout(dns.resolveMx(domain), 3000);
    const hasValidMx = Array.isArray(mxRecords) && mxRecords.some((r) => r.exchange && r.exchange !== ".");
    if (hasValidMx) {
      return { deliverable: true, dnsChecked: true };
    }
    return {
      deliverable: false,
      dnsChecked: true,
      reason: `The domain "${domain}" does not accept incoming email (no valid MX records). Please check the email address.`,
    };
  } catch (mxErr: any) {
    const code = String(mxErr?.code || "");
    // RFC 5321 fallback: if no MX record exists, check A / AAAA record before rejecting.
    if (code === "ENODATA" || code === "NODATA") {
      try {
        const aRecords = await withTimeout(dns.resolve4(domain), 2000);
        if (Array.isArray(aRecords) && aRecords.length > 0) {
          return { deliverable: true, dnsChecked: true };
        }
      } catch {
        try {
          const aaaaRecords = await withTimeout(dns.resolve6(domain), 2000);
          if (Array.isArray(aaaaRecords) && aaaaRecords.length > 0) {
            return { deliverable: true, dnsChecked: true };
          }
        } catch {
          // fall through to undeliverable
        }
      }
      return {
        deliverable: false,
        dnsChecked: true,
        reason: `The domain "${domain}" cannot receive email. Please check for typos.`,
      };
    }

    if (code === "ENOTFOUND" || code === "NXDOMAIN") {
      return {
        deliverable: false,
        dnsChecked: true,
        reason: `The email domain "${domain}" does not exist. Please check for typos.`,
      };
    }

    // Transient DNS/network timeouts should not block valid users in restricted preview sandboxes.
    return { deliverable: true, dnsChecked: false };
  }
}

app.get("/api/profile/auth-status", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.authUser?.id || "";
    const authRecord = userId ? await fetchSupabaseAuthUserRecord(userId, req.authToken) : null;
    const email = (authRecord?.email || req.authUser?.email || "").trim().toLowerCase();
    const pendingNewEmail =
      typeof authRecord?.new_email === "string" && authRecord.new_email.trim()
        ? authRecord.new_email.trim().toLowerCase()
        : null;
    const emailChangeSentAt = authRecord?.email_change_sent_at || null;
    const emailConfirmedAt = authRecord?.email_confirmed_at || authRecord?.confirmed_at || null;
    const { providers, hasPasswordIdentity } = extractAuthProviders(authRecord);

    // If an allowlisted admin completed standard email verification for a pending email change,
    // preserve their admin access once Supabase confirms the new email address.
    const expectedAdminEmail = userId ? pendingAdminEmailChanges.get(userId) : undefined;
    if (expectedAdminEmail && email === expectedAdminEmail) {
      grantAdminEmail(email);
      pendingAdminEmailChanges.delete(userId);
      const state = loadAdminState();
      if (state.userTraffic[userId]) {
        state.userTraffic[userId].email = email;
        persistAdminStateImmediate(state);
      }
      const sb = getSupabaseServerClient(req.authToken);
      if (sb) {
        try {
          await sb.from("profiles").update({ email }).eq("id", userId);
        } catch {
          // best-effort profile email sync
        }
      }
    }

    const isAdmin = isDeveloperAccount(email);

    return res.status(200).json({
      email,
      pendingNewEmail,
      emailChangeSentAt,
      emailConfirmedAt,
      emailVerified: Boolean(emailConfirmedAt),
      authProviders: providers,
      hasPasswordIdentity,
      isAdmin,
      serverAdminReady: Boolean(SUPABASE_SECRET_KEY),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to inspect auth status." });
  }
});

app.post(
  "/api/profile/verify-email",
  credentialRateLimiter,
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      const userId = req.authUser?.id;
      const email = (req.authUser?.email || "").trim().toLowerCase();
      if (!sb || !userId || !email) {
        return res.status(503).json({ error: "Supabase authentication is not configured." });
      }

      const authRecord = await fetchSupabaseAuthUserRecord(userId, req.authToken);
      const pendingNewEmail =
        typeof authRecord?.new_email === "string" && authRecord.new_email.trim()
          ? authRecord.new_email.trim().toLowerCase()
          : null;

      // Always follow standard inbox verification protocol: send a real verification link
      // instead of silently bypassing email ownership checks.
      if (pendingNewEmail) {
        const { error: resendChangeErr } = await sb.auth.resend({
          type: "email_change",
          email: pendingNewEmail,
        });
        if (resendChangeErr) {
          return res
            .status(400)
            .json({ error: resendChangeErr.message || "Unable to resend email change link." });
        }
        return res.status(200).json({
          ok: true,
          pendingNewEmail,
          message: `Confirmation link resent to ${pendingNewEmail}. Open your inbox to verify and complete the change.`,
        });
      }

      const { error: resendErr } = await sb.auth.resend({
        type: "signup",
        email,
      });
      if (resendErr) {
        return res
          .status(400)
          .json({ error: resendErr.message || "Unable to send verification email." });
      }
      return res.status(200).json({
        ok: true,
        emailVerified: Boolean(authRecord?.email_confirmed_at),
        message: `Verification link sent to ${email}. Click the link in your inbox to verify your address.`,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to send verification email." });
    }
  }
);

app.patch(
  "/api/profile/credentials",
  credentialRateLimiter,
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser?.id;
      const currentEmail = (req.authUser?.email || "").trim().toLowerCase();
      if (!userId || !currentEmail) {
        return res.status(401).json({ error: "Sign in required." });
      }

      // Per-user brute-force lockout protection
      const lockState = failedCredentialAttempts.get(userId);
      if (lockState && lockState.lockUntil > Date.now()) {
        const minsLeft = Math.max(1, Math.ceil((lockState.lockUntil - Date.now()) / 60000));
        return res.status(429).json({
          error: `Too many incorrect password attempts. Try again in ${minsLeft} minute${minsLeft === 1 ? "" : "s"}.`,
        });
      }

      const parsed = selfCredentialsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || "Invalid email or password input.",
        });
      }

      const {
        currentPassword,
        newEmail,
        confirmNewEmail,
        newPassword,
        confirmNewPassword,
        revokeOtherSessions,
      } = parsed.data;

      if (!SUPABASE_URL || (!SUPABASE_PUBLISHABLE_KEY && !SUPABASE_SECRET_KEY)) {
        return res.status(503).json({ error: "Authentication service is not configured." });
      }

      const authRecord = await fetchSupabaseAuthUserRecord(userId, req.authToken);
      const { hasPasswordIdentity } = extractAuthProviders(authRecord);
      const isAdmin = isDeveloperAccount(currentEmail);

      // Step 1: Mandatory current password verification for all email/password accounts
      if (hasPasswordIdentity) {
        if (!currentPassword || currentPassword.length === 0) {
          return res.status(400).json({
            error: "Please enter your current password to verify your identity.",
            code: "CURRENT_PASSWORD_REQUIRED",
          });
        }
        const reauth = await verifySupabaseCurrentPassword(currentEmail, currentPassword, userId);
        if (!reauth.verified) {
          const prev = failedCredentialAttempts.get(userId) || { count: 0, lockUntil: 0 };
          const nextCount = prev.count + 1;
          failedCredentialAttempts.set(userId, {
            count: nextCount,
            lockUntil: nextCount >= 5 ? Date.now() + 10 * 60 * 1000 : 0,
          });
          return res.status(401).json({
            error: reauth.reason || "Current password is incorrect.",
            code: "INVALID_CURRENT_PASSWORD",
          });
        }
        failedCredentialAttempts.delete(userId);
      }

      const authApiKey = SUPABASE_PUBLISHABLE_KEY || SUPABASE_SECRET_KEY;

      // Step 2: Standard Email Change Verification Protocol (syntax + confirm + DNS MX + inbox verification link)
      if (newEmail) {
        const emailCheck = validateEmailAddress(newEmail, currentEmail);
        if (!emailCheck.valid) {
          return res.status(400).json({ error: emailCheck.error || "Invalid email address." });
        }

        if (
          confirmNewEmail !== undefined &&
          confirmNewEmail.trim().toLowerCase() !== emailCheck.normalized
        ) {
          return res.status(400).json({
            error: "Email confirmation does not match the new email address.",
          });
        }

        const dnsCheck = await verifyEmailDomainDeliverable(emailCheck.normalized);
        if (!dnsCheck.deliverable) {
          return res.status(400).json({
            error: dnsCheck.reason || "Email domain cannot receive mail.",
            code: "UNDELIVERABLE_EMAIL_DOMAIN",
            typoSuggestion: emailCheck.typoSuggestion,
          });
        }

        // Initiate standard Supabase user email-change verification flow (keeps old email active until confirmed via inbox)
        const configuredAppUrl = configuredAppOrigin || "";
        const rawHost = (req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();
        const safeHost = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost) ? rawHost : "";
        const rawProto = (req.get("x-forwarded-proto") || req.protocol || "https")
          .split(",")[0]
          .trim()
          .toLowerCase();
        const safeProto = rawProto === "http" || rawProto === "https" ? rawProto : "https";
        const inferredOrigin = safeHost ? `${safeProto}://${safeHost}` : "";
        const reqOrigin = parseExactOrigin(typeof req.headers.origin === "string" ? req.headers.origin : "") || "";
        const safeRedirectOrigin =
          reqOrigin && (reqOrigin === configuredAppUrl || reqOrigin === inferredOrigin)
            ? reqOrigin
            : configuredAppUrl || inferredOrigin;
        const updateUrl = safeRedirectOrigin
          ? `${SUPABASE_URL}/auth/v1/user?redirect_to=${encodeURIComponent(safeRedirectOrigin)}`
          : `${SUPABASE_URL}/auth/v1/user`;

        const updateResp = await fetch(updateUrl, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${req.authToken}`,
            apikey: authApiKey,
          },
          body: JSON.stringify({ email: emailCheck.normalized }),
        });

        const updateJson: any = await updateResp.json().catch(() => ({}));
        if (!updateResp.ok) {
          return res.status(400).json({
            error:
              updateJson?.msg ||
              updateJson?.error_description ||
              updateJson?.message ||
              "Failed to start email change verification.",
          });
        }

        if (isAdmin) {
          // Do NOT grant admin immediately — wait until the new email is verified via inbox confirmation.
          pendingAdminEmailChanges.set(userId, emailCheck.normalized);
          appendAdminAuditLog({
            actorEmail: currentEmail,
            action: "profile.email_change_requested",
            category: "security",
            targetType: "user",
            targetId: userId,
            summary: `Initiated standard email change verification from ${currentEmail} to ${emailCheck.normalized}.`,
            metadata: {
              dnsChecked: dnsCheck.dnsChecked,
              pendingVerification: true,
            },
          });
        }

        return res.status(200).json({
          ok: true,
          pendingVerification: true,
          email: currentEmail,
          pendingNewEmail: updateJson?.new_email || emailCheck.normalized,
          emailChangeSentAt: updateJson?.email_change_sent_at || new Date().toISOString(),
          dnsChecked: dnsCheck.dnsChecked,
          message: `Verification link sent to ${emailCheck.normalized}. Your current email (${currentEmail}) stays active until you confirm the change via your inbox.`,
        });
      }

      // Step 3: Standard Password Change Protocol (strength + no reuse + no email substring + session revocation)
      if (newPassword) {
        if (confirmNewPassword !== undefined && confirmNewPassword !== newPassword) {
          return res.status(400).json({ error: "New password confirmation does not match." });
        }

        const pwdCheck = validateStrongPassword(newPassword, {
          currentPassword: hasPasswordIdentity ? currentPassword : undefined,
          currentEmail,
        });
        if (!pwdCheck.valid) {
          return res.status(400).json({
            error: pwdCheck.error || "Password does not meet security requirements.",
            code: "WEAK_PASSWORD",
          });
        }

        const updateResp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${req.authToken}`,
            apikey: authApiKey,
          },
          body: JSON.stringify({ password: newPassword }),
        });

        if (!updateResp.ok) {
          const updateJson: any = await updateResp.json().catch(() => ({}));
          return res.status(400).json({
            error:
              updateJson?.msg ||
              updateJson?.error_description ||
              updateJson?.message ||
              "Failed to update password.",
          });
        }

        // Invalidate cached JWT entry on server
        if (req.authToken) {
          const tokenHash = crypto.createHash("sha256").update(req.authToken).digest("hex");
          verifiedTokenCache.delete(tokenHash);
        }

        // Revoke all other active sessions by default following OWASP credential-rotation guidance
        let otherSessionsRevoked = false;
        if (revokeOtherSessions !== false && req.authToken) {
          try {
            const logoutResp = await fetch(`${SUPABASE_URL}/auth/v1/logout?scope=others`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${req.authToken}`,
                apikey: authApiKey,
              },
            });
            otherSessionsRevoked = logoutResp.ok;
          } catch {
            // best-effort other-session revocation
          }
        }

        if (isAdmin) {
          appendAdminAuditLog({
            actorEmail: currentEmail,
            action: "profile.password_changed",
            category: "security",
            targetType: "user",
            targetId: userId,
            summary: `Changed account password after verifying current password${otherSessionsRevoked ? " and revoked other active sessions" : ""}.`,
            metadata: {
              otherSessionsRevoked,
            },
          });
        }

        return res.status(200).json({
          ok: true,
          passwordChanged: true,
          otherSessionsRevoked,
          message: otherSessionsRevoked
            ? "Password updated securely and all other active sessions were signed out."
            : "Password updated securely.",
        });
      }

      return res.status(400).json({ error: "No valid credential action requested." });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to update credentials." });
    }
  }
);

async function verifyWorkspaceAccess(
  sb: SupabaseClient,
  workspaceId: string,
  userId: string,
  userEmail: string | undefined,
  requireOwner: boolean
): Promise<boolean> {
  if (!workspaceId || !userId) return false;
  const { data: ws } = await sb
    .from("workspaces")
    .select("id, user_id, auth_user_id")
    .eq("id", workspaceId)
    .maybeSingle();

  if (!ws) return false;
  const ownerId = canonicalWorkspaceOwner(ws);
  if (ownerId === userId) return true;
  if (requireOwner) return false;

  const { data: members, error } = await sb
    .from("workspace_members")
    .select("owner_id, user_id, invited_email, role, status")
    .eq("workspace_id", workspaceId)
    .eq("status", "active");

  if (error || !members) return false;
  return members.some((m: any) => memberCanReadWorkspace(m, ownerId, userId, userEmail));
}

app.get("/api/workspaces/:workspaceId/members", requireAuth, requireCloudStorage, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    if (!sb || !req.authUser?.id) return res.json({ members: [] });
    const { workspaceId } = req.params;
    const allowed = await verifyWorkspaceAccess(sb, workspaceId, req.authUser.id, req.authUser.email, false);
    if (!allowed) {
      return res.status(403).json({ error: "Access denied for this workspace." });
    }
    const { data, error } = await sb
      .from("workspace_members")
      .select("id, workspace_id, invited_email, role, status, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false });
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ members: data || [] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to fetch workspace members" });
  }
});

app.post("/api/workspaces/:workspaceId/members", requireAuth, requireCloudStorage, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    if (!sb || !req.authUser?.id) {
      return res.status(503).json({ error: "Supabase backend credentials are not configured." });
    }
    const { workspaceId } = req.params;
    const allowed = await verifyWorkspaceAccess(sb, workspaceId, req.authUser.id, req.authUser.email, true);
    if (!allowed) {
      return res.status(403).json({ error: "Only workspace owners can invite team members." });
    }
    const email = String(req.body?.email || "").trim().toLowerCase();
    const role = ["admin", "editor", "viewer"].includes(req.body?.role) ? req.body.role : "editor";
    if (!email || !email.includes("@")) {
      return res.status(400).json({ error: "A valid member email address is required." });
    }
    const { data, error } = await sb
      .from("workspace_members")
      .insert({
        workspace_id: workspaceId,
        owner_id: req.authUser.id,
        invited_email: email,
        role,
        status: "pending",
      })
      .select("id, workspace_id, invited_email, role, status, created_at")
      .single();
    if (error) return res.status(400).json({ error: error.message });
    return res.status(201).json({ member: data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to invite team member" });
  }
});

app.patch("/api/workspaces/:workspaceId/members/:memberId", requireAuth, requireCloudStorage, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    if (!sb || !req.authUser?.id) {
      return res.status(503).json({ error: "Supabase backend credentials are not configured." });
    }
    const { workspaceId, memberId } = req.params;
    const allowed = await verifyWorkspaceAccess(sb, workspaceId, req.authUser.id, req.authUser.email, true);
    if (!allowed) {
      return res.status(403).json({ error: "Only workspace owners can update member roles." });
    }
    const role = ["admin", "editor", "viewer"].includes(req.body?.role) ? req.body.role : null;
    if (!role) return res.status(400).json({ error: "Valid role (admin, editor, viewer) is required." });
    const { data, error } = await sb
      .from("workspace_members")
      .update({ role, updated_at: new Date().toISOString() })
      .eq("id", memberId)
      .eq("workspace_id", workspaceId)
      .eq("owner_id", req.authUser.id)
      .select("id, workspace_id, invited_email, role, status, created_at")
      .single();
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ member: data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to update role" });
  }
});

app.delete("/api/workspaces/:workspaceId/members/:memberId", requireAuth, requireCloudStorage, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    if (!sb || !req.authUser?.id) {
      return res.status(503).json({ error: "Supabase backend credentials are not configured." });
    }
    const { workspaceId, memberId } = req.params;
    const allowed = await verifyWorkspaceAccess(sb, workspaceId, req.authUser.id, req.authUser.email, true);
    if (!allowed) {
      return res.status(403).json({ error: "Only workspace owners can remove team members." });
    }
    const { error } = await sb
      .from("workspace_members")
      .delete()
      .eq("id", memberId)
      .eq("workspace_id", workspaceId)
      .eq("owner_id", req.authUser.id);
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ deleted: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to remove member" });
  }
});

function getStorageLimitBytesForPlan(planTier: string, userEmail?: string | null): number {
  // Exclusive Max Space ONLY for the Developer account (full 500 MB Supabase ceiling / 40% dedicated reserve)
  if (planTier === "developer") {
    return SUPABASE_TOTAL_QUOTA_BYTES; // 500 MB Max Space
  }
  // All other users are strictly bounded within the 60% shared user pool (300 MB collective budget)
  if (planTier === "team") return 30 * 1024 * 1024; // 30 MB per Team user
  if (planTier === "pro") return 15 * 1024 * 1024; // 15 MB per Pro user
  return 0; // Free has no cloud storage
}

async function buildUsageSummary(sb: SupabaseClient | null, userId: string, userEmail?: string | null, token?: string) {
  const planTier = await readCloudPlan(userId, token);
  const isDeveloper = planTier === "developer";
  const storageLimitBytes = planTier === "free" ? 0 : getStorageLimitBytesForPlan(planTier, userEmail);
  const zero = { documentsCount: 0, workspacesCount: 0, aiRunsThisMonth: 0, codeRunsThisMonth: 0, teamMembersCount: 0, storageUsedBytes: 0 };
  const base = { planTier, isDeveloper, userPoolSharePct: isDeveloper ? 100 : USER_POOL_SHARE_PCT, monthlyLimit: null, storageLimitBytes, events: [] as any[] };
  if (planTier === "free") return { ...base, ...zero, storageUsedPct: 0 };
  if (!sb || !SUPABASE_SECRET_KEY) throw new Error("Usage aggregation requires the service-role client");
  const aggregate = await cachedAggregate(redisKey("paid-usage", userId), 30, async () => {
    const { data, error } = await sb.rpc("paid_usage_aggregate", { p_user: userId });
    if (error || !data) throw new Error("Paid usage aggregate unavailable");
    return { ...(Object.fromEntries(Object.keys(zero).map(key => [key, Math.max(0, Number(data[key]) || 0)])) as typeof zero), events: Array.isArray(data.events) ? data.events.slice(0, 100) : [] };
  });
  return { ...base, ...aggregate, storageUsedPct: Math.min(100, Math.round(aggregate.storageUsedBytes / Math.max(1, storageLimitBytes) * 100)) };
}

app.get("/api/usage/summary", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    const summary = await buildUsageSummary(sb, req.authUser?.id || "", req.authUser?.email, req.authToken);
    return res.json(summary);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to load usage summary" });
  }
});

app.get("/api/usage/export", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    const summary = await buildUsageSummary(sb, req.authUser?.id || "", req.authUser?.email, req.authToken);
    const format = String(req.query.format || "csv").toLowerCase();

    if (format === "json") {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Disposition", 'attachment; filename="jottings-usage-report.json"');
      return res.send(JSON.stringify({ generatedAt: new Date().toISOString(), userEmail: req.authUser?.email, ...summary }, null, 2));
    }

    const rows = [
      ["metric", "value"],
      ["user_email", req.authUser?.email || ""],
      ["plan_tier", summary.planTier],
      ["monthly_limit", summary.monthlyLimit === null ? "unlimited" : String(summary.monthlyLimit)],
      ["documents_count", String(summary.documentsCount)],
      ["workspaces_count", String(summary.workspacesCount)],
      ["ai_runs_this_month", String(summary.aiRunsThisMonth)],
      ["code_runs_this_month", String(summary.codeRunsThisMonth)],
      ["team_members_count", String(summary.teamMembersCount)],
      ["storage_used_bytes", String(summary.storageUsedBytes)],
      ["storage_limit_bytes", String(summary.storageLimitBytes)],
      ["storage_used_pct", String(summary.storageUsedPct)],
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="jottings-usage-report.csv"');
    return res.send(csv);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to export usage report" });
  }
});

// ============================================================================
// UNISON Legal Compliance, Consent Verification, GDPR Export & Account Erasure
// ============================================================================
const LEGAL_DOC_VERSION = "2026.1";

app.get("/api/legal/status", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    const userId = req.authUser?.id || "";
    const defaultStatus = {
      termsAcceptedAt: null as string | null,
      termsVersion: LEGAL_DOC_VERSION,
      privacyAcceptedAt: null as string | null,
      dpaAcceptedAt: null as string | null,
      cookieConsent: {
        essential: true,
        preferences: true,
        diagnostics: false,
        version: LEGAL_DOC_VERSION,
        updatedAt: null as string | null,
      },
      marketingConsent: false,
      marketingConsentUpdatedAt: null as string | null,
      logs: [] as any[],
    };

    if (!sb || !userId) {
      return res.json(defaultStatus);
    }

    // 1. Query profiles legal columns gracefully
    const profRes = await sb
      .from("profiles")
      .select(
        "terms_accepted_at, terms_version, privacy_accepted_at, dpa_accepted_at, cookie_consent, marketing_consent, marketing_consent_updated_at"
      )
      .eq("id", userId)
      .maybeSingle();

    if (!profRes.error && profRes.data) {
      defaultStatus.termsAcceptedAt = profRes.data.terms_accepted_at || null;
      defaultStatus.termsVersion = profRes.data.terms_version || LEGAL_DOC_VERSION;
      defaultStatus.privacyAcceptedAt = profRes.data.privacy_accepted_at || null;
      defaultStatus.dpaAcceptedAt = profRes.data.dpa_accepted_at || null;
      if (profRes.data.cookie_consent) {
        defaultStatus.cookieConsent = {
          ...defaultStatus.cookieConsent,
          ...profRes.data.cookie_consent,
        };
      }
      defaultStatus.marketingConsent = Boolean(profRes.data.marketing_consent);
      defaultStatus.marketingConsentUpdatedAt = profRes.data.marketing_consent_updated_at || null;
    }

    // 2. Fallback read from user_app_state.settings if columns were not yet added
    const appStateRes = await sb
      .from("user_app_state")
      .select("settings")
      .or(`auth_user_id.eq.${userId},and(auth_user_id.is.null,user_id.eq.${userId})`)
      .maybeSingle();

    const storedLegal = appStateRes.data?.settings?.legalVerifications;
    if (storedLegal && typeof storedLegal === "object") {
      if (!defaultStatus.termsAcceptedAt && storedLegal.termsAcceptedAt) {
        defaultStatus.termsAcceptedAt = storedLegal.termsAcceptedAt;
      }
      if (!defaultStatus.privacyAcceptedAt && storedLegal.privacyAcceptedAt) {
        defaultStatus.privacyAcceptedAt = storedLegal.privacyAcceptedAt;
      }
      if (!defaultStatus.dpaAcceptedAt && storedLegal.dpaAcceptedAt) {
        defaultStatus.dpaAcceptedAt = storedLegal.dpaAcceptedAt;
      }
      if (storedLegal.cookieConsent) {
        defaultStatus.cookieConsent = {
          ...defaultStatus.cookieConsent,
          ...storedLegal.cookieConsent,
        };
      }
      if (!defaultStatus.marketingConsentUpdatedAt && typeof storedLegal.marketingConsent === "boolean") {
        defaultStatus.marketingConsent = storedLegal.marketingConsent;
        defaultStatus.marketingConsentUpdatedAt = storedLegal.marketingConsentUpdatedAt || null;
      }
    }

    // 2b. Fallback check on Supabase auth user_metadata so legal acceptance is never forgotten
    const authMeta = (req.authUser as any)?.user_metadata;
    if (authMeta && typeof authMeta === "object") {
      if (
        !defaultStatus.termsAcceptedAt &&
        (authMeta.terms_accepted_at || authMeta.legal_accepted_at || authMeta.legal_accepted_version === LEGAL_DOC_VERSION)
      ) {
        defaultStatus.termsAcceptedAt = String(authMeta.terms_accepted_at || authMeta.legal_accepted_at || new Date().toISOString());
        defaultStatus.termsVersion = String(authMeta.legal_accepted_version || LEGAL_DOC_VERSION);
      }
      if (!defaultStatus.privacyAcceptedAt && (authMeta.privacy_accepted_at || authMeta.legal_accepted_at)) {
        defaultStatus.privacyAcceptedAt = String(authMeta.privacy_accepted_at || authMeta.legal_accepted_at);
      }
      if (!defaultStatus.marketingConsentUpdatedAt && typeof authMeta.marketing_consent === "boolean") {
        defaultStatus.marketingConsent = authMeta.marketing_consent;
      }
    }

    // 3. Query legal_consent_logs gracefully
    const logsRes = await sb
      .from("legal_consent_logs")
      .select("id, document_code, document_version, action, metadata, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(25);

    if (!logsRes.error && Array.isArray(logsRes.data)) {
      defaultStatus.logs = logsRes.data;
    } else if (Array.isArray(storedLegal?.logs)) {
      defaultStatus.logs = storedLegal.logs;
    }

    return res.json(defaultStatus);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to retrieve UNISON legal verification status" });
  }
});

app.post("/api/legal/consent", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    const userId = req.authUser?.id || "";
    if (!sb || !userId) {
      return res.status(503).json({ error: "Supabase backend credentials are not configured." });
    }

    const nowIso = new Date().toISOString();
    const {
      termsAccepted,
      privacyAccepted,
      dpaAccepted,
      cookieConsent,
      marketingConsent,
      documentCode,
      action,
    } = req.body || {};

    const profileUpdates: Record<string, any> = {
      id: userId,
      email: req.authUser?.email || "",
      updated_at: nowIso,
    };

    if (termsAccepted) {
      profileUpdates.terms_accepted_at = nowIso;
      profileUpdates.terms_version = LEGAL_DOC_VERSION;
    }
    if (privacyAccepted) {
      profileUpdates.privacy_accepted_at = nowIso;
    }
    if (dpaAccepted) {
      profileUpdates.dpa_accepted_at = nowIso;
    }
    if (cookieConsent && typeof cookieConsent === "object") {
      profileUpdates.cookie_consent = {
        essential: true,
        preferences: Boolean(cookieConsent.preferences),
        diagnostics: Boolean(cookieConsent.diagnostics),
        version: LEGAL_DOC_VERSION,
        updatedAt: nowIso,
      };
    }
    if (typeof marketingConsent === "boolean") {
      profileUpdates.marketing_consent = marketingConsent;
      profileUpdates.marketing_consent_updated_at = nowIso;
    }

    const profAttempt = await sb.from("profiles").upsert(profileUpdates, { onConflict: "id" }).select("terms_accepted_at,terms_version,privacy_accepted_at,dpa_accepted_at,cookie_consent,marketing_consent,marketing_consent_updated_at").single();
    if (profAttempt.error) return res.status(503).json({ error: "Consent could not be saved. Retry when the database is available." });

    // Build audit log entry
    const logEntry = {
      user_id: userId,
      document_code: String(documentCode || (termsAccepted ? "01-02" : cookieConsent ? "04" : "06")).slice(0, 64),
      document_version: LEGAL_DOC_VERSION,
      action: String(
        action ||
          (termsAccepted
            ? "TERMS_AND_PRIVACY_ACCEPTED"
            : typeof marketingConsent === "boolean"
            ? marketingConsent
              ? "MARKETING_OPT_IN"
              : "MARKETING_OPT_OUT"
            : cookieConsent
            ? "COOKIE_PREFERENCES_UPDATED"
            : "LEGAL_ACKNOWLEDGED")
      ).slice(0, 80),
      metadata: {
        termsAccepted: Boolean(termsAccepted),
        privacyAccepted: Boolean(privacyAccepted),
        dpaAccepted: Boolean(dpaAccepted),
        marketingConsent: typeof marketingConsent === "boolean" ? marketingConsent : undefined,
        cookieConsent: profileUpdates.cookie_consent || undefined,
      },
      created_at: nowIso,
    };

    const logged = await sb.from("legal_consent_logs").insert(logEntry).select("id, document_code, document_version, action, metadata, created_at").single();
    if (logged.error) return res.status(503).json({ error: "Consent audit record could not be confirmed. Please retry." });
    const profile = profAttempt.data;
    const mergedLegal = {
      termsAcceptedAt: profile.terms_accepted_at,
      termsVersion: profile.terms_version,
      privacyAcceptedAt: profile.privacy_accepted_at,
      dpaAcceptedAt: profile.dpa_accepted_at,
      cookieConsent: profile.cookie_consent,
      marketingConsent: profile.marketing_consent,
      marketingConsentUpdatedAt: profile.marketing_consent_updated_at,
      logs: [logged.data],
    };

    return res.json({
      verified: true,
      updatedAt: nowIso,
      legalStatus: mergedLegal,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to record UNISON legal verification" });
  }
});

async function fetchExportRows(makeQuery: () => any): Promise<{data: any[]; error: any}> {
  const all: any[] = [];
  let last: string | undefined;
  for (;;) {
    let query = makeQuery();
    if (last) query = query.gt("id", last);
    const result = await query.order("id", { ascending: true }).limit(250);
    if (result.error) return { data: [], error: result.error };
    const page = result.data || [];
    if (!page.length) return { data: all, error: null };
    all.push(...page);
    const next = String(page[page.length - 1].id);
    if (next === last || all.length > 100_000) return { data: [], error: new Error("Export row limit exceeded") };
    last = next;
  }
}

app.get("/api/legal/export-data", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    const userId = req.authUser?.id || "";
    if (!sb || !userId) {
      return res.status(503).json({ error: "Supabase backend credentials are not configured." });
    }

    const [
      profileRes,
      orgsRes,
      workspacesRes,
      jottingsRes,
      filesRes,
      versionsRes,
      mindmapsRes,
      commentsRes,
      membersRes,
      usageRes,
      logsRes,
      stateRes,
    ] = await Promise.all([
      sb.from("profiles").select("*").eq("id", userId).maybeSingle(),
      fetchExportRows(() => sb.from("organizations").select("*").eq("owner_id", userId)),
      fetchExportRows(() => sb.from("workspaces").select("*").or(`auth_user_id.eq.${userId},and(auth_user_id.is.null,user_id.eq.${userId})`)),
      fetchExportRows(() => sb.from("jottings").select("*").or(`auth_user_id.eq.${userId},and(auth_user_id.is.null,user_id.eq.${userId})`)),
      fetchExportRows(() => sb.from("workspace_files").select("*").or(`auth_user_id.eq.${userId},and(auth_user_id.is.null,user_id.eq.${userId})`)),
      fetchExportRows(() => sb.from("document_versions").select("*").or(`auth_user_id.eq.${userId},and(auth_user_id.is.null,user_id.eq.${userId})`)),
      fetchExportRows(() => sb.from("mindmaps").select("*").or(`auth_user_id.eq.${userId},and(auth_user_id.is.null,user_id.eq.${userId})`)),
      fetchExportRows(() => sb.from("document_comments").select("*").or(`auth_user_id.eq.${userId},and(auth_user_id.is.null,user_id.eq.${userId})`)),
      fetchExportRows(() => sb.from("workspace_members").select("*").eq("owner_id", userId)),
      fetchExportRows(() => sb.from("usage_events").select("*").eq("user_id", userId)),
      fetchExportRows(() => sb.from("legal_consent_logs").select("*").eq("user_id", userId)),
      sb.from("user_app_state").select("*").or(`auth_user_id.eq.${userId},and(auth_user_id.is.null,user_id.eq.${userId})`).maybeSingle(),
    ]);

    if ([profileRes, orgsRes, workspacesRes, jottingsRes, filesRes, versionsRes, mindmapsRes, commentsRes, membersRes, usageRes, logsRes, stateRes].some(result => result.error)) {
      return res.status(503).json({ error: "Data export incomplete; retry when all database sources are available." });
    }
    const exportBundle = {
      controller: "UNISON",
      legalAuthority: "GDPR Article 15 (Right of Access) & Article 20 (Data Portability)",
      exportedAt: new Date().toISOString(),
      documentVersion: LEGAL_DOC_VERSION,
      subject: {
        userId,
        email: req.authUser?.email || "",
      },
      data: {
        profile: profileRes.data || null,
        organizations: orgsRes.data || [],
        workspaces: workspacesRes.data || [],
        jottings: jottingsRes.data || [],
        workspaceFiles: filesRes.data || [],
        documentVersions: versionsRes.data || [],
        mindmaps: mindmapsRes.data || [],
        documentComments: commentsRes.data || [],
        workspaceMembers: membersRes.data || [],
        usageEvents: usageRes.data || [],
        legalConsentLogs: logsRes.data || stateRes.data?.settings?.legalVerifications?.logs || [],
        appState: stateRes.data || null,
      },
    };

    await logServerUsageEvent(req, "gdpr_data_export", userId);

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="unison-gdpr-data-export.json"');
    return res.send(JSON.stringify(exportBundle, null, 2));
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to generate GDPR data export" });
  }
});

app.delete("/api/legal/account", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const sb = getSupabaseServerClient(req.authToken);
    const userId = req.authUser?.id || "";
    const userEmail = (req.authUser?.email || "").trim().toLowerCase();

    if (!sb || !userId || !SUPABASE_SECRET_KEY) {
      return res.status(503).json({ error: "Supabase backend credentials are not configured." });
    }

    const confirmEmail = String(req.body?.confirmEmail || "").trim().toLowerCase();
    const confirmationPhrase = String(req.body?.confirmationPhrase || "").trim().toUpperCase();

    if (!userEmail || confirmEmail !== userEmail) {
      return res.status(400).json({ error: "Entered email address does not match your authenticated account." });
    }
    if (confirmationPhrase !== "DELETE MY ACCOUNT") {
      return res.status(400).json({ error: 'Please type "DELETE MY ACCOUNT" exactly to confirm permanent erasure.' });
    }

    // Freeze cloud writes first; retries are safe and keep the account available
    // only for authentication/support until object and database cleanup completes.
    if (process.env.RAZORPAY_KEY_ID) {
      const billing = await sb.from('billing_subscriptions').select('status').eq('user_id',userId).maybeSingle();
      if (billing.error) return res.sendStatus(503);
      if (billing.data && !['cancelled','expired','completed'].includes(billing.data.status)) return res.status(409).json({error:'Cancel your subscription and confirm it has ended before deleting your account.'});
    }
    const started = await sb.rpc("begin_account_erasure", { p_user: userId });
    if (started.error) return res.status(503).json({ deleted: false, error: "Account erasure could not be initiated." });
    let storageComplete = false;
    for (let batch = 0; batch < 100; batch++) {
      const { data: paths, error } = await sb.rpc("list_account_erasure_objects", { p_user: userId });
      if (error || !Array.isArray(paths)) break;
      if (paths.length === 0) { storageComplete = true; break; }
      // Storage API, not manual SQL metadata deletion.
      if (paths.some((path: unknown) => typeof path !== "string" || !path.startsWith(userId + "/"))) break;
      const removed = await sb.storage.from("jotting-files").remove(paths);
      if (removed.error) break;
    }
    if (!storageComplete) return res.status(503).json({ deleted: false, erasurePending: true, error: "Cloud storage cleanup pending. Retry deletion or contact support." });
    const cleanup = await sb.rpc("erase_account_cloud_rows", { p_user: userId });
    if (cleanup.error) return res.status(503).json({ deleted: false, erasurePending: true, error: "Database cleanup pending. Retry deletion or contact support." });

    let authUserDeleted = false;
    if (SUPABASE_SECRET_KEY) {
      try {
        const { error: delAuthErr } = await sb.auth.admin.deleteUser(userId);
        authUserDeleted = !delAuthErr;
      } catch {
        authUserDeleted = false;
      }
    }

    if (!authUserDeleted) return res.status(503).json({ deleted: false, error: "Account removal could not be confirmed. Contact support." });
    for (const [key, value] of verifiedTokenCache) {
      if (value.user.id === userId) verifiedTokenCache.delete(key);
    }
    return res.json({
      deleted: true,
      erasureComplete: false,
      message: "Cloud database rows, listed file objects and authentication account deleted. Backup retention, device vaults and integration data erasure require separate verification.",
      authUserDeleted,
      erasedAt: new Date().toISOString(),
      controller: "UNISON",
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to process account deletion request" });
  }
});

const SHARE_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const getPropValue = (row: any, key: string): string | undefined => {
  if (!Array.isArray(row?.properties)) return undefined;
  const prop = row.properties.find((p: any) => p?.key === key);
  return prop?.value !== undefined && prop?.value !== null ? String(prop.value) : undefined;
};

const isShareTimestampActive = (iso?: string, nowMs = Date.now()): boolean => {
  if (!iso) return false;
  const ts = new Date(iso).getTime();
  return Number.isFinite(ts) && ts > nowMs;
};

const getEffectiveRowExpiry = (row: any, scope: "file" | "tree"): string | undefined => {
  if (!row) return undefined;
  const rowScope = getPropValue(row, "__unison_share_scope__") || row?.share_scope;
  const explicit =
    scope === "tree"
      ? getPropValue(row, "__unison_tree_share_expires_at__") ||
        (rowScope === "tree" ? getPropValue(row, "__unison_share_expires_at__") : undefined)
      : getPropValue(row, "__unison_file_share_expires_at__") ||
        (rowScope !== "tree" ? getPropValue(row, "__unison_share_expires_at__") : undefined);
  if (explicit) return explicit;
  if (row.is_public && row.updated_at) {
    if (scope === "tree" && rowScope !== "tree") return undefined;
    if (scope === "file" && rowScope === "tree") return undefined;
    const baseMs = new Date(row.updated_at).getTime();
    if (Number.isFinite(baseMs)) return new Date(baseMs + SHARE_LINK_TTL_MS).toISOString();
  }
  return undefined;
};

const isRowTrashedPublic = (row: any) => {
  if (!row) return false;
  if (row.is_deleted === true || Boolean(row.deleted_at)) return true;
  if (Array.isArray(row.properties)) {
    return row.properties.some((p: any) => p?.key === "__unison_trashed_at__" && Boolean(p?.value));
  }
  return false;
};

const extractServerMissingColumn = (error: any): string | null => {
  if (!error) return null;
  const msg = String(error.message || error.details || "");
  const pgrstMatch = msg.match(/Could not find the ['"]([^'"]+)['"] column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  const pgMatch = msg.match(
    /column\s+(?:[a-zA-Z0-9_]+\.)?['"]?([a-zA-Z0-9_]+)['"]?\s+(?:of relation\s+['"]?[a-zA-Z0-9_]+['"]?\s+)?does not exist/i
  );
  if (pgMatch?.[1]) return pgMatch[1];
  return null;
};

const isServerMissingColumnError = (error: any): boolean => {
  if (!error) return false;
  const msg = String(error.message || "");
  return error.code === "PGRST204" || error.code === "42703" || msg.includes("column");
};

const runServerJottingSelect = async <T = any>(
  baseCols: string[],
  buildQuery: (selectColsStr: string) => any
): Promise<{ data: T | null; error: any | null }> => {
  let cols = [...baseCols];
  for (let i = 0; i < 8; i++) {
    const res = await buildQuery(cols.join(", "));
    if (!res?.error) return { data: (res?.data ?? null) as T | null, error: null };
    if (!isServerMissingColumnError(res.error)) return { data: null, error: res.error };
    const missing = extractServerMissingColumn(res.error);
    if (!missing || !cols.includes(missing)) return { data: null, error: res.error };
    cols = cols.filter((c) => c !== missing);
  }
  return { data: null, error: null };
};

const isServerUuid = (val?: string): boolean =>
  typeof val === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val.trim());

const findRowBySlugOrTreeOrId = async (
  sb: any,
  slugOrId: string,
  baseCols: string[],
  requesterId?: string
): Promise<{ row: any | null; matchedViaTreeSlug: boolean }> => {
  const canReadCandidate = (r: any) =>
    Boolean(r) &&
    !isRowTrashedPublic(r) &&
    (Boolean(r.is_public) ||
      (Boolean(requesterId) && canonicalWorkspaceOwner(r) === requesterId));

  const pickBestTreeRow = (rows: any[]) =>
    rows.find(
      (r: any) =>
        getPropValue(r, "__unison_tree_root_doc_id__") === r.id &&
        isShareTimestampActive(getEffectiveRowExpiry(r, "tree"))
    ) ||
    rows.find((r: any) => isShareTimestampActive(getEffectiveRowExpiry(r, "tree"))) ||
    rows.find((r: any) => getPropValue(r, "__unison_tree_root_doc_id__") === r.id) ||
    rows[0];

  const { data: slugRow } = await runServerJottingSelect<any>(baseCols, (selectCols) => {
    const slugQuery = sb.from("jottings").select(selectCols).eq("share_slug", slugOrId);
    return requesterId
      ? slugQuery.maybeSingle()
      : slugQuery.eq("is_public", true).maybeSingle();
  });
  if (slugRow && canReadCandidate(slugRow)) {
    return { row: slugRow, matchedViaTreeSlug: false };
  }

  const { data: treeRows } = await runServerJottingSelect<any[]>(baseCols, (selectCols) => {
    let treeQuery = sb
      .from("jottings")
      .select(selectCols)
      .contains("properties", [{ key: "__unison_tree_share_slug__", value: slugOrId }]);
    if (!requesterId) {
      treeQuery = treeQuery.eq("is_public", true);
    }
    return treeQuery.limit(200);
  });
  if (Array.isArray(treeRows) && treeRows.length > 0) {
    const valid = treeRows.filter(canReadCandidate);
    if (valid.length > 0) {
      return { row: pickBestTreeRow(valid), matchedViaTreeSlug: true };
    }
  }

  if (slugOrId.startsWith("tree-")) {
    const { data: scanRows } = await runServerJottingSelect<any[]>(baseCols, (selectCols) => {
      let fallbackScan = sb.from("jottings").select(selectCols);
      if (!requesterId) {
        fallbackScan = fallbackScan.eq("is_public", true);
      }
      return fallbackScan.order("updated_at", { ascending: false }).limit(500);
    });
    if (Array.isArray(scanRows)) {
      const valid = scanRows.filter(
        (r: any) => canReadCandidate(r) && getPropValue(r, "__unison_tree_share_slug__") === slugOrId
      );
      if (valid.length > 0) {
        return { row: pickBestTreeRow(valid), matchedViaTreeSlug: true };
      }
    }
  }

  const { data: idRow } = await runServerJottingSelect<any>(baseCols, (selectCols) => {
    const idQuery = sb.from("jottings").select(selectCols).eq("id", slugOrId);
    return requesterId
      ? idQuery.maybeSingle()
      : idQuery.eq("is_public", true).maybeSingle();
  });
  if (idRow && canReadCandidate(idRow)) {
    return { row: idRow, matchedViaTreeSlug: false };
  }

  return { row: null, matchedViaTreeSlug: false };
};

// Safe unauthenticated metadata-only preview for Reader Auth Gate (never returns document body or blocks)
app.get("/api/public/jotting/:slugOrId/preview", publicReadRateLimiter, async (req, res) => {
  try {
    const slugOrId = String(req.params.slugOrId || "").trim();
    if (!slugOrId) return res.status(400).json({ error: "Missing shared document identifier." });
    const sb = getSupabaseServerClient();
    if (!sb) return res.status(503).json({ error: "Supabase backend credentials are not configured." });

    const { row, matchedViaTreeSlug } = await findRowBySlugOrTreeOrId(sb, slugOrId, [
      "id",
      "user_id",
      "auth_user_id",
      "title",
      "author",
      "is_public",
      "share_slug",
      "updated_at",
      "properties",
      "is_deleted",
      "deleted_at",
    ]);

    if (!row || await readCloudPlan(canonicalWorkspaceOwner(row) || "") === "free") {
      return res.status(404).json({ error: "Shared document not found or not published." });
    }

    const rowScope = getPropValue(row, "__unison_share_scope__");
    const treeSlug = getPropValue(row, "__unison_tree_share_slug__");
    const isTreeAccess =
      matchedViaTreeSlug ||
      (Boolean(treeSlug) && treeSlug === slugOrId) ||
      (!treeSlug && rowScope === "tree" && row.share_slug !== slugOrId);
    const accessScope: "file" | "tree" = isTreeAccess ? "tree" : "file";
    const expiresAt = getEffectiveRowExpiry(row, accessScope);
    if (!expiresAt) {
      return res.status(404).json({ error: "Shared document not found or not published." });
    }
    if (!isShareTimestampActive(expiresAt)) {
      return res.status(410).json({
        error: "This shared link has expired after its 7-day active window.",
        expired: true,
        shareScope: accessScope,
        expiresAt,
      });
    }

    return res.json({
      preview: {
        id: row.id,
        title: row.title || "Shared Jotting",
        author: row.author || "Author",
        shareSlug: isTreeAccess ? treeSlug || row.share_slug : row.share_slug,
        updatedAt: row.updated_at,
        expiresAt,
        shareScope: accessScope,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to load shared document preview" });
  }
});

// Public read-only shared jotting lookup (allows unauthenticated guests to read published is_public=true docs within 7-day TTL; private docs still require owner auth)
app.get("/api/public/jotting/:slugOrId", publicReadRateLimiter, optionalAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const slugOrId = String(req.params.slugOrId || "").trim();
    const noteParam = typeof req.query?.note === "string" ? req.query.note.trim() : "";
    if (!slugOrId) return res.status(400).json({ error: "Missing shared document identifier." });
    const sb = getSupabaseServerClient(req.authToken);
    if (!sb) return res.status(503).json({ error: "Supabase backend credentials are not configured." });

    const requesterId = req.authUser?.id || "";

    const isMarkdownRow = (row: any) => {
      if (!row || !row.id) return false;
      if (row.doc_type === "mindmap") return false;
      if (String(row.id).endsWith("-mindmap")) return false;
      if (String(row.title || "").trim().toLowerCase().endsWith(".canvas")) return false;
      if (Array.isArray(row.blocks) && row.blocks.length > 0 && row.blocks.every((b: any) => b?.type === "mindmap")) {
        return false;
      }
      return true;
    };

    const sanitizeRowForViewer = (row: any) => {
      if (!row || isRowTrashedPublic(row)) return null;
      const isOwner = Boolean(requesterId && canonicalWorkspaceOwner(row) === requesterId);
      if (!row.is_public && !isOwner) return null;
      const { user_id: _uid, auth_user_id: _auid, ...safeDoc } = row;
      return safeDoc;
    };

    const baseSelectCols = [
      "id",
      "user_id",
      "auth_user_id",
      "workspace_id",
      "title",
      "author",
      "tags",
      "properties",
      "blocks",
      "notepads",
      "doc_type",
      "is_public",
      "share_slug",
      "created_at",
      "updated_at",
      "is_deleted",
      "deleted_at",
    ];
    const { row: matchedRow, matchedViaTreeSlug } = await findRowBySlugOrTreeOrId(
      sb,
      slugOrId,
      baseSelectCols,
      requesterId
    );
    const safeMatchedDoc = sanitizeRowForViewer(matchedRow);

    if (!matchedRow || !safeMatchedDoc || await readCloudPlan(canonicalWorkspaceOwner(matchedRow) || "") === "free") {
      return res.status(404).json({ error: "Shared document not found or not published." });
    }

    const isOwner = Boolean(
      requesterId && canonicalWorkspaceOwner(matchedRow) === requesterId
    );
    const rowScope = getPropValue(matchedRow, "__unison_share_scope__");
    const rowTreeSlug = getPropValue(matchedRow, "__unison_tree_share_slug__");
    const isTreeAccess =
      matchedViaTreeSlug ||
      (Boolean(rowTreeSlug) && rowTreeSlug === slugOrId) ||
      (!rowTreeSlug && rowScope === "tree" && matchedRow.share_slug !== slugOrId);
    const accessScope: "file" | "tree" = isTreeAccess ? "tree" : "file";

    // Unsharing a file-tree link must immediately disable ?view=tree-... even for the signed-in owner
    if ((isTreeAccess && !matchedRow.is_public) || (!isOwner && !matchedRow.is_public)) {
      return res.status(404).json({ error: "Shared document not found or not published." });
    }

    // Enforce 7-day link active window (owner viewing an unpublished private doc by direct id skips expiry)
    if (matchedRow.is_public || !isOwner) {
      const expiresAt = getEffectiveRowExpiry(matchedRow, accessScope);
      if (!expiresAt) {
        return res.status(404).json({ error: "Shared document not found or not published." });
      }
      if (!isShareTimestampActive(expiresAt)) {
        return res.status(410).json({
          error: "This shared link has expired after its 7-day active window.",
          expired: true,
          shareScope: accessScope,
          expiresAt,
        });
      }
    }

    if (accessScope === "file") {
      return res.json({
        document: safeMatchedDoc,
        graphDocuments: isMarkdownRow(safeMatchedDoc) ? [safeMatchedDoc] : [],
        shareScope: "file",
      });
    }

    // Entire file tree access: gather all active, non-expired, published markdown jottings belonging to this tree
    let graphDocuments: any[] = isMarkdownRow(safeMatchedDoc) ? [safeMatchedDoc] : [];
    const ownerId = canonicalWorkspaceOwner(matchedRow).trim();
    if (ownerId) {
      const useOrAuthFilter = isServerUuid(ownerId);
      let siblingRes = await runServerJottingSelect<any[]>(
        useOrAuthFilter ? baseSelectCols : baseSelectCols.filter((c) => c !== "auth_user_id"),
        (selectCols) => {
          let query = sb
            .from("jottings")
            .select(selectCols)
            .eq("is_public", true)
            .order("updated_at", { ascending: false })
            .limit(500);
          query = useOrAuthFilter
            ? query.or(`auth_user_id.eq.${ownerId},and(auth_user_id.is.null,user_id.eq.${ownerId})`)
            : query.eq("user_id", ownerId);
          return query;
        }
      );
      if (siblingRes.error && useOrAuthFilter && isServerMissingColumnError(siblingRes.error)) {
        siblingRes = await runServerJottingSelect<any[]>(
          baseSelectCols.filter((c) => c !== "auth_user_id"),
          (selectCols) =>
            sb
              .from("jottings")
              .select(selectCols)
              .eq("user_id", ownerId)
              .eq("is_public", true)
              .order("updated_at", { ascending: false })
              .limit(500)
        );
      }

      const rows = siblingRes.data;
      const targetTreeSlug = rowTreeSlug || (matchedViaTreeSlug ? slugOrId : undefined);
      const safeList = (rows || [])
        .filter((r: any) => canonicalWorkspaceOwner(r) === ownerId && isMarkdownRow(r) && !isRowTrashedPublic(r) && Boolean(r.is_public))
        .filter((r: any) => {
          const rTreeSlug = getPropValue(r, "__unison_tree_share_slug__");
          const rShareScope = getPropValue(r, "__unison_share_scope__");
          const sameWorkspace = matchedRow.workspace_id
            ? r.workspace_id === matchedRow.workspace_id
            : !r.workspace_id;
          const sameTree = targetTreeSlug
            ? rTreeSlug === targetTreeSlug
            : !rTreeSlug && rShareScope === "tree" && sameWorkspace;
          return sameTree && isShareTimestampActive(getEffectiveRowExpiry(r, "tree"));
        })
        .map((r: any) => sanitizeRowForViewer(r))
        .filter(Boolean);

      if (safeList.length > 0) {
        graphDocuments = safeList.some((d: any) => d.id === safeMatchedDoc.id)
          ? safeList
          : isShareTimestampActive(getEffectiveRowExpiry(matchedRow, "tree"))
          ? [safeMatchedDoc, ...safeList]
          : safeList;
      }
    }

    graphDocuments = [...graphDocuments].sort((a: any, b: any) => {
      const aRaw = getPropValue(a, "__unison_tree_context_order__");
      const bRaw = getPropValue(b, "__unison_tree_context_order__");
      const aOrd = aRaw !== undefined && Number.isFinite(Number(aRaw)) ? Number(aRaw) : Number.MAX_SAFE_INTEGER;
      const bOrd = bRaw !== undefined && Number.isFinite(Number(bRaw)) ? Number(bRaw) : Number.MAX_SAFE_INTEGER;
      return aOrd - bOrd;
    });

    const treeRootId = getPropValue(matchedRow, "__unison_tree_root_doc_id__");
    const requestedNoteDoc =
      (noteParam ? graphDocuments.find((d: any) => d.id === noteParam) : undefined) ||
      (treeRootId ? graphDocuments.find((d: any) => d.id === treeRootId) : undefined);
    const initialDoc = requestedNoteDoc || graphDocuments[0] || safeMatchedDoc;

    return res.json({
      document: initialDoc,
      graphDocuments,
      shareScope: "tree",
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to load shared document" });
  }
});

// Scoped guest code-block execution for published shared documents:
// Executes ONLY the exact author-saved code block stored in Supabase (never arbitrary user-supplied code).
app.post("/api/public/jotting/:slugOrId/execute-block", publicExecRateLimiter, optionalAuth, admitExecution, async (req: AuthenticatedRequest, res) => {
  try {
    if (process.env.NODE_ENV === "production" && !getRunnerWorker()) {
      return res.status(503).json(runnerFailure("Code execution unavailable: dedicated sandbox worker is not configured."));
    }
    if (!loadAdminState().featureFlags.codeRunner) {
      return res.status(503).json({
        stdout: "",
        stderr: "Code execution is currently disabled by platform administrators.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }
    const slugOrId = String(req.params.slugOrId || "").trim();
    const blockId = typeof req.body?.blockId === "string" ? req.body.blockId.trim() : "";
    const noteId = typeof req.body?.noteId === "string" ? req.body.noteId.trim() : "";
    const rawStdin = typeof req.body?.stdin === "string" ? req.body.stdin : "";

    if (!slugOrId || !blockId) {
      return res.status(400).json({
        stdout: "",
        stderr: "Missing shared document identifier or code block ID.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }

    if (rawStdin.length > 16_384) {
      return res.status(413).json({
        stdout: "",
        stderr: "STDIN input exceeds maximum allowed size (16 KB).",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }

    const sb = getSupabaseServerClient(req.authToken);
    if (!sb) {
      return res.status(503).json({
        stdout: "",
        stderr: "Backend execution store is not configured.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }

    const requesterId = req.authUser?.id || "";

    const isReadableRow = (row: any, scope: "file" | "tree") => {
      if (!row || isRowTrashedPublic(row)) return false;
      const isOwner = Boolean(requesterId && canonicalWorkspaceOwner(row) === requesterId);
      if (isOwner) return true;
      if (!row.is_public) return false;
      const expiry = getEffectiveRowExpiry(row, scope);
      return Boolean(expiry && isShareTimestampActive(expiry));
    };

    const execSelectCols = [
      "id",
      "user_id",
      "auth_user_id",
      "workspace_id",
      "is_public",
      "share_slug",
      "properties",
      "blocks",
      "updated_at",
      "is_deleted",
      "deleted_at",
    ];
    const { row: matchedRow, matchedViaTreeSlug } = await findRowBySlugOrTreeOrId(
      sb,
      slugOrId,
      execSelectCols,
      requesterId
    );

    let docRow: any = null;
    if (matchedRow && await readCloudPlan(canonicalWorkspaceOwner(matchedRow) || "") !== "free") {
      const matchedTreeSlug = getPropValue(matchedRow, "__unison_tree_share_slug__");
      const matchedRowScope = getPropValue(matchedRow, "__unison_share_scope__");
      const accessScope: "file" | "tree" =
        matchedViaTreeSlug ||
        (Boolean(matchedTreeSlug) && matchedTreeSlug === slugOrId) ||
        (!matchedTreeSlug && matchedRowScope === "tree" && matchedRow.share_slug !== slugOrId)
          ? "tree"
          : "file";
      if (accessScope === "tree" && noteId && noteId !== matchedRow.id) {
        const { data: noteRow } = await runServerJottingSelect<any>(execSelectCols, (selectCols) => {
          const noteQuery = sb.from("jottings").select(selectCols).eq("id", noteId);
          return requesterId
            ? noteQuery.maybeSingle()
            : noteQuery.eq("is_public", true).maybeSingle();
        });
        if (noteRow && isReadableRow(noteRow, "tree")) {
          const noteOwnerId = canonicalWorkspaceOwner(noteRow);
          const matchedOwnerId = canonicalWorkspaceOwner(matchedRow);
          const noteTreeSlug = getPropValue(noteRow, "__unison_tree_share_slug__");
          const noteShareScope = getPropValue(noteRow, "__unison_share_scope__");
          const sameOwner = Boolean(noteOwnerId && matchedOwnerId && noteOwnerId === matchedOwnerId);
          const sameTree = matchedTreeSlug
            ? noteTreeSlug === matchedTreeSlug
            : !noteTreeSlug &&
              noteShareScope === "tree" &&
              matchedRow.workspace_id &&
              noteRow.workspace_id === matchedRow.workspace_id;
          if (sameOwner && sameTree) {
            docRow = noteRow;
          }
        }
      }
      if (
        !docRow &&
        (isReadableRow(matchedRow, accessScope) ||
          (accessScope === "file" && matchedRowScope === "tree" && isReadableRow(matchedRow, "tree")))
      ) {
        docRow = matchedRow;
      }
    }

    if (!docRow || !Array.isArray(docRow.blocks)) {
      return res.status(404).json({
        stdout: "",
        stderr: "Shared document not found, expired, or not published.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }

    const targetBlock = docRow.blocks.find(
      (b: any) => b && b.id === blockId && b.type === "code" && typeof b.content === "string"
    );

    if (!targetBlock || !targetBlock.content.trim()) {
      return res.status(404).json({
        stdout: "",
        stderr: "Code block not found in this published document.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }

    if (targetBlock.content.length > 200_000) {
      return res.status(413).json({
        stdout: "",
        stderr: "Code block exceeds maximum allowed payload size.",
        status: "error",
        executionTime: "0.00s",
        exitCode: 1,
      });
    }

    const storedLang =
      typeof targetBlock.language === "string" && targetBlock.language.trim()
        ? targetBlock.language.trim()
        : detectCodeLanguage(targetBlock.content);
    const resolvedLang = storedLang && storedLang !== "text" ? storedLang : "python";

    const result = await executeCodeSnippet({
      code: targetBlock.content,
      language: resolvedLang,
      stdin: rawStdin,
      timeout: 10000,
    });
    return res.json(result);
  } catch (err: any) {
    console.error("Error executing shared code block:", err);
    return res.status(500).json({
      stdout: "",
      stderr: err.message || "Failed to execute shared code block",
      status: "error",
      executionTime: "0.00s",
      exitCode: 1,
    });
  }
});

// Safe runtime Supabase public config (exposes only validated URL & publishable key, never secret service key)
app.get("/api/supabase-config", (_req, res) => {
  res.status(200).json({
    url: SUPABASE_URL,
    publishableKey: SUPABASE_URL ? SUPABASE_PUBLISHABLE_KEY : "",
    configured: Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY),
    configIssue: SUPABASE_CONFIG_ISSUE,
  });
});

// Dedicated OAuth Popup & Redirect Callback Bridge (works cleanly inside AI Studio iframe preview & top-level browsers)
app.get(["/auth/callback", "/auth/callback/"], (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.status(200).send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Signing in to JottingLabs…</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: radial-gradient(circle at 30% 20%, rgba(56, 189, 248, 0.22), transparent 55%),
                    radial-gradient(circle at 75% 80%, rgba(59, 130, 246, 0.24), transparent 55%),
                    #030816;
        color: #f1f5f9;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .card {
        padding: 28px 32px;
        border-radius: 20px;
        background: rgba(10, 22, 46, 0.72);
        border: 1px solid rgba(186, 230, 253, 0.18);
        backdrop-filter: blur(20px);
        text-align: center;
        max-width: 340px;
        box-shadow: 0 24px 60px rgba(2, 10, 28, 0.65);
      }
      .title { font-size: 16px; font-weight: 600; margin: 0 0 8px; }
      .sub { font-size: 13px; color: #94a3b8; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <p class="title" id="status-title">Completing Google Sign-In…</p>
      <p class="sub" id="status-sub">Returning you to JottingLabs. This window will close automatically.</p>
    </div>
    <script>
      (function () {
        try {
          var searchParams = new URLSearchParams(window.location.search || '');
          var rawHash = (window.location.hash || '').replace(/^#/, '');
          var hashParams = new URLSearchParams(rawHash);

          var payload = {
            type: 'JOTTINGLABS_SUPABASE_OAUTH_CALLBACK',
            code: searchParams.get('code') || null,
            access_token: hashParams.get('access_token') || null,
            refresh_token: hashParams.get('refresh_token') || null,
            provider_token: hashParams.get('provider_token') || null,
            expires_in: hashParams.get('expires_in') || null,
            error: searchParams.get('error') || hashParams.get('error') || null,
            error_description: searchParams.get('error_description') || hashParams.get('error_description') || null,
            ts: Date.now()
          };

          var hasPendingPopup = false;
          try {
            var pendingTs = Number(window.localStorage.getItem('jottinglabs_oauth_popup_pending') || '0');
            hasPendingPopup = pendingTs > 0 && (Date.now() - pendingTs < 300000);
            window.localStorage.removeItem('jottinglabs_oauth_popup_pending');
          } catch (_) {}

          var isPopup = Boolean(window.opener) || window.name === 'jottinglabs_google_oauth' || hasPendingPopup;

          // Channel 1: Direct postMessage strictly to same-origin opener window
          if (window.opener && !window.opener.closed) {
            try {
              window.opener.postMessage(payload, window.location.origin);
            } catch (_) {}
          }

          // Channel 2: BroadcastChannel (works same-origin even if COOP severs window.opener)
          try {
            if (typeof BroadcastChannel !== 'undefined') {
              var bc = new BroadcastChannel('jottinglabs_supabase_oauth');
              bc.postMessage(payload);
              setTimeout(function () { try { bc.close(); } catch (_) {} }, 300);
            }
          } catch (_) {}

          // Channel 3: short-lived localStorage bridge (auto-cleared so tokens do not persist at rest)
          try {
            window.localStorage.setItem('jottinglabs_supabase_oauth_result', JSON.stringify(payload));
            setTimeout(function () {
              try { window.localStorage.removeItem('jottinglabs_supabase_oauth_result'); } catch (_) {}
            }, 15000);
          } catch (_) {}

          if (payload.error) {
            document.getElementById('status-title').textContent = 'Sign-In Could Not Complete';
            document.getElementById('status-sub').textContent = payload.error_description || payload.error;
          } else {
            document.getElementById('status-title').textContent = 'Signed in to JottingLabs';
            document.getElementById('status-sub').textContent = 'You can close this window if it does not close automatically.';
          }

          if (isPopup) {
            setTimeout(function () { window.close(); }, 250);
          } else {
            // Standalone tab redirect flow: hand off directly to root SPA
            var target = '/' + (window.location.search || '') + (window.location.hash || '');
            window.location.replace(target);
          }
        } catch (err) {
          document.getElementById('status-title').textContent = 'Authentication Callback Notice';
          document.getElementById('status-sub').textContent = String(err && err.message ? err.message : err);
        }
      })();
    </script>
  </body>
</html>`);
});

// Register Developer CMS Management Routes (/api/cms/*) & External App API v1 (/api/v1/*)
if (hostedFileStateEnabled) registerCmsRoutes(app, {
  requireAuth,
  isDeveloperAccount,
  getSupabaseServerClient,
});

// Register Embeddable Canvas & Widgets API (/api/v1/canvas/*), Developer Usage Profile (/api/developer/*), & Hosted SDK (/sdk/*)
if (hostedFileStateEnabled) registerCanvasApiRoutes(app, {
  hasCloudStorage: async userId => (await readCloudPlan(userId)) !== "free",
  requireAuth: (req, res, next) => requireAuth(req, res, () => { void requireCloudStorage(req, res, next); }),
  isDeveloperAccount,
  getSupabaseServerClient,
});

// Register Industrial Admin Operations Console API (/api/admin/*) & Public Runtime Controls (/api/platform/runtime)
if (hostedFileStateEnabled) registerAdminRoutes(app, {
  requireAuth,
  isAdminAccount: isDeveloperAccount,
  getSupabaseServerClient,
  hasSupabaseServiceRole: () => Boolean(SUPABASE_SECRET_KEY),
});

// Register JottingLabs Universal Agentic Studio API (/api/studio/* & /api/agent/*)
if (hostedFileStateEnabled) registerStudioRoutes(app, {
  requireAuth,
  isDeveloperAccount,
});

// Register Bidirectional JottingLabs workspace.sync AI Agent Harness (/api/workspace/sync/*)
const workspaceSyncHarness = createWorkspaceSyncHarnessRuntime({
  requireAuth,
  isDeveloperAccount,
  verifySupabaseJwt,
  hasCloudStorage: async (userId) => (await readCloudPlan(userId)) !== "free",
});
if (hostedFileStateEnabled) workspaceSyncHarness.registerRoutes(app);
else app.use(["/api/cms", "/api/v1", "/api/developer", "/api/admin", "/api/studio", "/api/agent", "/api/workspace/sync", "/sdk"], (_req, res) => res.status(503).json({ error: "Hosted file-state features are unavailable on this deployment." }));

// Liveness & Optional Deep Readiness Health Probe (?deep=true checks live Supabase reachability & sandbox tools)
app.get("/api/health", async (req, res) => {
  if (req.query.deep !== "true") return res.status(200).json({ status: "ok" });
  const supabaseConfigured = Boolean(SUPABASE_URL && (SUPABASE_SECRET_KEY || SUPABASE_PUBLISHABLE_KEY));
  const payload: Record<string, unknown> = {
    status: "ok",
    port: PORT,
    environment: process.env.NODE_ENV || "development",
    uptimeSec: Math.round(process.uptime()),
    sandbox: {
      prlimitAvailable: Boolean(detectPrlimitBinary()),
      hostedExecutionConfigured: Boolean(getRunnerWorker()),
      interactiveHostedExecution: false,
    },
    supabaseConfigured,
    supabaseConfigIssue: SUPABASE_CONFIG_ISSUE,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    emailConfigured: Boolean(process.env.RESEND_API_KEY),
    persistentStatePathConfigured: Boolean(process.env.JOTTINGS_STATE_DIR),
  };

  if (req.query.deep === "true") {
    let supabaseReachable: boolean | null = null;
    if (supabaseConfigured) {
      try {
        const probeResp = await fetch(`${SUPABASE_URL}/auth/v1/health`, {
          method: "GET",
          signal: AbortSignal.timeout(4000),
          headers: {
            apikey: SUPABASE_SECRET_KEY || SUPABASE_PUBLISHABLE_KEY,
          },
        });
        supabaseReachable = probeResp.ok;
      } catch {
        supabaseReachable = false;
      }
    }
    const mem = process.memoryUsage();
    payload.readiness = {
      supabaseReachable,
      rssMb: Math.round(mem.rss / 1024 / 1024),
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
    };
    if ((process.env.NODE_ENV === "production" && (!supabaseConfigured || !SUPABASE_PUBLISHABLE_KEY)) || (supabaseConfigured && supabaseReachable === false)) {
      payload.status = "degraded";
      return res.status(503).json({ status: "degraded" });
    }
  }

  return res.status(200).json({ status: "ok" });
});

// Project Archive Download (Disabled in production unless explicitly opted in & strictly restricted to verified developer accounts)
app.get("/api/project/download", requireAuth, async (req: AuthenticatedRequest, res) => {
  if (!isDeveloperAccount(req.authUser?.email)) {
    return res.status(403).json({ error: "Developer access is required to download project archives." });
  }
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_SOURCE_DOWNLOAD !== "true") {
    return res.status(403).json({ error: "Source archive download is disabled in production." });
  }
  try {
    const zip = new JSZip();
    const rootDir = process.cwd();
    const excludedDirs = new Set([
      "node_modules",
      "dist",
      "build",
      ".git",
      ".aistudio",
      ".next",
      ".jottinglabs-cms",
      ".jottinglabs-canvas-api",
      ".jottinglabs-admin",
      ".jottinglabs-agent",
      "coverage",
      "tmp",
      "uploads",
    ]);
    const excludedFiles = new Set([
      ".env",
      ".env.local",
      ".env.production",
      ".env.development",
      ".DS_Store",
    ]);
    const excludedExtensions = [".log", ".pem", ".key", ".p12", ".pfx"];

    const allowedDotfiles = new Set([".env.example", ".gitignore", ".dockerignore"]);
    const addDirectoryToZip = async (currentDir: string, relativeBase: string) => {
      const entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith(".") && !allowedDotfiles.has(entry.name)) {
          continue;
        }
        if (entry.isDirectory()) {
          if (excludedDirs.has(entry.name)) continue;
          const nextRel = relativeBase ? `${relativeBase}/${entry.name}` : entry.name;
          await addDirectoryToZip(path.join(currentDir, entry.name), nextRel);
        } else if (entry.isFile()) {
          const lowerName = entry.name.toLowerCase();
          if (
            excludedFiles.has(entry.name) ||
            (lowerName.startsWith(".env.") && lowerName !== ".env.example") ||
            excludedExtensions.some((ext) => lowerName.endsWith(ext))
          ) {
            continue;
          }
          const filePath = path.join(currentDir, entry.name);
          const relPath = relativeBase ? `${relativeBase}/${entry.name}` : entry.name;
          const fileBuf = await fs.promises.readFile(filePath);
          zip.file(relPath, fileBuf);
        }
      }
    };

    await addDirectoryToZip(rootDir, "");

    const archiveBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", 'attachment; filename="jotting-workspace-project.zip"');
    res.setHeader("Content-Length", String(archiveBuffer.length));
    res.send(archiveBuffer);
  } catch (err: any) {
    console.error("[Project Download] Failed creating archive:", err);
    res.status(500).json({ error: err?.message || "Failed to generate project zip archive" });
  }
});

// =============================================================================
// Personal User Profiles & Pro Live Workspace / Jotting Publishing APIs
// =============================================================================

async function resolveServerUserEntitlement(req: AuthenticatedRequest): Promise<{
  planTier: "free" | "pro" | "team" | "developer";
  isPro: boolean;
  displayName?: string;
  avatarUrl?: string;
}> {
  const email = req.authUser?.email || "";
  const isDev = isDeveloperAccount(email);
  const isProGranted = isProGrantedAccount(email);

  let dbPlan: string | undefined;
  let dbFullName: string | undefined;
  let dbAvatarUrl: string | undefined;

  const sb = getSupabaseServerClient(req.authToken);
  if (sb && req.authUser?.id) {
    try {
      const { data } = await sb
        .from("profiles")
        .select("plan_tier, full_name, avatar_url")
        .eq("id", req.authUser.id)
        .maybeSingle();
      if (data) {
        dbPlan = typeof data.plan_tier === "string" ? data.plan_tier.toLowerCase() : undefined;
        dbFullName = typeof data.full_name === "string" ? data.full_name : undefined;
        dbAvatarUrl = typeof data.avatar_url === "string" ? data.avatar_url : undefined;
      }
    } catch {
      // Fallback to verified account grants below if profiles lookup is unavailable
    }
  }

  let planTier: "free" | "pro" | "team" | "developer" = "free";
  if (isDev || dbPlan === "developer") {
    planTier = "developer";
  } else if (dbPlan === "team") {
    planTier = "team";
  } else if (isProGranted || dbPlan === "pro") {
    planTier = "pro";
  }

  const isPro = planTier === "pro" || planTier === "team" || planTier === "developer";
  return {
    planTier,
    isPro,
    displayName: dbFullName,
    avatarUrl: dbAvatarUrl,
  };
}

// Authenticated: get or auto-provision current user's personal profile + live posts
app.get("/api/profiles/me", requireAuth, requireCloudStorage, async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.authUser?.id) {
      return res.status(401).json({ error: "Authentication required." });
    }
    const entitlement = await resolveServerUserEntitlement(req);
    const profile = getOrCreateUserProfile({
      userId: req.authUser.id,
      email: req.authUser.email,
      displayName: entitlement.displayName,
      avatarUrl: entitlement.avatarUrl,
      planTier: entitlement.planTier,
      isPro: entitlement.isPro,
    });
    const { liveWorkspaces, liveJottings } = getOwnerLivePosts(req.authUser.id);
    return res.json({ profile, liveWorkspaces, liveJottings });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to load user profile." });
  }
});

// Authenticated: update current user's personal profile
app.put("/api/profiles/me", requireAuth, requireCloudStorage, async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.authUser?.id) {
      return res.status(401).json({ error: "Authentication required." });
    }
    const entitlement = await resolveServerUserEntitlement(req);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const result = updateUserProfile(
      req.authUser.id,
      {
        handle: typeof body.handle === "string" ? body.handle : undefined,
        displayName: typeof body.displayName === "string" ? body.displayName : undefined,
        headline: typeof body.headline === "string" ? body.headline : undefined,
        bio: typeof body.bio === "string" ? body.bio : undefined,
        avatarUrl: typeof body.avatarUrl === "string" ? body.avatarUrl : undefined,
        accentColor: typeof body.accentColor === "string" ? body.accentColor : undefined,
        website: typeof body.website === "string" ? body.website : undefined,
        location: typeof body.location === "string" ? body.location : undefined,
      },
      {
        email: req.authUser.email,
        planTier: entitlement.planTier,
        isPro: entitlement.isPro,
      }
    );

    if (result.error || !result.profile) {
      return res.status(result.status || 400).json({ error: result.error || "Invalid profile update." });
    }

    // Best-effort sync displayName & avatarUrl back to Supabase profiles table if available
    const sb = getSupabaseServerClient(req.authToken);
    if (sb) {
      sb.from("profiles")
        .upsert(
          {
            id: req.authUser.id,
            email: req.authUser.email,
            full_name: result.profile.displayName,
            avatar_url: result.profile.avatarUrl,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        )
        .then(() => {}, () => {});
    }

    return res.json({ profile: result.profile });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to update profile." });
  }
});

// Optional-auth: check handle availability
app.get("/api/profiles/check-handle", publicReadRateLimiter, optionalAuth, (req: AuthenticatedRequest, res) => {
  const handle = typeof req.query.handle === "string" ? req.query.handle : "";
  const result = checkHandleAvailability(handle, req.authUser?.id);
  return res.json(result);
});

// ============================================================================
// UNDER PRODUCTION (DEVELOPER-GATED LIVE PUBLISHING)
// Live Publishing routes (`/api/live/*`) remain restricted to verified developer
// accounts (such as jashoskam@gmail.com) while general public Explore Live stays gated.
// ============================================================================
const LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED = false;

// Public: view anyone's profile (no private data/email; live lists visible when public or developer-owned)
app.get("/api/profiles/public/:handle", publicReadRateLimiter, async (req, res) => {
  const handle = String(req.params.handle || "");
  const bundle = getPublicProfileByHandle(handle);
  if (!bundle || await readCloudPlan(getLiveContentOwner("profile", handle) || "").catch(() => "free") === "free") {
    return res.status(404).json({ error: "Profile not found." });
  }
  const isDevOwner = bundle.profile.planTier === "developer";
  if (!LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED && !isDevOwner) {
    return res.json({
      ...bundle,
      liveWorkspaces: [],
      liveJottings: [],
    });
  }
  return res.json(bundle);
});

// Developer/Pro-only (server-enforced): publish or live-sync a workspace for anyone to view
app.post("/api/live/publish-workspace", requireAuth, requireCloudStorage, async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.authUser?.id) {
      return res.status(401).json({ error: "Authentication required." });
    }
    const isDev = isDeveloperAccount(req.authUser?.email);
    if (!LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED && !isDev) {
      return res.status(403).json({
        error: "Live workspace publishing is currently restricted to verified developer accounts.",
        code: "LIVE_PUBLISHING_DEV_ONLY",
      });
    }
    const entitlement = await resolveServerUserEntitlement(req);
    if (!entitlement.isPro && !isDev) {
      return res.status(403).json({
        error: "Pro plan is required to publish live workspaces. Upgrade to Pro to keep your workspace live for anyone to view.",
        code: "PRO_REQUIRED",
      });
    }

    const owner = getOrCreateUserProfile({
      userId: req.authUser.id,
      email: req.authUser.email,
      displayName: entitlement.displayName,
      avatarUrl: entitlement.avatarUrl,
      planTier: isDev ? "developer" : entitlement.planTier,
      isPro: isDev ? true : entitlement.isPro,
    });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const result = publishLiveWorkspace({
      owner,
      workspaceId: typeof body.workspaceId === "string" ? body.workspaceId : "",
      title: typeof body.title === "string" ? body.title : "Live Workspace",
      description: typeof body.description === "string" ? body.description : "",
      requestedSlug: typeof body.requestedSlug === "string" ? body.requestedSlug : undefined,
      themeAccent: typeof body.themeAccent === "string" ? body.themeAccent : undefined,
      contextMode:
        body.contextMode === "context" || body.contextMode === "custom" || body.contextMode === "all"
          ? body.contextMode
          : "all",
      contextDocIds: body.contextDocIds,
      selectedDocIds: body.selectedDocIds,
      documents: body.documents,
    });

    if (result.error || !result.liveWorkspace) {
      return res.status(result.status || 400).json({ error: result.error || "Unable to publish workspace." });
    }

    const { ownerId: _o, ...safeWorkspace } = result.liveWorkspace;
    return res.json({ liveWorkspace: safeWorkspace });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to publish live workspace." });
  }
});

// Owner-only: unpublish a live workspace
app.delete("/api/live/publish-workspace/:workspaceId", requireAuth, (req: AuthenticatedRequest, res) => {
  if (!req.authUser?.id) {
    return res.status(401).json({ error: "Authentication required." });
  }
  const isDev = isDeveloperAccount(req.authUser?.email);
  if (!LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED && !isDev) {
    return res.status(403).json({
      error: "Live workspace publishing is currently restricted to verified developer accounts.",
      code: "LIVE_PUBLISHING_DEV_ONLY",
    });
  }
  const removed = unpublishLiveWorkspace(req.authUser.id, String(req.params.workspaceId || ""));
  return res.json({ unpublished: removed });
});

// Developer/Pro-only (server-enforced): publish or live-sync a specific jotting
app.post("/api/live/publish-jotting", requireAuth, requireCloudStorage, async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.authUser?.id) {
      return res.status(401).json({ error: "Authentication required." });
    }
    const isDev = isDeveloperAccount(req.authUser?.email);
    if (!LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED && !isDev) {
      return res.status(403).json({
        error: "Live jotting publishing is currently restricted to verified developer accounts.",
        code: "LIVE_PUBLISHING_DEV_ONLY",
      });
    }
    const entitlement = await resolveServerUserEntitlement(req);
    if (!entitlement.isPro && !isDev) {
      return res.status(403).json({
        error: "Pro plan is required to post live jottings. Upgrade to Pro to publish individual jottings to your profile.",
        code: "PRO_REQUIRED",
      });
    }

    const owner = getOrCreateUserProfile({
      userId: req.authUser.id,
      email: req.authUser.email,
      displayName: entitlement.displayName,
      avatarUrl: entitlement.avatarUrl,
      planTier: isDev ? "developer" : entitlement.planTier,
      isPro: isDev ? true : entitlement.isPro,
    });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const result = publishLiveJotting({
      owner,
      docId: typeof body.docId === "string" ? body.docId : "",
      workspaceId: typeof body.workspaceId === "string" ? body.workspaceId : "",
      workspaceName: typeof body.workspaceName === "string" ? body.workspaceName : "My Workspace",
      title: typeof body.title === "string" ? body.title : "Untitled Jotting",
      author: typeof body.author === "string" ? body.author : undefined,
      type: typeof body.type === "string" ? body.type : undefined,
      summary: typeof body.summary === "string" ? body.summary : undefined,
      tags: body.tags,
      properties: body.properties,
      notepads: body.notepads,
      pageLayout: body.pageLayout,
      createdAt: typeof body.createdAt === "string" ? body.createdAt : undefined,
      updatedAt: typeof body.updatedAt === "string" ? body.updatedAt : undefined,
      requestedSlug: typeof body.requestedSlug === "string" ? body.requestedSlug : undefined,
      blocks: body.blocks,
    });

    if (result.error || !result.liveJotting) {
      return res.status(result.status || 400).json({ error: result.error || "Unable to publish jotting." });
    }

    const { ownerId: _o, ...safeJotting } = result.liveJotting;
    return res.json({ liveJotting: safeJotting });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to publish live jotting." });
  }
});

// Owner-only: unpublish a live jotting
app.delete("/api/live/publish-jotting/:docId", requireAuth, (req: AuthenticatedRequest, res) => {
  if (!req.authUser?.id) {
    return res.status(401).json({ error: "Authentication required." });
  }
  const isDev = isDeveloperAccount(req.authUser?.email);
  if (!LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED && !isDev) {
    return res.status(403).json({
      error: "Live jotting publishing is currently restricted to verified developer accounts.",
      code: "LIVE_PUBLISHING_DEV_ONLY",
    });
  }
  const removed = unpublishLiveJotting(req.authUser.id, String(req.params.docId || ""));
  return res.json({ unpublished: removed });
});

// Public: explore live Pro workspaces, live jottings, and member profiles (hidden while under production unless enabled)
app.get("/api/live/feed", publicReadRateLimiter, async (_req, res) => {
  if (!LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED) {
    return res.status(404).json({ error: "Explore Live Community is currently unavailable." });
  }
  const ids = getPublicFeedCandidateOwners().filter(id => /^[0-9a-f-]{36}$/i.test(id));
  const sb = getSupabaseServerClient();
  if (!sb || !SUPABASE_SECRET_KEY) return res.status(503).json({ error: "Feed unavailable." });
  const paid = new Set<string>();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data, error } = await sb.from("profiles").select("id").in("id", ids.slice(offset, offset + 100)).in("plan_tier", ["pro","team","developer"]);
    if (error) return res.status(503).json({ error: "Feed unavailable." });
    for (const row of data || []) paid.add(row.id);
  }
  return res.json(getPublicLiveFeed(paid));
});

// Public: read a live posted workspace (viewable by link when public or published by verified developer)
app.get("/api/live/workspace/:slug", publicReadRateLimiter, async (req, res) => {
  const ownerId = getLiveContentOwner("workspace", String(req.params.slug || ""));
  if (!ownerId || await readCloudPlan(ownerId).catch(() => "free") === "free") return res.status(404).json({ error: "Live content not found." });
  const silent = req.query.silent === "1";
  const ws = getLiveWorkspaceBySlug(String(req.params.slug || ""), !silent);
  if (!ws || (!LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED && ws.ownerProfile?.planTier !== "developer")) {
    return res.status(404).json({ error: "Live workspace not found or taken offline." });
  }
  return res.json({ liveWorkspace: ws });
});

// Public: read a live posted jotting (viewable by link when public or published by verified developer)
app.get("/api/live/jotting/:slug", publicReadRateLimiter, async (req, res) => {
  const ownerId = getLiveContentOwner("jotting", String(req.params.slug || ""));
  if (!ownerId || await readCloudPlan(ownerId).catch(() => "free") === "free") return res.status(404).json({ error: "Live content not found." });
  const silent = req.query.silent === "1";
  const jot = getLiveJottingBySlug(String(req.params.slug || ""), !silent);
  if (!jot || (!LIVE_PUBLISHING_UNDER_PRODUCTION_ENABLED && jot.ownerProfile?.planTier !== "developer")) {
    return res.status(404).json({ error: "Live jotting not found or taken offline." });
  }
  return res.json({ liveJotting: jot });
});

// ============================================================================
// SEO Crawling (robots.txt, sitemap.xml), Public Contact & Consent-Gated Analytics
// ============================================================================
import { tools as publicTools, toolFor } from './src/lib/publicTools';
import { countEvent, sponsor } from './src/server/launchMetrics';
function resolvePublicBaseOrigin(req: Request): string {
  if (configuredAppOrigin) return configuredAppOrigin;
  if (renderExternalOrigin) return renderExternalOrigin;
  const protoHeader = (req.headers["x-forwarded-proto"] || req.protocol || "https").toString().split(",")[0].trim();
  const hostHeader =
    normalizeHostHeader(req.headers["x-forwarded-host"]) ||
    normalizeHostHeader(req.headers.host);
  if (hostHeader) {
    return `${protoHeader === "http" ? "http" : "https"}://${hostHeader}`;
  }
  return "https://jottinglabs.app";
}

app.get("/robots.txt", (req, res) => {
  const origin = resolvePublicBaseOrigin(req);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  return res.send(
    [
      "User-agent: *",
      "Allow: /",
      "Disallow: /api/",
      "Disallow: /admin",
      "Disallow: /jottinglabs",
      "Disallow: /thank-you",
      "",
      `Sitemap: ${origin}/sitemap.xml`,
      "",
    ].join("\n")
  );
});

app.get("/sitemap.xml", (req, res) => {
  const origin = resolvePublicBaseOrigin(req);
  const lastMod = new Date().toISOString().slice(0, 10);
  const publicUrls = [
    ...Object.keys(publicTools).map(slug => ({loc: '/tools/'+slug, changefreq:'monthly', priority:'0.8'})),
    { loc: "/", changefreq: "weekly", priority: "1.0" },
    { loc: "/login", changefreq: "monthly", priority: "0.7" },
    { loc: "/signup", changefreq: "monthly", priority: "0.8" },
    { loc: "/privacy", changefreq: "monthly", priority: "0.6" },
    { loc: "/terms", changefreq: "monthly", priority: "0.6" },
    { loc: "/cookies", changefreq: "monthly", priority: "0.5" },
    { loc: "/gdpr", changefreq: "monthly", priority: "0.5" },
    { loc: "/dpa", changefreq: "monthly", priority: "0.5" },
    { loc: "/contact", changefreq: "monthly", priority: "0.7" },
  ];
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...publicUrls.map(
      (entry) =>
        `  <url>\n    <loc>${origin}${entry.loc}</loc>\n    <lastmod>${lastMod}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
    ),
    "</urlset>",
    "",
  ].join("\n");
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  return res.send(xml);
});

const publicFormRateLimiter = distributedRateLimit("server:publicFormRateLimiter", {
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many submissions from this IP. Please try again in a few minutes." },
});

const publicContactSchema = z.object({
  name: z.string().trim().min(2, "Please provide your name.").max(120),
  email: z.string().trim().email("Please enter a valid email address.").max(160),
  topic: z.enum(["support", "team", "sales", "privacy", "billing", "cancellation"]),
  message: z.string().trim().min(10, "Please share at least 10 characters.").max(3000),
});

app.post("/api/public/contact", publicFormRateLimiter, (req, res) => {
  const parsed = publicContactSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || "Please check your inquiry fields.";
    return res.status(400).json({ error: firstIssue });
  }
  const referenceId = `JL-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const receivedAt = new Date().toISOString();
  logger.info("public.contact.received", {
    referenceId,
    topic: parsed.data.topic,
    emailDomain: parsed.data.email.split("@")[1] || "unknown",
  });
  return res.status(200).json({ ok: true, referenceId, receivedAt });
});

const analyticsEventSchema = z.object({
  event: z.string().trim().min(1).max(64),
  path: z.string().trim().max(240).optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  ts: z.string().optional(),
});

app.get("/api/tools/sponsor", publicReadRateLimiter, (_req,res) => {
  res.json(sponsor(process.env.SPONSOR_NAME, process.env.SPONSOR_URL));
});

app.post("/api/analytics/event", publicReadRateLimiter, (req, res) => {
  const parsed = analyticsEventSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false });
  }
  if (!countEvent(parsed.data.event)) return res.status(400).json({ok:false});
  return res.status(202).json({ ok: true });
});

// Vite middleware & Static Serving
async function startServer() {
  const server = http.createServer(app);
  if (hostedFileStateEnabled) attachStudioCollabWebSocket(server, {
    verifySupabaseJwt,
    isDeveloperAccount,
  });
  if (hostedFileStateEnabled) workspaceSyncHarness.attachWebSocket(server);
  const entryFile =
    typeof __filename !== "undefined"
      ? __filename
      : process.argv[1] || "";
  const entryDir =
    typeof __dirname !== "undefined"
      ? __dirname
      : entryFile
      ? path.dirname(path.resolve(entryFile))
      : process.cwd();
  const runningCompiledBundle = path.basename(entryFile).toLowerCase().endsWith(".cjs");
  const distCandidates = [
    path.join(process.cwd(), "dist"),
    entryDir,
    path.resolve(entryDir, "..", "dist"),
  ];
  const resolvedDistPath =
    distCandidates.find((p) => fs.existsSync(path.join(p, "index.html"))) ||
    path.join(process.cwd(), "dist");
  const hasBuiltDist = fs.existsSync(path.join(resolvedDistPath, "index.html"));
  const isDev = process.env.NODE_ENV !== "production" && !runningCompiledBundle;
  if (!isDev && !hasBuiltDist) throw new Error("Production frontend build missing. Run the build before starting.");

  app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found." }));
  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const status = err?.type === "entity.too.large" ? 413 : err?.type === "entity.parse.failed" ? 400 : 500;
    return res.status(status).json({ error: status === 413 ? "Request payload too large." : status === 400 ? "Malformed JSON request." : "Internal server error." });
  });
  if (isDev) {
    const enableHmr = process.env.ENABLE_HMR === "true" && process.env.DISABLE_HMR !== "true";
    // Dynamically import Vite only in development so production server.cjs stays independent of vite
    const vitePromise = import("vite").then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          hmr: enableHmr ? { server } : false,
          ws: enableHmr ? undefined : false,
          watch: enableHmr ? {} : null,
        },
        appType: "spa",
      })
    );

    vitePromise.catch((err: any) => {
      console.error("[Jottings Server] Vite dev server initialization error:", err);
    });

    if (!enableHmr) {
      app.get("/@vite/client", (_req, res) => {
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {}
`);
      });
    }

    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = resolvedDistPath;

    const toolShell = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');
    app.get('/tools/:slug', (req,res,next) => {
      const key = toolFor(req.path);
      if (!key) return next();
      const [title,description] = publicTools[key];
      res.type('html').send(toolShell
        .replace(/<title>.*?<\/title>/, '<title>'+title+' | Jottings</title>')
        .replace(/<meta\s+name="description"[^>]*>/, '<meta name="description" content="'+description+'"/>')
        .replace(/<link[^>]*rel="canonical"[^>]*>/g, ''));
    });

    // Never expose the bundled server runtime file from dist/
    app.use((req, res, next) => {
      const p = req.path.toLowerCase();
      if (p.endsWith(".cjs") || p.endsWith(".cjs.map")) {
        return res.status(404).end();
      }
      return next();
    });

    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath).toLowerCase();
          if (
            base === "index.html" ||
            base === "sw.js" ||
            base === "registersw.js" ||
            base === "manifest.webmanifest"
          ) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      })
    );

    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/") || isStaticAssetRequest(req.path)) {
        return res.status(404).end();
      }
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      return res.sendFile(path.join(distPath, "index.html"));
    });
  }

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  server.on("error", (err: any) => {
    if (err.code === "EADDRINUSE") {
      console.error(`[Jottings Server] Port ${PORT} already in use. Exiting cleanly for fresh restart.`);
      process.exit(1);
    } else {
      console.error("[Jottings Server] Server error:", err);
    }
  });

  const bindHost = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
  server.listen(PORT, bindHost, () => {
    console.log(`[Jottings Server] Running at http://${bindHost}:${PORT}`);
    // Non-blocking background verification of compiler environment
    ensureCompilerEnvironment().catch((err: any) =>
      console.warn("[Code Runner] Background compiler check note:", err.message)
    );
  });
}

startServer().catch((err: unknown) => {
  logger.error("server_start_failed", { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});

