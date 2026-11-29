import { useState } from "react";

import { PasswordInput } from "@/components/auth/PasswordInput.jsx";
import { Page, Panel } from "@/components/layout/page.jsx";
import { Button } from "@/components/ui/button.jsx";
import { Label } from "@/components/ui/label.jsx";
import { FieldError, MutationFailure } from "@/components/feedback/mutation.jsx";
import { useAuth } from "@/hooks/use-auth.js";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import { isSupabaseConfigured, supabase } from "@/lib/supabase.js";
import { changePassword } from "@/services/api/auth.js";

function PasswordField({ id, label, help, value, onChange, fieldError, disabled }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="mt-1.5">
        <PasswordInput
          id={id}
          required
          minLength={8}
          autoComplete={id === "current_password" ? "current-password" : "new-password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          aria-describedby={fieldError ? `${id}-error` : undefined}
          showLabel={`Show ${label.toLowerCase()}`}
          hideLabel={`Hide ${label.toLowerCase()}`}
        />
      </div>
      {help ? <p className="mt-1 text-xs text-muted-foreground">{help}</p> : null}
      <FieldError id={`${id}-error`} message={fieldError} />
    </div>
  );
}

export function ChangePasswordPage() {
  const toast = useToast();
  const { user } = useAuth();
  const { execute, isSubmitting, error, fieldErrors } = useMutation(async ({
    currentPassword: cur,
    newPassword: nextPwd,
    confirmPassword: confirmPwd,
  }) => {
    if (isSupabaseConfigured()) {
      if (nextPwd.length < 8) {
        throw new Error("New password must be at least 8 characters.");
      }
      if (nextPwd !== confirmPwd) {
        throw new Error("New password and confirmation don't match.");
      }
      const { error: sbErr } = await supabase.auth.updateUser({ password: nextPwd });
      if (sbErr) {
        throw new Error(sbErr.message || "Could not update password.");
      }
      return { ok: true, message: "Password updated." };
    }
    return changePassword({
      currentPassword: cur,
      newPassword: nextPwd,
      confirmPassword: confirmPwd,
    });
  });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    const result = await execute({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (result.ok) {
      toast.success(result.data.message || "Password changed.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } else if (result.error) {
      toast.error(result.error.message || "Could not change password.");
    }
  }

  return (
    <Page
      title="Change Password"
      subtitle={user ? `Signed in as ${user.username}.` : "Update your sign-in password."}
    >
      <div className="max-w-[420px]">
        <Panel accent="steel" title="Update password">
          <form onSubmit={handleSubmit} className="space-y-4">
            <MutationFailure error={error} />
            <PasswordField
              id="current_password"
              label="Current password"
              value={currentPassword}
              onChange={setCurrentPassword}
              fieldError={fieldErrors.current_password}
              disabled={isSubmitting}
            />
            <PasswordField
              id="new_password"
              label="New password"
              help="At least 8 characters."
              value={newPassword}
              onChange={setNewPassword}
              fieldError={fieldErrors.new_password}
              disabled={isSubmitting}
            />
            <PasswordField
              id="confirm_password"
              label="Confirm new password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              fieldError={fieldErrors.confirm_password}
              disabled={isSubmitting}
            />
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Changing…" : "Change Password"}
            </Button>
          </form>
        </Panel>
      </div>
    </Page>
  );
}
