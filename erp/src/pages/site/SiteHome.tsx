import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users, ArrowRight, Sparkles, Loader2,
  Sprout, ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { VolunteerDialog } from "@/components/site/VolunteerDialog";
import { OnlineDonateDialog } from "@/components/site/OnlineDonateDialog";
import { useQuery } from "@tanstack/react-query";
import { onlinePayments } from "@/lib/api";
import { useConfig } from "@/contexts/ConfigContext";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { MobileBottomNav } from "@/components/site/MobileBottomNav";
import { BackToTop } from "@/components/site/BackToTop";
import { ZakatFab } from "@/components/site/ZakatFab";
import { ScrollProgress } from "@/components/site/ScrollProgress";
import { HeroSlider } from "@/components/site/HeroSlider";
import { useSiteData, getYouTubeId, videoThumb } from "@/hooks/useSiteData";
import { resolveIcon } from "@/lib/siteIcons";
import { ProjectsShowcase } from "@/components/site/ProjectsShowcase";
import { SitePopup } from "@/components/site/SitePopup";
import { ContentRail } from "@/components/site/ContentRail";
import { VideoRow } from "@/components/site/VideoRow";
import { ZakatCalculator } from "@/components/site/ZakatCalculator";
import { AnimatedCounter } from "@/components/site/AnimatedCounter";
import { Reveal } from "@/components/site/Reveal";
import { SectionHeading, textStyle, eyebrowStyle } from "@/components/site/SectionHeading";
import { AnimatedTitle } from "@/components/site/AnimatedTitle";
import { SchemesStack } from "@/components/site/SchemesStack";
import { AssociatesMarquee } from "@/components/site/AssociatesMarquee";
import { VolunteerDonateBand } from "@/components/site/VolunteerDonateBand";
import { DONATE_PAGE_PATH } from "@/types/donatePage";
import { TestimonialsList } from "@/components/site/Testimonials";
import { resolveDonationDefaults } from "@/config/donationDefaults";
import { iconBadgeStyle, colorValue, colorTint, isDarkColor } from "@/lib/siteColors";
import { resolveHomeLayout, resolveHomeHeading, isHomeSectionVisible, type HomeSectionKey, type HomeHeadingStyle } from "@/types/siteHome";
import { usesFloatingZakatButton } from "@/config/orgFeatures";
import { schemePath } from "@/lib/siteSchemes";
import { cn } from "@/lib/utils";

const iconFor = (name?: string) => resolveIcon(name);

// Scheme category → icon and colour now live in config/schemeThemes.ts, keyed
// by category so a card's colour no longer depends on its position in the list.

export default function SiteHome() {
  const navigate = useNavigate();
  const { org } = useConfig();
  const { data, isLoading } = useSiteData();
  const [activeVideo, setActiveVideo] = useState<string | null>(null);

  const s = data?.settings || {};
  const banners = data?.banners || [];
  const counts = s.counts || [];
  const values = s.values || [];
  const projects = data?.projects || [];
  const schemes = data?.schemes || [];
  const blogs = data?.blogs || [];
  const gallery = data?.gallery || [];
  const videos = data?.videos || [];
  const partners = data?.partners || [];
  const faqs = data?.faqs || [];
  const mediaItems = data?.media || [];
  const testimonials = data?.testimonials || [];
  const donation = s.donation || {};
  const donateLink = donation.paymentLink || s.hero?.ctaLink;

  // Donate card content: whatever the admin saved under Website Settings →
  // Donation wins; the org's built-in defaults only fill the gaps. Legacy
  // settings held one account in flat fields, so fold those into the list when
  // no bankAccounts array is present.
  const orgDonationDefaults = resolveDonationDefaults(org.key);
  const legacyAccount = donation.accountNumber
    ? [{
        accountName: donation.accountName,
        accountNumber: donation.accountNumber,
        bankName: donation.bankName,
        ifsc: donation.ifsc,
      }]
    : [];
  const donateContent = {
    qrImageUrl: donation.qrImageUrl || orgDonationDefaults.qrImageUrl,
    accounts: donation.bankAccounts?.length
      ? donation.bankAccounts
      : legacyAccount.length
        ? legacyAccount
        : orgDonationDefaults.accounts,
    // Finance contacts, not the general office ones: transfer proof goes to a
    // different desk than enquiries, so contactDetails is only the last resort.
    whatsapp: orgDonationDefaults.whatsapp || s.contactDetails?.whatsapp,
    email: orgDonationDefaults.email || s.contactDetails?.email,
  };
  // Associate logos come solely from Partners in the admin, which stores name,
  // uploaded logo and link. No bundled fallback: like every other section, the
  // band simply does not render when there is nothing to show.
  // A "#" link is the admin's placeholder for "no website", so drop it rather
  // than wrapping the logo in an anchor that goes nowhere.
  const associateLogos = partners
    .filter((p) => p.logoUrl)
    .map((p) => ({
      name: p.name,
      src: p.logoUrl as string,
      href: p.link && p.link !== "#" ? p.link : undefined,
    }));
  const VisionIcon = resolveIcon(s.vision?.icon || "eye");
  const MissionIcon = resolveIcon(s.mission?.icon || "target");
  // Volunteer sign-up lives in a modal (see VolunteerDialog). The #volunteer
  // hash opens it too, so the footer and nav links still land somewhere real
  // now that the old inline form section is gone.
  const [volunteerOpen, setVolunteerOpen] = useState(false);
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === "#volunteer") setVolunteerOpen(true);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);

  // Online checkout (Easebuzz) — on only when the API has this franchise's
  // merchant keys; otherwise "Donate Now" keeps using the payment link.
  const { data: onlineDonations } = useQuery({
    queryKey: ["online-payments-config"],
    queryFn: async () => (await onlinePayments.config()).data?.enabled ?? false,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  // Fundraising goal progress — re-read every minute (and on tab focus) so the
  // bar moves as gateway payments come in.
  const { data: donationGoal } = useQuery({
    queryKey: ["donation-goal"],
    queryFn: async () => (await onlinePayments.goal()).data ?? null,
    refetchInterval: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const [donateOpen, setDonateOpen] = useState(false);
  const [donateAmount, setDonateAmount] = useState<number | null>(null);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const layout = resolveHomeLayout(s.homeLayout).filter((item) => item.visible);
  // Each section's heading copy and colours: the admin's overrides from
  // Website Settings → Home Page Layout, else the built-in wording.
  const heading = (key: HomeSectionKey) => resolveHomeHeading(s.homeLayout, key);

  // Home sections, rendered in the order chosen in Website Settings → Home Page Layout.
  const renderers: Record<HomeSectionKey, () => ReactNode> = {
    counters: () => counts.length > 0 && (
        <section className="px-3 py-[15px] sm:px-4">
          {/* Brand-green gradient plate — colours sampled from the org logo
              (see --gradient-brand in index.css) — sits as its own band near
              the foot of the page, just above the associates strip/footer. */}
          <div className="container relative mx-auto overflow-hidden rounded-3xl border border-white/10 bg-[image:var(--gradient-brand)] p-4 shadow-2xl sm:p-8">
            {/* Colour blooms behind the cards. They exist so the cards'
                backdrop-blur has something to refract — blurring a flat
                gradient reads as nothing at all. */}
            <div aria-hidden className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full bg-[hsl(var(--brand-lime))]/25 blur-3xl" />
            <div aria-hidden className="pointer-events-none absolute -bottom-24 -right-10 h-72 w-72 rounded-full bg-[hsl(var(--brand-lime))]/15 blur-3xl" />
            <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/10 blur-3xl" />

            {/* flex-wrap + justify-center (not grid) so an incomplete last
                row centers itself instead of hugging the left edge. Cards go
                full width under 400px: two-up there left a ~50px well for the
                figure, which clipped any count past four digits. */}
            <div className="relative flex flex-wrap justify-center gap-3 sm:gap-4">
              {counts.map((c, i) => {
                const Icon = iconFor(c.icon);
                return (
                  <div
                    key={c._id || i}
                    className="group flex w-full items-center gap-3 rounded-2xl border border-white/20 bg-white/10 p-3 shadow-lg shadow-black/10 backdrop-blur-xl transition duration-300 hover:-translate-y-0.5 hover:border-white/35 hover:bg-white/20 min-[400px]:w-[calc(50%-0.375rem)] sm:w-[calc(33.333%-0.667rem)] sm:p-4 lg:w-[calc(25%-0.75rem)]"
                  >
                    {/* Lime from the logo — the admin-picked pastel tints used
                        elsewhere disappear against the dark green plate. */}
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/15 text-[hsl(var(--brand-lime))] transition-colors group-hover:bg-white/25 sm:h-11 sm:w-11">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-base font-extrabold text-white sm:text-xl">
                        <AnimatedCounter value={c.count} />
                      </div>
                      <div className="truncate text-xs text-white/70">{c.title}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ),
    about: () => (
      <section id="about" className="scroll-mt-20 py-6">
        {/* The band used to carry four jobs at once — lead copy, artwork, the
            vision/mission pair, four value panels and the QR donate card — in a
            column that only split in three at `lg`. On a laptop panel or a
            phone that stacked into roughly three screens of scrolling, so the
            section never arrived as a whole. The donate panel now lives in the
            Donate section with the rest of the giving details. */}
        <div className="container mx-auto px-4">
          <div className="grid items-center gap-6 sm:grid-cols-[1.05fr_0.95fr] sm:gap-10">
          <div className="space-y-4">
            <Reveal as="span" className="inline-block">
              <span
                className={cn("inline-block rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wider", !heading("about").eyebrowColor && "bg-primary/10 text-primary")}
                style={eyebrowStyle(heading("about").eyebrowColor)}
              >
                {heading("about").eyebrow}
              </span>
            </Reveal>
            <AnimatedTitle
              as="h2"
              delay={90}
              className="text-2xl font-bold md:text-4xl"
              style={textStyle(heading("about").titleColor)}
              accentFrom={Math.max(1, (s.aboutUs?.title || `About ${org.displayName || org.erpTitle}`).trim().split(/\s+/).length - 1)}
              text={s.aboutUs?.title || `About ${org.displayName || org.erpTitle}`}
            />
            <Reveal as="p" delay={180} className="font-site text-[18px] leading-[1.6] text-[#505256] lg:text-[22px] lg:leading-[33px]">
              {s.aboutUs?.description || org.aboutText || org.tagline}
            </Reveal>
            <Reveal delay={260} className="flex flex-wrap gap-3 pt-1">
              <Button className="rounded-full" onClick={() => navigate("/p/about-us")}>
                Learn More <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
              <Button asChild variant="outline" className="rounded-full">
                <a href="#donate">Donate Now</a>
              </Button>
            </Reveal>
          </div>

          <div className="relative">
            {s.aboutUs?.imageUrl ? (
              <img loading="lazy" decoding="async" src={s.aboutUs.imageUrl} alt="about" className="aspect-[16/11] w-full rounded-3xl object-cover shadow-xl" />
            ) : (
              <div className="flex aspect-[16/11] w-full items-center justify-center rounded-3xl bg-gradient-hero">
                <Sprout className="h-16 w-16 text-primary-foreground/70" />
              </div>
            )}
            {/* White with a soft cast shadow: the accent colour it used to be
                was unreadable once a photo (or the blue fallback panel) sat
                behind it. */}
            <p className="pointer-events-none absolute right-4 top-5 max-w-[7rem] font-serif text-sm italic leading-snug text-white [text-shadow:0_1px_10px_rgba(2,20,35,0.75)]">
              Small Contributions, Big Changes
            </p>
          </div>
          </div>

          {/* Vision + Mission: one short pair rather than two tall cards. The
              icon sits beside the text so each block stays two or three lines. */}
          {(s.vision?.description || s.mission?.description) && (
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {[
                { key: "vision", Icon: VisionIcon, title: s.vision?.title || "Our Vision", body: s.vision?.description, color: s.vision?.color },
                { key: "mission", Icon: MissionIcon, title: s.mission?.title || "Our Mission", body: s.mission?.description, color: s.mission?.color },
              ].filter((x) => x.body).map((x, i) => (
                <Reveal key={x.key} delay={i * 100} className="h-full">
                  <Card className="h-full border-border/60">
                    <CardContent className="flex gap-3 p-4">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={iconBadgeStyle(x.color)}>
                        <x.Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold">{x.title}</h3>
                        <p className="mt-1 text-sm leading-snug text-muted-foreground">{x.body}</p>
                      </div>
                    </CardContent>
                  </Card>
                </Reveal>
              ))}
            </div>
          )}

          {/* Values as a row of steps: four soft cards, each with a large tinted
              icon disc, the figure, the title and a short underline, and from `lg`
              a chevron in the gap that hands on to the next card.

              Each card takes its colour from its own settings (accent: icon,
              figure, underline, chevron; optional card background), falling back
              to the site's orange and white. flex-wrap + justify-center rather
              than a grid so a short last row — five values, six — sits in the
              middle instead of hugging the left edge; the chevron is left off
              the last card of every row, since nothing follows it there. Two
              per row below `lg`, where the chevrons are dropped. */}
          {values.length > 0 && (
            <div className="mt-10 flex flex-wrap justify-center gap-4 sm:gap-6 lg:gap-x-10 lg:gap-y-8">
              {values.map((v, i) => {
                const Icon = iconFor(v.icon);
                const tone = v.color ? colorValue(v.color) : "hsl(var(--warning))";
                const wash = v.color ? colorTint(v.color, 0.14) : "hsl(var(--warning) / 0.14)";
                const surface = v.backgroundColor ? colorValue(v.backgroundColor) : "";
                const onDark = !!surface && isDarkColor(surface);
                const lastInRow = i % 4 === 3 || i === values.length - 1;
                return (
                  <Reveal
                    key={v._id || i}
                    delay={i * 80}
                    className="relative w-[calc(50%-0.5rem)] sm:w-[calc(50%-0.75rem)] lg:w-[calc(25%-1.875rem)]"
                  >
                    <div
                      className="flex h-full flex-col rounded-3xl bg-card p-4 shadow-[0_12px_40px_-14px_rgba(15,23,42,0.18)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_44px_-14px_rgba(15,23,42,0.24)] sm:p-6 lg:p-8"
                      style={surface ? { backgroundColor: surface } : undefined}
                    >
                      <div
                        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full sm:h-20 sm:w-20 lg:h-28 lg:w-28"
                        style={{ backgroundColor: wash, color: tone }}
                      >
                        <Icon className="h-7 w-7 sm:h-10 sm:w-10 lg:h-12 lg:w-12" strokeWidth={1.75} />
                      </div>
                      <span
                        className="mt-4 block font-site text-4xl font-bold leading-none sm:text-5xl lg:mt-6 lg:text-6xl"
                        style={{ color: tone }}
                      >
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {/* Inline weight: `.site-font h3` sets 500 and outranks a utility class. */}
                      <h3
                        className={cn("mt-2 font-site text-lg leading-tight sm:text-xl lg:mt-3 lg:text-[1.65rem]", onDark ? "text-white" : "text-[#010101]")}
                        style={{ fontWeight: 600 }}
                      >
                        {v.title}
                      </h3>
                      {v.description && (
                        <p className={cn("mt-1.5 font-site text-[14px] leading-snug", onDark ? "text-white/80" : "text-muted-foreground")}>
                          {v.description}
                        </p>
                      )}
                      {/* Pinned to the foot so the underlines line up across a row
                          even when descriptions differ in length. */}
                      <div className="mt-auto pt-5 lg:pt-7">
                        <span className="block h-1.5 w-10 rounded-full lg:w-14" style={{ backgroundColor: tone }} />
                      </div>
                    </div>

                    {!lastInRow && (
                      <span
                        aria-hidden
                        className="absolute -right-10 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full lg:flex"
                        style={{ backgroundColor: wash, color: tone }}
                      >
                        <ChevronRight className="h-6 w-6" strokeWidth={3} />
                      </span>
                    )}
                  </Reveal>
                );
              })}
            </div>
          )}
        </div>
      </section>
    ),
    projects: () => projects.length > 0 && (
        <section id="projects" className="scroll-mt-20 bg-muted/60 py-4">
          <div className="container mx-auto px-4">
            <SectionHeading {...heading("projects")} colors={heading("projects")} />
            <ProjectsShowcase projects={projects} />
            <div className="mt-5 text-center sm:mt-6">
              <Button variant="outline" className="rounded-full" onClick={() => navigate("/projects-hub")}>
                View all projects <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          </div>
        </section>
      ),
    schemes: () => schemes.length > 0 && (
        <section id="schemes" className="relative scroll-mt-20 overflow-hidden bg-[hsl(var(--secondary)/0.12)] py-5">
          <div className="container relative mx-auto px-4">
            <SchemesStack
              schemes={schemes}
              heading={heading("schemes")}
              onOpen={(sc) => navigate(schemePath(sc))}
              onViewAll={() => navigate("/schemes")}
            />
          </div>
        </section>
      ),
    calculator: () => (
      <section id="calculator" className="relative scroll-mt-20 overflow-hidden bg-[hsl(var(--brand-green))]/[0.04] pb-4 pt-6 sm:pb-6 sm:pt-10">
        {/* Decorative arabesque wash, matching the other branded bands. */}
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <Sparkles className="absolute -left-10 top-8 h-64 w-64 text-primary/[0.04]" />
          <Sprout className="absolute -right-12 bottom-0 h-72 w-72 text-primary/[0.05]" />
        </div>
        <div className="container relative mx-auto px-4">
          <SectionHeading {...heading("calculator")} colors={heading("calculator")} />
          <ZakatCalculator />
        </div>
      </section>
    ),
    gallery: () => gallery.length > 0 && (
        <section id="gallery" className="scroll-mt-20 bg-gray-50 py-4 sm:py-6">
          <div className="container mx-auto px-4">
            <SectionHeading {...heading("gallery")} colors={heading("gallery")} />
            {gallery.length > 0 && (
              <div className="rounded-3xl border border-border/50 bg-card p-5 shadow-sm sm:p-6">
                <div className="grid grid-cols-3 gap-3">
                  {gallery.slice(0, 3).map((a, i) => (
                    <Reveal key={a._id} delay={i * 100} className="min-w-0">
                      <button
                        onClick={() => navigate(`/gallery/${a._id}`)}
                        className="group relative block aspect-square w-full overflow-hidden rounded-xl bg-muted"
                      >
                        {a.coverImageUrl ? (
                          <img loading="lazy" decoding="async" src={a.coverImageUrl} alt={a.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-hero"><Sparkles className="h-6 w-6 text-primary-foreground/70" /></div>
                        )}
                        {/* Album title on hover — three larger tiles have room for
                            it where four small ones did not. */}
                        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent p-2 text-left text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                          {a.title}
                        </span>
                      </button>
                    </Reveal>
                  ))}
                </div>
                <div className="mt-5 text-center">
                  <Button variant="outline" className="rounded-full" onClick={() => navigate("/gallery")}>
                    View all photos <ArrowRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

          </div>
        </section>
      ),
    videos: () => videos.length > 0 && (
        <section id="videos" className="scroll-mt-20 py-4 sm:py-6">
          <div className="container mx-auto px-4">
            <VideoRow
              videos={videos.map((v) => ({
                _id: v._id,
                title: v.title,
                videoUrl: v.videoUrl,
                thumbnailUrl: videoThumb(v.videoUrl, v.thumbnailUrl),
              }))}
              channelName={org.displayName || "People's Foundation"}
              heading={heading("videos").title}
              headingColors={heading("videos")}
              onPlay={(url) => setActiveVideo(url)}
              onExplore={() => navigate("/videos")}
            />
          </div>
        </section>
      ),
    blogs: () => blogs.length > 0 && (
        <section id="blogs" className="scroll-mt-20 bg-[#faf7f2] py-4 sm:py-6">
          <div className="container mx-auto px-4">
            {/* Same card as the news band, matching the marketing site. */}
            <ContentRail
              heading={heading("blogs").title}
              headingColors={heading("blogs")}
              onOpen={(slug) => navigate(`/blog/${slug}`)}
              items={blogs.slice(0, 6).map((b) => ({
                _id: b.slug,
                title: b.title,
                imageUrl: b.coverImageUrl,
                eyebrow: (b.category || "general").replace(/_/g, " "),
                meta: b.publishDate
                  ? new Date(b.publishDate).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
                  : "",
                byline: b.author ? `By ${b.author}` : undefined,
              }))}
            />
            <div className="mt-5 text-center">
              <Button variant="outline" className="rounded-full" onClick={() => navigate("/blogs")}>
                View all posts <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          </div>
        </section>
      ),
    media: () => mediaItems.length > 0 && (
        <section className="py-4">
          <div className="container mx-auto px-4">
            <SectionHeading {...heading("media")} colors={heading("media")} />
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {mediaItems.slice(0, 8).map((m, i) => (
                <Reveal key={m._id} delay={i * 80} className="h-full">
                  <a href={m.link || "#"} target="_blank" rel="noreferrer"
                    className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border/60 bg-card transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
                    {m.imageUrl && <img loading="lazy" decoding="async" src={m.imageUrl} alt={m.title} className="h-36 w-full object-cover" />}
                    <div className="space-y-1 p-4">
                      {m.source && <span className="text-xs font-medium uppercase tracking-wide text-primary">{m.source}</span>}
                      <h3 className="font-malayalam text-[19px] font-normal leading-[1.2] sm:text-[20px]">{m.title}</h3>
                    </div>
                  </a>
                </Reveal>
              ))}
            </div>
            <div className="mt-5 text-center">
              <Button variant="outline" className="rounded-full" onClick={() => navigate("/media")}>
                View more <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          </div>
        </section>
      ),
    donation: () => (
      <section id="donate" className="scroll-mt-20 py-4">
        <div className="container mx-auto px-4">
          <VolunteerDonateBand
            heading={donation.heading}
            description={donation.description}
            paymentLink={donation.paymentLink}
            goal={donationGoal?.enabled && donationGoal.target ? {
              title: donationGoal.title,
              target: donationGoal.target,
              raised: donationGoal.raised ?? 0,
              // `raised` includes offline amounts the admin added; the count is
              // online payments only, so it is left out rather than mislead.
              donations: donationGoal.manualRaised ? 0 : donationGoal.donations ?? 0,
            } : null}
            onDonate={onlineDonations ? (amount) => { setDonateAmount(amount); setDonateOpen(true); } : undefined}
            viewMoreHref={DONATE_PAGE_PATH}
            onVolunteer={() => setVolunteerOpen(true)}
            volunteer={{
              eyebrow: donation.volunteerEyebrow,
              title: donation.volunteerTitle,
              description: donation.volunteerDescription,
              backgroundColor: donation.volunteerBackgroundColor,
              textColor: donation.volunteerTextColor,
            }}
            donate={{
              eyebrow: donation.donateEyebrow,
              backgroundColor: donation.donateBackgroundColor,
              textColor: donation.donateTextColor,
            }}
          />
          {donation.enabled && (donation.accountName || donation.accountNumber || donation.bankName) && (
            /* The QR moved here from the About band: it belongs beside the
               account details, and its white plate was most of what made About
               three screens tall. */
            <div className="mt-5 flex flex-col gap-5 rounded-2xl border border-border/50 bg-card p-5 text-sm shadow-sm sm:flex-row sm:items-center">
              {donateContent.qrImageUrl && (
                <img
                  src={donateContent.qrImageUrl}
                  alt="Scan to donate"
                  loading="lazy"
                  decoding="async"
                  className="mx-auto h-32 w-32 shrink-0 rounded-xl bg-white object-contain p-1.5 shadow-sm sm:mx-0"
                />
              )}
              <div className="grid flex-1 gap-x-8 gap-y-2 sm:grid-cols-2">
                {donation.accountName && <Row label="Account Name" value={donation.accountName} />}
                {donation.accountNumber && <Row label="Account No." value={donation.accountNumber} />}
                {donation.bankName && <Row label="Bank" value={donation.bankName} />}
                {donation.ifsc && <Row label="IFSC" value={donation.ifsc} />}
                {donation.upiId && <Row label="UPI ID" value={donation.upiId} />}
              </div>
            </div>
          )}
        </div>
      </section>
    ),
    // The single logo band, just above the footer. It replaced a second,
    // near-identical "Our Associates & Partners" strip that read the same
    // Partners records — two sections showing one dataset.
    associates: () => associateLogos.length > 0 && (
      <section id="associates" className="scroll-mt-20 border-t border-border/40 py-5 sm:py-8">
        {/* Strip shares the page container with the heading — it used to be
            full-bleed, which made it wider than every other section. */}
        <div className="container mx-auto px-4">
          <SectionHeading {...heading("associates")} colors={heading("associates")} />
          <AssociatesMarquee logos={associateLogos} />
        </div>
      </section>
    ),
    testimonials: () => testimonials.length > 0 && (
      <section id="testimonials" className="scroll-mt-20 bg-[#faf7f2] py-6 sm:py-10">
        <div className="container mx-auto px-4">
          <SectionHeading {...heading("testimonials")} colors={heading("testimonials")} />
          <TestimonialsList items={testimonials} />
        </div>
      </section>
    ),
    faq: () => faqs.length > 0 && (
        <section id="faq" className="scroll-mt-20 py-4">
          <div className="container mx-auto max-w-3xl px-4">
            <SectionHeading {...heading("faq")} colors={heading("faq")} />
            <Reveal delay={80}>
              <Accordion type="single" collapsible className="w-full">
                {faqs.map((f) => (
                  <AccordionItem key={f._id} value={f._id}>
                    <AccordionTrigger className="text-left">{f.question}</AccordionTrigger>
                    <AccordionContent className="text-muted-foreground">{f.answer}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </Reveal>
          </div>
        </section>
      ),
  };

  return (
    <div className="site-font min-h-screen bg-background">
      <ScrollProgress />
      <SiteHeader />

      {/* STICKY HERO — pinned via .site-hero (position: sticky); the
          .site-page-body sibling below slides up and covers it. Pure CSS. */}
      <section className="site-hero" aria-label="Highlights">
        <HeroSlider banners={banners} hero={{ ...s.hero, ctaText: s.hero?.ctaText || "Donate Now", ctaLink: s.hero?.ctaLink || donateLink }} />
      </section>

      {/* COVERING SHEET — relative + higher z-index + opaque background is
          what makes it visually slide over the pinned hero. */}
      <div className="site-page-body">
        {layout.map(({ key }) => {
          // Several renderers return false when they have no content — skip the
          // reveal wrapper entirely rather than leaving an empty hidden div.
          const section = renderers[key]();
          return section ? <Reveal key={key}>{section}</Reveal> : null;
        })}

        <SiteFooter settings={s} />
      </div>

      <SitePopup popup={s.popup} />
      <MobileBottomNav />
      <BackToTop />
      {/* The home page renders its own chrome rather than going through
          SiteShell, so the floating shortcut has to be mounted here too. */}
      {isHomeSectionVisible(s.homeLayout, "calculator") && usesFloatingZakatButton(org.key) && <ZakatFab />}

      {/* Video lightbox */}
      <VolunteerDialog open={volunteerOpen} onOpenChange={setVolunteerOpen} />
      <OnlineDonateDialog open={donateOpen} onOpenChange={setDonateOpen} amount={donateAmount} />

      <Dialog open={!!activeVideo} onOpenChange={(o) => !o && setActiveVideo(null)}>
        <DialogContent className="max-w-3xl overflow-hidden p-0">
          {activeVideo && (
            getYouTubeId(activeVideo) ? (
              <div className="aspect-video w-full">
                <iframe
                  className="h-full w-full"
                  src={`https://www.youtube.com/embed/${getYouTubeId(activeVideo)}?autoplay=1`}
                  title="Video"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <video src={activeVideo} controls autoPlay className="aspect-video w-full" />
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  // Tuned for the light card these sit on: the label used to be
  // `text-primary-foreground/75` and the rule `border-white/15`, both of which
  // are near-white — so every label rendered invisible against the panel.
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 pb-2 last:border-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}
