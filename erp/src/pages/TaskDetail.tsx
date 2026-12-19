import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle, ArrowLeft, ArrowRight, CalendarDays, Edit, Loader2, MessageSquare, Send, Trash2, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { tasks as tasksApi } from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import TaskFormDialog from "@/components/tasks/TaskFormDialog";
import {
  ASSIGNEE_STATUSES, PriorityBadge, STATUS_META, StatusBadge, TASK_STATUSES,
  type Task, type TaskStatus, formatDate, formatDateTime, isOverdue, roleLabel,
} from "@/components/tasks/taskMeta";

const initials = (name?: string) =>
  (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

export default function TaskDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuper = !!(user?.isSuperAdmin || user?.role === "super_admin");

  const [task, setTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [newStatus, setNewStatus] = useState<TaskStatus | "">("");
  const [statusNote, setStatusNote] = useState("");
  const [statusBusy, setStatusBusy] = useState(false);

  const [comment, setComment] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res: any = await tasksApi.getById(id);
      setTask(res.data.task);
      setNotFound(false);
    } catch (e: any) {
      setNotFound(true);
      toast({ title: "Could not load task", description: e?.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const isAssignee = !!task?.assignees.some((a) => a.user?._id === user?.id);
  const canUpdateStatus = isSuper || (isAssignee && task?.status !== "cancelled");
  const statusOptions = (isSuper ? TASK_STATUSES : ASSIGNEE_STATUSES).filter((s) => s !== task?.status);

  const assigneesByRole = useMemo(() => {
    const map = new Map<string, NonNullable<Task["assignees"][number]["user"]>[]>();
    for (const a of task?.assignees || []) {
      if (!a.user) continue;
      map.set(a.role, [...(map.get(a.role) || []), a.user]);
    }
    return [...map];
  }, [task]);

  const timeline = useMemo(() => [...(task?.comments || [])].reverse(), [task]);
  const commentCount = (task?.comments || []).filter((c) => c.type === "comment").length;

  const handleStatusUpdate = async () => {
    if (!task || !newStatus) return;
    setStatusBusy(true);
    try {
      const res: any = await tasksApi.updateStatus(task._id, newStatus, statusNote.trim() || undefined);
      setTask(res.data.task);
      setNewStatus("");
      setStatusNote("");
      toast({ title: `Status changed to ${STATUS_META[newStatus].label}` });
    } catch (e: any) {
      toast({ title: "Could not update status", description: e?.message, variant: "destructive" });
    } finally {
      setStatusBusy(false);
    }
  };

  const handleAddComment = async () => {
    if (!task || !comment.trim()) return;
    setCommentBusy(true);
    try {
      const res: any = await tasksApi.addComment(task._id, comment.trim());
      setTask(res.data.task);
      setComment("");
    } catch (e: any) {
      toast({ title: "Could not add comment", description: e?.message, variant: "destructive" });
    } finally {
      setCommentBusy(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!task) return;
    setDeletingCommentId(commentId);
    try {
      const res: any = await tasksApi.deleteComment(task._id, commentId);
      setTask(res.data.task);
    } catch (e: any) {
      toast({ title: "Could not delete comment", description: e?.message, variant: "destructive" });
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handleDeleteTask = async () => {
    if (!task) return;
    setDeleteBusy(true);
    try {
      await tasksApi.delete(task._id);
      toast({ title: "Task deleted" });
      navigate("/tasks");
    } catch (e: any) {
      toast({ title: "Could not delete task", description: e?.message, variant: "destructive" });
      setDeleteBusy(false);
    }
  };

  if (loading && !task) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading task…
      </div>
    );
  }

  if (!task || notFound) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => navigate("/tasks")}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to tasks
        </Button>
        <Card>
          <CardContent className="py-16 text-center">
            <p className="font-medium">Task not found</p>
            <p className="text-sm text-muted-foreground">It may have been deleted, or it is not assigned to you.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const overdue = isOverdue(task);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-3">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => navigate("/tasks")}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to tasks
        </Button>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2 min-w-0">
            <h1 className="text-xl font-bold break-words">{task.title}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={task.status} />
              <PriorityBadge priority={task.priority} />
              {overdue && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
                  <AlertTriangle className="h-3.5 w-3.5" /> Overdue
                </span>
              )}
            </div>
          </div>
          {isSuper && (
            <div className="flex gap-2 shrink-0">
              <Button variant="outline" onClick={() => setFormOpen(true)}>
                <Edit className="h-4 w-4 mr-1" /> Edit
              </Button>
              <Button
                variant="outline"
                className="text-destructive hover:text-destructive"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4 mr-1" /> Delete
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* ── Main column ─────────────────────────────────────────────── */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Description</CardTitle>
            </CardHeader>
            <CardContent>
              {task.description ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{task.description}</p>
              ) : (
                <p className="text-sm text-muted-foreground">No description.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <MessageSquare className="h-4 w-4" /> Comments & Activity
                <span className="text-sm font-normal text-muted-foreground">({commentCount} comment{commentCount === 1 ? "" : "s"})</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* New comment */}
              {(isSuper || isAssignee) && (
                <div className="space-y-2">
                  <Textarea
                    rows={3}
                    maxLength={5000}
                    placeholder="Write a comment or progress update…"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleAddComment();
                    }}
                  />
                  <div className="flex justify-end">
                    <Button size="sm" onClick={handleAddComment} disabled={commentBusy || !comment.trim()}>
                      {commentBusy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Send className="h-4 w-4 mr-1" />}
                      Add Comment
                    </Button>
                  </div>
                </div>
              )}

              <Separator />

              {timeline.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No comments yet.</p>
              ) : (
                <ol className="space-y-4">
                  {timeline.map((c) => {
                    const mine = c.author?._id === user?.id;
                    if (c.type === "status_change") {
                      return (
                        <li key={c._id} className="flex gap-3">
                          <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                            <ArrowRight className="h-4 w-4 text-muted-foreground" />
                          </div>
                          <div className="min-w-0 flex-1 text-sm">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium">{c.author?.name || "Someone"}</span>
                              <span className="text-muted-foreground">changed status</span>
                              {c.fromStatus && <StatusBadge status={c.fromStatus} />}
                              <ArrowRight className="h-3 w-3 text-muted-foreground" />
                              {c.toStatus && <StatusBadge status={c.toStatus} />}
                            </div>
                            {c.text && <p className="mt-1 whitespace-pre-wrap rounded-md bg-muted/50 px-3 py-2">{c.text}</p>}
                            <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(c.createdAt)}</p>
                          </div>
                        </li>
                      );
                    }
                    return (
                      <li key={c._id} className="flex gap-3">
                        <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                          {initials(c.author?.name)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm">
                              <span className="font-medium">{c.author?.name || "Unknown user"}</span>
                              {c.authorRole && (
                                <span className="text-xs text-muted-foreground"> · {roleLabel(c.authorRole)}</span>
                              )}
                            </p>
                            {(isSuper || mine) && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                title="Delete comment"
                                disabled={deletingCommentId === c._id}
                                onClick={() => handleDeleteComment(c._id)}
                              >
                                {deletingCommentId === c._id
                                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  : <Trash2 className="h-3.5 w-3.5" />}
                              </Button>
                            )}
                          </div>
                          <p className="mt-1 whitespace-pre-wrap break-words rounded-md border bg-card px-3 py-2 text-sm">{c.text}</p>
                          <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(c.createdAt)}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ── Side column ─────────────────────────────────────────────── */}
        <div className="space-y-6">
          {canUpdateStatus && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Update Status</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">New status</Label>
                  <Select value={newStatus} onValueChange={(v) => setNewStatus(v as TaskStatus)}>
                    <SelectTrigger><SelectValue placeholder={`Currently ${STATUS_META[task.status].label}`} /></SelectTrigger>
                    <SelectContent>
                      {statusOptions.map((s) => (
                        <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Note (optional)</Label>
                  <Textarea
                    rows={2}
                    maxLength={5000}
                    placeholder="Why is the status changing?"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                  />
                </div>
                <Button className="w-full" onClick={handleStatusUpdate} disabled={!newStatus || statusBusy}>
                  {statusBusy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Update Status
                </Button>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarDays className="h-4 w-4" /> Details
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Start Date</dt>
                  <dd className="font-medium">{formatDate(task.startDate)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Expected End</dt>
                  <dd className={overdue ? "font-medium text-destructive" : "font-medium"}>{formatDate(task.expectedEndDate)}</dd>
                </div>
                {task.completedAt && (
                  <div>
                    <dt className="text-xs text-muted-foreground">Completed On</dt>
                    <dd className="font-medium">{formatDate(task.completedAt)}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-muted-foreground">Created By</dt>
                  <dd className="font-medium">{task.createdBy?.name || "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Created On</dt>
                  <dd className="font-medium">{formatDate(task.createdAt)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Last Updated</dt>
                  <dd className="font-medium">{formatDateTime(task.updatedAt)}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="h-4 w-4" /> Assignees
                <span className="text-sm font-normal text-muted-foreground">({task.assignees.filter((a) => a.user).length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {assigneesByRole.map(([role, people]) => (
                <div key={role} className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{roleLabel(role)}</p>
                  <ul className="space-y-2">
                    {people.map((p) => (
                      <li key={p._id} className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold">
                          {initials(p.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {p.name}{p._id === user?.id && <span className="text-xs text-muted-foreground"> (you)</span>}
                          </p>
                          {(p.phone || p.email) && (
                            <p className="text-xs text-muted-foreground truncate">{p.phone || p.email}</p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      {isSuper && (
        <TaskFormDialog open={formOpen} onOpenChange={setFormOpen} task={task} onSaved={setTask} />
      )}

      <AlertDialog open={confirmDelete} onOpenChange={(v) => !deleteBusy && setConfirmDelete(v)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this task?</AlertDialogTitle>
            <AlertDialogDescription>
              “{task.title}” and all its comments will be removed for every assignee. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleDeleteTask(); }}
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
