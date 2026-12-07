// Shared types for the public /donate page (DonatePage model in the API).
import type { PageSection, SitePageHero } from "./sitePage";

export type DonorNameDisplay = "full" | "short" | "anonymous";
export type DonateSectionsPosition = "top" | "bottom";

export interface DonatePageProgress {
  /** '' = the campaign title, else "Campaign Progress". */
  title?: string;
  showDays: boolean;
  showDates: boolean;
  showDonations: boolean;
  showDonors: boolean;
  showAverage: boolean;
  showHighest: boolean;
  showRemaining: boolean;
}

export interface DonatePageDonors {
  visible: boolean;
  title?: string;
  subtitle?: string;
  nameDisplay: DonorNameDisplay;
  showAmounts: boolean;
}

export interface DonatePageCard {
  eyebrow?: string;
  title?: string;
  description?: string;
  presetAmounts: number[];
}

export interface DonatePage {
  _id?: string;
  status: "draft" | "published";
  hero?: SitePageHero;
  donateCard: DonatePageCard;
  progress: DonatePageProgress;
  donors: DonatePageDonors;
  showBankDetails: boolean;
  sectionsPosition: DonateSectionsPosition;
  sections: PageSection[];
  seo?: { title?: string; description?: string };
  updatedAt?: string;
}

/** The fundraising campaign (WebsiteSettings.donation goal fields) with live totals. */
export interface DonationCampaign {
  goalEnabled: boolean;
  title: string;
  target: number;
  startDate: string | null;
  endDate: string | null;
  /** Gateway payments + manual entries — what the progress bar shows. */
  raised: number;
  /** Completed gateway payments inside the campaign dates. */
  onlineRaised: number;
  /** Money an admin recorded as received outside the gateway. */
  manualRaised: number;
  manualEntries: number;
  /** Payments, donors, average and highest count gateway payments only. */
  donations: number;
  donors: number;
  average: number;
  highest: number;
  lastDonationAt: string | null;
}

export interface PublicDonatePage {
  page: DonatePage;
  campaign: DonationCampaign;
  onlineEnabled: boolean;
}

export interface PublicDonor {
  /** null = shown as "Anonymous Donor". */
  name: string | null;
  /** Absent when the page hides amounts. */
  amount?: number;
  createdAt: string;
}

export interface PublicDonorsPage {
  items: PublicDonor[];
  page: number;
  pages: number;
  total: number;
  perPage: number;
}

/** Money received outside the gateway, entered by an admin; adds to the progress bar. */
export interface ManualContribution {
  _id: string;
  label: string;
  amount: number;
  receivedOn: string | null;
  note?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ManualContributionInput {
  label: string;
  amount: number;
  receivedOn: string | null;
  note: string;
}

/** Campaign fields as the admin builder edits them (dates as yyyy-mm-dd). */
export interface DonateCampaignForm {
  goalEnabled: boolean;
  goalAmount: string;
  goalTitle: string;
  goalStartDate: string;
  goalEndDate: string;
}

export const NAME_DISPLAY_LABELS: Record<DonorNameDisplay, string> = {
  short: "First name + initial (e.g. Anita J.)",
  full: "Full name as entered",
  anonymous: "Hide all names (Anonymous Donor)",
};

export const SECTIONS_POSITION_LABELS: Record<DonateSectionsPosition, string> = {
  top: "Above the campaign (right under the hero)",
  bottom: "Below the campaign and donors list",
};

export const DONATE_PAGE_PATH = "/donate";
