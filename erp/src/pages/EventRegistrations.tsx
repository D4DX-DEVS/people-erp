import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  CalendarCheck, CalendarDays, ClipboardList, Copy, ExternalLink, Loader2, MapPin, Plus, Search, Trash2, UserPlus, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { StatsCard } from "@/components/ui/stats-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useRBAC } from "@/hooks/useRBAC";
import { eventRegistrations, type AdminRegistrationForm, type RegistrationEventOption, type RegistrationFormState } from "@/lib/api";
import { STATE_META, formatWhen, registerPath } from "@/lib/registrationForm";
import { cn } from "@/lib/utils";

const NO_COPY = "__none__";
type SortKey = "eventDate" | "newest" | "registrations";

const formTitle = (f: AdminRegistrationForm) => f.title || f.event?.title || "Deleted event";

/**
 * Event Registrations: one registration form per event (replacing the Google
 * Forms used so far). Lists every form with its counts; each opens to its
 * registrations, form builder and settings.
 */
export default function EventRegistrations() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();
  const { hasAnyPermission } = useRBAC();
  const canWrite = hasAnyPermission(["website.write", "news.write"]);
  const canDelete = hasAnyPermission(["website.delete", "news.delete"]);

  const [forms, setForms] = useState<AdminRegistrationForm[]>([]);
  const [events, setEvents] = useState<RegistrationEventOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState<"all" | RegistrationFormState>("all");
  const [sort, setSort] = useState<SortKey>("eventDate");

  const [createOpen, setCreateOpen] = useState(false);
  const [newEvent, setNewEvent] = useState("");
  const [copyFrom, setCopyFrom] = useState(NO_COPY);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AdminRegistrationForm | null>(null);

  const load = useCallback(async () => {
    try {
      const [formsRes, eventsRes] = await Promise.all([eventRegistrations.forms(), eventRegistrations.events()]);
      setForms(formsRes.data?.forms || []);
      setEvents(eventsRes.data?.events || []);
      return eventsRes.data?.events || [];
    } catch (e) {
      toast({ title: "Could not load registration forms", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
      return [];
    } finally {
      setLoading(false);
    }
  }, [toast]);

  // Arriving from News & Events (?event=<id>): open that event's form, or offer to make one
  useEffect(() => {
    load().then((list) => {
      const eventId = searchParams.get("event");
      if (!eventId) return;
      const match = list.find((e) => e._id === eventId);
      if (match?.formId) {
        navigate(`/event-registrations/${match.formId}`, { replace: true });
      } else if (match && canWrite) {
        setNewEvent(match._id);
        setCreateOpen(true);
        setSearchParams({}, { replace: true });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const freeEvents = useMemo(() => events.filter((e) => !e.formId), [events]);

  const totals = useMemo(() => {
    const sum = (k: "total" | "cancelled" | "today") => forms.reduce((n, f) => n + (f.counts?.[k] || 0), 0);
    return {
      forms: forms.length,
      open: forms.filter((f) => f.state === "open").length,
      registrations: sum("total") - sum("cancelled"),
      cancelled: sum("cancelled"),
      today: sum("today"),
    };
  }, [forms]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = forms.filter((f) =>
      (stateFilter === "all" || f.state === stateFilter)
      && (!q || formTitle(f).toLowerCase().includes(q) || (f.venue || "").toLowerCase().includes(q)));
    const time = (v?: string | null) => (v ? new Date(v).getTime() : 0);
    return [...list].sort((a, b) => {
      if (sort === "registrations") return (b.counts.total - b.counts.cancelled) - (a.counts.total - a.counts.cancelled);
      if (sort === "newest") return time(b.createdAt) - time(a.createdAt);
      return time(b.eventDate || b.event?.publishDate) - time(a.eventDate || a.event?.publishDate);
    });
  }, [forms, search, stateFilter, sort]);

  const copyLink = async (f: AdminRegistrationForm) => {
    if (!f.event) return;
    const url = `${window.location.origin}${registerPath(f.event._id)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied", description: url });
    } catch {
      toast({ title: "Registration link", description: url });
    }
  };

  const handleCreate = async () => {
    if (!newEvent) return;
    setCreating(true);
    try {
      const res = await eventRegistrations.createForm(newEvent, copyFrom === NO_COPY ? undefined : copyFrom);
      const id = res.data?.form._id;
      toast({ title: "Registration form created", description: "Add your questions, then switch it on in Settings." });
      setCreateOpen(false);
      if (id) navigate(`/event-registrations/${id}?tab=form`);
    } catch (e) {
      const existing = (e as { data?: { formId?: string } }).data?.formId;
      if (existing) navigate(`/event-registrations/${existing}`);
      else toast({ title: "Could not create the form", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await eventRegistrations.deleteForm(deleting._id);
      toast({ title: "Registration form deleted" });
      setDeleting(null);
      load();
    } catch (e) {
      toast({ title: "Could not delete", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Event Registrations</h1>
          <p className="text-sm text-muted-foreground">
            Registration forms for events in News &amp; Events — build the form, share the link and manage who registered
          </p>
        </div>
        {canWrite && (
          <Button onClick={() => { setNewEvent(""); setCopyFrom(NO_COPY); setCreateOpen(true); }}>
            <Plus className="mr-2 h-4 w-4" />New registration form
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatsCard title="Registration forms" value={totals.forms} icon={ClipboardList} description={`${freeEvents.length} event${freeEvents.length === 1 ? "" : "s"} without a form`} />
        <StatsCard title="Open now" value={totals.open} icon={CalendarCheck} description="Taking registrations" />
        <StatsCard title="Registrations" value={totals.registrations} icon={Users} description={totals.cancelled ? `${totals.cancelled} cancelled, not counted` : "Across all events"} />
        <StatsCard title="Registered today" value={totals.today} icon={UserPlus} description="Since midnight (IST)" />
      </div>

      <Card>
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search events or venues" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select value={stateFilter} onValueChange={(v) => setStateFilter(v as typeof stateFilter)}>
              <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All forms</SelectItem>
                {(Object.keys(STATE_META) as RegistrationFormState[]).map((k) => (
                  <SelectItem key={k} value={k}>{STATE_META[k].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger className="w-[190px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="eventDate">Sort: event date</SelectItem>
                <SelectItem value="newest">Sort: newest form</SelectItem>
                <SelectItem value="registrations">Sort: most registrations</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {loading ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : shown.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              {forms.length === 0
                ? "No registration forms yet. Create one for an event from News & Events."
                : "No forms match these filters."}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Event</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Registrations</TableHead>
                    <TableHead className="text-right">Today</TableHead>
                    <TableHead>Last registration</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((f) => {
                    const active = f.counts.total - f.counts.cancelled;
                    return (
                      <TableRow key={f._id} className="cursor-pointer" onClick={() => navigate(`/event-registrations/${f._id}`)}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="h-11 w-14 shrink-0 overflow-hidden rounded-md bg-muted">
                              {f.event?.imageUrl && <img src={f.event.imageUrl} alt="" className="h-full w-full object-cover" />}
                            </div>
                            <div className="min-w-0">
                              <p className={cn("truncate font-medium", !f.event && "text-muted-foreground")}>{formTitle(f)}</p>
                              <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                                {f.eventDate && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" />{formatWhen(f.eventDate)}</span>}
                                {f.venue && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{f.venue}</span>}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant="outline" className={STATE_META[f.state].className}>{STATE_META[f.state].label}</Badge>
                            {f.state === "upcoming" && f.opensAt && <span className="text-[11px] text-muted-foreground">Opens {formatWhen(f.opensAt)}</span>}
                            {f.state === "open" && f.closesAt && <span className="text-[11px] text-muted-foreground">Closes {formatWhen(f.closesAt)}</span>}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <span className="font-semibold">{active}</span>
                          {f.capacity > 0 && <span className="text-muted-foreground"> / {f.capacity}</span>}
                          {f.counts.attended > 0 && <p className="text-[11px] text-muted-foreground">{f.counts.attended} attended</p>}
                        </TableCell>
                        <TableCell className="text-right">{f.counts.today || "—"}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{f.counts.last ? formatWhen(f.counts.last) : "—"}</TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-1">
                            {f.event && (
                              <>
                                <Button variant="ghost" size="icon" className="h-8 w-8" title="Copy registration link" onClick={() => copyLink(f)}>
                                  <Copy className="h-4 w-4" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8" title="Open the public form" onClick={() => window.open(registerPath(f.event!._id), "_blank")}>
                                  <ExternalLink className="h-4 w-4" />
                                </Button>
                              </>
                            )}
                            {canDelete && (
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title="Delete form" onClick={() => setDeleting(f)}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New registration form</DialogTitle>
            <DialogDescription>
              Pick the event people register for. Events are added under News &amp; Events with the category “Event”.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Event</Label>
              <Select value={newEvent} onValueChange={setNewEvent}>
                <SelectTrigger><SelectValue placeholder={freeEvents.length ? "Choose an event" : "Every event already has a form"} /></SelectTrigger>
                <SelectContent>
                  {freeEvents.map((e) => (
                    <SelectItem key={e._id} value={e._id}>
                      {e.title}{e.status && e.status !== "published" ? ` (${e.status})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {newEvent && events.find((e) => e._id === newEvent)?.status !== "published" && (
                <p className="text-xs text-amber-600">This event is not published yet — the form stays hidden from the website until it is.</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Copy questions and settings from</Label>
              <Select value={copyFrom} onValueChange={setCopyFrom}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_COPY}>Start with an empty form</SelectItem>
                  {forms.map((f) => <SelectItem key={f._id} value={f._id}>{formTitle(f)}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">For weekly events: reuse last week's form, then change what differs.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={!newEvent || creating}>
              {creating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create form
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this registration form?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting && (
                <>
                  “{formTitle(deleting)}” and its <strong>{deleting.counts.total}</strong> registration{deleting.counts.total === 1 ? "" : "s"} will be
                  deleted permanently. This cannot be undone — export the list first if you need it. To stop new registrations only, switch the form off in its Settings instead.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={handleDelete}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
