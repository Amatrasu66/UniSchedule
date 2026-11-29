import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldAlert } from "lucide-react";

import { Page, Panel } from "@/components/layout/page.jsx";
import { Button } from "@/components/ui/button.jsx";
import { Badge } from "@/components/ui/badge.jsx";
import { useAuth } from "@/hooks/use-auth.js";
import { useToast } from "@/hooks/use-toast.js";
import { getAdminUsers, updateAdminUser } from "@/services/api/auth.js";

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

  if (!isAdmin) {
    return (
      <Page title="Staff" subtitle="Staff access and role management.">
        <Panel accent="crimson" title="Administrator access required">
          <div className="flex items-start gap-3 text-sm text-muted-foreground">
            <ShieldAlert className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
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
          <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      }
    >
      <div className="space-y-6">
        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-4">
            <span>{error}</span>
            <Button type="button" size="sm" variant="outline" onClick={loadUsers}>
              Retry
            </Button>
          </div>
        ) : null}

        <Panel accent="steel" title="Staff Accounts">
          {loading && users.length === 0 ? (
            <p className="text-sm text-muted-foreground">Loading staff accounts…</p>
          ) : users.length === 0 ? (
            <p className="text-sm text-muted-foreground">No staff accounts found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                    <th className="py-2.5 pr-4">User</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Role</th>
                    <th className="py-2.5 pr-4">Joined</th>
                    <th className="py-2.5 text-right">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((item) => {
                    const isSelf =
                      String(item.id) === String(user?.id) ||
                      (user?.email && item.email === user.email);
                    const isBusy = busyId === item.id;

                    return (
                      <tr key={item.id}>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-foreground">
                            {item.full_name || item.email}
                            {isSelf ? (
                              <span className="ml-1.5 text-xs text-muted-foreground">
                                (You)
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs text-muted-foreground">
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
                            className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
                          >
                            {ROLES.map((r) => (
                              <option key={r.value} value={r.value}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground whitespace-nowrap">
                          {formatDate(item.created_at)}
                        </td>
                        <td className="py-3 text-right">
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
    </Page>
  );
}
