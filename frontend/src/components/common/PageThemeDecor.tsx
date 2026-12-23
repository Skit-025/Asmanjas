import type { BookPageTheme } from "../../data/pageThemes";

export function PageThemeDecor({ theme }: { theme: BookPageTheme }) {
  if (theme.motif === "none") return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ color: theme.accentColor }}
    >
      {/* Subtle inner frame */}
      <div
        className="absolute inset-2.5 rounded-lg border"
        style={{ borderColor: theme.borderColor, opacity: 0.55 }}
      />

      {/* Top-left & Top-right delicate Indian corner filigree */}
      <svg
        viewBox="0 0 48 48"
        className="absolute left-2.5 top-2.5 h-7 w-7 opacity-40"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      >
        {theme.motif === "talapatra" && (
          <>
            <path d="M4 16 C4 8, 8 4, 16 4" />
            <circle cx="14" cy="14" r="2.2" />
            <path d="M4 26 L10 20 M26 4 L20 10" />
          </>
        )}
        {theme.motif === "torana" && (
          <>
            <path d="M4 22 Q4 6 22 4" />
            <path d="M8 18 Q10 10 18 8" />
            <circle cx="12" cy="12" r="1.5" fill="currentColor" />
          </>
        )}
        {theme.motif === "jharokha" && (
          <>
            <path d="M4 20 V8 L10 4 H20" />
            <path d="M8 16 V10 L12 8 H16" />
          </>
        )}
        {theme.motif === "mughal" && (
          <>
            <path d="M4 20 C6 10, 10 6, 20 4" />
            <path d="M8 14 C10 10, 12 8, 16 8" />
            <path d="M10 10 L14 14 M14 10 L10 14" />
          </>
        )}
        {theme.motif === "diya" && (
          <>
            <path d="M6 16 Q12 6 18 16 Z" />
            <path d="M12 6 Q14 3 12 1" />
          </>
        )}
        {theme.motif === "lotus" && (
          <>
            <path d="M6 18 C6 10, 12 6, 18 6 C18 12, 14 18, 6 18 Z" />
            <path d="M10 14 C10 10, 14 8, 16 8" />
          </>
        )}
        {theme.motif === "chakra" && (
          <>
            <circle cx="12" cy="12" r="7" />
            <path d="M12 5 V19 M5 12 H19 M7 7 L17 17 M17 7 L7 17" />
          </>
        )}
        {theme.motif === "himalaya" && (
          <>
            <path d="M4 18 L11 7 L16 14 L21 9 L26 18" />
          </>
        )}
        {theme.motif === "yantra" && (
          <>
            <polygon points="14,4 22,18 6,18" />
            <polygon points="14,20 22,6 6,6" />
            <circle cx="14" cy="12" r="2" />
          </>
        )}
      </svg>

      <svg
        viewBox="0 0 48 48"
        className="absolute right-2.5 top-2.5 h-7 w-7 -scale-x-100 opacity-40"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      >
        <path d="M4 18 C4 9, 9 4, 18 4" />
        <circle cx="13" cy="13" r="1.8" />
      </svg>

      {/* Bottom corners */}
      <svg
        viewBox="0 0 48 48"
        className="absolute bottom-2.5 left-2.5 h-7 w-7 -scale-y-100 opacity-35"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      >
        <path d="M4 18 C4 9, 9 4, 18 4" />
        <circle cx="13" cy="13" r="1.8" />
      </svg>
      <svg
        viewBox="0 0 48 48"
        className="absolute bottom-2.5 right-2.5 h-7 w-7 -scale-x-100 -scale-y-100 opacity-35"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      >
        <path d="M4 18 C4 9, 9 4, 18 4" />
        <circle cx="13" cy="13" r="1.8" />
      </svg>
    </div>
  );
}
