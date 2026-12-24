import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";

import logoImg from "../../assets/logo.png";
import { useAdminAttentionCountQuery } from "../../api/publishing";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { Button } from "../common/Button";

export function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const attentionQuery = useAdminAttentionCountQuery(
    Boolean(isAuthenticated && user?.role === "admin")
  );
  const adminPendingCount = attentionQuery.data?.total_pending ?? 0;

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium transition-colors ${
      isActive ? "text-accent" : "text-ink-muted hover:text-ink"
    }`;

  const handleLogout = () => {
    setMobileOpen(false);
    logout();
    navigate("/login");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          to="/home"
          onClick={() => setMobileOpen(false)}
          className="flex min-w-0 items-center gap-2.5"
        >
          <img
            src={logoImg}
            alt="Asmanjas logo"
            className="h-9 w-9 shrink-0 rounded-lg border border-border object-cover shadow-sm"
          />
          <div className="flex min-w-0 flex-col">
            <span className="font-serif text-xl font-bold leading-none tracking-tight text-ink">
              Asmanjas
            </span>
            <span className="mt-0.5 hidden text-[11px] text-ink-muted sm:block">
              A creative space for writers and readers.
            </span>
          </div>
        </Link>

        {/* Mobile Controls */}
        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            className="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-border/60"
          >
            {theme === "light" ? "Dark" : "Light"}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-muted p-2 text-ink hover:bg-border/60"
          >
            {mobileOpen ? (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            )}
          </button>
        </div>

        {/* Desktop Navigation */}
        <nav
          aria-label="Main navigation"
          className="hidden flex-wrap items-center gap-4 md:flex lg:gap-5"
        >
          <NavLink to="/home" className={linkClass}>
            Home
          </NavLink>
          <NavLink to="/library" className={linkClass}>
            Library
          </NavLink>
          <NavLink to="/audiobooks" className={linkClass}>
            Audiobooks
          </NavLink>
          <NavLink to="/plans" className={linkClass}>
            Plans
          </NavLink>
          {isAuthenticated ? (
            <>
              <NavLink to="/dashboard" className={linkClass}>
                Studio
              </NavLink>
              <NavLink
                to="/music"
                title="Music Library"
                aria-label="Music Library"
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 text-sm font-medium transition-colors ${
                    isActive ? "text-accent" : "text-ink-muted hover:text-ink"
                  }`
                }
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                  <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                </svg>
                <span>Music</span>
              </NavLink>
              <NavLink to="/diary" className={linkClass}>
                Diary
              </NavLink>
            </>
          ) : null}
          {user?.role === "admin" ? (
            <NavLink to="/admin" className={linkClass}>
              <span className="inline-flex items-center gap-1.5">
                Admin
                {adminPendingCount > 0 ? (
                  <span
                    aria-label={`${adminPendingCount} items awaiting admin attention`}
                    title={`${adminPendingCount} pending admin item${adminPendingCount === 1 ? "" : "s"}`}
                    className="inline-block h-2 w-2 rounded-full bg-red-500 ring-2 ring-surface animate-pulse"
                  />
                ) : null}
              </span>
            </NavLink>
          ) : null}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            className="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-border/60"
          >
            {theme === "light" ? "Dark" : "Light"}
          </button>

          {isAuthenticated && user ? (
            <div className="flex items-center gap-2">
              <NavLink
                to="/profile"
                className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-ink hover:bg-surface-muted"
              >
                {user.name}
              </NavLink>
              <Button variant="ghost" size="sm" onClick={handleLogout}>
                Sign out
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/login">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link to="/register">
                <Button variant="primary" size="sm">
                  Get started
                </Button>
              </Link>
            </div>
          )}
        </nav>
      </div>

      {/* Mobile Collapsible Navigation */}
      {mobileOpen ? (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-border bg-surface px-4 py-3 md:hidden"
        >
          <div className="flex flex-col gap-2">
            <NavLink
              to="/home"
              onClick={() => setMobileOpen(false)}
              className={linkClass}
            >
              Home
            </NavLink>
            <NavLink
              to="/library"
              onClick={() => setMobileOpen(false)}
              className={linkClass}
            >
              Library
            </NavLink>
            <NavLink
              to="/audiobooks"
              onClick={() => setMobileOpen(false)}
              className={linkClass}
            >
              Audiobooks
            </NavLink>
            <NavLink
              to="/plans"
              onClick={() => setMobileOpen(false)}
              className={linkClass}
            >
              Plans
            </NavLink>
            {isAuthenticated ? (
              <>
                <NavLink
                  to="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className={linkClass}
                >
                  Studio
                </NavLink>
                <NavLink
                  to="/music"
                  onClick={() => setMobileOpen(false)}
                  className={linkClass}
                >
                  Music
                </NavLink>
                <NavLink
                  to="/diary"
                  onClick={() => setMobileOpen(false)}
                  className={linkClass}
                >
                  Diary
                </NavLink>
              </>
            ) : null}
            {user?.role === "admin" ? (
              <NavLink
                to="/admin"
                onClick={() => setMobileOpen(false)}
                className={linkClass}
              >
                <span className="inline-flex items-center gap-1.5">
                  Admin
                  {adminPendingCount > 0 ? (
                    <span
                      aria-label={`${adminPendingCount} items awaiting admin attention`}
                      className="inline-block h-2 w-2 rounded-full bg-red-500 ring-2 ring-surface"
                    />
                  ) : null}
                </span>
              </NavLink>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
              {isAuthenticated && user ? (
                <>
                  <NavLink
                    to="/profile"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink"
                  >
                    {user.name}
                  </NavLink>
                  <Button variant="ghost" size="sm" onClick={handleLogout}>
                    Sign out
                  </Button>
                </>
              ) : (
                <>
                  <Link to="/login" onClick={() => setMobileOpen(false)}>
                    <Button variant="ghost" size="sm">
                      Sign in
                    </Button>
                  </Link>
                  <Link to="/register" onClick={() => setMobileOpen(false)}>
                    <Button variant="primary" size="sm">
                      Get started
                    </Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
