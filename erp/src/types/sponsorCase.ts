// "Sponsor a Case" table on /donate (SponsorCaseTable + Sponsorship models in the API).

export type SponsorCaseAlign = "left" | "center" | "right";
/** Relative to the campaign block (progress bar, donate card, supporters list). */
export type SponsorCasePosition = "above" | "below";

export interface SponsorCaseColumn {
  /** Stable id the row cells are keyed by; renaming the heading keeps the data. */
  key: string;
  label: string;
  align: SponsorCaseAlign;
}

export interface SponsorCaseRow {
  /** Absent on a row added in the editor and not saved yet. */
  _id?: string;
  cells: Record<string, string>;
}

export interface SponsorCaseTable {
  enabled: boolean;
  position: SponsorCasePosition;
  /** '' = "Sponsor a Case". */
  title: string;
  subtitle: string;
  /** '' = "Action". */
  actionHeader: string;
  /** Key of the column whose value pre-fills the sponsor amount; '' = none. */
  amountColumn: string;
  columns: SponsorCaseColumn[];
  rows: SponsorCaseRow[];
  updatedAt?: string;
}

export type SponsorshipStatus = "new" | "contacted" | "paid" | "cancelled";

/** A row's active sponsorship, as the admin table editor shows it. */
export interface RowSponsorship {
  _id: string;
  sponsorNumber: number;
  name: string;
  status: SponsorshipStatus;
  amount: number;
  createdAt: string;
}

export interface AdminSponsorCases {
  table: SponsorCaseTable;
  exists: boolean;
  /** row id → its active sponsorship */
  sponsored: Record<string, RowSponsorship>;
}

export interface PublicSponsorCaseRow {
  _id: string;
  cells: Record<string, string>;
  sponsored: boolean;
}

export interface PublicSponsorCases {
  title: string;
  subtitle: string;
  position: SponsorCasePosition;
  actionHeader: string;
  amountColumn: string;
  columns: SponsorCaseColumn[];
  rows: PublicSponsorCaseRow[];
}

export interface SponsorshipInput {
  rowId: string;
  name: string;
  mobile: string;
  email: string;
  country: string;
  city: string;
  amount: number;
  /** Honeypot — always empty for people. */
  website?: string;
}

export interface SponsorshipResult {
  sponsorNumber: number;
  name: string;
  amount: number;
  rowId: string;
}

export interface Sponsorship {
  _id: string;
  sponsorNumber: number;
  row: string;
  caseDetails: Array<{ label: string; value: string }>;
  name: string;
  mobile: string;
  email: string;
  country: string;
  city: string;
  amount: number;
  status: SponsorshipStatus;
  active: boolean;
  handledBy?: { _id: string; name?: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface SponsorshipsPage {
  items: Sponsorship[];
  counts: Record<SponsorshipStatus | "all", number>;
  pagination: { page: number; limit: number; total: number; pages: number };
}

export const SPONSORSHIP_STATUS_LABELS: Record<SponsorshipStatus, string> = {
  new: "New",
  contacted: "Contacted",
  paid: "Payment received",
  cancelled: "Cancelled",
};

export const SPONSOR_POSITION_LABELS: Record<SponsorCasePosition, string> = {
  above: "Above the campaign progress",
  below: "Below the campaign progress and supporters",
};

export const DEFAULT_SPONSOR_TITLE = "Sponsor a Case";
export const DEFAULT_ACTION_HEADER = "Action";

/**
 * The number in a cell such as "₹12,00,000", "48,000" or "Rs. 6000/-",
 * or null when there is none. Used to pre-fill the sponsor amount.
 */
export function amountFromCell(text?: string): number | null {
  if (!text) return null;
  const match = text.replace(/,/g, "").match(/\d+(\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : null;
}
