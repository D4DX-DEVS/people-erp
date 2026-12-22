import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, Copy, ExternalLink, Loader2, MapPin, Newspaper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RegistrationsList } from "@/components/registrations/RegistrationsList";
import { RegistrationFormBuilder } from "@/components/registrations/RegistrationFormBuilder";
import { RegistrationSettings } from "@/components/registrations/RegistrationSettings";
import { useToast } from "@/hooks/use-toast";
import { useRBAC } from "@/hooks/useRBAC";
import { eventRegistrations, type AdminRegistrationForm, type ApplicationQuestionField, type RegistrationCounts } from "@/lib/api";
import { STATE_META, formatEventDates, registerPath } from "@/lib/registrationForm";

const TABS = ["registrations", "form", "settings"] as const;
type Tab = typeof TABS[number];

/** One event's registration form: who registered, the questions, and its settings. */
export default function EventRegistrationManage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();
  const { hasAnyPermission } = useRBAC();
  const canWrite = hasAnyPermission(["website.write", "news.write"]);
  const canDelete = hasAnyPermission(["website.delete", "news.delete"]);

  const [form, setForm] = useState<AdminRegistrationForm | null>(null);
  const [questions, setQuestions] = useState<ApplicationQuestionField[]>([]);
  const [loading, setLoading] = useState(true);
  const [builderDirty, setBuilderDirty] = useState(false);
  const [settingsDirty, setSettingsDirty] = useState(false);

  const requested = searchParams.get("tab") as Tab | null;
  const tab: Tab = requested && TABS.includes(requested) ? requested : "registrations";
  const setTab = (next: string) => setSearchParams(next === "registrations" ? {} : { tab: next }, { replace: true });

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await eventRegistrations.getForm(id);
        if (res.data) {
          setForm(res.data.form);
          setQuestions(res.data.questions);
        }
      } catch (e) {
        toast({ title: "Could not load the registration form", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
      } finally {
        setLoading(false);
      }
    })();
  }, [id, toast]);

  // Leaving with unsaved builder/settings edits loses them
  useEffect(() => {
    if (!builderDirty && !settingsDirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [builderDirty, settingsDirty]);

  const onSaved = useCallback((saved: AdminRegistrationForm, savedQuestions: ApplicationQuestionField[]) => {
    setForm(saved);
    setQuestions(savedQuestions);
  }, []);

  const onCountsChange = useCallback((counts: RegistrationCounts) => {
    setForm((f) => (f ? { ...f, counts } : f));
  }, []);

  if (loading) {
    return <div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }
  if (!form) {
    return (
      <Card><CardContent className="space-y-4 py-12 text-center text-sm text-muted-foreground">
        <p>This registration form could not be found.</p>
        <Button variant="outline" onClick={() => navigate("/event-registrations")}>Back to Event Registrations</Button>
      </CardContent></Card>
    );
  }

  const title = form.title || form.event?.title || "Deleted event";
  const link = form.event ? `${window.location.origin}${registerPath(form.event._id)}` : "";
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: "Link copied", description: link });
    } catch {
      toast({ title: "Registration link", description: link });
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="space-y-3">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => navigate("/event-registrations")}>
          <ArrowLeft className="mr-2 h-4 w-4" />Event Registrations
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            {form.event?.imageUrl && <img src={form.event.imageUrl} alt="" className="h-14 w-20 shrink-0 rounded-lg object-cover" />}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold">{title}</h1>
                <Badge variant="outline" className={STATE_META[form.state].className}>{STATE_META[form.state].label}</Badge>
              </div>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                {form.eventDate && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{formatEventDates(form.eventDate, form.eventEndDate)}</span>}
                {form.venue && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{form.venue}</span>}
                {form.event ? (
                  <Link to="/news-events" className="inline-flex items-center gap-1 hover:text-foreground"><Newspaper className="h-3.5 w-3.5" />Events</Link>
                ) : (
                  <span className="text-destructive">The event was deleted — the form is no longer on the website.</span>
                )}
              </p>
            </div>
          </div>
          {form.event && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={copyLink}><Copy className="mr-2 h-4 w-4" />Copy link</Button>
              <Button variant="outline" onClick={() => window.open(registerPath(form.event!._id), "_blank")}>
                <ExternalLink className="mr-2 h-4 w-4" />Open form
              </Button>
            </div>
          )}
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="registrations">Registrations ({form.counts.total - form.counts.cancelled})</TabsTrigger>
          <TabsTrigger value="form">Form{builderDirty ? " •" : ""}</TabsTrigger>
          <TabsTrigger value="settings">Settings{settingsDirty ? " •" : ""}</TabsTrigger>
        </TabsList>

        <TabsContent value="registrations">
          <RegistrationsList form={form} questions={questions} canWrite={canWrite} canDelete={canDelete} onCountsChange={onCountsChange} />
        </TabsContent>
        {/* Kept mounted so switching tabs does not drop unsaved edits */}
        <TabsContent value="form" forceMount hidden={tab !== "form"}>
          <RegistrationFormBuilder form={form} canWrite={canWrite} onSaved={onSaved} onDirtyChange={setBuilderDirty} />
        </TabsContent>
        <TabsContent value="settings" forceMount hidden={tab !== "settings"}>
          <RegistrationSettings form={form} canWrite={canWrite} onSaved={onSaved} onDirtyChange={setSettingsDirty} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
