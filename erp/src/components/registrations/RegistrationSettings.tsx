import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  eventRegistrations, type AdminRegistrationForm, type ApplicationQuestionField, type CollectEmail, type RegistrationFormSettings,
} from "@/lib/api";
import { formatEventDates, fromLocalInput, registerPath, toLocalInput } from "@/lib/registrationForm";

type Draft = Omit<RegistrationFormSettings, "opensAt" | "closesAt"> & {
  opensAt: string;
  closesAt: string;
};

const toDraft = (f: AdminRegistrationForm): Draft => ({
  enabled: f.enabled,
  title: f.title || "",
  description: f.description || "",
  opensAt: toLocalInput(f.opensAt),
  closesAt: toLocalInput(f.closesAt),
  capacity: f.capacity || 0,
  collectEmail: f.collectEmail,
  allowDuplicatePhone: f.allowDuplicatePhone,
  confirmationMessage: f.confirmationMessage || "",
  showOnEventPage: f.showOnEventPage,
  showOnHomePage: f.showOnHomePage,
});

interface Props {
  form: AdminRegistrationForm;
  canWrite: boolean;
  onSaved: (form: AdminRegistrationForm, questions: ApplicationQuestionField[]) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

function SwitchRow({ id, label, hint, checked, disabled, onChange }: {
  id: string; label: string; hint: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
      <div>
        <Label htmlFor={id} className="text-sm font-medium">{label}</Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

export function RegistrationSettings({ form, canWrite, onSaved, onDirtyChange }: Props) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<Draft>(() => toDraft(form));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const set = (patch: Partial<Draft>) => { setDraft((d) => ({ ...d, ...patch })); setDirty(true); };
  const link = form.event ? `${window.location.origin}${registerPath(form.event._id)}` : "";
  const active = form.counts.total - form.counts.cancelled;

  const save = async () => {
    if (draft.opensAt && draft.closesAt && draft.opensAt >= draft.closesAt) {
      toast({ title: "Check the dates", description: "Registration must close after it opens.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await eventRegistrations.updateForm(form._id, {
        ...draft,
        capacity: Math.max(0, Math.floor(Number(draft.capacity) || 0)),
        opensAt: fromLocalInput(draft.opensAt),
        closesAt: fromLocalInput(draft.closesAt),
      });
      if (res.data) {
        setDraft(toDraft(res.data.form));
        onSaved(res.data.form, res.data.questions);
      }
      setDirty(false);
      toast({ title: "Settings saved" });
    } catch (e) {
      toast({ title: "Could not save", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: "Link copied", description: link });
    } catch {
      toast({ title: "Registration link", description: link });
    }
  };

  const disabled = !canWrite;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        {canWrite && (
          <Button onClick={save} disabled={saving || !dirty}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save settings
          </Button>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Taking registrations</CardTitle>
            <CardDescription>The form is only on the website while this is on, and between the open and close times if set.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <SwitchRow id="reg-enabled" label="Accept registrations" hint="Off: the form and its Register buttons are hidden." checked={draft.enabled} disabled={disabled} onChange={(enabled) => set({ enabled })} />
            {form.event && form.event.status !== "published" && (
              <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">The event is not published in Events, so the form is hidden until it is.</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Opens</Label>
                <Input type="datetime-local" disabled={disabled} value={draft.opensAt} onChange={(e) => set({ opensAt: e.target.value })} />
                <p className="text-[11px] text-muted-foreground">Empty: open as soon as it is switched on.</p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Closes</Label>
                <Input type="datetime-local" disabled={disabled} value={draft.closesAt} onChange={(e) => set({ closesAt: e.target.value })} />
                <p className="text-[11px] text-muted-foreground">Empty: stays open until switched off.</p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Seats (0 = no limit)</Label>
              <Input type="number" min={0} disabled={disabled} value={draft.capacity} onChange={(e) => set({ capacity: Number(e.target.value) })} className="w-40" />
              <p className="text-[11px] text-muted-foreground">
                {active} registered (cancelled ones free their seat). When the seats are taken the form says it is full.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Email address</Label>
              <Select value={draft.collectEmail} disabled={disabled} onValueChange={(v) => set({ collectEmail: v as CollectEmail })}>
                <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="optional">Ask, optional</SelectItem>
                  <SelectItem value="required">Ask, required</SelectItem>
                  <SelectItem value="hidden">Don't ask</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <SwitchRow
              id="reg-dupes"
              label="Allow the same mobile number more than once"
              hint="Off: a number that is already registered (and not cancelled) is turned away with its registration number."
              checked={draft.allowDuplicatePhone}
              disabled={disabled}
              onChange={(allowDuplicatePhone) => set({ allowDuplicatePhone })}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">What people see</CardTitle>
            <CardDescription>Shown at the top of the registration form.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Form title</Label>
              <Input maxLength={200} disabled={disabled} value={draft.title} placeholder={form.event?.title || "The event's title"} onChange={(e) => set({ title: e.target.value })} />
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xs font-medium">Event date &amp; venue</p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {[formatEventDates(form.eventDate, form.eventEndDate), form.venue].filter(Boolean).join(" · ") || "Not set yet"}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Taken from the event — change them in <Link to="/news-events" className="font-medium text-primary underline-offset-2 hover:underline">Events</Link>.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Description</Label>
              <Textarea rows={4} maxLength={3000} disabled={disabled} value={draft.description} placeholder="Who it is for, what to bring, contact for questions…" onChange={(e) => set({ description: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Message after registering</Label>
              <Textarea rows={3} maxLength={2000} disabled={disabled} value={draft.confirmationMessage} placeholder="Thank you for registering. Please arrive 15 minutes early." onChange={(e) => set({ confirmationMessage: e.target.value })} />
              <p className="text-[11px] text-muted-foreground">Shown with the person's registration number.</p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Where the form is offered</CardTitle>
            <CardDescription>The link below always opens the form while it is taking registrations — share it on WhatsApp in place of the Google Form.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {link && (
              <div className="flex flex-wrap items-center gap-2">
                <Input readOnly value={link} className="min-w-[260px] flex-1 font-mono text-xs" onFocus={(e) => e.target.select()} />
                <Button variant="outline" onClick={copyLink}><Copy className="mr-2 h-4 w-4" />Copy link</Button>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <SwitchRow id="reg-event-page" label="Register button on the event page" hint="On the event's page and in the Events list on the website." checked={draft.showOnEventPage} disabled={disabled} onChange={(showOnEventPage) => set({ showOnEventPage })} />
              <SwitchRow
                id="reg-home"
                label="Show on the home page"
                hint="In the “Event registrations” band. Move or hide that band under Website Settings → Home page layout."
                checked={draft.showOnHomePage}
                disabled={disabled}
                onChange={(showOnHomePage) => set({ showOnHomePage })}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
