import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight, Check, Copy, CreditCard, Heart, Landmark, LockKeyhole, ReceiptText, ShieldCheck, Smartphone, Sparkles, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteShell, PageHero, PageBody } from "@/components/site/SiteShell";
import { SiteBreadcrumbs } from "@/components/site/SiteBreadcrumbs";
import { PageSections } from "@/components/site/PageSections";
import { OnlineDonateDialog } from "@/components/site/OnlineDonateDialog";
import { CampaignProgress } from "@/components/site/CampaignProgress";
import { campaignSchedule, formatINR } from "@/lib/donationCampaign";
import { DonorsList } from "@/components/site/DonorsList";
import { useSiteData } from "@/hooks/useSiteData";
import { useConfig } from "@/contexts/ConfigContext";
import { resolveDonationDefaults } from "@/config/donationDefaults";
import { donatePage, sponsorCases } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { DonatePageCard } from "@/types/donatePage";
import type { CaseFunding, PublicSponsorCases } from "@/types/sponsorCase";
import { SponsorCasesSection } from "@/components/site/SponsorCasesSection";

const PAY_METHODS = [
  { Icon: Smartphone, label: "UPI" },
  { Icon: CreditCard, label: "Cards" },
  { Icon: Landmark, label: "Net banking" },
  { Icon: Wallet, label: "Wallets" },
];

/** Under "Pay now" after a sponsorship, by how the site takes payments. */
const PAY_NOW_HINTS = {
  online: "Secure online payment — UPI, cards, net banking or wallets.",
  link: "Opens our payment page in a new tab.",
  bank: "Pay by bank transfer or UPI with the account details on this page.",
} as const;

interface DonatePanelProps {
  card: DonatePageCard;
  onlineEnabled: boolean;
  campaignEnded: boolean;
  hasBankDetails: boolean;
  paymentLink?: string;
  onDonate: (amount: number | null) => void;
}

/** The amount picker beside the progress panel; "Donate" opens the checkout dialog. */
function DonatePanel({ card, onlineEnabled, campaignEnded, hasBankDetails, paymentLink, onDonate }: DonatePanelProps) {
  const presets = card.presetAmounts?.length ? card.presetAmounts : [500, 1000, 2000, 5000];
  const [amount, setAmount] = useState<number | null>(null);
  const [custom, setCustom] = useState("");
  const customValue = Number(custom) > 0 ? Math.round(Number(custom)) : null;
  const effective = customValue ?? amount;

  const donate = () => {
    if (onlineEnabled) onDonate(effective);
    else if (paymentLink) window.open(paymentLink, "_blank", "noopener,noreferrer");
    else document.getElementById("bank-details")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-hero p-5 text-primary-foreground shadow-lg sm:p-7">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-white/10" />
      <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-white/5" />

      <div className="relative">
        <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider">
          {card.eyebrow || "Support Our Mission"}
        </span>
        <h2 className="mt-3 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{card.title || "Make a Donation"}</h2>
        <p className="mt-2 text-sm text-primary-foreground/85">
          {card.description || "Every rupee brings a family closer to a brighter tomorrow."}
        </p>
        {campaignEnded && (
          <p className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-xs text-primary-foreground/90">
            This campaign has ended — your gift still goes straight to our ongoing work.
          </p>
        )}

        <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-primary-foreground/70">Choose an amount</p>
        <div className="mt-2 grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
          {presets.map((value) => {
            const active = !customValue && amount === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setAmount(value);
                  setCustom("");
                }}
                aria-pressed={active}
                className={cn(
                  "rounded-xl px-2 py-3 text-sm font-bold tabular-nums transition",
                  active ? "bg-[hsl(var(--warning))] text-white shadow-md ring-2 ring-white/70" : "bg-white text-primary hover:bg-white/90",
                )}
              >
                {formatINR(value)}
              </button>
            );
          })}
        </div>

        <label className="mt-3 block">
          <span className="sr-only">Other amount in rupees</span>
          <span className="flex h-12 items-center gap-2 rounded-xl bg-white px-4 text-primary focus-within:ring-4 focus-within:ring-white/30">
            <span className="text-lg font-bold">₹</span>
            <input
              type="number"
              min={1}
              inputMode="numeric"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="Other amount"
              className="h-full w-full min-w-0 bg-transparent text-base font-bold tabular-nums outline-none [appearance:textfield] placeholder:text-sm placeholder:font-medium placeholder:text-muted-foreground [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
          </span>
        </label>

        <Button
          size="lg"
          onClick={donate}
          className="mt-4 h-auto w-full rounded-xl bg-[hsl(var(--warning))] py-4 text-base font-bold text-white shadow-md hover:bg-[hsl(var(--warning))]/90"
        >
          {onlineEnabled ? <LockKeyhole className="mr-2 h-5 w-5" /> : <Heart className="mr-2 h-5 w-5" />}
          {onlineEnabled
            ? effective ? `Donate ${formatINR(effective)} Now` : "Donate Now"
            : paymentLink ? "Donate Now" : "See bank details"}
          <ArrowRight className="ml-2 h-5 w-5" />
        </Button>

        {onlineEnabled ? (
          <>
            <ul className="mt-5 space-y-2 border-t border-white/15 pt-4 text-xs text-primary-foreground/85">
              <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 shrink-0" /> Secure checkout hosted by Easebuzz</li>
              <li className="flex items-center gap-2"><ReceiptText className="h-4 w-4 shrink-0" /> Receipt to download as soon as you pay</li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-primary-foreground/75">
              {PAY_METHODS.map(({ Icon, label }) => (
                <span key={label} className="flex items-center gap-1"><Icon className="h-3.5 w-3.5" /> {label}</span>
              ))}
            </div>
          </>
        ) : (
          !paymentLink && hasBankDetails && (
            <p className="mt-4 text-xs text-primary-foreground/80">Online payment is not available right now — please give by bank transfer or UPI below.</p>
          )
        )}
      </div>
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked — the value is still selectable */
    }
  };
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/60 py-2 last:border-0">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="text-right text-sm font-semibold [overflow-wrap:anywhere]">{value}</span>
        <button
          type="button"
          onClick={copy}
          aria-label={`Copy ${label}`}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[hsl(var(--brand-green))]" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </span>
    </div>
  );
}

interface BankDetails {
  accountName?: string;
  accountNumber?: string;
  bankName?: string;
  ifsc?: string;
  upiId?: string;
  qrImageUrl?: string;
}

/** Account / UPI / QR from Website Settings → Donation, for donors who prefer a transfer. */
function BankDetailsCard({ details }: { details: BankDetails }) {
  return (
    <div id="bank-details" className="scroll-mt-24 rounded-3xl border border-border/60 bg-card p-5 shadow-sm sm:p-6">
      <h3 className="flex items-center gap-2 text-base font-bold">
        <Landmark className="h-4 w-4 text-primary" /> Bank transfer / UPI
      </h3>
      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center lg:flex-col lg:items-stretch xl:flex-row xl:items-center">
        {details.qrImageUrl && (
          <img
            src={details.qrImageUrl}
            alt="Scan to donate"
            loading="lazy"
            decoding="async"
            className="mx-auto h-32 w-32 shrink-0 rounded-xl bg-white object-contain p-1.5 shadow-sm ring-1 ring-border/60 sm:mx-0 lg:mx-auto xl:mx-0"
          />
        )}
        <div className="min-w-0 flex-1">
          {details.accountName && <CopyRow label="Account name" value={details.accountName} />}
          {details.accountNumber && <CopyRow label="Account no." value={details.accountNumber} />}
          {details.bankName && <CopyRow label="Bank" value={details.bankName} />}
          {details.ifsc && <CopyRow label="IFSC" value={details.ifsc} />}
          {details.upiId && <CopyRow label="UPI ID" value={details.upiId} />}
        </div>
      </div>
    </div>
  );
}

/**
 * Public /donate page: online payment, the campaign's detailed progress, the
 * donors list and the sections built under Website → Donation Page.
 */
export default function DonatePage() {
  const navigate = useNavigate();
  const { org } = useConfig();
  const { data: site } = useSiteData();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["donate-page-public"],
    queryFn: async () => (await donatePage.getPublic()).data ?? null,
    // Progress moves with each payment: re-read every minute and on tab focus.
    refetchInterval: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  // "Sponsor a Case" table (null when the admin has it off). Re-read like the
  // progress so others' pledges show without a reload.
  const queryClient = useQueryClient();
  const sponsorQuery = useQuery({
    queryKey: ["sponsor-cases-public"],
    queryFn: async () => (await sponsorCases.getPublic()).data ?? null,
    refetchInterval: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const applyFunding = (rowId: string, funding: CaseFunding) => {
    queryClient.setQueryData<PublicSponsorCases | null>(["sponsor-cases-public"], (d) =>
      d ? { ...d, rows: d.rows.map((r) => (r._id === rowId ? { ...r, ...funding } : r)) } : d,
    );
    queryClient.invalidateQueries({ queryKey: ["sponsor-cases-public"] });
  };
  const [donateOpen, setDonateOpen] = useState(false);
  const [donateAmount, setDonateAmount] = useState<number | null>(null);
  // A sponsor who chose "Pay now": their details pre-fill the checkout form,
  // and the payment is linked to their pledge (marked paid on success).
  const [donateDonor, setDonateDonor] = useState<{ name: string; phone: string; email: string } | null>(null);
  const [donateFor, setDonateFor] = useState<{ id: string; sponsorNumber: number } | null>(null);

  const page = data?.page;
  const campaign = data?.campaign;

  // Links here (navbar Donate, the home band's "View More") come from part-way
  // down another page; the site has no global scroll reset, so start at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (page) document.title = page.seo?.title || page.hero?.title || campaign?.title || "Donate";
  }, [page, campaign?.title]);

  if (isLoading) return <SiteShell loading />;

  if (isError || !page || !campaign) {
    return (
      <SiteShell>
        <div className="container mx-auto flex flex-col items-center justify-center gap-4 px-4 py-32 text-center">
          <Sparkles className="h-12 w-12 text-muted-foreground" />
          <h1 className="text-2xl font-bold">Donation page unavailable</h1>
          <p className="max-w-md text-muted-foreground">You can still support us from the home page.</p>
          <Button className="rounded-full" onClick={() => navigate("/#donate")}>Go to donate section</Button>
        </div>
      </SiteShell>
    );
  }

  const donation = site?.settings?.donation || {};
  const bank: BankDetails = {
    accountName: donation.accountName,
    accountNumber: donation.accountNumber,
    bankName: donation.bankName,
    ifsc: donation.ifsc,
    upiId: donation.upiId,
    qrImageUrl: donation.qrImageUrl || resolveDonationDefaults(org.key).qrImageUrl,
  };
  // Same rule as the home page's account strip.
  const hasBankDetails = !!donation.enabled && !!(donation.accountName || donation.accountNumber || donation.bankName);
  const showBank = page.showBankDetails && hasBankDetails;
  const ended = campaignSchedule(campaign.startDate, campaign.endDate).phase === "ended";
  const sections = page.sections || [];

  // "Pay now" after a sponsorship: the same ways to pay as the donate card —
  // online checkout, else the payment link, else the bank details.
  const payWay = data.onlineEnabled ? "online" : donation.paymentLink ? "link" : showBank ? "bank" : null;

  const sponsor = sponsorQuery.data;
  const sponsorBlock = sponsor && (
    <SponsorCasesSection
      data={sponsor}
      onSponsored={applyFunding}
      onRefresh={() => sponsorQuery.refetch()}
      payNowHint={payWay ? PAY_NOW_HINTS[payWay] : undefined}
      onPayNow={payWay ? (payment) => {
        if (payWay === "online") {
          setDonateAmount(payment.amount);
          setDonateDonor({ name: payment.name, phone: payment.mobile, email: payment.email });
          setDonateFor({ id: payment.sponsorshipId, sponsorNumber: payment.sponsorNumber });
          setDonateOpen(true);
        } else if (payWay === "link") {
          window.open(donation.paymentLink, "_blank", "noopener,noreferrer");
        } else {
          // After the sponsor dialog has let go of the page's scroll lock.
          setTimeout(() => document.getElementById("bank-details")?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
        }
      } : undefined}
    />
  );

  const sectionsBlock = sections.length > 0 && (
    <PageBody flush>
      <PageSections sections={sections} />
    </PageBody>
  );

  return (
    <SiteShell>
      <PageHero
        title={page.hero?.title || campaign.title || "Donate"}
        subtitle={page.hero?.subtitle || "Your gift brings shelter, education, healthcare and dignity to families who need it most."}
        titleStyle={page.hero?.titleStyle}
        subtitleStyle={page.hero?.subtitleStyle}
        imageUrl={page.hero?.imageUrl}
      />
      <SiteBreadcrumbs items={[{ label: "Donate" }]} />

      {page.sectionsPosition === "top" && sectionsBlock}

      {sponsor?.position !== "below" && sponsorBlock}

      <section className="bg-muted/40 py-6 sm:py-10">
        {/* Desktop: progress + donors on the left, the donate card pinned on
            the right. Phones read progress → donate → donors, in DOM order. */}
        <div className="container mx-auto grid gap-5 px-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:grid-rows-[auto_1fr] lg:gap-6">
          <div className="min-w-0 lg:col-start-1 lg:row-start-1">
            <CampaignProgress campaign={campaign} show={page.progress} />
          </div>

          <aside className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <div className="space-y-5 lg:sticky lg:top-24">
              <DonatePanel
                card={page.donateCard}
                onlineEnabled={data.onlineEnabled}
                campaignEnded={ended}
                hasBankDetails={showBank}
                paymentLink={donation.paymentLink}
                onDonate={(amount) => {
                  setDonateAmount(amount);
                  setDonateDonor(null);
                  setDonateFor(null);
                  setDonateOpen(true);
                }}
              />
              {showBank && <BankDetailsCard details={bank} />}
            </div>
          </aside>

          {page.donors?.visible && (
            <div className="min-w-0 lg:col-start-1 lg:row-start-2">
              <DonorsList title={page.donors.title} subtitle={page.donors.subtitle} />
            </div>
          )}
        </div>
      </section>

      {sponsor?.position === "below" && sponsorBlock}

      {page.sectionsPosition !== "top" && sectionsBlock}

      {data.onlineEnabled && (
        <OnlineDonateDialog
          open={donateOpen}
          onOpenChange={setDonateOpen}
          amount={donateAmount}
          donor={donateDonor}
          sponsorship={donateFor}
        />
      )}
    </SiteShell>
  );
}
