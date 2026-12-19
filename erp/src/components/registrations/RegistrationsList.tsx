import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarCheck, ChevronLeft, ChevronRight, CircleCheck, FileSpreadsheet, ListFilter, Loader2, Mail, Phone, RotateCcw, Search,
  Trash2, UserCheck, UserPlus, Users, UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { FormQuestionFilters } from "@/components/filters/FormQuestionFilters";
import { useToast } from "@/hooks/use-toast";
import {
  eventRegistrations, type AdminRegistrationForm, type ApplicationQuestionField, type EventRegistrationEntry, type FormRules,
  type RegistrationCounts, type RegistrationListParams, type RegistrationStatus,
} from "@/lib/api";
import { STATUS_META, displayAnswer, formatWhen } from "@/lib/registrationForm";
import { cn } from "@/lib/utils";

const STATUSES = Object.keys(STATUS_META) as RegistrationStatus[];
const NO_RULES: FormRules = { match: "all", rules: [] };
/** Answer columns shown in the table; the rest are in the detail dialog and the export. */
const ANSWER_COLUMNS = 3;

const SORTS: { value: string; label: string; sort: string; order: "asc" | "desc" }[] = [
  { value: "newest", label: "Newest first", sort: "createdAt", order: "desc" },
  { value: "oldest", label: "Oldest first", sort: "createdAt", order: "asc" },
  { value: "number_asc", label: "Reg. No. (1 → 9)", sort: "registrationNumber", order: "asc" },
  { value: "number_desc", label: "Reg. No. (9 → 1)", sort: "registrationNumber", order: "desc" },
  { value: "name_asc", label: "Name (A → Z)", sort: "name", order: "asc" },
  { value: "name_desc", label: "Name (Z → A)", sort: "name", order: "desc" },
  { value: "status", label: "Status", sort: "status", order: "asc" },
];

interface Filters {
  status: string;
  source: string;
  q: string;
  from: string;
  to: string;
  sortKey: string;
}
const EMPTY_FILTERS: Filters = { status: "all", source: "all", q: "", from: "", to: "", sortKey: "newest" };

function StatusBadge({ status }: { status: RegistrationStatus }) {
  return <Badge variant="outline" className={STATUS_META[status].className}>{STATUS_META[status].label}</Badge>;
}

interface CountCardProps {
  label: string;
  value: number | string;
  icon: typeof Users;
  active?: boolean;
  tone?: string;
  onClick?: () => void;
}

/** Count card that doubles as a status filter. */
function CountCard({ label, value, icon: Icon, active, tone = "text-primary bg-primary/10", onClick }: CountCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        "flex items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors",
        onClick && "hover:border-primary/40 hover:bg-muted/40",
        active && "border-primary ring-2 ring-primary/15",
      )}
    >
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", tone)}><Icon className="h-4 w-4" /></span>
      <span className="min-w-0">
        <span className="block text-[11px] font-medium text-muted-foreground">{label}</span>
        <span className="block text-xl font-semibold leading-tight">{value}</span>
      </span>
    </button>
  );
}

interface Props {
  form: AdminRegistrationForm;
  questions: ApplicationQuestionField[];
  canWrite: boolean;
  canDelete: boolean;
  /** Counts changed (status edits, deletes): lets the page refresh its header */
  onCountsChange?: (counts: RegistrationCounts) => void;
}

export function RegistrationsList({ form, questions, canWrite, canDelete, onCountsChange }: Props) {
  const { toast } = useToast();
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [search, setSearch] = useState("");
  const [rules, setRules] = useState<FormRules>(NO_RULES);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const [rows, setRows] = useState<EventRegistrationEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [counts, setCounts] = useState<RegistrationCounts>(form.counts);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [detail, setDetail] = useState<EventRegistrationEntry | null>(null);
  const [notes, setNotes] = useState("");
  const [deleting, setDeleting] = useState<EventRegistrationEntry | null>(null);
  const countsChanged = useRef(onCountsChange);
  countsChanged.current = onCountsChange;

  // Search waits for a pause in typing
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === search.trim() ? f : { ...f, q: search.trim() })), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => setPage(1), [filters, rules, limit]);

  const params = useMemo<RegistrationListParams>(() => {
    const sort = SORTS.find((s) => s.value === filters.sortKey) || SORTS[0];
    return {
      page,
      limit,
      status: filters.status === "all" ? undefined : filters.status,
      source: filters.source === "all" ? undefined : filters.source,
      q: filters.q || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      sort: sort.sort,
      order: sort.order,
      formRules: rules.rules.length ? JSON.stringify(rules) : undefined,
    };
  }, [filters, rules, page, limit]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await eventRegistrations.registrations(form._id, params);
      if (res.data) {
        setRows(res.data.registrations);
        setTotal(res.data.pagination.total);
        setPages(Math.max(1, res.data.pagination.pages));
        setCounts(res.data.counts);
        countsChanged.current?.(res.data.counts);
      }
    } catch (e) {
      toast({ title: "Could not load registrations", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [form._id, params, toast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => setSelected(new Set()), [params]);

  const answerColumns = questions.slice(0, ANSWER_COLUMNS);
  const filtered = filters.status !== "all" || filters.source !== "all" || !!filters.q || !!filters.from || !!filters.to || rules.rules.length > 0;
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r._id));

  const setStatusFilter = (status: string) => setFilters((f) => ({ ...f, status: f.status === status ? "all" : status }));
  const resetFilters = () => { setFilters(EMPTY_FILTERS); setSearch(""); setRules(NO_RULES); };

  const toggleRow = (id: string, on: boolean) => setSelected((prev) => {
    const next = new Set(prev);
    if (on) next.add(id); else next.delete(id);
    return next;
  });

  const bulkStatus = async (status: RegistrationStatus) => {
    setBusy(true);
    try {
      const res = await eventRegistrations.bulkStatus(form._id, [...selected], status);
      toast({ title: `${res.data?.updated ?? 0} registration(s) marked ${STATUS_META[status].label.toLowerCase()}` });
      setSelected(new Set());
      load();
    } catch (e) {
      toast({ title: "Could not update", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const updateOne = async (reg: EventRegistrationEntry, data: { status?: RegistrationStatus; adminNotes?: string }) => {
    try {
      const res = await eventRegistrations.updateRegistration(reg._id, data);
      const saved = res.data?.registration;
      if (saved) {
        setRows((list) => list.map((r) => (r._id === saved._id ? saved : r)));
        if (detail?._id === saved._id) setDetail(saved);
      }
      toast({ title: data.status ? `Marked ${STATUS_META[data.status].label.toLowerCase()}` : "Notes saved" });
      if (data.status) load();
    } catch (e) {
      toast({ title: "Could not update", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await eventRegistrations.deleteRegistration(deleting._id);
      toast({ title: "Registration deleted" });
      setDeleting(null);
      setDetail(null);
      load();
    } catch (e) {
      toast({ title: "Could not delete", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await eventRegistrations.exportRegistrations(form._id, params);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const name = (form.title || form.event?.title || "event").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "event";
      a.href = url;
      a.download = `registrations-${name}-${new Date().toLocaleDateString("en-CA")}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast({ title: "Export failed", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  const openDetail = (reg: EventRegistrationEntry) => { setDetail(reg); setNotes(reg.adminNotes || ""); };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <CountCard label="Total registered" value={counts.total - counts.cancelled} icon={Users} active={filters.status === "active"} onClick={() => setStatusFilter("active")} />
        <CountCard label="New" value={counts.registered} icon={UserPlus} tone="bg-blue-100 text-blue-700" active={filters.status === "registered"} onClick={() => setStatusFilter("registered")} />
        <CountCard label="Confirmed" value={counts.confirmed} icon={UserCheck} tone="bg-violet-100 text-violet-700" active={filters.status === "confirmed"} onClick={() => setStatusFilter("confirmed")} />
        <CountCard label="Attended" value={counts.attended} icon={CircleCheck} tone="bg-emerald-100 text-emerald-700" active={filters.status === "attended"} onClick={() => setStatusFilter("attended")} />
        <CountCard label="Cancelled" value={counts.cancelled} icon={UserX} tone="bg-gray-100 text-gray-600" active={filters.status === "cancelled"} onClick={() => setStatusFilter("cancelled")} />
        {form.capacity > 0 ? (
          <CountCard label={`Seats left of ${form.capacity}`} value={Math.max(0, form.capacity - (counts.total - counts.cancelled))} icon={CalendarCheck} tone="bg-amber-100 text-amber-700" />
        ) : (
          <CountCard label="Registered today" value={counts.today} icon={CalendarCheck} tone="bg-amber-100 text-amber-700" />
        )}
      </div>

      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search name, mobile, email or Reg. No." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select value={filters.status} onValueChange={(status) => setFilters((f) => ({ ...f, status }))}>
              <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Not cancelled</SelectItem>
                {STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filters.sortKey} onValueChange={(sortKey) => setFilters((f) => ({ ...f, sortKey }))}>
              <SelectTrigger className="w-[170px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant={showAdvanced || rules.rules.length ? "secondary" : "outline"} onClick={() => setShowAdvanced((v) => !v)}>
              <ListFilter className="mr-2 h-4 w-4" />Filters
              {(rules.rules.length > 0 || filters.from || filters.to || filters.source !== "all") && (
                <Badge variant="secondary" className="ml-2 h-5 px-1.5">
                  {rules.rules.length + (filters.from || filters.to ? 1 : 0) + (filters.source !== "all" ? 1 : 0)}
                </Badge>
              )}
            </Button>
            {filtered && (
              <Button variant="ghost" onClick={resetFilters}><RotateCcw className="mr-2 h-4 w-4" />Reset</Button>
            )}
            <Button variant="outline" className="ml-auto" onClick={handleExport} disabled={exporting || total === 0}>
              {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-2 h-4 w-4" />}
              Export Excel{filtered ? ` (${total})` : ""}
            </Button>
          </div>

          {showAdvanced && (
            <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Registered from</Label>
                  <Input type="date" className="h-9 w-[160px]" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Registered to</Label>
                  <Input type="date" className="h-9 w-[160px]" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Added by</Label>
                  <Select value={filters.source} onValueChange={(source) => setFilters((f) => ({ ...f, source }))}>
                    <SelectTrigger className="h-9 w-[150px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Anyone</SelectItem>
                      <SelectItem value="website">Website form</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {questions.length > 0 ? (
                <FormQuestionFilters
                  questions={questions}
                  value={rules}
                  onApply={setRules}
                  emptyHint="Filter registrations by their answers to this form, e.g. a Yes/No question answered “Yes”."
                />
              ) : (
                <p className="text-xs text-muted-foreground">Add questions to the form to filter by their answers.</p>
              )}
            </div>
          )}

          {selected.size > 0 && canWrite && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
              <span className="font-medium">{selected.size} selected</span>
              <span className="text-muted-foreground">Mark as</span>
              {STATUSES.map((s) => (
                <Button key={s} size="sm" variant="outline" disabled={busy} onClick={() => bulkStatus(s)}>{STATUS_META[s].label}</Button>
              ))}
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>Clear</Button>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  {canWrite && (
                    <TableHead className="w-10">
                      <Checkbox
                        checked={allOnPage}
                        onCheckedChange={(on) => setSelected((prev) => {
                          const next = new Set(prev);
                          rows.forEach((r) => (on ? next.add(r._id) : next.delete(r._id)));
                          return next;
                        })}
                        aria-label="Select all on this page"
                      />
                    </TableHead>
                  )}
                  <TableHead className="w-16">No.</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Mobile</TableHead>
                  {answerColumns.map((q) => <TableHead key={q.key} className="max-w-[180px]">{q.label}</TableHead>)}
                  <TableHead>Status</TableHead>
                  <TableHead>Registered</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading && rows.length === 0 ? (
                  <TableRow><TableCell colSpan={6 + answerColumns.length} className="py-12 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" /></TableCell></TableRow>
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6 + answerColumns.length} className="py-12 text-center text-sm text-muted-foreground">
                      {filtered ? "No registrations match these filters." : "No registrations yet. Share the form's link to start taking them."}
                    </TableCell>
                  </TableRow>
                ) : rows.map((r) => (
                  <TableRow key={r._id} className={cn("cursor-pointer", loading && "opacity-60", r.status === "cancelled" && "text-muted-foreground")} onClick={() => openDetail(r)}>
                    {canWrite && (
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox checked={selected.has(r._id)} onCheckedChange={(on) => toggleRow(r._id, on === true)} aria-label={`Select ${r.name}`} />
                      </TableCell>
                    )}
                    <TableCell className="font-mono text-xs">{r.registrationNumber}</TableCell>
                    <TableCell>
                      <p className={cn("font-medium", r.status === "cancelled" && "line-through")}>{r.name}</p>
                      {r.email && <p className="text-xs text-muted-foreground">{r.email}</p>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{r.phone}</TableCell>
                    {answerColumns.map((q) => (
                      <TableCell key={q.key} className="max-w-[180px] truncate text-sm">{displayAnswer(r.answers?.[q.key]) || "—"}</TableCell>
                    ))}
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      {canWrite ? (
                        <Select value={r.status} onValueChange={(v) => updateOne(r, { status: v as RegistrationStatus })}>
                          <SelectTrigger className={cn("h-7 w-[120px] border text-xs", STATUS_META[r.status].className)}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      ) : <StatusBadge status={r.status} />}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{formatWhen(r.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>
              {total === 0 ? "0 registrations" : `${(page - 1) * limit + 1}–${Math.min(page * limit, total)} of ${total}`}
            </span>
            <div className="flex items-center gap-2">
              <Select value={String(limit)} onValueChange={(v) => setLimit(Number(v))}>
                <SelectTrigger className="h-8 w-[110px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[25, 50, 100].map((n) => <SelectItem key={n} value={String(n)}>{n} per page</SelectItem>)}
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon" className="h-8 w-8" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
              <span>Page {page} of {pages}</span>
              <Button variant="outline" size="icon" className="h-8 w-8" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  {detail.name}<StatusBadge status={detail.status} />
                </DialogTitle>
                <DialogDescription>
                  Reg. No. {detail.registrationNumber} · registered {formatWhen(detail.createdAt)}
                  {detail.source === "admin" ? " by an admin" : " on the website"}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" asChild><a href={`tel:${detail.phone}`}><Phone className="mr-2 h-4 w-4" />{detail.phone}</a></Button>
                  {detail.email && <Button variant="outline" size="sm" asChild><a href={`mailto:${detail.email}`}><Mail className="mr-2 h-4 w-4" />{detail.email}</a></Button>}
                </div>
                {questions.length > 0 && (
                  <dl className="divide-y rounded-lg border">
                    {questions.map((q) => (
                      <div key={q.key} className="grid gap-1 px-3 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-3">
                        <dt className="text-xs font-medium text-muted-foreground">{q.label}</dt>
                        <dd className="whitespace-pre-wrap break-words text-sm">{displayAnswer(detail.answers?.[q.key]) || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {canWrite && (
                  <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
                    <div className="space-y-1">
                      <Label className="text-xs">Status</Label>
                      <Select value={detail.status} onValueChange={(v) => updateOne(detail, { status: v as RegistrationStatus })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {detail.statusChangedBy?.name && detail.statusChangedAt && (
                        <p className="text-[11px] text-muted-foreground">by {detail.statusChangedBy.name}, {formatWhen(detail.statusChangedAt)}</p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Admin notes</Label>
                      <Textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Only admins see this" />
                      <div className="flex justify-end">
                        <Button size="sm" disabled={notes === (detail.adminNotes || "")} onClick={() => updateOne(detail, { adminNotes: notes })}>Save notes</Button>
                      </div>
                    </div>
                  </div>
                )}
                {!canWrite && detail.adminNotes && (
                  <p className="rounded-lg bg-muted/50 p-3 text-sm"><span className="font-medium">Notes: </span>{detail.adminNotes}</p>
                )}
                {canDelete && (
                  <div className="border-t pt-3">
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(detail)}>
                      <Trash2 className="mr-2 h-4 w-4" />Delete registration
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this registration?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting && <>Registration No. {deleting.registrationNumber} ({deleting.name}) will be deleted permanently. To keep a record, mark it <strong>Cancelled</strong> instead.</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
