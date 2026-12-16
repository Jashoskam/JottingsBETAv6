import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  BUILTIN_WORKSPACE_THEMES,
  WorkspaceTheme,
  applyWorkspaceThemeToDocument,
} from '../lib/workspaceThemes';

export type AppTheme = 'dark' | 'light';

export type ThemeTransitionOrigin =
  | React.MouseEvent<HTMLElement>
  | { clientX: number; clientY: number }
  | undefined;

interface ThemeContextValue {
  theme: AppTheme;
  isLight: boolean;
  activeWorkspaceTheme: WorkspaceTheme;
  allWorkspaceThemes: WorkspaceTheme[];
  customThemes: WorkspaceTheme[];
  setTheme: (next: AppTheme, origin?: ThemeTransitionOrigin) => void;
  toggleTheme: (origin?: ThemeTransitionOrigin) => void;
  selectWorkspaceTheme: (themeId: string, origin?: ThemeTransitionOrigin) => void;
  previewWorkspaceTheme: (draft: WorkspaceTheme | null) => void;
  saveCustomTheme: (custom: WorkspaceTheme, selectAfterSave?: boolean) => void;
  deleteCustomTheme: (themeId: string) => void;
}

const STORAGE_KEY = 'jotting_theme';
const WORKSPACE_THEME_KEY = 'jotting_workspace_theme_id';
const CUSTOM_THEMES_KEY = 'jotting_custom_workspace_themes_v1';

const DEFAULT_LIGHT_THEME_ID = 'alabaster-editorial';
const DEFAULT_DARK_THEME_ID = 'obsidian-studio';

function readStoredCustomThemes(): WorkspaceTheme[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_THEMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (t) => t && typeof t.id === 'string' && typeof t.name === 'string' && t.colors && t.typography
      );
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

function readInitialWorkspaceThemeId(customs: WorkspaceTheme[]): string {
  if (typeof window === 'undefined') return DEFAULT_LIGHT_THEME_ID;
  try {
    const savedWsId = window.localStorage.getItem(WORKSPACE_THEME_KEY);
    const all = [...BUILTIN_WORKSPACE_THEMES, ...customs];
    if (savedWsId && all.some((t) => t.id === savedWsId)) {
      return savedWsId;
    }
    const savedPolarity = window.localStorage.getItem(STORAGE_KEY);
    if (savedPolarity === 'dark') return DEFAULT_DARK_THEME_ID;
    return DEFAULT_LIGHT_THEME_ID;
  } catch {
    return DEFAULT_LIGHT_THEME_ID;
  }
}

function resolveOriginCoords(origin?: ThemeTransitionOrigin): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 0, y: 0 };
  if (origin && typeof origin === 'object') {
    const maybeEvent = origin as React.MouseEvent<HTMLElement>;
    if (
      typeof maybeEvent.clientX === 'number' &&
      typeof maybeEvent.clientY === 'number' &&
      (maybeEvent.clientX !== 0 || maybeEvent.clientY !== 0)
    ) {
      return { x: maybeEvent.clientX, y: maybeEvent.clientY };
    }
    if (maybeEvent.currentTarget && typeof maybeEvent.currentTarget.getBoundingClientRect === 'function') {
      const rect = maybeEvent.currentTarget.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }
  }
  return { x: Math.max(window.innerWidth - 160, window.innerWidth * 0.85), y: 38 };
}

function spawnThemeRippleRing(x: number, y: number, maxRadius: number, targetTheme: WorkspaceTheme) {
  if (typeof document === 'undefined') return;
  const ring = document.createElement('div');
  ring.setAttribute('aria-hidden', 'true');
  ring.className = 'theme-ripple-ring';
  const size = maxRadius * 2;
  ring.style.width = `${size}px`;
  ring.style.height = `${size}px`;
  ring.style.left = `${x - maxRadius}px`;
  ring.style.top = `${y - maxRadius}px`;
  ring.style.borderColor = targetTheme.colors.accentBorder;
  ring.style.boxShadow = `0 0 38px ${targetTheme.colors.accentSoft}`;

  document.body.appendChild(ring);
  const anim = ring.animate(
    [
      { transform: 'scale(0)', opacity: 0.95 },
      { transform: 'scale(0.65)', opacity: 0.55, offset: 0.65 },
      { transform: 'scale(1.02)', opacity: 0 },
    ],
    {
      duration: 560,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    }
  );
  anim.onfinish = () => ring.remove();
  anim.oncancel = () => ring.remove();
}

function runFallbackOverlayTransition(
  x: number,
  y: number,
  maxRadius: number,
  targetTheme: WorkspaceTheme,
  commitTheme: () => void
) {
  if (typeof document === 'undefined') {
    commitTheme();
    return;
  }

  const root = document.documentElement;
  root.classList.add('theme-transitioning');

  const veil = document.createElement('div');
  veil.setAttribute('aria-hidden', 'true');
  veil.className = 'theme-fallback-veil';
  veil.style.background = targetTheme.colors.canvasBg;

  const size = maxRadius * 2;
  veil.style.width = `${size}px`;
  veil.style.height = `${size}px`;
  veil.style.left = `${x - maxRadius}px`;
  veil.style.top = `${y - maxRadius}px`;
  document.body.appendChild(veil);

  const expand = veil.animate(
    [
      { transform: 'scale(0)', opacity: 0.9 },
      { transform: 'scale(1)', opacity: 0.98 },
    ],
    {
      duration: 220,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    }
  );

  expand.onfinish = () => {
    commitTheme();
    const fade = veil.animate([{ opacity: 0.98 }, { opacity: 0 }], {
      duration: 240,
      easing: 'ease-out',
      fill: 'forwards',
    });
    fade.onfinish = () => {
      veil.remove();
      root.classList.remove('theme-transitioning');
    };
  };
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  isLight: true,
  activeWorkspaceTheme: BUILTIN_WORKSPACE_THEMES[0],
  allWorkspaceThemes: BUILTIN_WORKSPACE_THEMES,
  customThemes: [],
  setTheme: () => {},
  toggleTheme: () => {},
  selectWorkspaceTheme: () => {},
  previewWorkspaceTheme: () => {},
  saveCustomTheme: () => {},
  deleteCustomTheme: () => {},
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [customThemes, setCustomThemes] = useState<WorkspaceTheme[]>(() => readStoredCustomThemes());
  const [selectedThemeId, setSelectedThemeId] = useState<string>(() =>
    readInitialWorkspaceThemeId(readStoredCustomThemes())
  );
  const [previewDraft, setPreviewDraft] = useState<WorkspaceTheme | null>(null);

  const allWorkspaceThemes = useMemo(
    () => [...BUILTIN_WORKSPACE_THEMES, ...customThemes],
    [customThemes]
  );

  const activeWorkspaceTheme = useMemo(() => {
    if (previewDraft) return previewDraft;
    return (
      allWorkspaceThemes.find((t) => t.id === selectedThemeId) ||
      BUILTIN_WORKSPACE_THEMES[0]
    );
  }, [allWorkspaceThemes, selectedThemeId, previewDraft]);

  const theme: AppTheme = activeWorkspaceTheme.polarity;
  const activeThemeRef = useRef<WorkspaceTheme>(activeWorkspaceTheme);
  const lastLightThemeIdRef = useRef<string>(
    activeWorkspaceTheme.polarity === 'light' ? activeWorkspaceTheme.id : DEFAULT_LIGHT_THEME_ID
  );
  const lastDarkThemeIdRef = useRef<string>(
    activeWorkspaceTheme.polarity === 'dark' ? activeWorkspaceTheme.id : DEFAULT_DARK_THEME_ID
  );
  const isAnimatingRef = useRef(false);

  useEffect(() => {
    activeThemeRef.current = activeWorkspaceTheme;
    applyWorkspaceThemeToDocument(activeWorkspaceTheme);

    if (!previewDraft) {
      if (activeWorkspaceTheme.polarity === 'light') {
        lastLightThemeIdRef.current = activeWorkspaceTheme.id;
      } else {
        lastDarkThemeIdRef.current = activeWorkspaceTheme.id;
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, activeWorkspaceTheme.polarity);
        window.localStorage.setItem(WORKSPACE_THEME_KEY, activeWorkspaceTheme.id);
      } catch {
        // Ignore storage write errors
      }
    }
  }, [activeWorkspaceTheme, previewDraft]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(customThemes));
    } catch {
      // Ignore storage write errors
    }
  }, [customThemes]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === WORKSPACE_THEME_KEY && e.newValue) {
        setSelectedThemeId(e.newValue);
      } else if (e.key === CUSTOM_THEMES_KEY) {
        setCustomThemes(readStoredCustomThemes());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const transitionToWorkspaceTheme = useCallback(
    (targetTheme: WorkspaceTheme, origin?: ThemeTransitionOrigin) => {
      if (targetTheme.id === activeThemeRef.current.id && !previewDraft) return;

      const commitTheme = () => {
        activeThemeRef.current = targetTheme;
        applyWorkspaceThemeToDocument(targetTheme);
        try {
          window.localStorage.setItem(STORAGE_KEY, targetTheme.polarity);
          window.localStorage.setItem(WORKSPACE_THEME_KEY, targetTheme.id);
        } catch {
          // Ignore storage write errors
        }
        flushSync(() => {
          setPreviewDraft(null);
          setSelectedThemeId(targetTheme.id);
        });
      };

      if (typeof window === 'undefined' || typeof document === 'undefined') {
        commitTheme();
        return;
      }

      const prefersReducedMotion =
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReducedMotion || isAnimatingRef.current) {
        commitTheme();
        return;
      }

      const { x, y } = resolveOriginCoords(origin);
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const docWithViewTransition = document as Document & {
        startViewTransition?: (cb: () => void) => {
          ready: Promise<void>;
          finished: Promise<void>;
        };
      };

      if (typeof docWithViewTransition.startViewTransition === 'function') {
        isAnimatingRef.current = true;
        const root = document.documentElement;
        root.classList.add('theme-transitioning');

        try {
          const transition = docWithViewTransition.startViewTransition(() => {
            commitTheme();
          });

          spawnThemeRippleRing(x, y, maxRadius, targetTheme);

          transition.ready
            .then(() => {
              document.documentElement.animate(
                {
                  clipPath: [
                    `circle(0px at ${x}px ${y}px)`,
                    `circle(${maxRadius}px at ${x}px ${y}px)`,
                  ],
                },
                {
                  duration: 520,
                  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  pseudoElement: '::view-transition-new(root)',
                }
              );
            })
            .catch(() => {});

          transition.finished.finally(() => {
            root.classList.remove('theme-transitioning');
            isAnimatingRef.current = false;
          });
          return;
        } catch {
          root.classList.remove('theme-transitioning');
          isAnimatingRef.current = false;
        }
      }

      isAnimatingRef.current = true;
      runFallbackOverlayTransition(x, y, maxRadius, targetTheme, commitTheme);
      window.setTimeout(() => {
        isAnimatingRef.current = false;
      }, 500);
    },
    [previewDraft]
  );

  const selectWorkspaceTheme = useCallback(
    (themeId: string, origin?: ThemeTransitionOrigin) => {
      const target = allWorkspaceThemes.find((t) => t.id === themeId);
      if (!target) return;
      transitionToWorkspaceTheme(target, origin);
    },
    [allWorkspaceThemes, transitionToWorkspaceTheme]
  );

  const setTheme = useCallback(
    (next: AppTheme, origin?: ThemeTransitionOrigin) => {
      const normalized: AppTheme = next === 'light' ? 'light' : 'dark';
      if (normalized === activeThemeRef.current.polarity) return;
      const preferredId =
        normalized === 'light' ? lastLightThemeIdRef.current : lastDarkThemeIdRef.current;
      const target =
        allWorkspaceThemes.find((t) => t.id === preferredId && t.polarity === normalized) ||
        allWorkspaceThemes.find((t) => t.polarity === normalized) ||
        BUILTIN_WORKSPACE_THEMES[0];
      transitionToWorkspaceTheme(target, origin);
    },
    [allWorkspaceThemes, transitionToWorkspaceTheme]
  );

  const toggleTheme = useCallback(
    (origin?: ThemeTransitionOrigin) => {
      const next: AppTheme = activeThemeRef.current.polarity === 'dark' ? 'light' : 'dark';
      setTheme(next, origin);
    },
    [setTheme]
  );

  const previewWorkspaceTheme = useCallback((draft: WorkspaceTheme | null) => {
    setPreviewDraft(draft);
  }, []);

  const saveCustomTheme = useCallback((custom: WorkspaceTheme, selectAfterSave = true) => {
    const normalized: WorkspaceTheme = { ...custom, isCustom: true };
    setCustomThemes((prev) => {
      const existsIdx = prev.findIndex((t) => t.id === normalized.id);
      if (existsIdx >= 0) {
        const next = [...prev];
        next[existsIdx] = normalized;
        return next;
      }
      return [normalized, ...prev];
    });
    if (selectAfterSave) {
      setPreviewDraft(null);
      setSelectedThemeId(normalized.id);
    }
  }, []);

  const deleteCustomTheme = useCallback((themeId: string) => {
    setCustomThemes((prev) => prev.filter((t) => t.id !== themeId));
    setSelectedThemeId((cur) => (cur === themeId ? DEFAULT_LIGHT_THEME_ID : cur));
  }, []);

  const value = useMemo(
    () => ({
      theme,
      isLight: theme === 'light',
      activeWorkspaceTheme,
      allWorkspaceThemes,
      customThemes,
      setTheme,
      toggleTheme,
      selectWorkspaceTheme,
      previewWorkspaceTheme,
      saveCustomTheme,
      deleteCustomTheme,
    }),
    [
      theme,
      activeWorkspaceTheme,
      allWorkspaceThemes,
      customThemes,
      setTheme,
      toggleTheme,
      selectWorkspaceTheme,
      previewWorkspaceTheme,
      saveCustomTheme,
      deleteCustomTheme,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useAppTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
