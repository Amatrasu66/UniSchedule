import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldAlert, Trash2 } from "lucide-react";

import { Page, Panel } from "@/components/layout/page.jsx";
import { Badge } from "@/components/ui/badge.jsx";
import { Button } from "@/components/ui/button.jsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.jsx";
import { useAuth } from "@/hooks/use-auth.js";
import { useToast } from "@/hooks/use-toast.js";
import { deleteAdminUser, getAdminUsers, updateAdminUser } from "@/services/api/auth.js";

const ROLES = [
  { value: "viewer", label: "Viewer" },
  { value: "coordinator", label: "Coordinator" },
  { value: "admin", label: "Admin" },
];

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function StaffPage() {
  const { user, isAdmin } = useAuth();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(Boolean(isAdmin));
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getAdminUsers();
      setUsers(Array.isArray(data?.users) ? data.users : []);
    } catch (err) {
      setError(err?.message || "Failed to load staff accounts.");
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    getAdminUsers()
      .then((data) => {
        if (active) {
          setError(null);
          setUsers(Array.isArray(data?.users) ? data.users : []);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err?.message || "Failed to load staff accounts.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  async function handleRoleChange(item, nextRole) {
    setBusyId(item.id);
    try {
      const res = await updateAdminUser(item.id, { role: nextRole });
      const updated = res?.user;
      if (updated) {
        setUsers((prev) => prev.map((u) => (u.id === item.id ? updated : u)));
      } else {
        await loadUsers();
      }
      toast.success(`Updated ${item.email} role to ${nextRole}.`);
    } catch (err) {
      toast.error(err?.message || "Could not update role.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleActive(item) {
    const nextActive = !item.is_active;
    setBusyId(item.id);
    try {
      const res = await updateAdminUser(item.id, { is_active: nextActive });
      const updated = res?.user;
      if (updated) {
        setUsers((prev) => prev.map((u) => (u.id === item.id ? updated : u)));
      } else {
        await loadUsers();
      }
      toast.success(
        nextActive
          ? `Activated ${item.email}.`
          : `Deactivated ${item.email}.`
      );
    } catch (err) {
      toast.error(err?.message || "Could not update account status.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteAdminUser(deleteTarget.id);
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      toast.success(`Deleted ${deleteTarget.email}.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err?.message || "Could not delete user.");
    } finally {
      setIsDeleting(false);
    }
  }

  if (!isAdmin) {
    return (
      <Page title="Staff" subtitle="Staff access and role management.">
        <Panel title="Administrator access required">
          <div className="flex items-start gap-3 text-sm text-slate-600">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
            <p>
              Only institution administrators can manage staff roles and account
              access.
            </p>
          </div>
        </Panel>
      </Page>
    );
  }

  return (
    <Page
      title="Staff"
      subtitle="Manage staff roles and account access."
      actions={
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={loadUsers}
          disabled={loading}
        >
          <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      }
    >
      <div className="space-y-6">
        {error ? (
          <div className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span>{error}</span>
            <Button type="button" size="sm" variant="outline" onClick={loadUsers}>
              Retry
            </Button>
          </div>
        ) : null}

        <Panel title="Staff Accounts">
          {loading && users.length === 0 ? (
            <p className="text-sm text-slate-500">Loading staff accounts…</p>
          ) : users.length === 0 ? (
            <p className="text-sm text-slate-500">No staff accounts found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 pr-4">User</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Role</th>
                    <th className="py-2.5 pr-4">Joined</th>
                    <th className="py-2.5 text-right">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {users.map((item) => {
                    const isSelf =
                      String(item.id) === String(user?.id) ||
                      (user?.email && item.email === user.email);
                    const isBusy = busyId === item.id;

                    return (
                      <tr key={item.id}>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-slate-900">
                            {item.full_name || item.email}
                            {isSelf ? (
                              <span className="ml-1.5 text-xs text-slate-500">
                                (You)
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs text-slate-500">
                            {item.email}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant={item.is_active ? "secondary" : "outline"}>
                            {item.is_active ? "Active" : "Deactivated"}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            aria-label={`Role for ${item.email}`}
                            value={item.role}
                            disabled={isBusy || isSelf}
                            onChange={(e) => handleRoleChange(item, e.target.value)}
                            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F172A]/20 disabled:opacity-60"
                          >
                            {ROLES.map((r) => (
                              <option key={r.value} value={r.value}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 pr-4 text-xs whitespace-nowrap text-slate-500">
                          {formatDate(item.created_at)}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant={item.is_active ? "outline" : "default"}
                              disabled={isBusy || isSelf}
                              onClick={() => handleToggleActive(item)}
                              title={
                                isSelf
                                  ? "You cannot deactivate your own account"
                                  : undefined
                              }
                            >
                              {item.is_active ? "Deactivate" : "Activate"}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isBusy || isSelf}
                              onClick={() => setDeleteTarget(item)}
                              aria-label={`Delete ${item.email}`}
                              title={
                                isSelf
                                  ? "You cannot delete your own account"
                                  : `Delete ${item.email}`
                              }
                              className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete staff account</DialogTitle>
            <DialogDescription>
              This action is permanent and will remove{" "}
              <span className="font-medium text-slate-900">
                {deleteTarget?.full_name || deleteTarget?.email}
              </span>{" "}
              ({deleteTarget?.email}) from UniSchedule.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
            >
              {isDeleting ? "Deleting…" : "Delete user"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
