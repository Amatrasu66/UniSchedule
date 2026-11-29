import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { LoaderCircle } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout.jsx";
import { PasswordInput } from "@/components/auth/PasswordInput.jsx";
import { useAuth } from "@/hooks/use-auth.js";

function safeNextPath(raw) {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

export function LoginPage() {
  const { status, login, authError } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = safeNextPath(searchParams.get("next") || "/");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (status === "in") {
    return <Navigate to={next} replace />;
  }
  if (status === "pending") {
    return <Navigate to="/pending-approval" replace />;
  }

  const displayError = error || authError;
  const loadingAuth = status === "loading";

  async function handleSignIn(e) {
    if (e) e.preventDefault();
    if (isSubmitting) return;

    const trimmed = email.trim();
    if (!trimmed || !password) {
      setError("Please enter both email and password.");
      return;
    }

    setError("");
    setIsSubmitting(true);

    try {
      const data = await login(trimmed, password, next);
      setPassword("");
      const target = safeNextPath(data?.redirect || next);
      navigate(target, { replace: true });
    } catch (err) {
      setError(err?.message || "Incorrect email or password.");
      setPassword("");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="mb-7">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Sign in</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          New to UniSchedule?{" "}
          <Link
            to="/signup"
            className="font-medium text-[#14213D] underline underline-offset-4 hover:text-slate-900"
          >
            Create an account
          </Link>
        </p>
      </div>

      <form onSubmit={handleSignIn} className="space-y-4" noValidate>
        <div>
          <label htmlFor="auth-email" className="block text-sm font-medium text-slate-800 mb-1.5">
            Email
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            autoFocus
            placeholder="you@institution.edu"
            value={email}
            disabled={isSubmitting || loadingAuth}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError("");
            }}
            className="w-full h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-none focus:ring-2 focus:ring-[#14213D]/20 focus:border-[#14213D] disabled:cursor-not-allowed disabled:bg-slate-50"
          />
        </div>

        <div>
          <label htmlFor="auth-password" className="block text-sm font-medium text-slate-800 mb-1.5">
            Password
          </label>
          <PasswordInput
            id="auth-password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            disabled={isSubmitting || loadingAuth}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError("");
            }}
          />
          <div className="mt-2">
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4"
            >
              Forgot password?
            </Link>
          </div>
        </div>

        {displayError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {displayError}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitting || loadingAuth}
          className="w-full h-11 mt-1 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-medium transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSubmitting ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Signing in…
            </>
          ) : (
            "Sign in"
          )}
        </button>
      </form>
    </AuthLayout>
  );
}
