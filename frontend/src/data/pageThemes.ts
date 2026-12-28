export interface PageThemeRange {
  id: string;
  start_page: number;
  end_page: number;
  theme_id: string;
  label?: string;
}

export type PageMotif =
  | "none"
  | "talapatra"
  | "torana"
  | "jharokha"
  | "mughal"
  | "diya"
  | "lotus"
  | "chakra"
  | "himalaya"
  | "yantra";

export interface BookPageTheme {
  id: string;
  name: string;
  indianOrigin: string;
  genres: string[];
  description: string;
  isDark: boolean;
  bgStyle: string;
  textColor: string;
  mutedColor: string;
  accentColor: string;
  borderColor: string;
  highlightBg: string;
  swatchColors: [string, string, string];
  motif: PageMotif;
}

export const BOOK_PAGE_THEMES: BookPageTheme[] = [
  {
    id: "classic-ivory",
    name: "Classic Ivory",
    indianOrigin: "Timeless Print",
    genres: ["General", "Literary Fiction", "Drama"],
    description: "Clean archival book paper with warm sepia rules for effortless reading.",
    isDark: false,
    bgStyle: "linear-gradient(180deg, #FDFBF7 0%, #F8F3E8 100%)",
    textColor: "#231F20",
    mutedColor: "#6E655B",
    accentColor: "#8B5E3C",
    borderColor: "rgba(139, 94, 60, 0.22)",
    highlightBg: "rgba(139, 94, 60, 0.14)",
    swatchColors: ["#FDFBF7", "#231F20", "#8B5E3C"],
    motif: "none",
  },
  {
    id: "talapatra-palm",
    name: "Talapatra Palm-Leaf",
    indianOrigin: "Ancient Odisha & Kerala Manuscripts",
    genres: ["Mythological Fiction", "Mythological Thriller", "Historical Mystery", "Folklore"],
    description: "Sun-cured palm-leaf parchment with tamarind ink and kumkum vermilion borders.",
    isDark: false,
    bgStyle:
      "radial-gradient(circle at 50% 0%, rgba(180, 67, 31, 0.06), transparent 65%), linear-gradient(180deg, #F5E9CE 0%, #EAD8B1 100%)",
    textColor: "#2B1E12",
    mutedColor: "#6B533B",
    accentColor: "#B4431F",
    borderColor: "rgba(145, 76, 35, 0.30)",
    highlightBg: "rgba(180, 67, 31, 0.16)",
    swatchColors: ["#F5E9CE", "#2B1E12", "#B4431F"],
    motif: "talapatra",
  },
  {
    id: "ujjayini-monsoon",
    name: "Ujjayini Ash & Monsoon",
    indianOrigin: "Mahashmashana & Midnight Malwa",
    genres: ["Supernatural Thriller", "Psychological Horror", "Dark Fantasy", "Mythological Thriller"],
    description: "Rain-soaked twilight slate lit by antique copper-gold temple torches.",
    isDark: true,
    bgStyle:
      "radial-gradient(circle at 80% 15%, rgba(212, 163, 89, 0.10), transparent 55%), linear-gradient(180deg, #161C26 0%, #0F141C 100%)",
    textColor: "#ECE6D8",
    mutedColor: "#9BA3B0",
    accentColor: "#D4A359",
    borderColor: "rgba(212, 163, 89, 0.26)",
    highlightBg: "rgba(212, 163, 89, 0.22)",
    swatchColors: ["#161C26", "#ECE6D8", "#D4A359"],
    motif: "torana",
  },
  {
    id: "bhangarh-sandstone",
    name: "Bhangarh Sandstone",
    indianOrigin: "Rajputana Forts & Stepwells",
    genres: ["Historical Mystery", "Adventure Fiction", "Archaeological Mystery"],
    description: "Weathered Alwar sandstone warmth with carved jharokha corner lattice.",
    isDark: false,
    bgStyle:
      "radial-gradient(circle at 15% 85%, rgba(168, 68, 42, 0.07), transparent 55%), linear-gradient(180deg, #F2E4CE 0%, #E7D2B5 100%)",
    textColor: "#261B14",
    mutedColor: "#6D5647",
    accentColor: "#A8442A",
    borderColor: "rgba(168, 68, 42, 0.28)",
    highlightBg: "rgba(168, 68, 42, 0.16)",
    swatchColors: ["#F2E4CE", "#261B14", "#A8442A"],
    motif: "jharokha",
  },
  {
    id: "mughal-ivory-gold",
    name: "Mughal Ivory & Gold",
    indianOrigin: "Agra Marble & Pietra Dura",
    genres: ["Historical Fiction", "Historical Mystery", "Romance", "Royal Drama"],
    description: "Luminous Makrana marble ivory framed by imperial gold filigree.",
    isDark: false,
    bgStyle:
      "radial-gradient(circle at 50% 50%, rgba(182, 137, 56, 0.05), transparent 70%), linear-gradient(180deg, #FCF8EE 0%, #F4EBD7 100%)",
    textColor: "#1F1A17",
    mutedColor: "#6E6250",
    accentColor: "#B68938",
    borderColor: "rgba(182, 137, 56, 0.34)",
    highlightBg: "rgba(182, 137, 56, 0.18)",
    swatchColors: ["#FCF8EE", "#1F1A17", "#B68938"],
    motif: "mughal",
  },
  {
    id: "ganga-twilight",
    name: "Ganga Twilight Indigo",
    indianOrigin: "Varanasi Ghats & Floating Diyas",
    genres: ["Supernatural Thriller", "Spiritual", "Mystery", "Drama"],
    description: "Deep Banaras river indigo illuminated by warm earthen diya amber.",
    isDark: true,
    bgStyle:
      "radial-gradient(circle at 50% 95%, rgba(229, 169, 59, 0.14), transparent 55%), linear-gradient(180deg, #101A2E 0%, #0A1120 100%)",
    textColor: "#E8EEF6",
    mutedColor: "#98A7BF",
    accentColor: "#E5A93B",
    borderColor: "rgba(229, 169, 59, 0.28)",
    highlightBg: "rgba(229, 169, 59, 0.22)",
    swatchColors: ["#101A2E", "#E8EEF6", "#E5A93B"],
    motif: "diya",
  },
  {
    id: "jaipur-saffron-rose",
    name: "Rajasthani Lotus & Rose",
    indianOrigin: "Jaipur Havelis & Monsoon Courtyards",
    genres: ["Romance", "Literary Fiction", "Poetry", "Cultural"],
    description: "Soft rose-sand paper with lotus crimson accents and courtyard charm.",
    isDark: false,
    bgStyle:
      "radial-gradient(circle at 90% 10%, rgba(184, 59, 94, 0.07), transparent 50%), linear-gradient(180deg, #FDF3EE 0%, #F8E5DC 100%)",
    textColor: "#2E1A1E",
    mutedColor: "#755259",
    accentColor: "#B83B5E",
    borderColor: "rgba(184, 59, 94, 0.26)",
    highlightBg: "rgba(184, 59, 94, 0.15)",
    swatchColors: ["#FDF3EE", "#2E1A1E", "#B83B5E"],
    motif: "lotus",
  },
  {
    id: "konark-bronze",
    name: "Konark Sun Bronze",
    indianOrigin: "Kalinga Temple & Sun Wheel",
    genres: ["Mythological Fiction", "Ancient Conspiracy Fiction", "Epic Fantasy"],
    description: "Sun-baked Odisha stone ochre with Konark chakra spoke ornaments.",
    isDark: false,
    bgStyle:
      "radial-gradient(circle at 50% 12%, rgba(194, 106, 27, 0.10), transparent 55%), linear-gradient(180deg, #F6E9CE 0%, #E9D2A6 100%)",
    textColor: "#231A10",
    mutedColor: "#6B573C",
    accentColor: "#C26A1B",
    borderColor: "rgba(194, 106, 27, 0.30)",
    highlightBg: "rgba(194, 106, 27, 0.18)",
    swatchColors: ["#F6E9CE", "#231A10", "#C26A1B"],
    motif: "chakra",
  },
  {
    id: "himalayan-mist",
    name: "Himalayan Mist & Slate",
    indianOrigin: "Garhwal Peaks & Glacial Lakes",
    genres: ["Psychological Horror", "Thriller", "Adventure Fiction", "Suspense"],
    description: "Crisp high-altitude stone mist with deep pine-slate text and glacier teal.",
    isDark: false,
    bgStyle:
      "radial-gradient(circle at 50% 0%, rgba(44, 110, 122, 0.08), transparent 60%), linear-gradient(180deg, #F0F4F7 0%, #E2E9EE 100%)",
    textColor: "#17222B",
    mutedColor: "#546775",
    accentColor: "#2C6E7A",
    borderColor: "rgba(44, 110, 122, 0.25)",
    highlightBg: "rgba(44, 110, 122, 0.15)",
    swatchColors: ["#F0F4F7", "#17222B", "#2C6E7A"],
    motif: "himalaya",
  },
  {
    id: "cosmic-tantra",
    name: "Cosmic Yantra Obsidian",
    indianOrigin: "Sacred Geometry & Nakshatras",
    genres: ["Dark Fantasy", "Sci-Fi", "Ancient Conspiracy Fiction", "Supernatural Thriller"],
    description: "Deep obsidian night sky accented with sacred yantra geometry in celestial gold.",
    isDark: true,
    bgStyle:
      "radial-gradient(circle at 50% 50%, rgba(201, 164, 73, 0.09), transparent 65%), linear-gradient(180deg, #10111A 0%, #090A10 100%)",
    textColor: "#EAEAF2",
    mutedColor: "#9A9DB2",
    accentColor: "#C9A449",
    borderColor: "rgba(201, 164, 73, 0.28)",
    highlightBg: "rgba(201, 164, 73, 0.22)",
    swatchColors: ["#10111A", "#EAEAF2", "#C9A449"],
    motif: "yantra",
  },
];

export function getBookPageTheme(themeId?: string | null): BookPageTheme {
  if (!themeId) return BOOK_PAGE_THEMES[0];
  return BOOK_PAGE_THEMES.find((t) => t.id === themeId) ?? BOOK_PAGE_THEMES[0];
}

export function resolvePageThemeForPage(
  pageNumber: number | null | undefined,
  ranges?: PageThemeRange[] | null
): BookPageTheme | null {
  if (!pageNumber || !ranges || ranges.length === 0) return null;
  for (const r of ranges) {
    if (pageNumber >= r.start_page && pageNumber <= r.end_page) {
      return getBookPageTheme(r.theme_id);
    }
  }
  return null;
}

export function isThemeRecommendedForGenre(
  theme: BookPageTheme,
  bookGenre?: string | null
): boolean {
  if (!bookGenre || !bookGenre.trim()) return false;
  const g = bookGenre.trim().toLowerCase();
  return theme.genres.some(
    (tg) => tg.toLowerCase().includes(g) || g.includes(tg.toLowerCase())
  );
}
