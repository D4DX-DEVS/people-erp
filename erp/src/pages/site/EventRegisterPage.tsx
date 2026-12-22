import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CalendarDays, CircleAlert, CircleCheck, Clock, Loader2, MapPin, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SiteShell, PageBody } from "@/components/site/SiteShell";
import { SiteBreadcrumbs } from "@/components/site/SiteBreadcrumbs";
import { RegistrationFields } from "@/components/registrations/RegistrationFields";
import { eventRegistrations, type PublicRegistrationForm, type RegistrationResult } from "@/lib/api";
import { checkAnswers, formatEventDates, formatWhen } from "@/lib/registrationForm";
import { cn } from "@/lib/utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Errors = Record<string, string>;

const CLOSED_TEXT: Record<string, string> = {
  CLOSED: "Registration for this event is closed.",
  NOT_OPEN: "Registration for this event has not opened yet.",
  FULL: "Sorry, all seats for this event are taken.",
};

/**
 * Public registration form of an event (/events/:eventId/register): the
 * replacement for the Google Form. Name and mobile are always asked; the
 * rest are the questions built in the admin panel.
 */
export default function EventRegisterPage() {
  const { eventId = "" } = useParams();
  const [form, setForm] = useState<PublicRegistrationForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RegistrationResult | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    eventRegistrations.publicForm(eventId)
      .then((res) => { if (mounted) setForm(res.data?.registration || null); })
      .catch(() => { if (mounted) setForm(null); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [eventId]);

  const scrollToFirstError = () => {
    requestAnimationFrame(() => {
      document.querySelector("[data-reg-error='true']")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const next: Errors = { ...checkAnswers(form.pages || [], answers) };
    if (name.trim().length < 2) next.name = "Please enter your name";
    if (!/^\+?\d{10,15}$/.test(phone.replace(/[\s\-().]/g, ""))) next.phone = "Please enter a valid mobile number";
    if (form.collectEmail !== "hidden") {
      if (email.trim() && !EMAIL_RE.test(email.trim())) next.email = "Please enter a valid email address";
      else if (!email.trim() && form.collectEmail === "required") next.email = "Email is required";
    }
    setErrors(next);
    setFormError("");
    if (Object.keys(next).length) { scrollToFirstError(); return; }

    setSubmitting(true);
    try {
      const res = await eventRegistrations.register(eventId, {
        name: name.trim(),
        phone: phone.trim(),
        ...(form.collectEmail !== "hidden" && { email: email.trim() }),
        answers,
        website: honeypot,
      });
      if (res.data) {
        setResult(res.data);
        setForm((f) => (f && f.seatsLeft !== null ? { ...f, seatsLeft: Math.max(0, f.seatsLeft - 1) } : f));
        topRef.current?.scrollIntoView({ behavior: "smooth" });
      }
    } catch (err) {
      const e2 = err as Error & { code?: string; errors?: Errors };
      if (e2.errors) { setErrors(e2.errors); scrollToFirstError(); }
      if (e2.code && CLOSED_TEXT[e2.code]) {
        setForm((f) => (f ? { ...f, state: e2.code === "FULL" ? "full" : e2.code === "NOT_OPEN" ? "upcoming" : "closed" } : f));
      }
      setFormError(e2.message || "Registration failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const title = form?.title || "Event registration";

  return (
    <SiteShell loading={loading}>
      <SiteBreadcrumbs
        items={[
          { label: "Events", href: "/events" },
          ...(form ? [{ label: form.event.title, href: `/events/${form.event._id}` }] : []),
          { label: "Register" },
        ]}
      />
      <PageBody>
        <div ref={topRef} className="mx-auto max-w-3xl scroll-mt-24">
          {!form ? (
            <div className="py-16 text-center">
              <CircleAlert className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
              <p className="mb-4 text-muted-foreground">This registration form is not available.</p>
              <Button variant="outline" className="rounded-full" asChild><Link to="/events">See all events</Link></Button>
            </div>
          ) : (
            <>
              <header className="mb-8 overflow-hidden rounded-2xl border bg-muted/30">
                {form.event.imageUrl && (
                  <img src={form.event.imageUrl} alt="" className="max-h-72 w-full object-contain" />
                )}
                <div className="space-y-3 p-5 sm:p-6">
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">Event registration</p>
                  <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
                  <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                    {form.eventDate && <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />{formatEventDates(form.eventDate, form.eventEndDate)}</span>}
                    {form.venue && <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" />{form.venue}</span>}
                    {form.state === "open" && form.seatsLeft !== null && (
                      <span className="inline-flex items-center gap-1.5"><Users className="h-4 w-4" />{form.seatsLeft} seat{form.seatsLeft === 1 ? "" : "s"} left</span>
                    )}
                    {form.state === "open" && form.closesAt && (
                      <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" />Closes {formatWhen(form.closesAt)}</span>
                    )}
                  </div>
                  {form.description && <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/85">{form.description}</p>}
                </div>
              </header>

              {result ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center sm:p-10">
                  <CircleCheck className="mx-auto mb-3 h-12 w-12 text-emerald-600" />
                  <h2 className="text-xl font-bold text-emerald-900">You're registered, {result.name}!</h2>
                  <p className="mt-2 text-emerald-900/80">Your registration number</p>
                  <p className="font-display text-4xl font-bold text-emerald-700">{result.registrationNumber}</p>
                  <p className="mt-1 text-xs text-emerald-900/70">Please keep this number (a screenshot is fine).</p>
                  {result.confirmationMessage && (
                    <p className="mx-auto mt-5 max-w-xl whitespace-pre-line text-sm text-emerald-950">{result.confirmationMessage}</p>
                  )}
                  <Button variant="outline" className="mt-6 rounded-full" asChild><Link to={`/events/${form.event._id}`}>Back to the event</Link></Button>
                </div>
              ) : form.state !== "open" ? (
                <div className="rounded-2xl border bg-muted/40 p-8 text-center">
                  <CircleAlert className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
                  <p className="font-medium">
                    {form.state === "upcoming" ? "Registration has not opened yet." : form.state === "full" ? "Sorry, all seats are taken." : "Registration is closed."}
                  </p>
                  {form.state === "upcoming" && form.opensAt && (
                    <p className="mt-1 text-sm text-muted-foreground">It opens on {formatWhen(form.opensAt)}.</p>
                  )}
                </div>
              ) : (
                <form onSubmit={submit} noValidate className="space-y-8">
                  <section className="space-y-5">
                    <div className="grid gap-5 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="reg-name" className="text-sm font-medium">Full name<span className="ml-0.5 text-destructive">*</span></Label>
                        <Input id="reg-name" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={cn("h-11", errors.name && "border-destructive")} />
                        {errors.name && <p data-reg-error="true" className="text-xs font-medium text-destructive">{errors.name}</p>}
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="reg-phone" className="text-sm font-medium">Mobile number<span className="ml-0.5 text-destructive">*</span></Label>
                        <Input id="reg-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="10-digit mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} className={cn("h-11", errors.phone && "border-destructive")} />
                        {errors.phone && <p data-reg-error="true" className="text-xs font-medium text-destructive">{errors.phone}</p>}
                      </div>
                    </div>
                    {form.collectEmail !== "hidden" && (
                      <div className="space-y-1.5">
                        <Label htmlFor="reg-email" className="text-sm font-medium">
                          Email{form.collectEmail === "required" ? <span className="ml-0.5 text-destructive">*</span> : <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
                        </Label>
                        <Input id="reg-email" type="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} className={cn("h-11 sm:max-w-md", errors.email && "border-destructive")} />
                        {errors.email && <p data-reg-error="true" className="text-xs font-medium text-destructive">{errors.email}</p>}
                      </div>
                    )}
                    {/* Honeypot: never shown, filled only by bots that fill every input.
                        display:none (not just moved off-screen) because browser autofill,
                        password managers and extensions fill off-screen fields, and real people
                        were turned away. A name autofill does not recognise, and the data-
                        attributes password managers respect, keep it out of their way too. */}
                    <input type="text" name="hp_reg_check" tabIndex={-1} autoComplete="off" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-form-type="other" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="hidden" aria-hidden="true" />
                  </section>

                  <RegistrationFields
                    pages={form.pages || []}
                    answers={answers}
                    errors={errors}
                    disabled={submitting}
                    onChange={(key, value) => {
                      setAnswers((a) => ({ ...a, [key]: value }));
                      if (errors[key]) setErrors((prev) => { const next = { ...prev }; delete next[key]; return next; });
                    }}
                  />

                  {formError && (
                    <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                      <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{formError}
                    </p>
                  )}

                  <Button type="submit" size="lg" className="w-full rounded-full sm:w-auto sm:px-12" disabled={submitting}>
                    {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Register
                  </Button>
                </form>
              )}
            </>
          )}
        </div>
      </PageBody>
    </SiteShell>
  );
}
