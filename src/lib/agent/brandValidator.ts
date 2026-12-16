import type {
  BrandComplianceReport,
  BrandKitConfig,
  BrandViolation,
  MemoryRecord,
  StudioArtifact,
  StudioCanvasNode,
} from '../../types/studio';

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function colorDistance(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return 999;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function extractHexColors(text: string): string[] {
  const matches = text.match(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g) || [];
  return Array.from(new Set(matches.map((m) => m.toUpperCase())));
}

export function validateProjectAgainstBrandKit(
  brandKit: BrandKitConfig,
  nodes: StudioCanvasNode[],
  artifacts: StudioArtifact[] = [],
  existingOverrides: Set<string> = new Set()
): BrandComplianceReport {
  const violations: BrandViolation[] = [];
  const allowedPalette = brandKit.palette.filter((p) => !p.forbidden).map((p) => p.hex.toUpperCase());
  const forbiddenPalette = brandKit.palette.filter((p) => p.forbidden).map((p) => p.hex.toUpperCase());

  // 1. Deterministic naming convention check
  if (brandKit.namingConventionRegex) {
    try {
      const re = new RegExp(brandKit.namingConventionRegex);
      for (const art of artifacts) {
        if (!re.test(art.title)) {
          const id = `naming:${art.id}`;
          violations.push({
            id,
            rule: 'Naming Convention',
            severity: 'warning',
            deterministic: true,
            targetNodeId: art.id,
            message: `Artifact "${art.title}" does not match required naming pattern ${brandKit.namingConventionRegex}.`,
            proposedCorrection: `Rename artifact to match pattern ${brandKit.namingConventionRegex}.`,
            overridden: existingOverrides.has(id),
          });
        }
      }
    } catch {
      // ignore invalid user regex safely
    }
  }

  // 2. Deterministic color palette & forbidden color check across nodes & SVG/HTML content
  for (const node of nodes) {
    if (node.kind === 'frame') continue;
    const textBlob = [
      node.accent || '',
      node.content || '',
      node.artboard?.gradient || '',
      JSON.stringify(node.metadata || {}),
    ].join(' ');
    const usedHexes = extractHexColors(textBlob);

    for (const hex of usedHexes) {
      if (forbiddenPalette.some((f) => colorDistance(f, hex) < 22)) {
        const id = `forbidden-color:${node.id}:${hex}`;
        violations.push({
          id,
          rule: 'Restricted Brand Color',
          severity: 'error',
          deterministic: true,
          targetNodeId: node.id,
          message: `Node "${node.title}" uses restricted color ${hex}.`,
          proposedCorrection: `Replace ${hex} with approved brand token ${allowedPalette[0] || '#111827'}.`,
          overridden: existingOverrides.has(id),
        });
      } else if (allowedPalette.length > 0) {
        const nearestDist = Math.min(...allowedPalette.map((a) => colorDistance(a, hex)));
        // Allow pure grayscale neutrals (white/black/neutral slate) cleanly, flag chromatic off-brand drift
        const rgb = hexToRgb(hex);
        const isNeutral = rgb ? Math.max(...rgb) - Math.min(...rgb) < 20 : false;
        if (!isNeutral && nearestDist > 58) {
          const nearestHex = allowedPalette.reduce((best, cur) =>
            colorDistance(cur, hex) < colorDistance(best, hex) ? cur : best
          );
          const id = `offbrand-color:${node.id}:${hex}`;
          violations.push({
            id,
            rule: 'Palette Consistency',
            severity: 'warning',
            deterministic: true,
            targetNodeId: node.id,
            message: `Node "${node.title}" uses off-palette accent ${hex}.`,
            proposedCorrection: `Swap ${hex} to closest brand token ${nearestHex}.`,
            overridden: existingOverrides.has(id),
          });
        }
      }
    }

    // 3. Typography checks on SVG/HTML/Code/Artboard nodes
    const forbiddenFonts = brandKit.typography.forbiddenFonts || [];
    for (const ff of forbiddenFonts) {
      if (ff && textBlob.toLowerCase().includes(ff.toLowerCase())) {
        const id = `forbidden-font:${node.id}:${ff}`;
        violations.push({
          id,
          rule: 'Typography Restriction',
          severity: 'error',
          deterministic: true,
          targetNodeId: node.id,
          message: `Node "${node.title}" references restricted typeface "${ff}".`,
          proposedCorrection: `Update font-family to "${brandKit.typography.displayFont}" or "${brandKit.typography.bodyFont}".`,
          overridden: existingOverrides.has(id),
        });
      }
    }

    // 4. Restricted visual elements keyword check
    const combinedLower = `${node.title} ${node.content || ''} ${node.noteText || ''}`.toLowerCase();
    for (const restricted of brandKit.restrictedElements) {
      const term = restricted.trim().toLowerCase();
      if (term && combinedLower.includes(term)) {
        const id = `restricted-element:${node.id}:${term}`;
        violations.push({
          id,
          rule: 'Restricted Visual Element',
          severity: 'warning',
          deterministic: false,
          targetNodeId: node.id,
          message: `Node "${node.title}" may reference restricted element "${restricted}".`,
          proposedCorrection: `Review "${node.title}" and remove or replace "${restricted}".`,
          overridden: existingOverrides.has(id),
        });
      }
    }
  }

  // 5. Required logo / asset presence check
  if (brandKit.logos.length > 0 && nodes.length > 0) {
    const hasLogoReference = nodes.some(
      (n) =>
        /logo|wordmark|brand/i.test(n.title) ||
        brandKit.logos.some((l) => n.mediaUrl === l.url)
    );
    if (!hasLogoReference) {
      const id = 'missing-logo-asset';
      violations.push({
        id,
        rule: 'Required Brand Asset',
        severity: 'warning',
        deterministic: true,
        message: 'Board does not currently contain a placed Brand Kit logo/wordmark.',
        proposedCorrection: `Insert "${brandKit.logos[0].name}" onto a frame or artboard.`,
        overridden: existingOverrides.has(id),
      });
    }
  }

  // 6. Required dimension coverage check
  if (brandKit.requiredDimensions && brandKit.requiredDimensions.length > 0) {
    for (const reqDim of brandKit.requiredDimensions) {
      const matched = nodes.some(
        (n) =>
          Math.abs(n.width - reqDim.width) <= 24 && Math.abs(n.height - reqDim.height) <= 24
      );
      if (!matched) {
        const id = `required-dim:${reqDim.label}`;
        violations.push({
          id,
          rule: 'Deliverable Dimensions',
          severity: 'warning',
          deterministic: true,
          message: `Missing required deliverable size "${reqDim.label}" (${reqDim.width}×${reqDim.height}).`,
          proposedCorrection: `Add a canvas frame or artboard sized ${reqDim.width}×${reqDim.height}.`,
          overridden: existingOverrides.has(id),
        });
      }
    }
  }

  const activeViolations = violations.filter((v) => !v.overridden);
  const penalty = activeViolations.reduce((sum, v) => sum + (v.severity === 'error' ? 18 : 7), 0);
  const score = Math.max(0, 100 - penalty);
  const passed = activeViolations.filter((v) => v.severity === 'error').length === 0 && score >= 75;

  return {
    brandKitId: brandKit.id,
    brandKitName: brandKit.name,
    checkedAt: new Date().toISOString(),
    passed,
    score,
    violations,
  };
}

export function retrieveRelevantMemories(
  memories: MemoryRecord[],
  query: string,
  options: { projectId?: string; brandKitId?: string | null; limit?: number } = {}
): MemoryRecord[] {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const scored = memories
    .filter((m) => m.enabled)
    .filter((m) => {
      if (m.scope === 'project' && options.projectId && m.projectId && m.projectId !== options.projectId) {
        return false;
      }
      if (m.scope === 'brand' && options.brandKitId && m.brandKitId && m.brandKitId !== options.brandKitId) {
        return false;
      }
      return true;
    })
    .map((m) => {
      const hay = `${m.key} ${m.value} ${m.source}`.toLowerCase();
      let score = m.confidence * 2;
      if (m.scope === 'project' && m.projectId === options.projectId) score += 2.5;
      if (m.scope === 'brand' && m.brandKitId === options.brandKitId) score += 2.0;
      if (m.scope === 'user') score += 1.0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 3.0;
      }
      return { memory: m, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, options.limit ?? 8).map((s) => s.memory);
}
