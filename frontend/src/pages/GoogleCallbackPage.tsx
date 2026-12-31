import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { Button } from "../components/common/Button";
import { Spinner } from "../components/common/Spinner";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export function GoogleCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { loginWithToken } = useAuth();
  const { showToast } = useToast();
  const [error, setError] = useState<string | null>(null);
  const handledTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const token = searchParams.get("token");
    const err = searchParams.get("error");
    if (err) {
      setError(err);
      return;
    }
    if (!token) {
      setError("Missing authentication token from Google sign-in.");
      return;
    }
    if (handledTokenRef.current === token) {
      return;
    }
    handledTokenRef.current = token;
    void loginWithToken(token)
      .then(() => {
        showToast("Signed in with Google.", "success");
        navigate("/dashboard", { replace: true });
      })
      .catch(() => {
        setError("Failed to verify your session. Please sign in again.");
      });
  }, [searchParams, loginWithToken, navigate, showToast]);

  if (error) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <h1 className="font-serif text-2xl font-semibold text-ink">
            Google Sign-In Failed
          </h1>
          <p className="mt-2 text-sm text-danger">{error}</p>
          <div className="mt-6">
            <Link to="/login">
              <Button className="w-full">Back to Sign In</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner size="lg" label="Completing Google sign-in..." />
    </div>
  );
}
