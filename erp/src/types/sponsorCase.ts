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
/** offline = money the office recorded as received outside the gateway; records from before this have none. */
export type SponsorshipSource = "website" | "offline";

/** One of a row's active sponsorships, as the admin table editor shows it. */
export interface RowSponsorship {
  _id: string;
  sponsorNumber: number;
  name: string;
  status: SponsorshipStatus;
  amount: number;
  source?: SponsorshipSource;
  createdAt: string;
}

/**
 * How far a case is funded. A case takes many sponsors: the active (not
 * cancelled) pledges add up to `pledged`. With no amount in the table's amount
 * column, `target` and `remaining` are null and the first sponsor closes it.
 */
export interface CaseFunding {
  target: number | null;
  pledged: number;
  remaining: number | null;
  sponsorCount: number;
  /** Fully sponsored: no Sponsor button. */
  sponsored: boolean;
}

export interface AdminSponsorCases {
  table: SponsorCaseTable;
  exists: boolean;
  /** row id → its funding and active sponsorships, for every saved row */
  funding: Record<string, CaseFunding & { sponsors: RowSponsorship[] }>;
}

export interface PublicSponsorCaseRow extends CaseFunding {
  _id: string;
  cells: Record<string, string>;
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

/** Money a sponsor paid for a case outside the gateway, as the admin enters it. */
export interface OfflineSponsorInput {
  name: string;
  mobile: string;
  amount: number;
  receivedOn: string | null;
  note: string;
}

export interface SponsorshipResult {
  /** The saved pledge — "Pay now" links the payment to it. */
  _id: string;
  sponsorNumber: number;
  name: string;
  amount: number;
  rowId: string;
  /** The case's funding including this pledge. */
  funding: CaseFunding;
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
  source?: SponsorshipSource;
  /** Offline entries: when the money came in, and an office-only note. */
  receivedOn?: string | null;
  note?: string;
  /** The sponsor's "Pay now" payment, once Easebuzz confirmed it. */
  payment?: { txnid: string; donation?: string; amount: number; mode?: string; paidAt: string } | null;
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

/** Share of a case pledged so far, in %; a sliver shows for any pledge at all. */
export function fundedPercent({ target, pledged }: CaseFunding) {
  if (!target || pledged <= 0) return 0;
  return Math.min(100, Math.max(2, (pledged / target) * 100));
}
