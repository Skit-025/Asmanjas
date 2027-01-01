import { Link, Navigate, useLocation } from "react-router-dom";

import { getGoogleOAuthUrl, GoogleIcon } from "../components/common/GoogleIcon";
import { useAuth } from "../context/AuthContext";

interface LocationState {
  from?: {
    pathname: string;
    search?: string;
  };
}

export function RegisterPage() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const redirectTo = state?.from
    ? `${state.from.pathname}${state.from.search ?? ""}`
    : "/dashboard";

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="rounded-2xl border border-border bg-surface p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">
          Verified Sign Up
        </p>
        <h1 className="mt-1 font-serif text-2xl font-semibold text-ink">
          Create your Asmanjas account
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          New accounts start with Google verification. After confirming your email,
          you will set your display name, nationality, and a password for future
          sign-ins.
        </p>

        <div className="mt-6">
          <a
            href={getGoogleOAuthUrl("signup")}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-bg px-4 py-3 text-sm font-semibold text-ink shadow-sm transition-all hover:border-accent/60 hover:bg-surface-muted active:scale-[0.98]"
          >
            <GoogleIcon className="h-5 w-5" />
            <span>Sign up with Google</span>
          </a>
        </div>

        <p className="mt-6 text-center text-sm text-ink-muted">
          Already have an account?{" "}
          <Link
            to="/login"
            state={state}
            className="font-medium text-accent hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
