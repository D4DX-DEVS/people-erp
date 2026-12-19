import { useEffect, useState } from "react";
import { EyeOff, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { donations as donationsApi } from "@/lib/api";
import { DonationReceiptActions } from "./DonationReceiptActions";

interface DonationDetailDialogProps {
  donationId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const METHOD_LABELS: Record<string, string> = {
  online: "Online", bank_transfer: "Bank Transfer", cash: "Cash", cheque: "Cheque",
  card: "Card", upi: "UPI", digital_wallet: "Wallet",
};

const formatCurrency = (amount?: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount || 0);

const formatDateTime = (value?: string) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;
};

const joinAddress = (address?: Record<string, any> | null) =>
  address ? ["street", "city", "district", "state", "pincode", "country"].map((k) => address[k]).filter(Boolean).join(", ") : "";

const humanize = (value?: string) => (value ? value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "");

function Row({ label, value }: { label: string; value?: React.ReactNode }) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words font-medium">{value}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border p-4">
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      <dl className="divide-y divide-border/50">{children}</dl>
    </section>
  );
}

/** Full details of one donation: donor contact, payment and gateway data, receipt. */
export function DonationDetailDialog({ donationId, open, onOpenChange }: DonationDetailDialogProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [donation, setDonation] = useState<any>(null);
  const [gateway, setGateway] = useState<any>(null);

  useEffect(() => {
    if (!open || !donationId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDonation(null);
    setGateway(null);
    donationsApi.getById(donationId)
      .then((res: any) => {
        if (cancelled) return;
        const data = res?.data || res;
        setDonation(data?.donation || null);
        setGateway(data?.gateway || null);
        if (!data?.donation) setError("Donation not found");
      })
      .catch((err: any) => !cancelled && setError(err?.message || "Failed to load donation"))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [open, donationId]);

  const named = donation?.donor && typeof donation.donor === "object" ? donation.donor : null;
  const payer = donation?.anonymousDonor || {};
  const pd = donation?.paymentDetails || {};
  const pan = gateway?.pan || donation?.tax?.panNumber || named?.taxDetails?.panNumber;
  const keepPrivate = gateway?.keepNamePrivate || donation?.preferences?.isAnonymous;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Donation details</DialogTitle>
          <DialogDescription>
            {donation?.donationNumber ? `#${donation.donationNumber}` : "Complete donor and payment information"}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…
          </div>
        ) : error ? (
          <p className="py-8 text-center text-sm text-destructive">{error}</p>
        ) : donation ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/40 p-4">
              <div>
                <p className="text-2xl font-bold text-green-600">{formatCurrency(donation.amount)}</p>
                <p className="text-xs text-muted-foreground">{formatDateTime(donation.timeline?.completedAt || donation.createdAt)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="capitalize">{donation.status}</Badge>
                <DonationReceiptActions donationId={donation._id} donationNumber={donation.donationNumber} status={donation.status} />
              </div>
            </div>

            <Section title="Donor">
              <Row label="Name" value={named?.name || payer.name || "Anonymous"} />
              <Row label="Mobile" value={named?.phone || payer.phone} />
              <Row label="Email" value={named?.email || payer.email} />
              <Row label="Address" value={joinAddress(named?.address) || joinAddress(payer.address)} />
              <Row label="PAN" value={pan} />
              <Row label="Donor type" value={named ? humanize(named.type) || "Registered donor" : gateway ? "Online donor (website)" : "Walk-in / anonymous"} />
              {named?.donationStats && (
                <Row
                  label="Lifetime giving"
                  value={`${formatCurrency(named.donationStats.totalDonated)} in ${named.donationStats.donationCount || 0} donation(s)`}
                />
              )}
              {keepPrivate && (
                <Row
                  label="Privacy"
                  value={<span className="inline-flex items-center gap-1 text-amber-700"><EyeOff className="h-3.5 w-3.5" /> Name hidden on the public website</span>}
                />
              )}
            </Section>

            <Section title="Donation">
              <Row label="Donation No." value={donation.donationNumber} />
              <Row label="Method" value={METHOD_LABELS[donation.method] || humanize(donation.method)} />
              <Row label="Purpose" value={humanize(donation.purpose)} />
              <Row label="Project" value={donation.project?.name} />
              <Row label="Scheme" value={donation.scheme?.name} />
              <Row label="Source" value={humanize(donation.campaign?.source)} />
              <Row label="Recorded on" value={formatDateTime(donation.createdAt)} />
              <Row label="Recorded by" value={donation.createdBy?.name} />
              <Row label="Notes" value={donation.notes} />
            </Section>

            <Section title="Payment">
              {gateway ? (
                <>
                  <Row label="Gateway" value="Easebuzz" />
                  <Row label="Payment mode" value={gateway.mode} />
                  <Row label="Transaction ID" value={gateway.txnid} />
                  <Row label="Payment ID" value={gateway.paymentId} />
                  <Row label="Bank ref. no." value={gateway.bankRef} />
                  <Row label="Sponsor a Case" value={gateway.sponsorNumber != null ? `Sponsor No. ${gateway.sponsorNumber}` : null} />
                </>
              ) : (
                <>
                  <Row label="Transaction ID" value={pd.online?.transactionId || pd.upi?.transactionId || pd.bankTransfer?.transactionId || pd.card?.transactionId} />
                  <Row label="UTR" value={pd.bankTransfer?.utrNumber} />
                  <Row label="UPI ID" value={pd.upi?.upiId} />
                  <Row label="Cheque No." value={pd.cheque?.chequeNumber} />
                  <Row label="Bank" value={pd.bankTransfer?.bankName || pd.cheque?.bankName || pd.card?.bankName} />
                  <Row label="Cash receipt No." value={pd.cash?.receiptNumber} />
                  <Row label="Payment ID" value={pd.online?.paymentId} />
                </>
              )}
              <Row label="Verification" value={humanize(donation.verification?.status)} />
            </Section>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
