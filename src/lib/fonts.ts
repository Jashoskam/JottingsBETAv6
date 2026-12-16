export interface FontOption {
  name: string;
  category: 'Engineering' | 'Sans-Serif' | 'Serif' | 'Monospace' | 'Handwriting' | 'Display';
  cssValue: string;
  googleFontName?: string;
  weights?: string;
  isEngineering?: boolean;
}

export const FONT_LIBRARY: FontOption[] = [
  // --- ENGINEERING & TECHNICAL FONTS ---
  { name: 'Computer Modern', category: 'Engineering', isEngineering: true, cssValue: "'Computer Modern', 'STIX Two Text', 'Latin Modern Math', 'KaTeX_Main', serif", googleFontName: 'STIX+Two+Text:ital,wght@0,400;0,600;0,700;1,400' },
  { name: 'Fira Code', category: 'Engineering', isEngineering: true, cssValue: "'Fira Code', monospace", googleFontName: 'Fira+Code:wght@400;500;600;700' },
  { name: 'IBM Plex Sans', category: 'Engineering', isEngineering: true, cssValue: "'IBM Plex Sans', sans-serif", googleFontName: 'IBM+Plex+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400' },
  { name: 'Courier New', category: 'Engineering', isEngineering: true, cssValue: "'Courier New', Courier, monospace" },
  { name: 'JetBrains Mono', category: 'Engineering', isEngineering: true, cssValue: "'JetBrains Mono', monospace", googleFontName: 'JetBrains+Mono:wght@400;500;600;700' },
  { name: 'IBM Plex Mono', category: 'Engineering', isEngineering: true, cssValue: "'IBM Plex Mono', monospace", googleFontName: 'IBM+Plex+Mono:wght@400;600;700' },
  { name: 'Source Code Pro', category: 'Engineering', isEngineering: true, cssValue: "'Source Code Pro', monospace", googleFontName: 'Source+Code+Pro:wght@400;600;700' },

  // --- SANS-SERIF ---
  { name: 'Plus Jakarta Sans', category: 'Sans-Serif', cssValue: "'Plus Jakarta Sans', sans-serif", googleFontName: 'Plus+Jakarta+Sans:wght@400;500;600;700;800' },
  { name: 'Inter', category: 'Sans-Serif', cssValue: "'Inter', sans-serif", googleFontName: 'Inter:wght@400;500;600;700' },
  { name: 'Roboto', category: 'Sans-Serif', cssValue: "'Roboto', sans-serif", googleFontName: 'Roboto:wght@400;500;700' },
  { name: 'Montserrat', category: 'Sans-Serif', cssValue: "'Montserrat', sans-serif", googleFontName: 'Montserrat:wght@400;500;600;700' },
  { name: 'Poppins', category: 'Sans-Serif', cssValue: "'Poppins', sans-serif", googleFontName: 'Poppins:wght@400;500;600;700' },
  { name: 'Open Sans', category: 'Sans-Serif', cssValue: "'Open Sans', sans-serif", googleFontName: 'Open+Sans:wght@400;600;700' },
  { name: 'Lato', category: 'Sans-Serif', cssValue: "'Lato', sans-serif", googleFontName: 'Lato:wght@400;700' },
  { name: 'Raleway', category: 'Sans-Serif', cssValue: "'Raleway', sans-serif", googleFontName: 'Raleway:wght@400;600;700' },
  { name: 'Nunito', category: 'Sans-Serif', cssValue: "'Nunito', sans-serif", googleFontName: 'Nunito:wght@400;600;700' },
  { name: 'Work Sans', category: 'Sans-Serif', cssValue: "'Work Sans', sans-serif", googleFontName: 'Work+Sans:wght@400;600;700' },
  { name: 'DM Sans', category: 'Sans-Serif', cssValue: "'DM Sans', sans-serif", googleFontName: 'DM+Sans:wght@400;500;700' },
  { name: 'Outfit', category: 'Sans-Serif', cssValue: "'Outfit', sans-serif", googleFontName: 'Outfit:wght@400;600;700' },
  { name: 'Urbanist', category: 'Sans-Serif', cssValue: "'Urbanist', sans-serif", googleFontName: 'Urbanist:wght@400;600;700' },
  { name: 'Manrope', category: 'Sans-Serif', cssValue: "'Manrope', sans-serif", googleFontName: 'Manrope:wght@400;600;700' },
  { name: 'Quicksand', category: 'Sans-Serif', cssValue: "'Quicksand', sans-serif", googleFontName: 'Quicksand:wght@400;600;700' },
  { name: 'Rubik', category: 'Sans-Serif', cssValue: "'Rubik', sans-serif", googleFontName: 'Rubik:wght@400;600;700' },
  { name: 'Lexend', category: 'Sans-Serif', cssValue: "'Lexend', sans-serif", googleFontName: 'Lexend:wght@400;600;700' },

  // --- SERIF ---
  { name: 'Playfair Display', category: 'Serif', cssValue: "'Playfair Display', serif", googleFontName: 'Playfair+Display:ital,wght@0,400;0,600;0,700;1,400' },
  { name: 'Merriweather', category: 'Serif', cssValue: "'Merriweather', serif", googleFontName: 'Merriweather:wght@400;700' },
  { name: 'Lora', category: 'Serif', cssValue: "'Lora', serif", googleFontName: 'Lora:ital,wght@0,400;0,600;1,400' },
  { name: 'PT Serif', category: 'Serif', cssValue: "'PT Serif', serif", googleFontName: 'PT+Serif:wght@400;700' },
  { name: 'EB Garamond', category: 'Serif', cssValue: "'EB Garamond', serif", googleFontName: 'EB+Garamond:wght@400;600;700' },
  { name: 'Cormorant Garamond', category: 'Serif', cssValue: "'Cormorant Garamond', serif", googleFontName: 'Cormorant+Garamond:wght@400;600;700' },
  { name: 'Cinzel', category: 'Serif', cssValue: "'Cinzel', serif", googleFontName: 'Cinzel:wght@400;600;700' },
  { name: 'Spectral', category: 'Serif', cssValue: "'Spectral', serif", googleFontName: 'Spectral:wght@400;600;700' },
  { name: 'Bitter', category: 'Serif', cssValue: "'Bitter', serif", googleFontName: 'Bitter:wght@400;600;700' },
  { name: 'Crimson Text', category: 'Serif', cssValue: "'Crimson Text', serif", googleFontName: 'Crimson+Text:wght@400;600;700' },

  // --- MONOSPACE ---
  { name: 'Space Mono', category: 'Monospace', cssValue: "'Space Mono', monospace", googleFontName: 'Space+Mono:wght@400;700' },
  { name: 'Inconsolata', category: 'Monospace', cssValue: "'Inconsolata', monospace", googleFontName: 'Inconsolata:wght@400;600;700' },
  { name: 'Roboto Mono', category: 'Monospace', cssValue: "'Roboto Mono', monospace", googleFontName: 'Roboto+Mono:wght@400;600;700' },

  // --- HANDWRITING ---
  { name: 'Caveat', category: 'Handwriting', cssValue: "'Caveat', cursive", googleFontName: 'Caveat:wght@400;600;700' },
  { name: 'Dancing Script', category: 'Handwriting', cssValue: "'Dancing Script', cursive", googleFontName: 'Dancing+Script:wght@400;600;700' },
  { name: 'Pacifico', category: 'Handwriting', cssValue: "'Pacifico', cursive", googleFontName: 'Pacifico' },
  { name: 'Kalam', category: 'Handwriting', cssValue: "'Kalam', cursive", googleFontName: 'Kalam:wght@400;700' },
  { name: 'Shadows Into Light', category: 'Handwriting', cssValue: "'Shadows Into Light', cursive", googleFontName: 'Shadows+Into+Light' },
  { name: 'Patrick Hand', category: 'Handwriting', cssValue: "'Patrick Hand', cursive", googleFontName: 'Patrick+Hand' },
  { name: 'Architects Daughter', category: 'Handwriting', cssValue: "'Architects Daughter', cursive", googleFontName: 'Architects+Daughter' },
  { name: 'Permanent Marker', category: 'Handwriting', cssValue: "'Permanent Marker', cursive", googleFontName: 'Permanent+Marker' },

  // --- DISPLAY ---
  { name: 'Space Grotesk', category: 'Display', cssValue: "'Space Grotesk', sans-serif", googleFontName: 'Space+Grotesk:wght@400;600;700' },
  { name: 'Syne', category: 'Display', cssValue: "'Syne', sans-serif", googleFontName: 'Syne:wght@400;700;800' },
  { name: 'Bricolage Grotesque', category: 'Display', cssValue: "'Bricolage Grotesque', sans-serif", googleFontName: 'Bricolage+Grotesque:wght@400;700' },
  { name: 'Righteous', category: 'Display', cssValue: "'Righteous', cursive", googleFontName: 'Righteous' },
  { name: 'Cinzel Decorative', category: 'Display', cssValue: "'Cinzel Decorative', serif", googleFontName: 'Cinzel+Decorative:wght@400;700' },
];

const loadedFonts = new Set<string>();

/**
 * Dynamically loads a Google Font into the page <head> if not already loaded.
 */
export function ensureFontLoaded(fontNameOrOption: string | FontOption) {
  let font: FontOption | undefined;
  if (typeof fontNameOrOption === 'string') {
    font = FONT_LIBRARY.find(
      (f) => f.name.toLowerCase() === fontNameOrOption.toLowerCase() ||
             f.cssValue.toLowerCase().includes(fontNameOrOption.toLowerCase())
    );
  } else {
    font = fontNameOrOption;
  }

  if (!font || !font.googleFontName) return;

  if (loadedFonts.has(font.name)) return;
  loadedFonts.add(font.name);

  const linkId = `google-font-${font.name.replace(/\s+/g, '-').toLowerCase()}`;
  if (document.getElementById(linkId)) return;

  const link = document.createElement('link');
  link.id = linkId;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${font.googleFontName}&display=swap`;
  document.head.appendChild(link);
}

/**
 * Preloads popular default font families.
 */
export function preloadCoreFonts() {
  ['Computer Modern', 'Fira Code', 'IBM Plex Sans', 'Courier New', 'Plus Jakarta Sans', 'Inter', 'JetBrains Mono'].forEach((fontName) => {
    ensureFontLoaded(fontName);
  });
}

/**
 * Sets the global font for the document body and editor.
 */
export function applyGlobalFont(fontName: string) {
  ensureFontLoaded(fontName);
  const font = FONT_LIBRARY.find(f => f.name.toLowerCase() === fontName.toLowerCase());
  const cssVal = font ? font.cssValue : `'${fontName}', sans-serif`;
  document.documentElement.style.setProperty('--app-global-font', cssVal);
  document.body.style.fontFamily = cssVal;
}

