import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { sponsorCases } from '@/lib/api';
import { formatINRExact, fromLocalDateInput, toLocalDateInput } from '@/lib/donationCampaign';
import type { AdminSponsorCases, OfflineSponsorInput, Sponsorship } from '@/types/sponsorCase';

/** A new entry on a case, or an existing entry to correct. */
export type OfflineSponsorTarget =
  | { kind: 'add'; rowId: string; caseLabel: string; funding?: AdminSponsorCases['funding'][string] }
  | { kind: 'edit'; item: Sponsorship };

interface Props {
  target: OfflineSponsorTarget | null;
  onClose: () => void;
  onSaved: () => void;
}

const today = () => toLocalDateInput(new Date());
const emptyForm = () => ({ name: '', mobile: '', amount: '', receivedOn: today(), note: '' });

/**
 * Money a sponsor paid for a case outside the online gateway (cash, cheque,
 * bank transfer). It is saved as a paid sponsorship, so the case's progress
 * bar on /donate counts it.
 */
export default function OfflineSponsorDialog({ target, onClose, onSaved }: Props) {
  const { toast } = useToast();
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // Guards double clicks before React re-renders the disabled button.
  const inFlight = useRef(false);

  useEffect(() => {
    if (!target) return;
    setError('');
    setForm(target.kind === 'edit'
      ? {
        name: target.item.name,
        mobile: target.item.mobile || '',
        amount: String(target.item.amount),
        receivedOn: toLocalDateInput(target.item.receivedOn),
        note: target.item.note || '',
      }
      : emptyForm());
  }, [target]);

  // What the dialog shows; kept while it fades out, after `target` is cleared.
  const last = useRef(target);
  if (target) last.current = target;
  const shown = last.current;

  const funding = shown?.kind === 'add' ? shown.funding : undefined;
  const unpaid = (funding?.sponsors || []).filter((s) => s.status !== 'paid');
  const amount = Math.round(Number(form.amount) * 100) / 100;
  const leftAfter = funding?.remaining != null && amount > 0 ? funding.remaining - amount : null;

  const set = (patch: Partial<ReturnType<typeof emptyForm>>) => {
    setForm((f) => ({ ...f, ...patch }));
    setError('');
  };

  const submit = async () => {
    if (!target || inFlight.current) return;
    if (form.name.trim().length < 2) return setError("Enter the sponsor's name.");
    if (!form.amount.trim() || !Number.isFinite(amount) || amount < 1) return setError('Enter an amount of at least ₹1.');
    const input: OfflineSponsorInput = {
      name: form.name.trim(),
      mobile: form.mobile.trim(),
      amount,
      receivedOn: fromLocalDateInput(form.receivedOn),
      note: form.note.trim(),
    };
    inFlight.current = true;
    setSaving(true);
    try {
      const res = target.kind === 'edit'
        ? await sponsorCases.updateOffline(target.item._id, input)
        : await sponsorCases.addOffline({ ...input, rowId: target.rowId });
      if (!res.success) throw new Error(res.message || 'Failed to save the offline payment');
      toast({ title: res.message || 'Saved', description: `${formatINRExact(amount)} from ${input.name}` });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Failed to save the offline payment');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{shown?.kind === 'edit' ? `Edit offline payment No. ${shown.item.sponsorNumber}` : 'Add offline payment'}</DialogTitle>
          <DialogDescription>
            Money a sponsor paid outside the online gateway: cash, cheque or bank transfer. The case's progress bar on the website counts it as soon as you save.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {shown?.kind === 'add' && (
            <div className="rounded-lg border bg-muted/30 p-3 text-sm">
              <p className="line-clamp-2 font-medium">{shown.caseLabel}</p>
              {funding?.target != null && (
                <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                  {formatINRExact(funding.pledged)} of {formatINRExact(funding.target)} sponsored ·{' '}
                  <span className="font-semibold text-foreground">{formatINRExact(funding.remaining ?? 0)} left</span>
                  {leftAfter !== null && leftAfter >= 0 && <> · {formatINRExact(leftAfter)} left after this</>}
                </p>
              )}
            </div>
          )}

          {unpaid.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <p>
                These sponsors pledged on the website and have not paid yet; their amounts are already counted. If this money is from one of them, set
                that sponsorship to "Payment received" under the Sponsorships tab instead, or it counts twice.
              </p>
              <ul className="mt-1.5 max-h-24 space-y-0.5 overflow-y-auto font-medium tabular-nums">
                {unpaid.map((s) => <li key={s._id}>No. {s.sponsorNumber} · {s.name} · {formatINRExact(s.amount)}</li>)}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs" htmlFor="offline-name">Sponsor name *</Label>
              <Input id="offline-name" maxLength={120} disabled={saving} value={form.name} onChange={(e) => set({ name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs" htmlFor="offline-mobile">Mobile</Label>
              <Input id="offline-mobile" type="tel" maxLength={20} disabled={saving} value={form.mobile} onChange={(e) => set({ mobile: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs" htmlFor="offline-amount">Amount (₹) *</Label>
              <Input
                id="offline-amount" type="number" min={1} step="any" inputMode="decimal" disabled={saving}
                value={form.amount} placeholder="200000" onChange={(e) => set({ amount: e.target.value })}
              />
              {amount > 0 && <p className="text-xs text-muted-foreground">{formatINRExact(amount)}</p>}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs" htmlFor="offline-date">Date received</Label>
              <Input id="offline-date" type="date" max={today()} disabled={saving} value={form.receivedOn} onChange={(e) => set({ receivedOn: e.target.value })} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs" htmlFor="offline-note">Note (office only)</Label>
              <Input
                id="offline-note" maxLength={300} disabled={saving} value={form.note} placeholder="Cash, cheque no., bank reference…"
                onChange={(e) => set({ note: e.target.value })}
              />
            </div>
          </div>

          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving…' : shown?.kind === 'edit' ? 'Save changes' : 'Add payment'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
