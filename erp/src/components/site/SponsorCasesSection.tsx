import { useState } from "react";
import { BadgeCheck, HeartHandshake } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SponsorCaseDialog, type SponsorPayment } from "@/components/site/SponsorCaseDialog";
import { formatINRExact } from "@/lib/donationCampaign";
import { cn } from "@/lib/utils";
import {
  type CaseFunding, type PublicSponsorCaseRow, type PublicSponsorCases, DEFAULT_ACTION_HEADER, DEFAULT_SPONSOR_TITLE,
  fundedPercent,
} from "@/types/sponsorCase";

const ALIGN_CLASS = { left: "text-left", center: "text-center", right: "text-right" } as const;

/** Under a case's button: a bar, what is sponsored and what is left (the amount needed is in its own column). */
function FundingMeter({ funding }: { funding: CaseFunding }) {
  if (funding.target == null) return null;
  return (
    <div className="text-left">
      <div
        className="h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Sponsored so far"
        aria-valuemin={0}
        aria-valuemax={funding.target}
        aria-valuenow={funding.pledged}
      >
        <div className="h-full rounded-full bg-[hsl(var(--brand-green))]" style={{ width: `${fundedPercent(funding)}%` }} />
      </div>
      <p className="mt-1 text-[11px] leading-snug text-muted-foreground tabular-nums">
        <span className="whitespace-nowrap font-semibold text-foreground">{formatINRExact(funding.pledged)}</span> sponsored
      </p>
      {!funding.sponsored && (
        <p className="text-[11px] font-semibold leading-snug text-[hsl(var(--warning))] tabular-nums">
          <span className="whitespace-nowrap">{formatINRExact(funding.remaining ?? 0)}</span> left
        </p>
      )}
    </div>
  );
}

interface Props {
  data: PublicSponsorCases;
  /** A pledge was saved: show the row's new funding at once. */
  onSponsored: (rowId: string, funding: CaseFunding) => void;
  /** Re-read the table from the server. */
  onRefresh: () => void;
  /** "Pay now" after submitting; absent when the site has no way to pay. */
  onPayNow?: (payment: SponsorPayment) => void;
  payNowHint?: string;
}

/**
 * The "Sponsor a Case" table on /donate: the admin's columns, then an Action
 * column with "Sponsor" (opens the form) or a disabled "Sponsored", and how
 * much of the case is sponsored and left. A case takes many sponsors until
 * their pledges cover it.
 */
export function SponsorCasesSection({ data, onSponsored, onRefresh, onPayNow, payNowHint }: Props) {
  const [selected, setSelected] = useState<PublicSponsorCaseRow | null>(null);
  const [open, setOpen] = useState(false);

  const { columns, rows } = data;
  if (rows.length === 0) return null;
  const sponsoredCount = rows.filter((r) => r.sponsored).length;
  // The dialog follows the live row, so its funding updates as the table is re-read.
  const dialogRow = (selected && rows.find((r) => r._id === selected._id)) || selected;

  return (
    <section id="sponsor-a-case" className="scroll-mt-24 py-6 sm:py-10">
      <div className="container mx-auto px-4">
        <div className="rounded-3xl border border-border/60 bg-card p-4 shadow-sm sm:p-8">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{data.title || DEFAULT_SPONSOR_TITLE}</h2>
            {data.subtitle && <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground sm:text-base">{data.subtitle}</p>}
            <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {sponsoredCount} of {rows.length} case{rows.length === 1 ? "" : "s"} fully sponsored
            </p>
          </div>

          <div className="mt-6 overflow-x-auto rounded-xl border border-border/70">
            <table className="w-full border-collapse text-sm" style={{ minWidth: `${Math.max(36, columns.length * 9 + 9)}rem` }}>
              <thead>
                <tr className="bg-primary/5">
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      className={cn("border-b border-r border-border/70 px-3 py-3 align-bottom font-semibold text-foreground", ALIGN_CLASS[col.align])}
                    >
                      {col.label}
                    </th>
                  ))}
                  <th
                    scope="col"
                    className="sticky right-0 border-b border-border/70 bg-[hsl(var(--card))] px-3 py-3 text-center align-bottom font-semibold text-foreground shadow-[-6px_0_8px_-6px_rgba(0,0,0,0.15)]"
                  >
                    <span className="absolute inset-0 bg-primary/5" aria-hidden />
                    <span className="relative">{data.actionHeader || DEFAULT_ACTION_HEADER}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id} className="align-top transition-colors hover:bg-muted/30">
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={cn("border-b border-r border-border/70 px-3 py-3 whitespace-pre-line [overflow-wrap:break-word]", ALIGN_CLASS[col.align])}
                      >
                        {row.cells[col.key] || ""}
                      </td>
                    ))}
                    <td className="sticky right-0 border-b border-border/70 bg-[hsl(var(--card))] px-3 py-2.5 text-center shadow-[-6px_0_8px_-6px_rgba(0,0,0,0.15)]">
                      <div className="mx-auto flex w-[8.5rem] flex-col items-stretch gap-2">
                        {row.sponsored ? (
                          <span className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[hsl(var(--brand-green))]/30 bg-[hsl(var(--brand-green))]/10 px-3 py-2 text-xs font-bold text-[hsl(var(--brand-green))]">
                            <BadgeCheck className="h-4 w-4" />Sponsored
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setSelected(row);
                              setOpen(true);
                            }}
                            className="rounded-lg bg-[hsl(var(--warning))] font-bold text-white shadow-sm hover:bg-[hsl(var(--warning))]/90"
                          >
                            <HeartHandshake className="mr-1.5 h-4 w-4" />Sponsor
                          </Button>
                        )}
                        <FundingMeter funding={row} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <SponsorCaseDialog
        open={open}
        onOpenChange={setOpen}
        row={dialogRow}
        columns={columns}
        onSponsored={onSponsored}
        onStale={onRefresh}
        onPayNow={onPayNow}
        payNowHint={payNowHint}
      />
    </section>
  );
}
