export type FontCategory = "Serif" | "Sans" | "Display" | "Handwriting" | "Mono";

export interface FontOption {
  name: string;
  category: FontCategory;
}

export const BOOK_FONTS: readonly FontOption[] = ([
  // Serif (30)
  { name: "Lora", category: "Serif" },
  { name: "Merriweather", category: "Serif" },
  { name: "Playfair Display", category: "Serif" },
  { name: "EB Garamond", category: "Serif" },
  { name: "Cormorant Garamond", category: "Serif" },
  { name: "Crimson Pro", category: "Serif" },
  { name: "Crimson Text", category: "Serif" },
  { name: "Libre Baskerville", category: "Serif" },
  { name: "Bitter", category: "Serif" },
  { name: "Arvo", category: "Serif" },
  { name: "PT Serif", category: "Serif" },
  { name: "Noto Serif", category: "Serif" },
  { name: "Source Serif 4", category: "Serif" },
  { name: "Spectral", category: "Serif" },
  { name: "Vollkorn", category: "Serif" },
  { name: "Cardo", category: "Serif" },
  { name: "Alegreya", category: "Serif" },
  { name: "Domine", category: "Serif" },
  { name: "Newsreader", category: "Serif" },
  { name: "Fraunces", category: "Serif" },
  { name: "Bodoni Moda", category: "Serif" },
  { name: "Cinzel", category: "Serif" },
  { name: "Cinzel Decorative", category: "Serif" },
  { name: "Gelasio", category: "Serif" },
  { name: "literata", category: "Serif" },
  { name: "Old Standard TT", category: "Serif" },
  { name: "Prata", category: "Serif" },
  { name: "Rokkitt", category: "Serif" },
  { name: "Taviraj", category: "Serif" },
  { name: "Zilla Slab", category: "Serif" },

  // Sans (30)
  { name: "Inter", category: "Sans" },
  { name: "Roboto", category: "Sans" },
  { name: "Open Sans", category: "Sans" },
  { name: "Lato", category: "Sans" },
  { name: "Montserrat", category: "Sans" },
  { name: "Poppins", category: "Sans" },
  { name: "Raleway", category: "Sans" },
  { name: "Nunito", category: "Sans" },
  { name: "Work Sans", category: "Sans" },
  { name: "DM Sans", category: "Sans" },
  { name: "Plus Jakarta Sans", category: "Sans" },
  { name: "Manrope", category: "Sans" },
  { name: "Rubik", category: "Sans" },
  { name: "Mulish", category: "Sans" },
  { name: "Quicksand", category: "Sans" },
  { name: "Karla", category: "Sans" },
  { name: "Josefin Sans", category: "Sans" },
  { name: "Outfit", category: "Sans" },
  { name: "Space Grotesk", category: "Sans" },
  { name: "Sora", category: "Sans" },
  { name: "Barlow", category: "Sans" },
  { name: "Cabin", category: "Sans" },
  { name: "Fira Sans", category: "Sans" },
  { name: "Hind", category: "Sans" },
  { name: "Jost", category: "Sans" },
  { name: "Lexend", category: "Sans" },
  { name: "PT Sans", category: "Sans" },
  { name: "Source Sans 3", category: "Sans" },
  { name: "Ubuntu", category: "Sans" },
  { name: "Urbanist", category: "Sans" },

  // Display (20)
  { name: "Abril Fatface", category: "Display" },
  { name: "Alfa Slab One", category: "Display" },
  { name: "Anton", category: "Display" },
  { name: "Bangers", category: "Display" },
  { name: "Bebas Neue", category: "Display" },
  { name: "Bungee", category: "Display" },
  { name: "Comfortaa", category: "Display" },
  { name: "Concert One", category: "Display" },
  { name: "Fredoka", category: "Display" },
  { name: "Lobster", category: "Display" },
  { name: "Lobster Two", category: "Display" },
  { name: "Oswald", category: "Display" },
  { name: "Patua One", category: "Display" },
  { name: "Permanent Marker", category: "Display" },
  { name: "Poiret One", category: "Display" },
  { name: "Righteous", category: "Display" },
  { name: "Russo One", category: "Display" },
  { name: "Staatliches", category: "Display" },
  { name: "Syne", category: "Display" },
  { name: "Yeseva One", category: "Display" },

  // Handwriting / Script (15)
  { name: "Dancing Script", category: "Handwriting" },
  { name: "Pacifico", category: "Handwriting" },
  { name: "Caveat", category: "Handwriting" },
  { name: "Great Vibes", category: "Handwriting" },
  { name: "Satisfy", category: "Handwriting" },
  { name: "Sacramento", category: "Handwriting" },
  { name: "Kalam", category: "Handwriting" },
  { name: "Indie Flower", category: "Handwriting" },
  { name: "Shadows Into Light", category: "Handwriting" },
  { name: "Amatic SC", category: "Handwriting" },
  { name: "Architects Daughter", category: "Handwriting" },
  { name: "Courgette", category: "Handwriting" },
  { name: "Handlee", category: "Handwriting" },
  { name: "Kaushan Script", category: "Handwriting" },
  { name: "Patrick Hand", category: "Handwriting" },

  // Mono (10)
  { name: "JetBrains Mono", category: "Mono" },
  { name: "Fira Code", category: "Mono" },
  { name: "Source Code Pro", category: "Mono" },
  { name: "IBM Plex Mono", category: "Mono" },
  { name: "Space Mono", category: "Mono" },
  { name: "Roboto Mono", category: "Mono" },
  { name: "Courier Prime", category: "Mono" },
  { name: "Inconsolata", category: "Mono" },
  { name: "Anonymous Pro", category: "Mono" },
  { name: "Share Tech Mono", category: "Mono" },
] as const).map((f) =>
  f.name === "literata" ? { ...f, name: "Literata" } : f
);

const loadedFonts = new Set<string>();

export function getFontCssFamily(fontName: string): string {
  const clean = (fontName || "Lora").trim();
  const entry = BOOK_FONTS.find(
    (f) => f.name.toLowerCase() === clean.toLowerCase()
  );
  const fallback =
    entry?.category === "Mono"
      ? "monospace"
      : entry?.category === "Sans"
      ? "sans-serif"
      : entry?.category === "Handwriting"
      ? "cursive"
      : "Georgia, serif";
  return `'${clean}', ${fallback}`;
}

export function loadGoogleFonts(fontNames: string[]): void {
  if (typeof document === "undefined") return;
  const toLoad = fontNames
    .map((n) => n.trim())
    .filter((n) => n.length > 0 && !loadedFonts.has(n));

  if (toLoad.length === 0) return;

  // Batch up to 25 fonts per stylesheet link to keep URL lengths safe
  for (let i = 0; i < toLoad.length; i += 25) {
    const batch = toLoad.slice(i, i + 25);
    batch.forEach((n) => loadedFonts.add(n));
    const query = batch
      .map((n) => `family=${encodeURIComponent(n).replace(/%20/g, "+")}`)
      .join("&");
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
    document.head.appendChild(link);
  }
}
