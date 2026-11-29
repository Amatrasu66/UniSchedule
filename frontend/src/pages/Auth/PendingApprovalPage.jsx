import { useState } from "react";
import { Navigate } from "react-router";
import { LoaderCircle } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout.jsx";
import { useAuth } from "@/hooks/use-auth.js";

export function PendingApprovalPage() {
  const { status, pendingEmail, refresh, logout } = useAuth();
  const [checking, setChecking] = useState(false);

  if (status === "in") {
    return <Navigate to="/" replace />;
  }
  if (status === "out") {
    return <Navigate to="/login" replace />;
  }

  async function handleCheckStatus() {
    if (checking) return;
    setChecking(true);
    try {
      await refresh();
    } finally {
      setChecking(false);
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Account pending approval
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Your account{pendingEmail ? ` (${pendingEmail})` : ""} has been created and is waiting for
            an administrator to approve access and assign your role.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={handleCheckStatus}
            disabled={checking}
            className="w-full h-11 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-medium transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {checking ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Checking status…
              </>
            ) : (
              "Check status"
            )}
          </button>

          <button
            type="button"
            onClick={logout}
            disabled={checking}
            className="w-full h-11 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium transition cursor-pointer disabled:opacity-50"
          >
            Sign out
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
