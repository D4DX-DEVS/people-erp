import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteShell, PageHero, PageBody } from "@/components/site/SiteShell";
import { SiteBreadcrumbs } from "@/components/site/SiteBreadcrumbs";
import { PageSections, SectionBlock } from "@/components/site/PageSections";
import { ProjectLocations } from "@/components/site/ProjectLocations";
import { usePublicProjectPage } from "@/hooks/useSitePages";
import { categoryLabel, projectImage } from "@/lib/siteProjects";
import type { PageSection, SectionItem } from "@/types/sitePage";
import { type PublicProjectDetail, PROJECT_STATUS_LABELS } from "@/types/projectPage";

const monthYear = (d?: string) =>
  d ? new Date(d).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "";

const money = (amount?: number, currency?: string) => {
  if (amount === undefined || amount === null) return "";
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR", maximumFractionDigits: 0 }).format(amount);
  } catch {
    return String(amount);
  }
};

/**
 * The automatic "at a glance" block: description + live facts from the
 * project record, rendered through the same section blocks as the builder so
 * icons, accent colour and background match the rest of the page.
 */
function overviewSections({ page, project }: PublicProjectDetail): PageSection[] {
  const ov = page.overview;
  if (!ov?.visible) return [];
  const style = { accentColor: ov.accentColor, background: ov.background, backgroundColor: ov.backgroundColor };

  const facts: SectionItem[] = [
    { icon: "layers", title: "Category", value: categoryLabel(project.category) },
    { icon: "badge-check", title: "Status", value: PROJECT_STATUS_LABELS[project.status || ""] || project.status || "" },
  ];
  if (ov.showDates && (project.startDate || project.endDate)) {
    facts.push({ icon: "calendar", title: "Timeline", value: [monthYear(project.startDate), monthYear(project.endDate)].filter(Boolean).join(" – ") });
  }
  if (ov.showProgress && project.progress?.percentage !== undefined) {
    facts.push({ icon: "trending-up", title: "Progress", value: `${project.progress.percentage}%` });
  }
  if (ov.showBeneficiaries && project.targetBeneficiaries?.estimated) {
    const { actual = 0, estimated } = project.targetBeneficiaries;
    facts.push({ icon: "users", title: "Beneficiaries", value: actual ? `${actual} / ${estimated}` : `${estimated}` });
  }
  if (ov.showBudget && project.budget?.total !== undefined) {
    facts.push({ icon: "wallet", title: "Budget", value: money(project.budget.total, project.budget.currency) });
    if (project.budget.spent) facts.push({ icon: "coins", title: "Spent", value: money(project.budget.spent, project.budget.currency) });
  }

  const sections: PageSection[] = [];
  if (project.description?.trim()) {
    sections.push({ type: "richtext", title: "About this project", content: project.description, ...style, order: 0 });
  }
  sections.push({ type: "stats", title: sections.length ? "" : "At a glance", items: facts, columns: Math.min(4, facts.length), ...style, order: 1 });

  const milestones = ov.showMilestones ? project.progress?.milestones || [] : [];
  if (milestones.length) {
    sections.push({
      type: "timeline",
      title: "Milestones",
      icon: "flag",
      accentColor: ov.accentColor,
      background: "default",
      order: 2,
      items: milestones.map((m) => ({
        value: monthYear(m.completedDate || m.targetDate),
        title: m.name,
        description: [m.description, m.status ? `Status: ${m.status.replace(/_/g, " ")}` : ""].filter(Boolean).join("\n"),
      })),
    });
  }
  return sections;
}

/**
 * Content other modules link to this project — testimonials and brochures
 * marked "list on project pages", and the associates (Partners) the page
 * picked — rendered as live-content sections so they share the page styling.
 */
function extraSections({ extras }: PublicProjectDetail): PageSection[] {
  if (!extras) return [];
  const sections: PageSection[] = [];
  if (extras.testimonials?.length) {
    sections.push({
      type: "content", contentSource: "testimonials", contentItems: extras.testimonials,
      title: "What People Say", icon: "message-circle", background: "muted", order: 100,
    });
  }
  if (extras.associates?.items?.length) {
    sections.push({
      type: "content", contentSource: "partners", contentItems: extras.associates.items,
      title: extras.associates.title || "Our Associates", icon: "handshake", background: "default", order: 101,
    });
  }
  if (extras.brochures?.length) {
    sections.push({
      type: "content", contentSource: "brochures", contentItems: extras.brochures,
      title: "Brochures & Reports", subtitle: "Download documents about this project.", icon: "book-open",
      columns: extras.brochures.length <= 2 ? 2 : 3, background: "default", order: 102,
    });
  }
  return sections;
}

export default function ProjectDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { data, isLoading } = usePublicProjectPage(slug);

  useEffect(() => {
    if (data) document.title = data.page.seo?.title || data.project.name;
  }, [data]);

  if (isLoading) return <SiteShell loading />;

  if (!data) {
    return (
      <SiteShell>
        <div className="container mx-auto flex flex-col items-center justify-center gap-4 px-4 py-32 text-center">
          <Sparkles className="h-12 w-12 text-muted-foreground" />
          <h1 className="text-2xl font-bold">Project not found</h1>
          <p className="max-w-md text-muted-foreground">This project page doesn't exist or is no longer available.</p>
          <Button className="rounded-full" onClick={() => navigate("/projects-hub")}>All projects</Button>
        </div>
      </SiteShell>
    );
  }

  const { page, project } = data;

  return (
    <SiteShell>
      {/* Falls through to the same artwork and summary the project's card
          carries on the home page and the hub, so an auto-generated page is
          not a bare gradient band where the card had a photo. */}
      <PageHero
        title={page.hero?.title || project.name}
        subtitle={page.hero?.subtitle || page.summary}
        titleStyle={page.hero?.titleStyle}
        subtitleStyle={page.hero?.subtitleStyle}
        imageUrl={page.hero?.imageUrl || page.coverImageUrl || projectImage({ ...project, coverImageUrl: page.coverImageUrl })}
      />
      <SiteBreadcrumbs
        items={[{ label: "Projects", href: "/projects-hub" }, { label: page.hero?.title || project.name }]}
      />
      {/* flush: the section blocks carry their own padding and their own
          full-width background bands, which have to reach the card's edges. */}
      <PageBody flush>
        {overviewSections(data).map((s) => (
          <SectionBlock key={`overview-${s.order}`} section={s} />
        ))}
        <ProjectLocations map={page.locationMap} accentColor={page.overview?.accentColor} projectSlug={page.slug || slug} />
        <PageSections sections={page.sections} />
        {extraSections(data).map((s) => (
          <SectionBlock key={`extra-${s.order}`} section={s} />
        ))}
        <div className="container mx-auto px-4 pb-10 text-center">
          <Button variant="outline" className="rounded-full" onClick={() => navigate("/projects-hub")}>
            <ArrowLeft className="mr-1 h-4 w-4" /> All projects
          </Button>
        </div>
      </PageBody>
    </SiteShell>
  );
}
