"""Generate 10 bespoke literary SVG book covers into frontend/public/covers/."""

from pathlib import Path
from html import escape

COVERS_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public" / "covers"

BOOKS = [
    {
        "file": "book-1.svg",
        "title": "The Clockmaker of Varanasi",
        "author": "SKIT025",
        "genre": "Historical Fiction",
        "bg1": "#1E1610",
        "bg2": "#5C3A21",
        "accent": "#E8B86D",
        "motif": """
          <circle cx="200" cy="230" r="88" fill="none" stroke="#E8B86D" stroke-width="2.5" opacity="0.85"/>
          <circle cx="200" cy="230" r="68" fill="none" stroke="#E8B86D" stroke-width="1" stroke-dasharray="6 5" opacity="0.6"/>
          <circle cx="200" cy="230" r="10" fill="#E8B86D"/>
          <line x1="200" y1="230" x2="200" y2="165" stroke="#E8B86D" stroke-width="3" stroke-linecap="round"/>
          <line x1="200" y1="230" x2="246" y2="250" stroke="#F4D799" stroke-width="2" stroke-linecap="round"/>
          <path d="M60 360 Q200 330 340 360 L340 390 L60 390 Z" fill="#E8B86D" opacity="0.16"/>
        """,
    },
    {
        "file": "book-2.svg",
        "title": "Orbit of Glass",
        "author": "SKIT025",
        "genre": "Science Fiction",
        "bg1": "#09111E",
        "bg2": "#132D46",
        "accent": "#5CE1E6",
        "motif": """
          <ellipse cx="200" cy="230" rx="125" ry="42" transform="rotate(-24 200 230)" fill="none" stroke="#5CE1E6" stroke-width="2" opacity="0.75"/>
          <ellipse cx="200" cy="230" rx="95" ry="30" transform="rotate(28 200 230)" fill="none" stroke="#A5F3FC" stroke-width="1.2" stroke-dasharray="4 4" opacity="0.65"/>
          <circle cx="200" cy="230" r="46" fill="url(#glow)" stroke="#5CE1E6" stroke-width="1.5"/>
          <circle cx="298" cy="184" r="7" fill="#FDE047"/>
          <circle cx="110" cy="272" r="4" fill="#5CE1E6"/>
        """,
    },
    {
        "file": "book-3.svg",
        "title": "Ashes Under the Banyan",
        "author": "SKIT025",
        "genre": "Mystery",
        "bg1": "#111814",
        "bg2": "#243B2E",
        "accent": "#D4A373",
        "motif": """
          <path d="M200 135 C155 150 120 190 120 245 C120 295 160 320 200 320 C240 320 280 295 280 245 C280 190 245 150 200 135 Z" fill="#D4A373" opacity="0.12" stroke="#D4A373" stroke-width="1.5"/>
          <line x1="200" y1="160" x2="200" y2="335" stroke="#D4A373" stroke-width="3"/>
          <line x1="170" y1="210" x2="170" y2="335" stroke="#D4A373" stroke-width="1.5" opacity="0.7"/>
          <line x1="230" y1="205" x2="230" y2="335" stroke="#D4A373" stroke-width="1.5" opacity="0.7"/>
          <circle cx="200" cy="245" r="14" fill="#F59E0B" opacity="0.85"/>
        """,
    },
    {
        "file": "book-4.svg",
        "title": "Salt & Saffron",
        "author": "SKIT025",
        "genre": "Literary Fiction",
        "bg1": "#3D1308",
        "bg2": "#9A3412",
        "accent": "#FDBA74",
        "motif": """
          <circle cx="200" cy="220" r="78" fill="#FDBA74" opacity="0.15"/>
          <circle cx="200" cy="220" r="54" fill="none" stroke="#FDBA74" stroke-width="2"/>
          <path d="M90 290 Q145 260 200 290 T310 290" fill="none" stroke="#FED7AA" stroke-width="2.5"/>
          <path d="M90 315 Q145 285 200 315 T310 315" fill="none" stroke="#FDBA74" stroke-width="1.5" opacity="0.7"/>
        """,
    },
    {
        "file": "book-5.svg",
        "title": "The Cartographer's Pact",
        "author": "SKIT025",
        "genre": "Fantasy",
        "bg1": "#1B1330",
        "bg2": "#3B2266",
        "accent": "#F3C677",
        "motif": """
          <polygon points="200,130 220,210 300,230 220,250 200,330 180,250 100,230 180,210" fill="none" stroke="#F3C677" stroke-width="2"/>
          <circle cx="200" cy="230" r="64" fill="none" stroke="#F3C677" stroke-width="1.2" stroke-dasharray="3 4"/>
          <circle cx="200" cy="230" r="10" fill="#F3C677"/>
        """,
    },
    {
        "file": "book-6.svg",
        "title": "Midnight at Platform Nine",
        "author": "Aditya prasad Barik",
        "genre": "Thriller",
        "bg1": "#0D0F14",
        "bg2": "#272A36",
        "accent": "#F87171",
        "motif": """
          <line x1="150" y1="340" x2="188" y2="170" stroke="#9CA3AF" stroke-width="2.5"/>
          <line x1="250" y1="340" x2="212" y2="170" stroke="#9CA3AF" stroke-width="2.5"/>
          <line x1="160" y1="310" x2="240" y2="310" stroke="#F87171" stroke-width="2"/>
          <line x1="170" y1="270" x2="230" y2="270" stroke="#F87171" stroke-width="2" opacity="0.8"/>
          <line x1="179" y1="230" x2="221" y2="230" stroke="#F87171" stroke-width="2" opacity="0.6"/>
          <circle cx="200" cy="155" r="22" fill="#F87171" opacity="0.9"/>
        """,
    },
    {
        "file": "book-7.svg",
        "title": "Letters to a Monsoon Sky",
        "author": "Aditya prasad Barik",
        "genre": "Romance",
        "bg1": "#10253B",
        "bg2": "#1D4E6E",
        "accent": "#F9A8D4",
        "motif": """
          <rect x="120" y="185" width="160" height="105" rx="8" fill="#F9A8D4" opacity="0.14" stroke="#F9A8D4" stroke-width="2"/>
          <polyline points="120,190 200,245 280,190" fill="none" stroke="#F9A8D4" stroke-width="2"/>
          <line x1="145" y1="145" x2="135" y2="165" stroke="#BAE6FD" stroke-width="2" stroke-linecap="round"/>
          <line x1="200" y1="135" x2="190" y2="155" stroke="#BAE6FD" stroke-width="2" stroke-linecap="round"/>
          <line x1="255" y1="145" x2="245" y2="165" stroke="#BAE6FD" stroke-width="2" stroke-linecap="round"/>
        """,
    },
    {
        "file": "book-8.svg",
        "title": "The Hollow Lighthouse",
        "author": "Aditya prasad Barik",
        "genre": "Horror",
        "bg1": "#0B1117",
        "bg2": "#1E293B",
        "accent": "#E2E8F0",
        "motif": """
          <polygon points="184,330 192,190 208,190 216,330" fill="#CBD5E1" opacity="0.85"/>
          <rect x="188" y="172" width="24" height="18" fill="#FDE047"/>
          <polygon points="212,181 340,140 340,225" fill="#FDE047" opacity="0.18"/>
          <polygon points="188,181 60,140 60,225" fill="#FDE047" opacity="0.18"/>
          <path d="M70 335 Q135 320 200 335 T330 335" fill="none" stroke="#94A3B8" stroke-width="2"/>
        """,
    },
    {
        "file": "book-9.svg",
        "title": "Code of the Quiet Monk",
        "author": "Aditya prasad Barik",
        "genre": "Philosophy",
        "bg1": "#1F2421",
        "bg2": "#354F52",
        "accent": "#CAD2C5",
        "motif": """
          <path d="M200 145 A85 85 0 1 1 130 278" fill="none" stroke="#CAD2C5" stroke-width="10" stroke-linecap="round" opacity="0.85"/>
          <circle cx="200" cy="230" r="34" fill="none" stroke="#84A98C" stroke-width="2"/>
          <circle cx="200" cy="230" r="6" fill="#CAD2C5"/>
        """,
    },
    {
        "file": "book-10.svg",
        "title": "The Last Seed Vault",
        "author": "Aditya prasad Barik",
        "genre": "Dystopian",
        "bg1": "#142419",
        "bg2": "#284B32",
        "accent": "#A7F3D0",
        "motif": """
          <path d="M110 310 A90 90 0 0 1 290 310 Z" fill="#A7F3D0" opacity="0.12" stroke="#A7F3D0" stroke-width="2"/>
          <path d="M200 300 C200 245 235 210 250 185 C215 190 190 220 200 300 Z" fill="#6EE7B7" opacity="0.85"/>
          <path d="M200 300 C200 255 168 230 155 210 C185 215 205 240 200 300 Z" fill="#34D399" opacity="0.75"/>
        """,
    },
    {
        "file": "book-11.svg",
        "title": "The Violinist of Old Shimla",
        "author": "Aditya prasad Barik",
        "genre": "Drama",
        "bg1": "#2B1118",
        "bg2": "#5C2232",
        "accent": "#FBCFE8",
        "motif": """
          <path d="M200 135 C175 160 175 190 190 210 C165 230 160 275 200 305 C240 275 235 230 210 210 C225 190 225 160 200 135 Z" fill="#FBCFE8" opacity="0.16" stroke="#FBCFE8" stroke-width="2"/>
          <line x1="200" y1="120" x2="200" y2="330" stroke="#FBCFE8" stroke-width="2"/>
          <line x1="150" y1="255" x2="265" y2="195" stroke="#FDE68A" stroke-width="2.5" stroke-linecap="round"/>
          <circle cx="200" cy="245" r="7" fill="#FBCFE8"/>
        """,
    },
]


def render_svg(book: dict) -> str:
    title = escape(book["title"])
    author = escape(book["author"])
    genre = escape(book["genre"].upper())
    # Split title into up to 2 lines if long
    words = title.split(" ")
    if len(words) > 3:
        mid = len(words) // 2
        line1 = " ".join(words[:mid])
        line2 = " ".join(words[mid:])
        title_svg = f"""
          <text x="200" y="90" text-anchor="middle" fill="#FAF7F2" font-family="Georgia, serif" font-size="26" font-weight="700">{line1}</text>
          <text x="200" y="122" text-anchor="middle" fill="#FAF7F2" font-family="Georgia, serif" font-size="26" font-weight="700">{line2}</text>
        """
    else:
        title_svg = f"""
          <text x="200" y="106" text-anchor="middle" fill="#FAF7F2" font-family="Georgia, serif" font-size="28" font-weight="700">{title}</text>
        """

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 560" width="400" height="560">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{book['bg1']}"/>
      <stop offset="100%" stop-color="{book['bg2']}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="{book['accent']}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="{book['accent']}" stop-opacity="0.05"/>
    </radialGradient>
  </defs>
  <rect width="400" height="560" rx="14" fill="url(#bg)"/>
  <rect x="18" y="18" width="364" height="524" rx="8" fill="none" stroke="{book['accent']}" stroke-width="1.2" opacity="0.45"/>
  <text x="200" y="52" text-anchor="middle" fill="{book['accent']}" font-family="system-ui, sans-serif" font-size="11" font-weight="600" letter-spacing="3">{genre}</text>
  {title_svg}
  <g>{book['motif']}</g>
  <line x1="120" y1="435" x2="280" y2="435" stroke="{book['accent']}" stroke-width="1" opacity="0.5"/>
  <text x="200" y="470" text-anchor="middle" fill="#FAF7F2" font-family="system-ui, sans-serif" font-size="15" font-weight="500" opacity="0.92">{author}</text>
  <text x="200" y="512" text-anchor="middle" fill="{book['accent']}" font-family="Georgia, serif" font-size="11" letter-spacing="2" opacity="0.7">ASMANJAS EDITION</text>
</svg>
"""


def main() -> None:
    COVERS_DIR.mkdir(parents=True, exist_ok=True)
    for book in BOOKS:
        out = COVERS_DIR / book["file"]
        out.write_text(render_svg(book), encoding="utf-8")
        print(f"Wrote {out}")


if __name__ == "__main__":
    main()
