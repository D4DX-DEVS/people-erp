import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, ClipboardList, MapPin, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { eventRegistrations, type PublicRegistrationForm } from "@/lib/api";
import { formatEventDates, formatWhen, registerPath } from "@/lib/registrationForm";
import { cn } from "@/lib/utils";

/**
 * Home page band: events taking registrations whose form is set to show on
 * the home page. Renders nothing (heading included) when there are none.
 */
export function EventRegistrationsBand({ heading }: { heading: ReactNode }) {
  const [items, setItems] = useState<PublicRegistrationForm[]>([]);

  useEffect(() => {
    let mounted = true;
    eventRegistrations.publicList()
      .then((res) => { if (mounted) setItems(res.data?.registrations || []); })
      .catch(() => {});
    return () => { mounted = false; };
  }, []);

  if (items.length === 0) return null;

  return (
    <section id="registrations" className="scroll-mt-20 py-6 sm:py-10">
      <div className="container mx-auto px-4">
        {heading}
        <div className={cn("mx-auto grid gap-5 sm:grid-cols-2 lg:grid-cols-3", items.length === 1 && "max-w-md sm:grid-cols-1 lg:grid-cols-1", items.length === 2 && "max-w-4xl lg:grid-cols-2")}>
          {items.map((r) => (
            <article key={r._id} className="group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition-shadow hover:shadow-md">
              <Link to={`/events/${r.event._id}`} className="relative block aspect-[16/9] overflow-hidden bg-muted">
                {r.event.imageUrl ? (
                  <img src={r.event.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                ) : (
                  <div className="flex h-full items-center justify-center bg-gradient-hero"><ClipboardList className="h-10 w-10 text-primary-foreground/70" /></div>
                )}
                <span
                  className={cn(
                    "absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-sm",
                    r.state === "open" ? "bg-emerald-600 text-white" : r.state === "full" ? "bg-rose-600 text-white" : "bg-white/90 text-foreground",
                  )}
                >
                  {r.state === "open" ? "Registration open" : r.state === "full" ? "Full" : "Opens soon"}
                </span>
              </Link>
              <div className="flex flex-1 flex-col gap-3 p-5">
                <h3 className="line-clamp-2 text-lg font-semibold leading-snug">{r.title}</h3>
                <div className="space-y-1 text-sm text-muted-foreground">
                  {r.eventDate && <p className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 shrink-0" />{formatEventDates(r.eventDate, r.eventEndDate)}</p>}
                  {r.venue && <p className="flex items-center gap-1.5"><MapPin className="h-4 w-4 shrink-0" /><span className="line-clamp-1">{r.venue}</span></p>}
                  {r.state === "open" && r.seatsLeft !== null && <p className="flex items-center gap-1.5"><Users className="h-4 w-4 shrink-0" />{r.seatsLeft} seats left</p>}
                  {r.state === "upcoming" && r.opensAt && <p>Opens {formatWhen(r.opensAt)}</p>}
                </div>
                <div className="mt-auto pt-1">
                  {r.state === "open" ? (
                    <Button className="w-full rounded-full" asChild><Link to={registerPath(r.eventId)}>Register now</Link></Button>
                  ) : (
                    <Button variant="outline" className="w-full rounded-full" asChild><Link to={`/events/${r.event._id}`}>View event</Link></Button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
