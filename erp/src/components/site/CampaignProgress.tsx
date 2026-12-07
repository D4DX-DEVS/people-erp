import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CalendarClock, CalendarDays, Crown, HandCoins, HeartHandshake, Hourglass, Target, TrendingUp, Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { DonatePageProgress, DonationCampaign } from "@/types/donatePage";
import { campaignSchedule, dateLabel, formatINR, type CampaignPhase } from "@/lib/donationCampaign";

/** "₹ 1.2 Cr" / "₹ 4.5 L" for the tight stat tiles; exact rupees below a lakh. */
function compactINR(n: number) {
  // Unary + drops trailing zeros after the point only ("1.50" → 1.5, "20.00" → 20).
  if (n >= 1e7) return `₹ ${+(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹ ${+(n / 1e5).toFixed(2)} L`;
  return formatINR(n);
}

const plural = (n: number, word: string) => `${n.toLocaleString("en-IN")} ${word}${n === 1 ? "" : "s"}`;

function StatTile({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: ReactNode; hint?: string }) {
  return (
    // Icon above the figure on phones (two tiles a row), beside it from `sm`.
    <div className="h-full rounded-2xl border border-border/60 bg-background p-3 sm:flex sm:items-start sm:gap-3 sm:p-4">
      <span className="mb-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:mb-0 sm:h-10 sm:w-10 sm:rounded-xl">
        <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-base font-extrabold tabular-nums leading-tight text-foreground sm:text-xl">{value}</p>
        <p className="mt-0.5 text-xs font-medium text-muted-foreground">{label}</p>
        {hint && <p className="mt-0.5 truncate text-[11px] text-muted-foreground/80">{hint}</p>}
      </div>
    </div>
  );
}

const PHASE_BADGE: Record<CampaignPhase, { label: string; className: string }> = {
  live: { label: "Live", className: "bg-[hsl(var(--brand-green))]/10 text-[hsl(var(--brand-green))]" },
  open: { label: "Open", className: "bg-[hsl(var(--brand-green))]/10 text-[hsl(var(--brand-green))]" },
  upcoming: { label: "Starting soon", className: "bg-[hsl(var(--warning))]/15 text-[hsl(var(--warning))]" },
  ended: { label: "Campaign ended", className: "bg-muted text-muted-foreground" },
};

interface CampaignProgressProps {
  campaign: DonationCampaign;
  show: DonatePageProgress;
}

/**
 * The /donate page's detailed progress panel: amount raised against the goal,
 * percentage, the campaign's days, and the payment figures the admin chose to
 * show. Without a goal it still reports what has been raised. The raised total
 * includes amounts the admin added for money received outside the gateway;
 * the payment figures are online only.
 */
export function CampaignProgress({ campaign, show }: CampaignProgressProps) {
  const hasGoal = campaign.goalEnabled && campaign.target > 0;
  const pct = hasGoal ? (campaign.raised / campaign.target) * 100 : 0;
  const pctLabel = pct >= 100 ? `${Math.floor(pct)}%` : pct >= 1 ? `${Math.floor(pct)}%` : campaign.raised > 0 ? "<1%" : "0%";
  // A sliver for any gift, so the bar visibly moves even far from the goal.
  const barWidth = hasGoal && campaign.raised > 0 ? Math.min(100, Math.max(pct, 1.5)) : 0;
  const remaining = hasGoal ? Math.max(0, campaign.target - campaign.raised) : 0;
  const sched = campaignSchedule(campaign.startDate, campaign.endDate);
  // Amounts the admin added for money received outside the gateway: they are in
  // `raised`, but the payment counts below are online only, so say so.
  const manual = campaign.manualRaised || 0;
  const online = manual > 0 ? (campaign.onlineRaised ?? campaign.raised - manual) : campaign.raised;
  const onlineWord = manual > 0 ? "online " : "";

  // Bar grows from empty once it scrolls into view.
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setShown(true);
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setShown(true);
        io.disconnect();
      }
    }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const heading = show.title || campaign.title || (hasGoal ? "Our Fundraising Goal" : "Campaign Progress");
  const badge = PHASE_BADGE[sched.phase];

  // Days tile: what is most useful at this point of the campaign.
  let daysTile: { value: string; label: string; hint?: string } | null = null;
  if (show.showDays) {
    if (sched.phase === "live" && sched.daysLeft !== null) {
      daysTile = {
        value: sched.daysLeft === 1 ? "Last day" : sched.daysLeft.toLocaleString("en-IN"),
        label: sched.daysLeft === 1 ? "Ends today" : "Days left",
        // The dates block below already says "Day N of M".
        hint: !show.showDates && sched.dayNumber && sched.totalDays ? `Day ${sched.dayNumber} of ${sched.totalDays}` : undefined,
      };
    } else if (sched.phase === "live" && sched.dayNumber) {
      daysTile = { value: `Day ${sched.dayNumber.toLocaleString("en-IN")}`, label: "Campaign running" };
    } else if (sched.phase === "upcoming" && sched.startsIn !== null) {
      daysTile = { value: plural(sched.startsIn, "day"), label: "Until the campaign starts" };
    } else if (sched.phase === "ended") {
      daysTile = { value: sched.totalDays ? plural(sched.totalDays, "day") : "Ended", label: "Campaign length", hint: "Campaign ended" };
    }
  }

  const tiles: Array<{ key: string; icon: LucideIcon; label: string; value: ReactNode; hint?: string }> = [];
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (show.showDonations) tiles.push({ key: "donations", icon: HandCoins, label: cap(`${onlineWord}${campaign.donations === 1 ? "payment" : "payments"}`), value: campaign.donations.toLocaleString("en-IN") });
  if (show.showDonors) tiles.push({ key: "donors", icon: Users, label: cap(`${onlineWord}${campaign.donors === 1 ? "supporter" : "supporters"}`), value: campaign.donors.toLocaleString("en-IN") });
  if (daysTile) tiles.push({ key: "days", icon: Hourglass, ...daysTile });
  if (show.showAverage) tiles.push({ key: "average", icon: TrendingUp, label: cap(`average ${onlineWord}gift`), value: compactINR(campaign.average) });
  if (show.showHighest) tiles.push({ key: "highest", icon: Crown, label: cap(`largest ${onlineWord}gift`), value: compactINR(campaign.highest) });
  if (show.showRemaining && hasGoal) tiles.push({ key: "remaining", icon: Target, label: remaining > 0 ? "Still needed" : "Goal reached", value: compactINR(remaining) });

  return (
    <div ref={ref} className="rounded-3xl border border-border/60 bg-card p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--warning))]">
            <HeartHandshake className="h-3.5 w-3.5" /> Campaign Progress
          </p>
          <h2 className="mt-1.5 text-xl font-extrabold leading-tight tracking-tight text-foreground sm:text-2xl">{heading}</h2>
        </div>
        {sched.phase !== "open" && (
          <span className={cn("shrink-0 rounded-full px-3 py-1 text-xs font-bold", badge.className)}>
            {sched.phase === "live" && <span className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-current align-middle" />}
            {badge.label}
          </span>
        )}
      </div>

      {/* Headline figures */}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <p className="text-3xl font-extrabold tabular-nums tracking-tight text-primary sm:text-4xl">{formatINR(campaign.raised)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {hasGoal ? <>raised of <span className="font-semibold text-foreground">{formatINR(campaign.target)}</span> goal</> : manual > 0 ? "raised so far" : "raised online so far"}
          </p>
          {manual > 0 && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {formatINR(online)} online · {formatINR(manual)} through other channels
            </p>
          )}
        </div>
        {hasGoal && (
          <p className="text-right">
            <span className="block text-3xl font-extrabold tabular-nums text-[hsl(var(--warning))] sm:text-4xl">{pctLabel}</span>
            <span className="text-xs font-medium text-muted-foreground">funded</span>
          </p>
        )}
      </div>

      {hasGoal && (
        <div className="mt-4">
          <div
            role="progressbar"
            aria-label={heading}
            aria-valuemin={0}
            aria-valuemax={campaign.target}
            aria-valuenow={Math.min(campaign.raised, campaign.target)}
            aria-valuetext={`${formatINR(campaign.raised)} raised of ${formatINR(campaign.target)} (${pctLabel})`}
            className="relative h-4 overflow-hidden rounded-full bg-primary/10"
          >
            <div
              className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-[hsl(var(--warning))] to-[hsl(var(--warning))]/80 transition-[width] duration-1000 ease-out motion-reduce:transition-none"
              style={{ width: `${shown ? barWidth : 0}%` }}
            >
              {/* Moving sheen while the campaign is live */}
              {sched.phase !== "ended" && (
                <span aria-hidden className="absolute inset-0 animate-[campaign-sheen_2.4s_linear_infinite] bg-[linear-gradient(110deg,transparent_25%,rgba(255,255,255,0.35)_50%,transparent_75%)] bg-[length:200%_100%] motion-reduce:animate-none" />
              )}
            </div>
          </div>
          <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>{plural(campaign.donations, `${onlineWord}payment`)}{show.showDonors && campaign.donors ? ` · ${plural(campaign.donors, "supporter")}` : ""}</span>
            <span>{remaining > 0 ? `${formatINR(remaining)} to go` : "Goal reached — thank you!"}</span>
          </div>
        </div>
      )}

      {tiles.length > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-2.5 sm:gap-3">
          {tiles.map(({ key, ...tile }, i) => (
            // An odd last tile takes the full row rather than leaving a hole.
            <div key={key} className={cn(tiles.length % 2 === 1 && i === tiles.length - 1 && "col-span-2")}>
              <StatTile {...tile} />
            </div>
          ))}
        </div>
      )}

      {/* Campaign dates with a time-elapsed track */}
      {show.showDates && (sched.start || sched.end) && (
        <div className="mt-6 rounded-2xl bg-muted/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
            {sched.start && (
              <span className="flex items-center gap-2 text-foreground/80">
                <CalendarDays className="h-4 w-4 text-primary" />
                <span><span className="text-muted-foreground">{sched.phase === "upcoming" ? "Starts" : "Started"}</span> <span className="font-semibold">{dateLabel(sched.start)}</span></span>
              </span>
            )}
            {sched.end && (
              <span className="flex items-center gap-2 text-foreground/80">
                <CalendarClock className="h-4 w-4 text-primary" />
                <span><span className="text-muted-foreground">{sched.phase === "ended" ? "Ended" : "Ends"}</span> <span className="font-semibold">{dateLabel(sched.end)}</span></span>
              </span>
            )}
          </div>
          {sched.totalDays && (
            <>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-primary/10" aria-hidden>
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-1000 ease-out motion-reduce:transition-none"
                  style={{ width: `${shown ? Math.min(100, ((sched.dayNumber ?? 0) / sched.totalDays) * 100) : 0}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {sched.phase === "upcoming"
                  ? `${plural(sched.totalDays, "day")} campaign`
                  : sched.phase === "ended"
                    ? `Ran for ${plural(sched.totalDays, "day")}`
                    : `Day ${sched.dayNumber} of ${sched.totalDays}`}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
