import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";

import { getErrorMessage } from "../api/client";
import { Button } from "../components/common/Button";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { COUNTRIES } from "../data/countries";

export function CompleteSignupPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { completeGoogleSignup, isAuthenticated } = useAuth();
  const { showToast } = useToast();

  const onboardingToken = searchParams.get("onboarding_token") ?? "";
  const verifiedEmail = searchParams.get("email") ?? "";
  const googleName = searchParams.get("name") ?? "";

  const [name, setName] = useState(googleName);
  const [nationalityQuery, setNationalityQuery] = useState("");
  const [selectedNationality, setSelectedNationality] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    nationality?: string;
    password?: string;
    confirmPassword?: string;
  }>({});

  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, []);

  // Filter nations by initial typed letters (prefix match first)
  const filteredCountries = useMemo(() => {
    const q = nationalityQuery.trim().toLowerCase();
    if (!q) {
      return COUNTRIES;
    }
    return COUNTRIES.filter((country) => country.toLowerCase().startsWith(q));
  }, [nationalityQuery]);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  if (!onboardingToken || !verifiedEmail) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <h1 className="font-serif text-2xl font-semibold text-ink">
            Google verification required
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Please verify your email with Google first to complete your account setup.
          </p>
          <div className="mt-6">
            <Link to="/register">
              <Button className="w-full">Go to Sign Up with Google</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const validate = (): boolean => {
    const errors: {
      name?: string;
      nationality?: string;
      password?: string;
      confirmPassword?: string;
    } = {};

    const trimmedName = name.trim();
    if (!trimmedName) {
      errors.name = "Please enter your name.";
    } else if (trimmedName.length > 120) {
      errors.name = "Name must be 120 characters or fewer.";
    }

    const nation = selectedNationality.trim() || nationalityQuery.trim();
    const validNation = COUNTRIES.find(
      (c) => c.toLowerCase() === nation.toLowerCase()
    );
    if (!validNation) {
      errors.nationality = "Please select a valid nation from the dropdown.";
    }

    if (/\s/.test(password)) {
      errors.password = "Password must not contain spaces.";
    } else if (password.length < 8) {
      errors.password = "Password must be at least 8 characters.";
    } else if (password.length > 128) {
      errors.password = "Password must be 128 characters or fewer.";
    } else if (!/[A-Z]/.test(password)) {
      errors.password = "Password must include at least 1 uppercase letter.";
    } else if (!/[a-z]/.test(password)) {
      errors.password = "Password must include at least 1 lowercase letter.";
    } else if (!/[0-9]/.test(password)) {
      errors.password = "Password must include at least 1 number.";
    } else if (!/[^A-Za-z0-9\s]/.test(password)) {
      errors.password = "Password must include at least 1 special character.";
    }

    if (confirmPassword !== password) {
      errors.confirmPassword = "Passwords do not match.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!validate()) {
      return;
    }

    const nationInput = (selectedNationality || nationalityQuery).trim();
    const matchedNation =
      COUNTRIES.find((c) => c.toLowerCase() === nationInput.toLowerCase()) ??
      nationInput;

    setSubmitting(true);
    try {
      await completeGoogleSignup({
        onboarding_token: onboardingToken,
        name: name.trim(),
        nationality: matchedNation,
        password,
      });
      showToast("Account setup complete. Welcome to Asmanjas!", "success");
      navigate("/dashboard", { replace: true });
    } catch (err) {
      const msg = getErrorMessage(err);
      setFormError(msg);
      showToast(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <div className="rounded-2xl border border-border bg-surface p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">
          Complete Your Profile
        </p>
        <h1 className="mt-1 font-serif text-2xl font-semibold text-ink">
          Finish setting up your account
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Your Google email is verified. Add your details and set a password for
          future email sign-ins.
        </p>

        {formError ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
          >
            {formError}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          {/* Name */}
          <div>
            <label
              htmlFor="onboard-name"
              className="block text-sm font-medium text-ink"
            >
              Full Name
            </label>
            <input
              id="onboard-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your pen name or full name"
              className="mt-1.5 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
              aria-invalid={Boolean(fieldErrors.name)}
            />
            {fieldErrors.name ? (
              <p className="mt-1 text-xs text-danger">{fieldErrors.name}</p>
            ) : null}
          </div>

          {/* Verified Google Email (Auto-filled & locked) */}
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="onboard-email"
                className="block text-sm font-medium text-ink"
              >
                Email
              </label>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                Verified by Google
              </span>
            </div>
            <input
              id="onboard-email"
              type="email"
              value={verifiedEmail}
              readOnly
              className="mt-1.5 w-full cursor-not-allowed rounded-lg border border-border bg-surface-muted px-3 py-2 text-sm text-ink-muted"
            />
          </div>

          {/* Nationality Searchable Dropdown (Filters by initial typed letters) */}
          <div ref={dropdownRef} className="relative">
            <label
              htmlFor="onboard-nationality"
              className="block text-sm font-medium text-ink"
            >
              Nationality
            </label>
            <input
              id="onboard-nationality"
              type="text"
              autoComplete="off"
              value={nationalityQuery}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setNationalityQuery(e.target.value);
                setSelectedNationality("");
                setDropdownOpen(true);
              }}
              placeholder="Type initial letters (e.g. Ind, Uni, Jap)..."
              className="mt-1.5 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
              aria-expanded={dropdownOpen}
              aria-invalid={Boolean(fieldErrors.nationality)}
            />

            {dropdownOpen ? (
              <ul
                role="listbox"
                aria-label="Select nationality"
                className="absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-border bg-surface py-1 shadow-xl"
              >
                {filteredCountries.length === 0 ? (
                  <li className="px-3 py-2 text-xs text-ink-muted">
                    No nation starts with "{nationalityQuery}"
                  </li>
                ) : (
                  filteredCountries.map((country) => (
                    <li key={country}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedNationality(country);
                          setNationalityQuery(country);
                          setDropdownOpen(false);
                          setFieldErrors((prev) => ({
                            ...prev,
                            nationality: undefined,
                          }));
                        }}
                        className={`w-full px-3 py-2 text-left text-sm transition-colors hover:bg-surface-muted ${
                          selectedNationality === country
                            ? "bg-accent/10 font-semibold text-accent"
                            : "text-ink"
                        }`}
                      >
                        {country}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            ) : null}

            {fieldErrors.nationality ? (
              <p className="mt-1 text-xs text-danger">{fieldErrors.nationality}</p>
            ) : null}
          </div>

          {/* Password for future email+password login */}
          <div>
            <label
              htmlFor="onboard-password"
              className="block text-sm font-medium text-ink"
            >
              Set Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="onboard-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="8+ chars, 1 upper, 1 lower, 1 number, 1 special"
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 pr-16 text-sm text-ink"
                aria-invalid={Boolean(fieldErrors.password)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs font-medium text-ink-muted hover:text-ink"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            {fieldErrors.password ? (
              <p className="mt-1 text-xs text-danger">{fieldErrors.password}</p>
            ) : null}
          </div>

          {/* Confirm Password */}
          <div>
            <label
              htmlFor="onboard-confirm-password"
              className="block text-sm font-medium text-ink"
            >
              Confirm Password
            </label>
            <input
              id="onboard-confirm-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              className="mt-1.5 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
            />
            {fieldErrors.confirmPassword ? (
              <p className="mt-1 text-xs text-danger">
                {fieldErrors.confirmPassword}
              </p>
            ) : null}
          </div>

          <Button
            type="submit"
            loading={submitting}
            className="w-full"
            size="lg"
          >
            Complete Sign Up
          </Button>
        </form>
      </div>
    </div>
  );
}
