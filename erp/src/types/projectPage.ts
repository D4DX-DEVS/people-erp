// Shared types for per-project detail pages (ProjectPage model in the API).
import type { PageSection, SectionBackground, SitePageHero } from "./sitePage";

export interface ProjectPageOverview {
  visible: boolean;
  showDates: boolean;
  showProgress: boolean;
  showBeneficiaries: boolean;
  showBudget: boolean;
  showMilestones: boolean;
  /** Swatch name or hex. Empty = brand colour. */
  accentColor?: string;
  background: SectionBackground;
  backgroundColor?: string;
}

/** Partners ("associates") listed on the project page. */
export interface ProjectPageAssociates {
  visible: boolean;
  /** Section heading; empty = "Our Associates". */
  title?: string;
  /** Partner ids, in display order. */
  partners: string[];
}

/** Map a project page plots its locations on. */
export type ProjectMapRegion = "kerala" | "india";

/** One place the project works in. district/state come from the map boundaries. */
export interface ProjectLocationPoint {
  _id?: string;
  name: string;
  description?: string;
  /** Full address from the place search, for reference. */
  address?: string;
  lat: number;
  lng: number;
  /** Kerala district the point falls in ("" outside Kerala). */
  district?: string;
  state?: string;
  /** Optional public page for this place (photos, albums, news). */
  page?: ProjectLocationPage;
}

/** A local news item written on a location page. */
export interface ProjectLocationUpdate {
  _id?: string;
  title: string;
  date?: string;
  body?: string;
  imageUrl?: string;
  imageKey?: string;
  link?: string;
}

/** Public page of one map location: /projects-hub/:slug/locations/:page.slug */
export interface ProjectLocationPage {
  enabled: boolean;
  /** Set by the server from the name when empty; unique on the project page. */
  slug?: string;
  intro?: string;
  coverImageUrl?: string;
  coverImageKey?: string;
  images?: Array<{ imageUrl: string; imageKey?: string; caption?: string }>;
  /** Gallery albums shown on the page. */
  galleryAlbums?: string[];
  /** News & Events posts linked to the place. */
  news?: string[];
  updates?: ProjectLocationUpdate[];
}

export const emptyLocationPage = (): ProjectLocationPage => ({
  enabled: true, intro: "", images: [], galleryAlbums: [], news: [], updates: [],
});

/** Public payload of a location page. */
export interface PublicLocationDetail {
  project: { _id: string; name: string; slug: string };
  region: ProjectMapRegion;
  accentColor?: string;
  location: Omit<ProjectLocationPoint, "page"> & {
    intro?: string;
    coverImageUrl?: string;
    images: Array<{ imageUrl: string; caption?: string }>;
    updates: ProjectLocationUpdate[];
  };
  albums: Array<{ _id: string; title: string; coverImageUrl: string; imageCount: number }>;
  news: Array<{ _id: string; title: string; description?: string; category?: string; imageUrl?: string; publishDate?: string }>;
  otherLocations: Array<{ name: string; slug: string; district?: string; state?: string; coverImageUrl?: string }>;
}

/** Public URL of a location page, or null when the place has none. */
export const locationPagePath = (projectSlug: string | undefined, p: ProjectLocationPoint) =>
  projectSlug && p.page?.enabled && p.page.slug ? `/projects-hub/${projectSlug}/locations/${p.page.slug}` : null;

export interface ProjectLocationMap {
  visible: boolean;
  region: ProjectMapRegion;
  /** Section heading; empty = "Where We Work". */
  title?: string;
  subtitle?: string;
  points: ProjectLocationPoint[];
}

export interface ProjectPage {
  _id?: string;
  project: string;
  slug: string;
  status: "draft" | "published";
  summary?: string;
  coverImageUrl?: string;
  coverImageKey?: string;
  hero?: SitePageHero;
  overview: ProjectPageOverview;
  associates?: ProjectPageAssociates;
  locationMap?: ProjectLocationMap;
  sections: PageSection[];
  seo?: { title?: string; description?: string };
  createdAt?: string;
  updatedAt?: string;
}

/** Slice of the Project record the admin builder and list receive. */
export interface ProjectPageProject {
  _id: string;
  name: string;
  code?: string;
  description?: string;
  category?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  /** Position on the public website, 1 = first (Website → Project Pages → Arrange order). */
  displayOrder?: number;
}

/** Row of the admin list: every project with its page (null until built). */
export interface ProjectPageRow {
  project: ProjectPageProject;
  page: Pick<ProjectPage, "_id" | "slug" | "status" | "coverImageUrl" | "updatedAt"> | null;
}

export interface PublicBrochure {
  _id: string;
  title: string;
  description?: string;
  fileUrl: string;
  fileName?: string;
  category?: string;
}

export interface PublicTestimonial {
  _id: string;
  name: string;
  designation?: string;
  location?: string;
  comment: string;
  photoUrl?: string;
}

export interface PublicPartner {
  _id: string;
  name: string;
  logoUrl?: string;
  link?: string;
}

/** Content other modules link to the project (Brochures, Testimonials, Partners). */
export interface ProjectExtras {
  brochures: PublicBrochure[];
  testimonials: PublicTestimonial[];
  associates: { title?: string; items: PublicPartner[] };
}

/** Public detail payload: the published page plus the public slice of its project. */
export interface PublicProjectDetail {
  extras?: ProjectExtras;
  page: ProjectPage;
  project: ProjectPageProject & {
    progress?: {
      percentage?: number;
      milestones?: Array<{ _id?: string; name?: string; description?: string; targetDate?: string; completedDate?: string; status?: string }>;
    };
    targetBeneficiaries?: { estimated?: number; actual?: number };
    budget?: { total?: number; spent?: number; currency?: string };
  };
}

/** Projects the public site shows; other statuses get a warning in the builder. */
export const PUBLIC_PROJECT_STATUSES = ["active", "approved", "completed"];

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  approved: "Approved",
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function emptyLocationMap(): ProjectLocationMap {
  return { visible: false, region: "kerala", title: "", subtitle: "", points: [] };
}

export function emptyProjectPage(project: ProjectPageProject): ProjectPage {
  return {
    project: project._id,
    slug: "",
    status: "draft",
    summary: "",
    coverImageUrl: "",
    coverImageKey: "",
    hero: { title: "", subtitle: "", imageUrl: "", imageKey: "" },
    overview: {
      visible: true,
      showDates: true,
      showProgress: true,
      showBeneficiaries: true,
      showBudget: false,
      showMilestones: false,
      accentColor: "",
      background: "muted",
      backgroundColor: "",
    },
    associates: { visible: false, title: "", partners: [] },
    locationMap: emptyLocationMap(),
    sections: [],
    seo: { title: "", description: "" },
  };
}
