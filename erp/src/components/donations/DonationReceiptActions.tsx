import { useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { donations as donationsApi } from "@/lib/api";

/** Print a PDF through a hidden iframe; falls back to opening it in a new tab. */
function printPdf(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.src = url;
  frame.onload = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch {
      window.open(url, "_blank", "noopener");
    }
    // Give the print dialog time to read the document before cleaning up
    setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(url);
    }, 60_000);
  };
  document.body.appendChild(frame);
}

function downloadPdf(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

interface DonationReceiptActionsProps {
  donationId: string;
  donationNumber?: string;
  /** Receipts exist only for completed donations */
  status?: string;
  size?: "sm" | "default";
  /** Show the Download button next to Print */
  showDownload?: boolean;
}

/** Print / download the donor's receipt for a completed donation. */
export function DonationReceiptActions({ donationId, donationNumber, status, size = "sm", showDownload = true }: DonationReceiptActionsProps) {
  const [busy, setBusy] = useState<"print" | "download" | null>(null);
  if (status && status !== "completed") return null;

  const run = async (action: "print" | "download") => {
    setBusy(action);
    try {
      const blob = await donationsApi.getReceiptPdf(donationId);
      if (action === "print") printPdf(blob);
      else downloadPdf(blob, `donation-receipt-${donationNumber || donationId}.pdf`);
    } catch (error: any) {
      toast({ title: "Receipt unavailable", description: error?.message || "Could not load the receipt", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
      <Button variant="outline" size={size} onClick={() => run("print")} disabled={busy !== null}>
        {busy === "print" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Printer className="mr-1.5 h-3.5 w-3.5" />}
        Print receipt
      </Button>
      {showDownload && (
        <Button variant="ghost" size={size} onClick={() => run("download")} disabled={busy !== null} title="Download receipt PDF">
          {busy === "download" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
        </Button>
      )}
    </div>
  );
}
