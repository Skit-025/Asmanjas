import { Link } from "react-router-dom";

import logoImg from "../../assets/logo.png";

export function Footer() {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <footer className="relative border-t border-border bg-surface text-ink">
      {/* Subtle top accent line matching Asmanjas theme */}
      <div
        aria-hidden="true"
        className="h-[2px] w-full bg-gradient-to-r from-transparent via-accent/70 to-transparent"
      />

      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.4fr_auto] lg:items-start">
          {/* Column 1: Brand & Project Summary */}
          <div className="space-y-1.5">
            <Link to="/home" className="inline-flex items-center gap-2">
              <img
                src={logoImg}
                alt="Asmanjas logo"
                className="h-6 w-6 rounded object-cover"
              />
              <span className="font-serif text-base font-bold tracking-tight text-ink">
                Asmanjas
              </span>
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-accent"
              />
            </Link>
            <p className="text-xs font-medium text-accent">
              A creative space for writers and readers.
            </p>
            <p className="max-w-sm text-xs leading-relaxed text-ink-muted">
              Write books in a calm studio, keep an encrypted private diary,
              dictate on-device, and publish immutable editions.
            </p>
          </div>

          {/* Column 2: Navigation */}
          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink">
              Navigation
            </h4>
            <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-ink-muted">
              <li>
                <Link to="/home" className="hover:text-accent">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/library" className="hover:text-accent">
                  Library
                </Link>
              </li>
              <li>
                <Link to="/audiobooks" className="hover:text-accent">
                  Audiobooks
                </Link>
              </li>
              <li>
                <Link to="/dashboard" className="hover:text-accent">
                  Studio
                </Link>
              </li>
              <li>
                <Link to="/diary" className="hover:text-accent">
                  Diary
                </Link>
              </li>
              <li>
                <Link to="/plans" className="hover:text-accent">
                  Plans
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Platform Architecture */}
          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink">
              Platform Pillars
            </h4>
            <ul className="mt-2 space-y-1 text-xs text-ink-muted">
              <li>On-Device Whisper Dictation</li>
              <li>Fernet-Encrypted Private Diary</li>
              <li>Immutable Published Snapshots</li>
              <li>Opt-In AI Writing Assistant</li>
            </ul>
          </div>

          {/* Column 4: Back to Top & Copyright */}
          <div className="flex flex-col items-start gap-2 lg:items-end">
            <button
              type="button"
              onClick={scrollToTop}
              className="rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
            >
              ↑ Back to top
            </button>
            <p className="text-[11px] text-ink-muted">
              &copy; {new Date().getFullYear()} Asmanjas. All rights reserved.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
