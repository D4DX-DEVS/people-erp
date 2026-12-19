import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2, ListTodo, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ToastAction } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";
import { tasks as tasksApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { PriorityBadge, StatusBadge, type Task, type TaskStatus, roleLabel } from "./taskMeta";

const LIMIT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// "Due today", "Due tomorrow", "Due in 4 days", "Overdue by 2 days"
const dueLabel = (expectedEndDate: string) => {
  const days = Math.round(
    (startOfDay(new Date(expectedEndDate)).getTime() - startOfDay(new Date()).getTime()) / DAY_MS
  );
  if (days < 0) return { text: `Overdue by ${-days} day${days === -1 ? "" : "s"}`, overdue: true };
  if (days === 0) return { text: "Due today", overdue: false, soon: true };
  if (days === 1) return { text: "Due tomorrow", overdue: false, soon: true };
  return { text: `Due in ${days} days`, overdue: false, soon: days <= 3 };
};

/**
 * Dashboard to-do card: the open tasks the user can see, soonest due first.
 * Assignees see their own tasks; the super admin sees all open tasks.
 * Ticking a task marks it completed (with Undo). Renders nothing for users
 * the tasks API does not serve.
 */
export default function TasksTodoWidget({ className }: { className?: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuper = !!(user?.isSuperAdmin || user?.role === "super_admin");

  const [items, setItems] = useState<Task[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [overdueCount, setOverdueCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res: any = await tasksApi.getAll({
        open: true, sortBy: "expectedEndDate", sortOrder: "asc", limit: LIMIT,
      });
      setItems(res.data.tasks || []);
      setOpenCount(res.data.pagination?.total || 0);
      setOverdueCount(res.data.summary?.overdue || 0);
    } catch {
      // Not a task role (or the API is unavailable): leave the dashboard as it was
      setHidden(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (task: Task, status: TaskStatus) => {
    setBusyId(task._id);
    try {
      await tasksApi.updateStatus(task._id, status);
      await load();
      return true;
    } catch (e: any) {
      toast({ title: "Could not update task", description: e?.message, variant: "destructive" });
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const complete = async (task: Task) => {
    const previous = task.status;
    if (!(await setStatus(task, "completed"))) return;
    toast({
      title: "Task completed",
      description: task.title,
      duration: 10000, // time to change your mind
      action: (
        <ToastAction altText="Undo" onClick={() => setStatus(task, previous)}>
          Undo
        </ToastAction>
      ),
    });
  };

  if (hidden) return null;

  return (
    <Card className={cn("transition-all duration-300", className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <ListTodo className="h-5 w-5 text-primary" />
            {isSuper ? "Open Tasks" : "My To-Do"}
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            {loading
              ? "Loading…"
              : `${openCount} open${overdueCount ? ` · ${overdueCount} overdue` : ""}${isSuper ? " across all assignees" : ""}`}
          </p>
        </div>
        <Button variant="ghost" size="sm" className="text-primary hover:text-primary" onClick={() => navigate("/tasks")}>
          View all
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading tasks…
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-8 text-center">
            <CheckCircle2 className="h-8 w-8 text-success" />
            <p className="font-medium">{isSuper ? "No open tasks" : "You're all caught up"}</p>
            <p className="text-xs text-muted-foreground">
              {isSuper ? "Tasks you assign will show up here until they are done." : "New tasks assigned to you will show up here."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60">
            {items.map((task) => {
              const due = dueLabel(task.expectedEndDate);
              const people = task.assignees.filter((a) => a.user);
              const busy = busyId === task._id;
              return (
                <div
                  key={task._id}
                  className="group flex cursor-pointer items-center gap-3 bg-card px-4 py-3 transition-colors hover:bg-primary/[0.035]"
                  onClick={() => navigate(`/tasks/${task._id}`)}
                >
                  <span onClick={(e) => e.stopPropagation()} className="flex h-5 w-5 shrink-0 items-center justify-center">
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    ) : (
                      <Checkbox
                        checked={false}
                        aria-label={`Mark "${task.title}" as completed`}
                        title="Mark as completed"
                        disabled={!!busyId}
                        onCheckedChange={() => complete(task)}
                      />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="truncate font-semibold">{task.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      <span className={cn(due.overdue && "font-medium text-destructive", due.soon && "font-medium text-warning")}>
                        {due.text}
                      </span>
                      {isSuper && people.length > 0 && (
                        <>
                          <span className="mx-1 text-border">•</span>
                          {people[0].user!.name}
                          {people.length > 1 ? ` +${people.length - 1}` : ` (${roleLabel(people[0].role)})`}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
                    <PriorityBadge priority={task.priority} />
                    <StatusBadge status={task.status} />
                  </div>
                  <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100 sm:block" />
                </div>
              );
            })}
          </div>
        )}
        {!loading && openCount > items.length && (
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Showing the {items.length} due soonest of {openCount} open tasks
          </p>
        )}
      </CardContent>
    </Card>
  );
}
