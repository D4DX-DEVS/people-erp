import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus, Search, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { tasks as tasksApi } from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import {
  ASSIGNABLE_ROLES, PRIORITY_META, ROLE_LABELS, STATUS_META, TASK_PRIORITIES, TASK_STATUSES,
  type Task, type TaskPriority, type TaskStatus, toDateInput,
} from "./taskMeta";

interface AssignableUser {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
  location?: string | null;
  assignments?: string[];
  // Currently assigned, but no longer holds this role (edit mode only)
  stale?: boolean;
}

interface AssigneeGroup {
  key: number;
  role: string;
  selected: string[];
  search: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Task to edit; omit to create */
  task?: Task | null;
  onSaved: (task: Task) => void;
}

let groupKey = 0;
const newGroup = (role = "", selected: string[] = []): AssigneeGroup => ({
  key: ++groupKey, role, selected, search: "",
});

export default function TaskFormDialog({ open, onOpenChange, task, onSaved }: Props) {
  const isEdit = !!task;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [expectedEndDate, setExpectedEndDate] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [status, setStatus] = useState<TaskStatus>("pending");
  const [groups, setGroups] = useState<AssigneeGroup[]>([newGroup()]);
  const [usersByRole, setUsersByRole] = useState<Record<string, AssignableUser[]>>({});
  const [loadingRoles, setLoadingRoles] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // User types whose users were already requested since the dialog opened
  const requestedRoles = useRef(new Set<string>());

  // Reset the form whenever it opens
  useEffect(() => {
    if (!open) return;
    setError(null);
    setUsersByRole({});
    setLoadingRoles({});
    requestedRoles.current = new Set();
    if (task) {
      setTitle(task.title);
      setDescription(task.description || "");
      setStartDate(toDateInput(task.startDate));
      setExpectedEndDate(toDateInput(task.expectedEndDate));
      setPriority(task.priority);
      setStatus(task.status);
      const byRole = new Map<string, string[]>();
      for (const a of task.assignees) {
        if (!a.user) continue;
        byRole.set(a.role, [...(byRole.get(a.role) || []), a.user._id]);
      }
      setGroups(byRole.size ? [...byRole].map(([role, ids]) => newGroup(role, ids)) : [newGroup()]);
    } else {
      setTitle("");
      setDescription("");
      setStartDate(toDateInput(new Date()));
      setExpectedEndDate("");
      setPriority("medium");
      setStatus("pending");
      setGroups([newGroup()]);
    }
  }, [open, task]);

  // Load the users of every chosen user type once
  const chosenRoles = groups.map((g) => g.role).filter(Boolean);
  useEffect(() => {
    if (!open) return;
    for (const role of chosenRoles) {
      if (requestedRoles.current.has(role)) continue;
      requestedRoles.current.add(role);
      setLoadingRoles((prev) => ({ ...prev, [role]: true }));
      tasksApi
        .getAssignableUsers(role)
        .then((res: any) => {
          const users: AssignableUser[] = res?.data?.users || [];
          // Keep current assignees who no longer hold the role visible, so they can be unticked
          const known = new Set(users.map((u) => u._id));
          const stale = (task?.assignees || [])
            .filter((a) => a.role === role && a.user && !known.has(a.user._id))
            .map((a) => ({ ...a.user!, stale: true }));
          setUsersByRole((prev) => ({ ...prev, [role]: [...users, ...stale] }));
        })
        .catch((e: any) => {
          toast({ title: "Could not load users", description: e?.message, variant: "destructive" });
          setUsersByRole((prev) => ({ ...prev, [role]: [] }));
        })
        .finally(() => setLoadingRoles((prev) => ({ ...prev, [role]: false })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task, chosenRoles.join(",")]);

  const updateGroup = (key: number, patch: Partial<AssigneeGroup>) =>
    setGroups((prev) => prev.map((g) => (g.key === key ? { ...g, ...patch } : g)));

  const toggleUser = (group: AssigneeGroup, userId: string, checked: boolean) =>
    updateGroup(group.key, {
      selected: checked
        ? [...group.selected, userId]
        : group.selected.filter((id) => id !== userId),
    });

  const totalSelected = useMemo(
    () => new Set(groups.flatMap((g) => (g.role ? g.selected : []))).size,
    [groups]
  );
  const canAddGroup = groups.length < ASSIGNABLE_ROLES.length && groups.every((g) => g.role);

  const handleSubmit = async () => {
    setError(null);
    if (!title.trim()) return setError("Task name is required");
    if (!startDate) return setError("Start date is required");
    if (!expectedEndDate) return setError("Expected end date is required");
    if (expectedEndDate < startDate) return setError("Expected end date cannot be before the start date");

    const assignees = groups.flatMap((g) =>
      g.role ? g.selected.map((user) => ({ user, role: g.role })) : []
    );
    if (assignees.length === 0) return setError("Select at least one user to assign the task to");

    const payload = {
      title: title.trim(),
      description: description.trim(),
      startDate,
      expectedEndDate,
      priority,
      status,
      assignees,
    };

    setSaving(true);
    try {
      const res: any = isEdit
        ? await tasksApi.update(task!._id, payload)
        : await tasksApi.create(payload);
      toast({ title: isEdit ? "Task updated" : "Task created" });
      onSaved(res.data.task);
      onOpenChange(false);
    } catch (e: any) {
      setError(e?.message || "Failed to save task");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Task" : "Add Task"}</DialogTitle>
          <DialogDescription>
            Choose who the task is for, then fill in the task details.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-6 pr-1">
          {/* ── Targeted users ─────────────────────────────────────────── */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold">Targeted Users</h3>
              </div>
              <Badge variant="secondary">{totalSelected} selected</Badge>
            </div>

            {groups.map((group, index) => {
              const users = group.role ? usersByRole[group.role] : undefined;
              const loading = group.role ? loadingRoles[group.role] || !users : false;
              const q = group.search.trim().toLowerCase();
              const visible = (users || []).filter((u) =>
                !q || [u.name, u.email, u.phone, u.location, ...(u.assignments || [])]
                  .some((v) => v && v.toLowerCase().includes(q))
              );
              const visibleIds = visible.map((u) => u._id);
              const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => group.selected.includes(id));
              const usedElsewhere = new Set(groups.filter((g) => g.key !== group.key).map((g) => g.role));

              return (
                <div key={group.key} className="rounded-lg border p-3 space-y-3">
                  <div className="flex items-end gap-2">
                    <div className="flex-1 space-y-1">
                      <Label className="text-xs text-muted-foreground">User Type {groups.length > 1 ? index + 1 : ""}</Label>
                      <Select
                        value={group.role}
                        onValueChange={(role) => updateGroup(group.key, { role, selected: [], search: "" })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select user type" />
                        </SelectTrigger>
                        <SelectContent>
                          {ASSIGNABLE_ROLES.filter((r) => !usedElsewhere.has(r)).map((r) => (
                            <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {groups.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setGroups((prev) => prev.filter((g) => g.key !== group.key))}
                        aria-label="Remove user type"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>

                  {group.role && (
                    loading ? (
                      <div className="flex items-center gap-2 py-6 justify-center text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading users…
                      </div>
                    ) : (users || []).length === 0 ? (
                      <p className="py-4 text-center text-sm text-muted-foreground">
                        No active {ROLE_LABELS[group.role]} users found.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                              className="pl-8 h-9"
                              placeholder={`Search ${ROLE_LABELS[group.role]} users…`}
                              value={group.search}
                              onChange={(e) => updateGroup(group.key, { search: e.target.value })}
                            />
                          </div>
                          <span className="text-xs text-muted-foreground whitespace-nowrap">
                            {group.selected.length} of {users!.length}
                          </span>
                        </div>

                        <div className="rounded-md border">
                          <label className="flex items-center gap-3 border-b bg-muted/40 px-3 py-2 text-sm font-medium cursor-pointer">
                            <Checkbox
                              checked={allVisibleSelected}
                              disabled={visibleIds.length === 0}
                              onCheckedChange={(checked) =>
                                updateGroup(group.key, {
                                  selected: checked
                                    ? [...new Set([...group.selected, ...visibleIds])]
                                    : group.selected.filter((id) => !visibleIds.includes(id)),
                                })
                              }
                            />
                            Select all{q ? " shown" : ""} ({visibleIds.length})
                          </label>
                          <div className="max-h-56 overflow-y-auto divide-y">
                            {visible.length === 0 ? (
                              <p className="px-3 py-4 text-center text-sm text-muted-foreground">No users match your search.</p>
                            ) : visible.map((u) => {
                              const detail = [
                                u.assignments?.length ? u.assignments.join(", ") : u.location,
                                u.phone,
                              ].filter(Boolean).join(" · ");
                              return (
                                <label
                                  key={u._id}
                                  className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-muted/40"
                                >
                                  <Checkbox
                                    checked={group.selected.includes(u._id)}
                                    onCheckedChange={(checked) => toggleUser(group, u._id, !!checked)}
                                  />
                                  <div className="min-w-0">
                                    <p className="font-medium truncate">
                                      {u.name}
                                      {u.stale && (
                                        <span className="ml-2 text-xs font-normal text-destructive">
                                          no longer holds this role
                                        </span>
                                      )}
                                    </p>
                                    {detail && <p className="text-xs text-muted-foreground truncate">{detail}</p>}
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )
                  )}
                </div>
              );
            })}

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canAddGroup}
              onClick={() => setGroups((prev) => [...prev, newGroup()])}
            >
              <Plus className="h-4 w-4 mr-1" /> Add another user type
            </Button>
          </section>

          {/* ── Task details ───────────────────────────────────────────── */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold">Task Details</h3>
            <div className="space-y-1">
              <Label htmlFor="task-title">Task Name *</Label>
              <Input
                id="task-title"
                value={title}
                maxLength={300}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Submit monthly progress update"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label htmlFor="task-start">Start Date *</Label>
                <Input id="task-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="task-end">Expected End Date *</Label>
                <Input
                  id="task-end"
                  type="date"
                  value={expectedEndDate}
                  min={startDate || undefined}
                  onChange={(e) => setExpectedEndDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Priority</Label>
                <Select value={priority} onValueChange={(v) => setPriority(v as TaskPriority)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TASK_PRIORITIES.map((p) => (
                      <SelectItem key={p} value={p}>{PRIORITY_META[p].label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Status</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TASK_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="task-desc">Description</Label>
              <Textarea
                id="task-desc"
                rows={5}
                maxLength={5000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What needs to be done, expected outcome, any instructions…"
              />
            </div>
          </section>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {isEdit ? "Save Changes" : "Create Task"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
