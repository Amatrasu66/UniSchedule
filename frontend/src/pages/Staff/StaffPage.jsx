import { useCallback, useEffect, useMemo, useState } from "react";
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
  const [pendingRoles, setPendingRoles] = useState({});
  const [busyId, setBusyId] = useState(null);

  const applyUsersList = useCallback((data) => {
    const list = Array.isArray(data?.users) ? data.users : [];
    setUsers(list);
    setPendingRoles((prev) => {
      const next = { ...prev };
      for (const item of list) {
        if (!next[item.id]) {
          next[item.id] = item.role || "viewer";
        }
      }
      return next;
    });
  }, []);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getAdminUsers();
      applyUsersList(data);
    } catch (err) {
      setError(err?.message || "Failed to load staff accounts.");
    } finally {
      setLoading(false);
    }
  }, [applyUsersList, isAdmin]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    getAdminUsers()
      .then((data) => {
        if (active) {
          setError(null);
          applyUsersList(data);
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
  }, [applyUsersList, isAdmin]);

  const pendingUsers = useMemo(
    () => users.filter((item) => !item.is_active),
    [users]
  );

  async function handleApprove(item) {
    const role = pendingRoles[item.id] || item.role || "viewer";
    setBusyId(item.id);
    try {
      const res = await updateAdminUser(item.id, { role, is_active: true });
      const updated = res?.user;
      if (updated) {
        setUsers((prev) => prev.map((u) => (u.id === item.id ? updated : u)));
      } else {
        await loadUsers();
      }
      toast.success(`Approved ${item.email} as ${role}.`);
    } catch (err) {
      toast.error(err?.message || "Could not approve user.");
    } finally {
      setBusyId(null);
    }
  }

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
              Only institution administrators can review pending sign-ups or
              modify staff roles.
            </p>
          </div>
        </Panel>
      </Page>
    );
  }

  return (
    <Page
      title="Staff"
      subtitle="Approve new sign-ups and manage staff roles."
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

        <Panel
          accent="brass"
          title={
            <span className="inline-flex items-center gap-2">
              <span>Pending Approvals</span>
              <Badge variant={pendingUsers.length > 0 ? "default" : "secondary"}>
                {pendingUsers.length}
              </Badge>
            </span>
          }
        >
          {loading && users.length === 0 ? (
            <p className="text-sm text-muted-foreground">Loading pending requests…</p>
          ) : pendingUsers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No accounts are waiting for approval.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {pendingUsers.map((item) => {
                const selectedRole = pendingRoles[item.id] || item.role || "viewer";
                const isBusy = busyId === item.id;
                return (
                  <div
                    key={item.id}
                    className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {item.full_name || item.email}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {item.email} · Requested {formatDate(item.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Assign role for ${item.email}`}
                        value={selectedRole}
                        disabled={isBusy}
                        onChange={(e) =>
                          setPendingRoles((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        className="h-9 rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      >
                        {ROLES.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleApprove(item)}
                      >
                        {isBusy ? "Approving…" : "Approve"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel accent="steel" title="All Staff">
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
