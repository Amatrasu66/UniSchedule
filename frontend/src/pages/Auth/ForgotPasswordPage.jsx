import { useState } from "react";
import { Link } from "react-router";
import { LoaderCircle } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout.jsx";
import { supabase } from "@/lib/supabase.js";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    if (!supabase) {
      setError("Supabase authentication is not configured in this environment.");
      return;
    }

    setError("");
    setIsSubmitting(true);
    try {
      await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      setSubmitted(true);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="mb-7">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Reset your password
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Remembered it?{" "}
          <Link
            to="/login"
            className="font-medium text-[#14213D] underline underline-offset-4 hover:text-slate-900"
          >
            Back to Sign in
          </Link>
        </p>
      </div>

      {submitted ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-700 leading-relaxed">
            If an account exists for that email, a reset link has been sent.
          </div>
          <Link
            to="/login"
            className="inline-flex w-full h-11 items-center justify-center rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-medium transition"
          >
            Return to Sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="forgot-email" className="block text-sm font-medium text-slate-800 mb-1.5">
              Email
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="you@institution.edu"
              value={email}
              disabled={isSubmitting}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError("");
              }}
              className="w-full h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-none focus:ring-2 focus:ring-[#14213D]/20 focus:border-[#14213D] disabled:cursor-not-allowed disabled:bg-slate-50"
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
                Sending reset link…
              </>
            ) : (
              "Send reset link"
            )}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
