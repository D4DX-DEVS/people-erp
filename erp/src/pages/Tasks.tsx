import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, CircleDot, ClipboardList, Edit, Eye,
  ListTodo, Loader2, MessageSquare, Plus, RefreshCw, Search, Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatsCard } from "@/components/ui/stats-card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { tasks as tasksApi } from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import TaskFormDialog from "@/components/tasks/TaskFormDialog";
import {
  ASSIGNABLE_ROLES, PRIORITY_META, PriorityBadge, ROLE_LABELS, STATUS_META, StatusBadge,
  TASK_PRIORITIES, TASK_STATUSES, type Task, formatDate, isOverdue, roleLabel,
} from "@/components/tasks/taskMeta";

const ALL = "all";
const PAGE_SIZE = 20;

interface Summary {
  total: number;
  overdue: number;
  pending: number;
  in_progress: number;
  on_hold: number;
  completed: number;
  cancelled: number;
}

export default function Tasks() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuper = !!(user?.isSuperAdmin || user?.role === "super_admin");

  const [rows, setRows] = useState<Task[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState(ALL);
  const [priority, setPriority] = useState(ALL);
  const [role, setRole] = useState(ALL);
  const [overdueOnly, setOverdueOnly] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      if (search === debouncedSearch) return;
      setDebouncedSearch(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // Any filter change goes back to the first page (set together, so only one fetch runs)
  const withPageReset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(1); };
  const onStatus = withPageReset(setStatus);
  const onPriority = withPageReset(setPriority);
  const onRole = withPageReset(setRole);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tasksApi.getAll({
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
        status: status !== ALL ? status : undefined,
        priority: priority !== ALL ? priority : undefined,
        role: role !== ALL ? role : undefined,
        overdue: overdueOnly || undefined,
      });
      setRows(res.data.tasks || []);
      setSummary(res.data.summary || null);
      setTotalPages(res.data.pagination?.totalPages || 1);
      setTotal(res.data.pagination?.total || 0);
    } catch (e: any) {
      toast({ title: "Could not load tasks", description: e?.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, status, priority, role, overdueOnly]);

  useEffect(() => { fetchTasks(); }, [fetchTasks]);

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await tasksApi.delete(deleting._id);
      toast({ title: "Task deleted" });
      setDeleting(null);
      fetchTasks();
    } catch (e: any) {
      toast({ title: "Could not delete task", description: e?.message, variant: "destructive" });
    } finally {
      setDeleteBusy(false);
    }
  };

  const filtersActive = !!search || status !== ALL || priority !== ALL || role !== ALL || overdueOnly;
  const clearFilters = () => {
    setSearch(""); setDebouncedSearch(""); setStatus(ALL); setPriority(ALL); setRole(ALL); setOverdueOnly(false); setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-bold">{isSuper ? "Task Management" : "My Tasks"}</h1>
          <p className="text-muted-foreground mt-1">
            {isSuper
              ? "Create tasks, assign them to coordinators and admins, and follow their progress"
              : "Tasks assigned to you. Open a task to update its status or add comments."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchTasks} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
          {isSuper && (
            <Button onClick={() => { setEditing(null); setFormOpen(true); }}>
              <Plus className="h-4 w-4 mr-1" /> Add Task
            </Button>
          )}
        </div>
      </div>

      {/* Summary */}
      {summary && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <StatsCard title="Total Tasks" value={summary.total} icon={ClipboardList} />
          <StatsCard title="Pending" value={summary.pending} icon={ListTodo} />
          <StatsCard title="In Progress" value={summary.in_progress} icon={CircleDot} />
          <StatsCard title="Completed" value={summary.completed} icon={CheckCircle2} />
          <StatsCard title="Overdue" value={summary.overdue} icon={AlertTriangle} description="Past expected end date" />
        </div>
      )}

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-8"
                placeholder="Search tasks by name or description…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select value={status} onValueChange={onStatus}>
              <SelectTrigger className="lg:w-40"><SelectValue placeholder="Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {TASK_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={priority} onValueChange={onPriority}>
              <SelectTrigger className="lg:w-36"><SelectValue placeholder="Priority" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All priorities</SelectItem>
                {TASK_PRIORITIES.map((p) => <SelectItem key={p} value={p}>{PRIORITY_META[p].label}</SelectItem>)}
              </SelectContent>
            </Select>
            {isSuper && (
              <Select value={role} onValueChange={onRole}>
                <SelectTrigger className="lg:w-48"><SelectValue placeholder="User type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All user types</SelectItem>
                  {ASSIGNABLE_ROLES.map((r) => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <Button
              variant={overdueOnly ? "default" : "outline"}
              onClick={() => { setOverdueOnly((v) => !v); setPage(1); }}
            >
              <AlertTriangle className="h-4 w-4 mr-1" /> Overdue
            </Button>
            {filtersActive && (
              <Button variant="ghost" onClick={clearFilters}>Clear</Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {loading && rows.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" /> Loading tasks…
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <ClipboardList className="h-10 w-10 text-muted-foreground/60" />
              <p className="font-medium">{filtersActive ? "No tasks match these filters" : "No tasks yet"}</p>
              <p className="text-sm text-muted-foreground">
                {isSuper
                  ? filtersActive ? "Try clearing the filters." : "Use “Add Task” to create the first one."
                  : filtersActive ? "Try clearing the filters." : "Tasks assigned to you will show up here."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[240px]">Task</TableHead>
                    <TableHead className="min-w-[200px]">Assignees</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="whitespace-nowrap">Start</TableHead>
                    <TableHead className="whitespace-nowrap">Expected End</TableHead>
                    <TableHead className="text-center"><MessageSquare className="h-4 w-4 inline" /></TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((task) => {
                    const overdue = isOverdue(task);
                    const people = task.assignees.filter((a) => a.user);
                    return (
                      <TableRow
                        key={task._id}
                        className="cursor-pointer"
                        onClick={() => navigate(`/tasks/${task._id}`)}
                      >
                        <TableCell>
                          <p className="font-medium">{task.title}</p>
                          {task.description && (
                            <p className="text-xs text-muted-foreground line-clamp-2 max-w-md">{task.description}</p>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="space-y-0.5">
                            {people.slice(0, 2).map((a) => (
                              <p key={a.user!._id} className="text-sm">
                                {a.user!.name}
                                <span className="text-xs text-muted-foreground"> · {roleLabel(a.role)}</span>
                              </p>
                            ))}
                            {people.length > 2 && (
                              <p className="text-xs text-muted-foreground">+{people.length - 2} more</p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell><PriorityBadge priority={task.priority} /></TableCell>
                        <TableCell><StatusBadge status={task.status} /></TableCell>
                        <TableCell className="whitespace-nowrap text-sm">{formatDate(task.startDate)}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          <span className={overdue ? "text-destructive font-medium" : ""}>
                            {formatDate(task.expectedEndDate)}
                          </span>
                          {overdue && <p className="text-xs text-destructive">Overdue</p>}
                        </TableCell>
                        <TableCell className="text-center text-sm">{task.commentCount ?? 0}</TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" title="View" onClick={() => navigate(`/tasks/${task._id}`)}>
                              <Eye className="h-4 w-4" />
                            </Button>
                            {isSuper && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="Edit"
                                  onClick={async () => {
                                    // The list row has no comments; edit from the full task
                                    try {
                                      const res: any = await tasksApi.getById(task._id);
                                      setEditing(res.data.task);
                                      setFormOpen(true);
                                    } catch (e: any) {
                                      toast({ title: "Could not open task", description: e?.message, variant: "destructive" });
                                    }
                                  }}
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="Delete"
                                  className="text-muted-foreground hover:text-destructive"
                                  onClick={() => setDeleting(task)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Page {page} of {totalPages} · {total} tasks</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-4 w-4" /> Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages || loading} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {isSuper && (
        <TaskFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          task={editing}
          onSaved={() => fetchTasks()}
        />
      )}

      <AlertDialog open={!!deleting} onOpenChange={(v) => !v && !deleteBusy && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this task?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.title}” and all its comments will be removed for every assignee. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleDelete(); }}
              disabled={deleteBusy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteBusy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
