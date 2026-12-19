import { lazy, Suspense, useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { localiseTarget } from "@/lib/siteNav";
import { ArrowLeft, CalendarDays, ExternalLink, Loader2, MapPin, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteShell, PageHero, PageBody } from "@/components/site/SiteShell";
import { SiteBreadcrumbs } from "@/components/site/SiteBreadcrumbs";
import { SectionBlock, SectionHeading } from "@/components/site/PageSections";
import { usePublicProjectLocation } from "@/hooks/useSitePages";
import { colorValue, iconBadgeStyle } from "@/lib/siteColors";
import type { PageSection } from "@/types/sitePage";

const LocationMap = lazy(() => import("@/components/site/LocationMap"));

const longDate = (d?: string) =>
  d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
const isExternal = (url?: string) => /^https?:\/\//i.test(url || "");

/**
 * Public page of one place on a project's "Where We Work" map:
 * /projects-hub/:slug/locations/:locationSlug — what the project does there,
 * where it is, its photos and Gallery albums, News & Events posts linked to
 * it and the updates written for it.
 */
export default function ProjectLocationPage() {
  const { slug, locationSlug } = useParams<{ slug: string; locationSlug: string }>();
  const navigate = useNavigate();
  const { data, isLoading } = usePublicProjectLocation(slug, locationSlug);

  useEffect(() => {
    if (data) document.title = `${data.location.name} · ${data.project.name}`;
  }, [data]);

  if (isLoading) return <SiteShell loading />;

  if (!data) {
    return (
      <SiteShell>
        <div className="container mx-auto flex flex-col items-center justify-center gap-4 px-4 py-32 text-center">
          <Sparkles className="h-12 w-12 text-muted-foreground" />
          <h1 className="text-2xl font-bold">Location not found</h1>
          <p className="max-w-md text-muted-foreground">This page doesn't exist or is no longer available.</p>
          <Button className="rounded-full" onClick={() => navigate(slug ? `/projects-hub/${slug}` : "/projects-hub")}>
            Back to the project
          </Button>
        </div>
      </SiteShell>
    );
  }

  const { project, location, albums, news, otherLocations, region, accentColor } = data;
  const accent = accentColor ? colorValue(accentColor) : undefined;
  const area = [location.district && `${location.district} district`, location.state].filter(Boolean).join(", ");
  const projectPath = `/projects-hub/${project.slug}`;
  const intro = location.intro || location.description;

  const photos: PageSection | null = location.images.length || albums.length
    ? { type: "gallery", title: "Photos", icon: "camera", images: location.images, albums, accentColor, background: "default", order: 1 } as PageSection
    : null;
  const newsSection: PageSection | null = news.length
    ? { type: "content", contentSource: "news", contentItems: news, title: "News & Events", icon: "calendar", columns: Math.min(3, news.length), accentColor, background: "muted", order: 2 } as PageSection
    : null;

  return (
    <SiteShell>
      <PageHero title={location.name} subtitle={[area, project.name].filter(Boolean).join(" · ")} imageUrl={location.coverImageUrl || undefined} />
      <SiteBreadcrumbs
        items={[
          { label: "Projects", href: "/projects-hub" },
          { label: project.name, href: projectPath },
          { label: location.name },
        ]}
      />
      <PageBody flush>
        {/* About the place + where it is */}
        <section className="py-6 sm:py-8 md:py-10 [overflow-wrap:anywhere]">
          <div className="container mx-auto px-4">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <div className="space-y-4">
                <SectionHeading title={`About ${location.name}`} icon="map-pin" badge={iconBadgeStyle(undefined, accentColor)} />
                {intro ? (
                  <p className="whitespace-pre-line text-base leading-relaxed text-muted-foreground">{intro}</p>
                ) : (
                  <p className="text-muted-foreground">Part of {project.name}.</p>
                )}
                <div className="flex flex-wrap gap-2 text-sm">
                  {area && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 font-medium">
                      <MapPin className="h-3.5 w-3.5" /> {area}
                    </span>
                  )}
                  <Link
                    to={projectPath}
                    className="inline-flex items-center gap-1 rounded-full px-3 py-1 font-semibold"
                    style={iconBadgeStyle(undefined, accentColor)}
                  >
                    {project.name}
                  </Link>
                </div>
                {location.address && <p className="text-xs text-muted-foreground">{location.address}</p>}
              </div>
              <div className="h-[300px] overflow-hidden rounded-3xl border bg-card shadow-sm sm:h-[360px]">
                <Suspense
                  fallback={
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading map…
                    </div>
                  }
                >
                  <LocationMap region={region} points={[location]} accent={accent} />
                </Suspense>
              </div>
            </div>
          </div>
        </section>

        {photos && <SectionBlock section={photos} />}

        {location.updates.length > 0 && (
          <section className="py-6 sm:py-8 md:py-10 [overflow-wrap:anywhere]">
            <div className="container mx-auto px-4">
              <SectionHeading title="Updates" icon="megaphone" badge={iconBadgeStyle(undefined, accentColor)} />
              <div className="mx-auto max-w-4xl space-y-4">
                {location.updates.map((u, i) => (
                  <article key={u._id || i} className="flex flex-col gap-4 overflow-hidden rounded-2xl border bg-card p-4 shadow-sm sm:flex-row">
                    {u.imageUrl && (
                      <img src={u.imageUrl} alt={u.title} className="h-44 w-full shrink-0 rounded-xl object-cover sm:h-32 sm:w-48" />
                    )}
                    <div className="min-w-0 space-y-1.5">
                      {u.date && (
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          <CalendarDays className="h-3.5 w-3.5" /> {longDate(u.date)}
                        </p>
                      )}
                      <h3 className="text-lg font-semibold leading-snug">{u.title}</h3>
                      {u.body && <p className="whitespace-pre-line text-sm text-muted-foreground">{u.body}</p>}
                      {u.link && (
                        isExternal(localiseTarget(u.link)) ? (
                          <a href={u.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline" style={accent ? { color: accent } : undefined}>
                            Read more <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <Link to={localiseTarget(u.link)} className="inline-flex items-center text-sm font-semibold text-primary hover:underline" style={accent ? { color: accent } : undefined}>
                            Read more
                          </Link>
                        )
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {newsSection && <SectionBlock section={newsSection} />}

        {otherLocations.length > 0 && (
          <section className="py-6 sm:py-8 md:py-10">
            <div className="container mx-auto px-4">
              <SectionHeading title={`More places in ${project.name}`} icon="map" badge={iconBadgeStyle(undefined, accentColor)} />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                {otherLocations.map((o) => (
                  <Link
                    key={o.slug}
                    to={`${projectPath}/locations/${o.slug}`}
                    className="group overflow-hidden rounded-2xl border bg-card shadow-sm transition-shadow hover:shadow-lg"
                  >
                    {o.coverImageUrl ? (
                      <img src={o.coverImageUrl} alt={o.name} className="h-28 w-full object-cover transition-transform group-hover:scale-105" />
                    ) : (
                      <div className="flex h-28 items-center justify-center bg-muted">
                        <MapPin className="h-8 w-8 text-muted-foreground" />
                      </div>
                    )}
                    <div className="p-3">
                      <p className="text-sm font-semibold leading-snug">{o.name}</p>
                      {(o.district || o.state) && <p className="text-xs text-muted-foreground">{o.district || o.state}</p>}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        <div className="container mx-auto px-4 pb-10 text-center">
          <Button variant="outline" className="rounded-full" onClick={() => navigate(projectPath)}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Back to {project.name}
          </Button>
        </div>
      </PageBody>
    </SiteShell>
  );
}
