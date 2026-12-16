import type { BridgeStatusReport, PermissionCapability } from '../types/studio';

const BRIDGE_URL_STORAGE = 'jottinglabs_bridge_url_v1';
const BRIDGE_TOKEN_STORAGE = 'jottinglabs_bridge_token_v1';
export const DEFAULT_LOCAL_BRIDGE_URL = 'http://127.0.0.1:43118';

export function getSavedBridgeConfig(): { bridgeUrl: string; bridgeToken: string } {
  if (typeof window === 'undefined') {
    return { bridgeUrl: DEFAULT_LOCAL_BRIDGE_URL, bridgeToken: '' };
  }
  return {
    bridgeUrl: window.localStorage.getItem(BRIDGE_URL_STORAGE) || DEFAULT_LOCAL_BRIDGE_URL,
    bridgeToken: window.localStorage.getItem(BRIDGE_TOKEN_STORAGE) || '',
  };
}

export function saveBridgeConfig(bridgeUrl: string, bridgeToken: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(BRIDGE_URL_STORAGE, bridgeUrl);
  window.localStorage.setItem(BRIDGE_TOKEN_STORAGE, bridgeToken);
}

export function clearBridgeToken(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(BRIDGE_TOKEN_STORAGE);
}

export async function probeLocalBridge(bridgeUrlOverride?: string): Promise<BridgeStatusReport> {
  const saved = getSavedBridgeConfig();
  const bridgeUrl = (bridgeUrlOverride || saved.bridgeUrl || DEFAULT_LOCAL_BRIDGE_URL).replace(/\/+$/, '');
  const now = new Date().toISOString();

  const defaultDisconnected = (partial?: Partial<BridgeStatusReport>): BridgeStatusReport => ({
    installed: false,
    running: false,
    paired: Boolean(saved.bridgeToken),
    authorized: false,
    bridgeUrl,
    os: typeof navigator !== 'undefined' ? navigator.platform : 'unknown',
    permissions: { read: false, write: false, execute: false, network: false, app_control: false },
    apps: [],
    lastCheckedAt: now,
    ...partial,
  });

  try {
    const healthRes = await fetch(`${bridgeUrl}/bridge/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(1800),
    });
    if (!healthRes.ok) {
      return defaultDisconnected({ error: `Bridge health probe returned HTTP ${healthRes.status}` });
    }
    const healthJson: any = await healthRes.json().catch(() => ({}));

    if (!saved.bridgeToken) {
      return defaultDisconnected({
        installed: Boolean(healthJson.installed ?? true),
        running: Boolean(healthJson.running ?? true),
        paired: Boolean(healthJson.paired),
        authorized: false,
        os: String(healthJson.os || 'unknown'),
        hostname: healthJson.hostname ? String(healthJson.hostname) : undefined,
        version: healthJson.version ? String(healthJson.version) : undefined,
      });
    }

    const statusRes = await fetch(`${bridgeUrl}/bridge/status`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${saved.bridgeToken}` },
      signal: AbortSignal.timeout(2500),
    });

    if (statusRes.status === 401) {
      return defaultDisconnected({
        installed: true,
        running: true,
        paired: false,
        authorized: false,
        error: 'Saved pairing token was rejected or expired. Pair again.',
      });
    }

    if (!statusRes.ok) {
      return defaultDisconnected({
        installed: true,
        running: true,
        error: `Bridge status returned HTTP ${statusRes.status}`,
      });
    }

    const statusJson: BridgeStatusReport = await statusRes.json();
    return {
      ...statusJson,
      bridgeUrl,
      installed: true,
      running: true,
      paired: true,
      authorized: true,
    };
  } catch {
    return defaultDisconnected({
      error: 'Local Bridge is not running on 127.0.0.1:43118. Start it via `npm run bridge:start` or the Companion App.',
    });
  }
}

export async function initiateBridgePairing(bridgeUrl?: string): Promise<{ pairingCode?: string; error?: string }> {
  const url = (bridgeUrl || getSavedBridgeConfig().bridgeUrl).replace(/\/+$/, '');
  try {
    const res = await fetch(`${url}/bridge/pair/init`, { method: 'POST', signal: AbortSignal.timeout(3000) });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) return { error: json?.error || `HTTP ${res.status}` };
    return { pairingCode: json.pairingCode };
  } catch (err: any) {
    return { error: err?.message || 'Unable to reach Local Bridge.' };
  }
}

export async function confirmBridgePairing(code: string, bridgeUrl?: string): Promise<{ ok: boolean; error?: string }> {
  const url = (bridgeUrl || getSavedBridgeConfig().bridgeUrl).replace(/\/+$/, '');
  try {
    const res = await fetch(`${url}/bridge/pair/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code.trim() }),
      signal: AbortSignal.timeout(3000),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || !json.token) {
      return { ok: false, error: json?.error || `HTTP ${res.status}` };
    }
    saveBridgeConfig(url, String(json.token));
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Pairing confirmation failed.' };
  }
}

export async function updateBridgePermissions(
  permissions: Partial<Record<PermissionCapability, boolean>>
): Promise<{ ok: boolean; permissions?: Record<PermissionCapability, boolean>; error?: string }> {
  const { bridgeUrl, bridgeToken } = getSavedBridgeConfig();
  if (!bridgeToken) return { ok: false, error: 'Not paired with Local Bridge.' };
  try {
    const res = await fetch(`${bridgeUrl.replace(/\/+$/, '')}/bridge/permissions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bridgeToken}`,
      },
      body: JSON.stringify({ permissions }),
      signal: AbortSignal.timeout(2500),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json?.error || `HTTP ${res.status}` };
    return { ok: true, permissions: json.permissions };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to update Bridge permissions.' };
  }
}

export async function openNativeFileViaBridge(filePath: string): Promise<{ ok: boolean; error?: string }> {
  const { bridgeUrl, bridgeToken } = getSavedBridgeConfig();
  if (!bridgeToken) return { ok: false, error: 'Local Bridge must be paired to open native files.' };
  try {
    const res = await fetch(`${bridgeUrl.replace(/\/+$/, '')}/bridge/open-file`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bridgeToken}`,
      },
      body: JSON.stringify({ filePath }),
      signal: AbortSignal.timeout(3000),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json?.error || `HTTP ${res.status}` };
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to launch native application.' };
  }
}

export async function cancelBridgeHarnessJob(jobId: string): Promise<{ ok: boolean; error?: string }> {
  const { bridgeUrl, bridgeToken } = getSavedBridgeConfig();
  if (!bridgeToken) return { ok: false, error: 'Not paired with Local Bridge.' };
  try {
    const res = await fetch(`${bridgeUrl.replace(/\/+$/, '')}/bridge/harness/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bridgeToken}`,
      },
      body: JSON.stringify({ jobId }),
      signal: AbortSignal.timeout(2500),
    });
    const json: any = await res.json().catch(() => ({}));
    return res.ok ? { ok: true } : { ok: false, error: json?.error || `HTTP ${res.status}` };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed cancelling CLI harness job.' };
  }
}

export async function streamCliHarnessViaBridge(
  payload: {
    providerId: 'claude-code' | 'chatgpt-codex';
    prompt: string;
    model?: string;
    cwd?: string;
  },
  callbacks: {
    signal?: AbortSignal;
    onStart?: (jobId: string) => void;
    onDelta: (delta: string) => void;
    onDone: (finalText: string) => void;
    onError: (errMsg: string) => void;
  }
): Promise<void> {
  const { bridgeUrl, bridgeToken } = getSavedBridgeConfig();
  if (!bridgeToken) {
    callbacks.onError('Pair JottingLabs Local Bridge first to drive local Claude Code or Codex CLI.');
    return;
  }

  try {
    const res = await fetch(`${bridgeUrl.replace(/\/+$/, '')}/bridge/harness/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bridgeToken}`,
      },
      body: JSON.stringify(payload),
      signal: callbacks.signal,
    });

    if (!res.ok || !res.body) {
      const errJson: any = await res.json().catch(() => ({}));
      callbacks.onError(errJson?.error || `Local Bridge CLI harness error (HTTP ${res.status})`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let acc = '';
    let finished = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const blocks = buf.split('\n\n');
      buf = blocks.pop() || '';
      for (const blk of blocks) {
        const lines = blk.split('\n');
        const evt = lines.find((l) => l.startsWith('event:'))?.slice(6).trim() || 'message';
        const dataStr = lines.find((l) => l.startsWith('data:'))?.slice(5).trim() || '{}';
        try {
          const data = JSON.parse(dataStr);
          if (evt === 'start' && data.jobId) callbacks.onStart?.(String(data.jobId));
          else if (evt === 'delta' && typeof data.delta === 'string') {
            acc += data.delta;
            callbacks.onDelta(data.delta);
          } else if (evt === 'done') {
            finished = true;
            callbacks.onDone(typeof data.text === 'string' ? data.text : acc);
          } else if (evt === 'error') {
            finished = true;
            callbacks.onError(String(data.error || 'CLI harness error'));
          }
        } catch {}
      }
    }

    if (!finished) {
      callbacks.onDone(acc);
    }
  } catch (err: any) {
    callbacks.onError(err?.message || 'Local Bridge CLI stream disconnected.');
  }
}

export async function pushWorkspaceSyncToBridge(payload: {
  workspaces: unknown[];
  documents: unknown[];
  activeDocumentId?: string;
}): Promise<{ ok: boolean; revision?: number; error?: string }> {
  const { bridgeUrl, bridgeToken } = getSavedBridgeConfig();
  if (!bridgeToken) return { ok: false, error: 'Local Bridge not paired.' };
  try {
    const res = await fetch(`${bridgeUrl.replace(/\/+$/, '')}/bridge/workspace/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bridgeToken}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3000),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json?.error || `HTTP ${res.status}` };
    return { ok: true, revision: json.revision };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Bridge workspace.sync push failed.' };
  }
}

export async function pullWorkspaceSyncFromBridge(): Promise<{
  ok: boolean;
  revision?: number;
  workspaces?: unknown[];
  documents?: unknown[];
  activeDocumentId?: string;
  error?: string;
}> {
  const { bridgeUrl, bridgeToken } = getSavedBridgeConfig();
  if (!bridgeToken) return { ok: false, error: 'Local Bridge not paired.' };
  try {
    const res = await fetch(`${bridgeUrl.replace(/\/+$/, '')}/bridge/workspace/sync`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${bridgeToken}` },
      signal: AbortSignal.timeout(3000),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json?.error || `HTTP ${res.status}` };
    return {
      ok: true,
      revision: json.revision,
      workspaces: json.workspaces,
      documents: json.documents,
      activeDocumentId: json.activeDocumentId,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Bridge workspace.sync pull failed.' };
  }
}


