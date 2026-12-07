import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Heart, Loader2, Users } from "lucide-react";
import { donatePage } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { PublicDonor } from "@/types/donatePage";
import { formatINR } from "@/lib/donationCampaign";

const RELATIVE = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" });

/** "2 minutes ago", "yesterday"; a calendar date once it is over a week old. */
function whenLabel(iso: string) {
  const then = new Date(iso);
  const seconds = Math.round((then.getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  if (abs < 3600) return RELATIVE.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return RELATIVE.format(Math.round(seconds / 3600), "hour");
  if (abs < 7 * 86400) return RELATIVE.format(Math.round(seconds / 86400), "day");
  return then.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function initials(name: string) {
  const parts = name.replace(/\./g, "").split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

// Avatar tints, picked by the name so a donor keeps the same colour on every page.
const TINTS = [
  "bg-primary/10 text-primary",
  "bg-[hsl(var(--warning))]/15 text-[hsl(var(--warning))]",
  "bg-[hsl(var(--brand-green))]/10 text-[hsl(var(--brand-green))]",
  "bg-sky-500/10 text-sky-700",
  "bg-rose-500/10 text-rose-700",
];
const tintFor = (name: string) => TINTS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % TINTS.length];

/** Page numbers to show: first, last, and a window around the current one, with gaps as null. */
function pageWindow(page: number, pages: number): Array<number | null> {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  if (page <= 3) [2, 3, 4].forEach((n) => set.add(n));
  if (page >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((n) => set.add(n));
  const sorted = [...set].sort((a, b) => a - b);
  const out: Array<number | null> = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push(null);
    out.push(n);
  });
  return out;
}

function DonorRow({ donor }: { donor: PublicDonor }) {
  const name = donor.name || "Anonymous Donor";
  return (
    <li className="flex items-center gap-3 py-3 sm:gap-4">
      <span
        aria-hidden
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold sm:h-11 sm:w-11",
          donor.name ? tintFor(donor.name) : "bg-muted text-muted-foreground",
        )}
      >
        {donor.name ? initials(donor.name) : <Heart className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-sm font-semibold sm:text-base", !donor.name && "text-muted-foreground")}>{name}</p>
        <p className="text-xs text-muted-foreground">
          <time dateTime={donor.createdAt} title={new Date(donor.createdAt).toLocaleString("en-IN")}>{whenLabel(donor.createdAt)}</time>
        </p>
      </div>
      {donor.amount !== undefined && (
        <span className="shrink-0 text-sm font-extrabold tabular-nums text-primary sm:text-base">{formatINR(donor.amount)}</span>
      )}
    </li>
  );
}

interface DonorsListProps {
  title?: string;
  subtitle?: string;
}

/**
 * Recent gateway payments, newest first, ten to a page. Refreshes every
 * minute while on the first page so new gifts appear without a reload.
 */
export function DonorsList({ title, subtitle }: DonorsListProps) {
  const [page, setPage] = useState(1);
  const topRef = useRef<HTMLDivElement>(null);
  const { data, isLoading, isFetching, isError, isPlaceholderData } = useQuery({
    queryKey: ["donate-page-donors", page],
    queryFn: async () => (await donatePage.donors(page)).data ?? null,
    placeholderData: keepPreviousData,
    refetchInterval: page === 1 ? 60 * 1000 : false,
    retry: false,
  });

  // The API clamps an out-of-range page (the list can shrink); follow it.
  // Not while the previous page is standing in for the one being fetched.
  useEffect(() => {
    if (data && !isPlaceholderData && data.page !== page) setPage(data.page);
  }, [data, isPlaceholderData, page]);

  const goTo = (next: number) => {
    setPage(next);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (isError) return null;

  const total = data?.total ?? 0;
  const pages = data?.pages ?? 1;
  const from = total ? (page - 1) * (data?.perPage ?? 10) + 1 : 0;
  const to = Math.min(total, page * (data?.perPage ?? 10));

  return (
    <div ref={topRef} className="scroll-mt-24 rounded-3xl border border-border/60 bg-card p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight sm:text-2xl">
            <Users className="h-5 w-5 text-[hsl(var(--warning))]" />
            {title || "Recent Supporters"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle || "Thank you to everyone standing with us."}</p>
        </div>
        {total > 0 && (
          <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
            {total.toLocaleString("en-IN")} {total === 1 ? "payment" : "payments"}
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading supporters…
        </div>
      ) : !data?.items.length ? (
        <div className="mt-5 rounded-2xl border border-dashed border-border py-10 text-center">
          <Heart className="mx-auto h-8 w-8 text-[hsl(var(--warning))]" />
          <p className="mt-2 font-semibold">Be the first to give</p>
          <p className="text-sm text-muted-foreground">Your name could lead this list.</p>
        </div>
      ) : (
        <>
          <ol
            className={cn("mt-4 divide-y divide-border/60 transition-opacity", isFetching && "opacity-60")}
            aria-busy={isFetching}
            start={from}
          >
            {data.items.map((donor, i) => (
              <DonorRow key={`${data.page}-${i}-${donor.createdAt}`} donor={donor} />
            ))}
          </ol>

          {pages > 1 && (
            <nav aria-label="Supporters pages" className="mt-4 flex flex-col items-center gap-3 border-t border-border/60 pt-4 sm:flex-row sm:justify-between">
              <p className="text-xs text-muted-foreground">
                Showing <span className="font-semibold text-foreground">{from}–{to}</span> of {total.toLocaleString("en-IN")}
              </p>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => goTo(page - 1)}
                  disabled={page <= 1}
                  aria-label="Previous page"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground/80 transition hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {pageWindow(page, pages).map((n, i) =>
                  n === null ? (
                    <span key={`gap-${i}`} className="w-6 text-center text-sm text-muted-foreground">…</span>
                  ) : (
                    <button
                      key={n}
                      type="button"
                      onClick={() => goTo(n)}
                      aria-label={`Page ${n}`}
                      aria-current={n === page ? "page" : undefined}
                      className={cn(
                        "h-9 min-w-[2.25rem] rounded-full px-2 text-sm font-semibold tabular-nums transition",
                        n === page ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-muted",
                      )}
                    >
                      {n}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  onClick={() => goTo(page + 1)}
                  disabled={page >= pages}
                  aria-label="Next page"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground/80 transition hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
