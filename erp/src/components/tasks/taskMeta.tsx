import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

export type TaskStatus = "pending" | "in_progress" | "on_hold" | "completed" | "cancelled";
export type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface TaskUser {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
}

export interface TaskAssignee {
  user: TaskUser | null;
  role: string;
}

export interface TaskComment {
  _id: string;
  type: "comment" | "status_change";
  text?: string;
  fromStatus?: TaskStatus;
  toStatus?: TaskStatus;
  author?: { _id: string; name: string } | null;
  authorRole?: string;
  createdAt: string;
}

export interface Task {
  _id: string;
  title: string;
  description?: string;
  startDate: string;
  expectedEndDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  completedAt?: string;
  assignees: TaskAssignee[];
  comments?: TaskComment[];
  commentCount?: number;
  lastCommentAt?: string | null;
  createdBy?: { _id: string; name: string; email?: string };
  updatedBy?: { _id: string; name: string };
  createdAt: string;
  updatedAt: string;
}

// ── Labels ────────────────────────────────────────────────────────────────────

// Every franchise role except super admin (task creator) and beneficiary
export const ROLE_LABELS: Record<string, string> = {
  project_coordinator: "Project Coordinator",
  scheme_coordinator: "Scheme Coordinator",
  state_admin: "State Admin",
  district_admin: "District Admin",
  area_admin: "Area Admin",
  area_president: "Area President",
  unit_admin: "Unit Admin",
};
export const ASSIGNABLE_ROLES = Object.keys(ROLE_LABELS);

export const roleLabel = (role?: string) =>
  (role && ROLE_LABELS[role]) || (role === "super_admin" ? "Super Admin" : role?.replace(/_/g, " ") || "");

export const STATUS_META: Record<TaskStatus, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-slate-100 text-slate-700 border-slate-200" },
  in_progress: { label: "In Progress", className: "bg-blue-100 text-blue-700 border-blue-200" },
  on_hold: { label: "On Hold", className: "bg-amber-100 text-amber-700 border-amber-200" },
  completed: { label: "Completed", className: "bg-green-100 text-green-700 border-green-200" },
  cancelled: { label: "Cancelled", className: "bg-red-100 text-red-700 border-red-200" },
};
export const TASK_STATUSES = Object.keys(STATUS_META) as TaskStatus[];
// Assignees can move a task between these; cancelling is left to the super admin
export const ASSIGNEE_STATUSES: TaskStatus[] = ["pending", "in_progress", "on_hold", "completed"];

export const PRIORITY_META: Record<TaskPriority, { label: string; className: string }> = {
  low: { label: "Low", className: "bg-slate-50 text-slate-600 border-slate-200" },
  medium: { label: "Medium", className: "bg-sky-50 text-sky-700 border-sky-200" },
  high: { label: "High", className: "bg-orange-50 text-orange-700 border-orange-200" },
  urgent: { label: "Urgent", className: "bg-red-50 text-red-700 border-red-200" },
};
export const TASK_PRIORITIES = Object.keys(PRIORITY_META) as TaskPriority[];

// ── Helpers ───────────────────────────────────────────────────────────────────

export const formatDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "—";

export const formatDateTime = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
      })
    : "—";

// Open task whose expected end date has passed
export const isOverdue = (task: Pick<Task, "expectedEndDate" | "status">) => {
  if (task.status === "completed" || task.status === "cancelled") return false;
  const end = new Date(task.expectedEndDate);
  end.setHours(23, 59, 59, 999);
  return end.getTime() < Date.now();
};

// yyyy-mm-dd for <input type="date">, in local time
export const toDateInput = (value?: string | Date | null) => {
  if (!value) return "";
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function StatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  const meta = STATUS_META[status] || STATUS_META.pending;
  return (
    <Badge variant="outline" className={cn("text-xs font-medium", meta.className, className)}>
      {meta.label}
    </Badge>
  );
}

export function PriorityBadge({ priority, className }: { priority: TaskPriority; className?: string }) {
  const meta = PRIORITY_META[priority] || PRIORITY_META.medium;
  return (
    <Badge variant="outline" className={cn("text-xs font-medium", meta.className, className)}>
      {meta.label}
    </Badge>
  );
}
