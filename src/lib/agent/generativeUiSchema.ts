import { z } from 'zod';
import type { GenerativeUiBlockSpec } from '../../types/studio';

const SafeUrlSchema = z
  .string()
  .max(2048)
  .refine((val) => {
    const t = val.trim().toLowerCase();
    if (!t) return true;
    if (t.startsWith('javascript:') || t.startsWith('vbscript:') || t.startsWith('data:text/html')) {
      return false;
    }
    return true;
  }, 'Unsafe URL scheme blocked');

export const GenerativeUiBlockSchema = z.object({
  id: z.string().min(1).max(120),
  kind: z.enum([
    'form',
    'table',
    'chart',
    'slider',
    'palette',
    'comparison',
    'file_card',
    'timeline',
    'media_preview',
    'viewer_3d',
    'approval',
    'workflow_diagram',
  ]),
  title: z.string().min(1).max(200),
  subtitle: z.string().max(400).optional(),
  payload: z.record(z.string(), z.unknown()),
});

export function validateGenerativeUiSpec(raw: unknown): {
  ok: true;
  spec: GenerativeUiBlockSpec;
} | {
  ok: false;
  error: string;
} {
  const parsed = GenerativeUiBlockSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => i.message).join('; '),
    };
  }

  // Deep-validate any URL fields inside payload
  const payload = parsed.data.payload;
  for (const key of ['url', 'previewUrl', 'beforeUrl', 'afterUrl', 'fileUrl', 'modelUrl']) {
    const val = payload[key];
    if (typeof val === 'string') {
      const urlCheck = SafeUrlSchema.safeParse(val);
      if (!urlCheck.success) {
        return { ok: false, error: `Blocked unsafe URL in field "${key}".` };
      }
    }
  }

  return { ok: true, spec: parsed.data as GenerativeUiBlockSpec };
}
