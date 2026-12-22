import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Loader2, MapPin, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FilterChips } from "@/components/site/FilterChips";
import { Card, CardContent } from "@/components/ui/card";
import { SiteShell, PageHero, PageBody } from "@/components/site/SiteShell";
import { SiteBreadcrumbs } from "@/components/site/SiteBreadcrumbs";
import { website } from "@/lib/api";
import { stripHtml } from "@/lib/richText";
import { formatEventDates, formatWhen, registerPath } from "@/lib/registrationForm";

type When = "upcoming" | "past" | null;

const FILTERS: Array<{ label: string; value: When }> = [
  { label: "Upcoming", value: "upcoming" },
  { label: "Past events", value: "past" },
  { label: "All", value: null },
];

const EMPTY_TEXT: Record<string, string> = {
  upcoming: "No upcoming events right now.",
  past: "No past events yet.",
  all: "No events yet.",
};

/** Registration state the events list sends with each event that takes registrations. */
interface EventRegistrationSummary {
  state: "open" | "upcoming" | "full";
  seatsLeft: number | null;
  opensAt: string | null;
  closesAt: string | null;
}

/** Public Events page (/events): upcoming events first, each with its Register button. */
export default function NewsListPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<any[]>([]);
  const [pagination, setPagination] = useState<{ page: number; pages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [when, setWhen] = useState<When>("upcoming");
  const [page, setPage] = useState(1);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    (async () => {
      try {
        const params: any = { page, limit: 12 };
        if (when) params.when = when;
        const res: any = await website.getPublicNews(params);
        if (!mounted) return;
        if (res.success) {
          // ResponseHelper wraps the payload: data = { newsEvents, pagination }
          setItems(res.data?.newsEvents || []);
          setPagination(res.data?.pagination || null);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [when, page]);

  const pick = (value: When) => { setWhen(value); setPage(1); };

  return (
    <SiteShell>
      <PageHero pageKey="news" />
      <SiteBreadcrumbs items={[{ label: "Events" }]} />

      <PageBody>
        <FilterChips className="mb-10" options={FILTERS} value={when} onChange={(v) => pick(v as When)} />

        {loading ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : items.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-muted-foreground">{EMPTY_TEXT[when || "all"]}</p>
            {when === "upcoming" && (
              <Button variant="outline" className="mt-4 rounded-full" onClick={() => pick("past")}>See past events</Button>
            )}
          </div>
        ) : (
          <>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {items.map((n) => {
                const reg: EventRegistrationSummary | null = n.registration || null;
                return (
                  <Card
                    key={n._id}
                    className="group flex cursor-pointer flex-col overflow-hidden border-border/60 transition-shadow hover:shadow-xl"
                    onClick={() => navigate(`/events/${n._id}`)}
                  >
                    {n.imageUrl ? (
                      <img src={n.imageUrl} alt={n.title} className="h-44 w-full object-cover transition-transform group-hover:scale-105" />
                    ) : (
                      <div className="flex h-44 items-center justify-center bg-gradient-hero"><Sparkles className="h-12 w-12 text-primary-foreground/70" /></div>
                    )}
                    <CardContent className="flex flex-1 flex-col gap-2 p-6">
                      {(n.eventDate || n.venue) && (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-medium text-foreground/80">
                          {n.eventDate && <span className="inline-flex items-center gap-1"><CalendarDays className="h-4 w-4 text-primary" />{formatEventDates(n.eventDate, n.eventEndDate)}</span>}
                          {n.venue && <span className="inline-flex min-w-0 items-center gap-1"><MapPin className="h-4 w-4 shrink-0 text-primary" /><span className="line-clamp-1">{n.venue}</span></span>}
                        </div>
                      )}
                      <h3 className="text-lg font-semibold">{n.title}</h3>
                      <p className="line-clamp-3 text-sm text-muted-foreground">{stripHtml(n.description)}</p>

                      {reg && (
                        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4">
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            {reg.state === "open" && reg.seatsLeft !== null ? (
                              <><Users className="h-3.5 w-3.5" />{reg.seatsLeft} seat{reg.seatsLeft === 1 ? "" : "s"} left</>
                            ) : reg.state === "upcoming" ? (
                              <><ClipboardList className="h-3.5 w-3.5" />{reg.opensAt ? `Registration opens ${formatWhen(reg.opensAt)}` : "Registration opens soon"}</>
                            ) : reg.state === "full" ? (
                              <><ClipboardList className="h-3.5 w-3.5" />Registration is full</>
                            ) : (
                              <><ClipboardList className="h-3.5 w-3.5" />Registration is open</>
                            )}
                          </span>
                          {reg.state === "open" && (
                            <Button size="sm" className="rounded-full px-5" asChild>
                              <Link to={registerPath(n._id)} onClick={(e) => e.stopPropagation()}>Register</Link>
                            </Button>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {pagination && pagination.pages > 1 && (
              <div className="mt-10 flex items-center justify-center gap-4">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="mr-1 h-4 w-4" /> Prev
                </Button>
                <span className="text-sm text-muted-foreground">Page {page} of {pagination.pages}</span>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  disabled={page >= pagination.pages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
            )}
          </>
        )}
      </PageBody>
    </SiteShell>
  );
}
