import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { LoaderCircle } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout.jsx";
import { PasswordInput } from "@/components/auth/PasswordInput.jsx";
import { supabase } from "@/lib/supabase.js";

export function ResetPasswordPage() {
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(!supabase);

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (active && data?.session) {
        setRecoveryReady(true);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || session) {
        setRecoveryReady(true);
      }
    });

    return () => {
      active = false;
      sub?.subscription?.unsubscribe();
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!supabase) {
      setError("Supabase authentication is not configured in this environment.");
      return;
    }

    setError("");
    setIsSubmitting(true);
    try {
      const { error: sbErr } = await supabase.auth.updateUser({ password });
      if (sbErr) {
        setError(sbErr.message || "Could not update password.");
        return;
      }
      setSuccess(true);
      setTimeout(() => {
        navigate("/login", { replace: true });
      }, 1200);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="mb-7">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Set a new password
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Enter your new password below.
        </p>
      </div>

      {success ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">
            Password updated. Redirecting to Sign in…
          </div>
          <Link
            to="/login"
            className="inline-flex w-full h-11 items-center justify-center rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-medium transition"
          >
            Continue to Sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {!recoveryReady ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600">
              Open this page from your password reset email link to continue.
            </div>
          ) : null}

          <div>
            <label htmlFor="reset-password" className="block text-sm font-medium text-slate-800 mb-1.5">
              New password
            </label>
            <PasswordInput
              id="reset-password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              disabled={isSubmitting}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError("");
              }}
            />
          </div>

          <div>
            <label htmlFor="reset-confirm" className="block text-sm font-medium text-slate-800 mb-1.5">
              Confirm new password
            </label>
            <PasswordInput
              id="reset-confirm"
              autoComplete="new-password"
              placeholder="Re-enter your new password"
              value={confirmPassword}
              disabled={isSubmitting}
              showLabel="Show confirm password"
              hideLabel="Hide confirm password"
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (error) setError("");
              }}
            />
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-11 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-medium transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Updating password…
              </>
            ) : (
              "Update password"
            )}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
