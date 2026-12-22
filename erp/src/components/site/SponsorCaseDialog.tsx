import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight, Building2, CircleAlert, CircleCheck, Clock, CreditCard, Globe2, Hash, HeartHandshake, IndianRupee, Loader2, Mail,
  Phone, User, type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { sponsorCases } from "@/lib/api";
import { countryNames, DEFAULT_COUNTRY } from "@/lib/countries";
import { formatINRExact } from "@/lib/donationCampaign";
import { cn } from "@/lib/utils";
import {
  type CaseFunding, type PublicSponsorCaseRow, type SponsorCaseColumn, type SponsorshipResult, fundedPercent,
} from "@/types/sponsorCase";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MOBILE_PATTERN = /^\+?\d{7,15}$/;

type FieldName = "name" | "mobile" | "email" | "country" | "city" | "amount";
type Errors = Partial<Record<FieldName, string>>;

const EMPTY = { name: "", mobile: "", email: "", country: DEFAULT_COUNTRY, city: "" };

const INPUT_CLASS =
  "h-full w-full min-w-0 bg-transparent text-sm font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground";

interface FieldProps {
  label: string;
  icon: LucideIcon;
  error?: string;
  hint?: string;
  muted?: boolean;
  children: ReactNode;
}

/** Labelled input shell: leading icon, brand focus ring, error or hint below. */
function Field({ label, icon: Icon, error, hint, muted, children }: FieldProps) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-foreground/75">{label}</span>
      <span
        className={cn(
          "flex h-12 items-center gap-2.5 rounded-xl border px-3.5 transition focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/10",
          muted ? "bg-[hsl(var(--secondary))]/60" : "bg-background",
          error ? "border-destructive" : "border-input",
        )}
      >
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
        {children}
      </span>
      {error ? (
        <span className="mt-1 block text-xs font-medium text-destructive">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  );
}

/** What "Pay now" needs to start the payment. */
export interface SponsorPayment {
  sponsorshipId: string;
  sponsorNumber: number;
  amount: number;
  name: string;
  mobile: string;
  email: string;
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** The case as the table now has it (kept live, so its funding updates). */
  row: PublicSponsorCaseRow | null;
  columns: SponsorCaseColumn[];
  /** The visitor's pledge was saved; `funding` is the case's, including it. */
  onSponsored: (rowId: string, funding: CaseFunding) => void;
  /** The table changed under the visitor (case filled up or removed): re-read it. */
  onStale: () => void;
  /** Offered after submitting ("Pay now" / "Pay later"); without it the form goes straight to the confirmation. */
  onPayNow?: (payment: SponsorPayment) => void;
  /** How "Pay now" pays, under the option. */
  payNowHint?: string;
}

/**
 * The form behind a case's "Sponsor" button: sponsor number (preview), name,
 * mobile, email, country, city and amount — at most what the case still
 * needs. After submitting, the visitor picks "Pay now" or "Pay later".
 */
export function SponsorCaseDialog({ open, onOpenChange, row, columns, onSponsored, onStale, onPayNow, payNowHint }: Props) {
  const [form, setForm] = useState(EMPTY);
  const [amount, setAmount] = useState("");
  const [trap, setTrap] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // The case filled up or was removed while the form was open: nothing to submit.
  const [closed, setClosed] = useState(false);
  const [done, setDone] = useState<SponsorshipResult | null>(null);
  // After submitting: the pay now / pay later question, then the confirmation.
  const [stage, setStage] = useState<"form" | "pay" | "done">("form");
  const countries = useMemo(() => countryNames(), []);

  const { data: next, isFetching: numberLoading } = useQuery({
    queryKey: ["sponsor-next-number", row?._id],
    queryFn: async () => (await sponsorCases.nextNumber()).data?.sponsorNumber ?? null,
    enabled: open && !done,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  // What the case still needs (null: it names no amount, any amount goes).
  const remaining = row?.target != null ? row.remaining : null;

  // Each case opens a fresh form (the visitor's own details are kept), the
  // amount set to what the case still needs. Not re-run when the table is
  // re-read while the form is open: that would overwrite the visitor's amount.
  useEffect(() => {
    if (open) {
      setAmount(remaining ? String(remaining) : "");
      setErrors({});
      setFailure(null);
      setClosed(false);
      setDone(null);
      setStage("form");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row?._id]);

  const details = row
    ? columns.map((c) => ({ label: c.label, value: row.cells[c.key] || "" })).filter((d) => d.value)
    : [];
  const amountNum = Number(amount) || 0;

  const clearError = (field: FieldName) => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));
  const setField = (field: keyof typeof EMPTY, v: string) => {
    setForm((f) => ({ ...f, [field]: v }));
    clearError(field);
  };

  const validate = (): Errors => {
    const found: Errors = {};
    if (form.name.trim().length < 2) found.name = "Enter your full name.";
    if (!MOBILE_PATTERN.test(form.mobile.replace(/[\s()-]/g, ""))) found.mobile = "Enter a valid mobile number.";
    if (form.email.trim() && !EMAIL_PATTERN.test(form.email.trim())) found.email = "Enter a valid email address, or leave it blank.";
    if (form.country.trim().length < 2) found.country = "Select your country.";
    if (form.city.trim().length < 2) found.city = "Enter your city.";
    if (!(amountNum >= 1)) found.amount = "Enter a sponsor amount of at least ₹1.";
    else if (remaining != null && amountNum > remaining) found.amount = `This case needs only ${formatINRExact(remaining)} more.`;
    return found;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!row) return;
    const found = validate();
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      const res = await sponsorCases.sponsor({
        rowId: row._id,
        name: form.name.trim(),
        mobile: form.mobile.trim(),
        email: form.email.trim(),
        country: form.country,
        city: form.city.trim(),
        amount: amountNum,
        ...(trap && { website: trap }),
      });
      if (!res.data) throw new Error(res.message);
      setDone(res.data);
      setStage(onPayNow ? "pay" : "done");
      onSponsored(row._id, res.data.funding);
    } catch (err) {
      const code = (err as { code?: string }).code;
      const message = err instanceof Error && err.message ? err.message : "Please try again.";
      if (code === "ALREADY_SPONSORED") {
        onStale();
        setFailure(message);
        setClosed(true);
      } else if (code === "AMOUNT_TOO_HIGH") {
        // Others pledged meanwhile; the re-read table shows what is left.
        onStale();
        setErrors((e) => ({ ...e, amount: message }));
      } else if (code === "CASE_NOT_FOUND") {
        onStale();
        setFailure(message);
        setClosed(true);
      } else {
        // Field errors come back with the same wording as above.
        setFailure(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const payNow = () => {
    if (!done || !onPayNow) return;
    onOpenChange(false);
    onPayNow({
      sponsorshipId: done._id,
      sponsorNumber: done.sponsorNumber,
      amount: done.amount,
      name: form.name.trim(),
      mobile: form.mobile.replace(/[\s()-]/g, ""),
      email: form.email.trim(),
    });
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !submitting && onOpenChange(v)}>
      <DialogContent
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        className={cn(
          "site-font max-h-[92vh] w-[calc(100vw-1.5rem)] min-w-0 max-w-4xl gap-0 overflow-y-auto overflow-x-hidden rounded-3xl border-0 p-0 sm:rounded-3xl",
          "[&>button:last-child]:text-primary-foreground [&>button:last-child]:opacity-90 md:[&>button:last-child]:text-foreground",
        )}
      >
        <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* ── The case ─────────────────────────────────────────────── */}
          <aside className="relative overflow-hidden bg-gradient-hero p-6 text-primary-foreground md:p-8">
            <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-white/10" />
            <div aria-hidden className="pointer-events-none absolute -bottom-20 -left-12 h-56 w-56 rounded-full bg-white/5" />
            <div className="relative">
              <div className="hidden h-12 w-12 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/20 md:flex">
                <HeartHandshake className="h-6 w-6" />
              </div>
              <DialogTitle className="mt-0 text-3xl leading-tight text-primary-foreground md:mt-5 md:text-4xl">
                {done ? "Thank you!" : "Sponsor this case"}
              </DialogTitle>
              <DialogDescription className="mt-2 text-sm text-primary-foreground/85">
                Your support goes directly to this family. Our team will contact you with the next steps.
              </DialogDescription>

              {row && row.target != null && (
                <div className="mt-6 rounded-2xl bg-white/10 p-4 ring-1 ring-white/15">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
                    <span className="font-bold tabular-nums">
                      {formatINRExact(row.pledged)} <span className="font-normal text-primary-foreground/75">sponsored</span>
                    </span>
                    <span className="tabular-nums text-primary-foreground/75">of {formatINRExact(row.target)}</span>
                  </div>
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-white/20"
                    role="progressbar"
                    aria-label="Sponsored so far"
                    aria-valuemin={0}
                    aria-valuemax={row.target}
                    aria-valuenow={row.pledged}
                  >
                    <div className="h-full rounded-full bg-[hsl(var(--warning))] transition-[width] duration-500" style={{ width: `${fundedPercent(row)}%` }} />
                  </div>
                  <p className="mt-2 text-xs font-medium text-primary-foreground/90">
                    {row.sponsored ? "Fully sponsored" : `${formatINRExact(row.remaining ?? 0)} still needed`}
                    {row.sponsorCount > 0 && ` · ${row.sponsorCount} sponsor${row.sponsorCount === 1 ? "" : "s"}`}
                  </p>
                </div>
              )}

              {details.length > 0 && (
                <dl className="mt-3 max-h-72 space-y-2.5 overflow-y-auto rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 md:max-h-[22rem]">
                  {details.map((d, i) => (
                    <div key={`${d.label}-${i}`}>
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-primary-foreground/70">{d.label}</dt>
                      <dd className="whitespace-pre-line text-sm font-medium [overflow-wrap:anywhere]">{d.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </aside>

          {/* ── Form / pay now or later / confirmation ───────────────── */}
          {done && stage === "pay" ? (
            <div className="flex flex-col justify-center gap-5 p-6 sm:p-8">
              <div className="flex items-start gap-3 rounded-2xl border border-[hsl(var(--brand-green))]/25 bg-[hsl(var(--brand-green))]/10 p-4">
                <CircleCheck className="mt-0.5 h-6 w-6 shrink-0 text-[hsl(var(--brand-green))]" />
                <div className="min-w-0">
                  <p className="font-bold">Sponsorship recorded</p>
                  <p className="text-sm text-muted-foreground">
                    Sponsor No. <span className="font-bold tabular-nums text-foreground">{done.sponsorNumber}</span>
                    {" · "}<span className="font-semibold tabular-nums text-foreground">{formatINRExact(done.amount)}</span>
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xl font-bold">How would you like to pay?</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Pay {formatINRExact(done.amount)} now, or later when our team contacts you.
                </p>
              </div>

              <div className="grid gap-3">
                <button
                  type="button"
                  onClick={payNow}
                  className="group flex items-center gap-4 rounded-2xl border-2 border-[hsl(var(--warning))] bg-[hsl(var(--warning))]/5 p-4 text-left transition hover:bg-[hsl(var(--warning))]/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[hsl(var(--warning))]/25"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--warning))] text-white">
                    <CreditCard className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">Pay now</span>
                    {payNowHint && <span className="mt-0.5 block text-xs text-muted-foreground">{payNowHint}</span>}
                  </span>
                  <ArrowRight className="h-5 w-5 shrink-0 text-[hsl(var(--warning))] transition group-hover:translate-x-0.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setStage("done")}
                  className="group flex items-center gap-4 rounded-2xl border-2 border-input p-4 text-left transition hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/10"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Clock className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">Pay later</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">Our team will contact you with the payment details.</span>
                  </span>
                  <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>
          ) : done ? (
            <div className="flex flex-col items-center justify-center gap-4 p-6 text-center sm:p-8">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[hsl(var(--brand-green))]/15">
                <CircleCheck className="h-9 w-9 text-[hsl(var(--brand-green))]" />
              </span>
              <div>
                <p className="text-xl font-bold">Submission successful</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Thank you, {done.name}. Your sponsorship has been recorded
                  {done.funding?.sponsored ? " and this case is now fully sponsored" : ""}.
                </p>
              </div>
              <div className="grid w-full max-w-sm grid-cols-2 gap-3">
                <div className="rounded-2xl border bg-[hsl(var(--secondary))]/50 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Sponsor No.</p>
                  <p className="mt-1 text-3xl font-extrabold tabular-nums text-primary">{done.sponsorNumber}</p>
                </div>
                <div className="rounded-2xl border bg-[hsl(var(--secondary))]/50 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Amount</p>
                  <p className="mt-1 text-lg font-extrabold tabular-nums text-primary [overflow-wrap:anywhere]">{formatINRExact(done.amount)}</p>
                </div>
              </div>
              <p className="max-w-sm text-xs text-muted-foreground">Please keep your sponsor number for reference. We will reach you on the contact details you gave.</p>
              <Button type="button" className="rounded-xl px-8" onClick={() => onOpenChange(false)}>Close</Button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-4 p-5 sm:p-6 md:p-8">
              {failure && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-sm text-destructive">
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{failure}</span>
                </div>
              )}

              <Field label="Sponsor number" icon={Hash} muted hint="Assigned automatically; confirmed when you submit.">
                <input
                  className={cn(INPUT_CLASS, "font-bold tabular-nums")}
                  readOnly
                  tabIndex={-1}
                  aria-readonly="true"
                  value={numberLoading && next == null ? "…" : next ?? "—"}
                />
              </Field>

              <Field label="Name *" icon={User} error={errors.name}>
                <input className={INPUT_CLASS} placeholder="Your full name" autoComplete="name" maxLength={120} value={form.name} onChange={(e) => setField("name", e.target.value)} />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Mobile *" icon={Phone} error={errors.mobile}>
                  <input className={INPUT_CLASS} type="tel" inputMode="tel" placeholder="Mobile number" autoComplete="tel" maxLength={20} value={form.mobile} onChange={(e) => setField("mobile", e.target.value)} />
                </Field>
                <Field label="Email (optional)" icon={Mail} error={errors.email}>
                  <input className={INPUT_CLASS} type="email" placeholder="you@example.com" autoComplete="email" maxLength={160} value={form.email} onChange={(e) => setField("email", e.target.value)} />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Country *" icon={Globe2} error={errors.country}>
                  <select
                    className={cn(INPUT_CLASS, "cursor-pointer appearance-none")}
                    autoComplete="country-name"
                    value={form.country}
                    onChange={(e) => setField("country", e.target.value)}
                  >
                    {countries.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="City *" icon={Building2} error={errors.city}>
                  <input className={INPUT_CLASS} placeholder="Your city" autoComplete="address-level2" maxLength={80} value={form.city} onChange={(e) => setField("city", e.target.value)} />
                </Field>
              </div>

              <Field
                label="Sponsor amount (₹) *"
                icon={IndianRupee}
                error={errors.amount}
                hint={remaining
                  ? `This case still needs ${formatINRExact(remaining)}. You can sponsor any amount up to that.`
                  : undefined}
              >
                <input
                  className={cn(INPUT_CLASS, "text-base font-bold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none")}
                  type="number"
                  min={1}
                  max={remaining ?? undefined}
                  inputMode="decimal"
                  placeholder="Amount"
                  value={amount}
                  onChange={(e) => { setAmount(e.target.value); clearError("amount"); }}
                />
              </Field>

              {/* Honeypot: never shown; bots that fill every input fill it. display:none
                  (not just off-screen) and a name autofill does not recognise, because
                  autofill, password managers and extensions filled it and real people
                  were turned away. */}
              <input
                type="text"
                name="hp_sponsor_check"
                tabIndex={-1}
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                data-bwignore="true"
                data-form-type="other"
                aria-hidden="true"
                value={trap}
                onChange={(e) => setTrap(e.target.value)}
                className="hidden"
              />

              {closed ? (
                <Button type="button" variant="outline" className="h-auto w-full rounded-xl py-4 text-base font-bold" onClick={() => onOpenChange(false)}>
                  Choose another case
                </Button>
              ) : (
                <Button
                  type="submit"
                  disabled={submitting}
                  className="h-auto w-full rounded-xl bg-[hsl(var(--warning))] py-4 text-base font-bold text-white shadow-md hover:bg-[hsl(var(--warning))]/90"
                >
                  {submitting ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <HeartHandshake className="mr-2 h-5 w-5" />}
                  {submitting ? "Submitting…" : "Submit sponsorship"}
                  {!submitting && <ArrowRight className="ml-2 h-5 w-5" />}
                </Button>
              )}
              <p className="text-center text-[11px] text-muted-foreground">
                {onPayNow ? "After submitting, choose to pay now or later." : "No payment is taken here."} Your details are shared only with our team.
              </p>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
