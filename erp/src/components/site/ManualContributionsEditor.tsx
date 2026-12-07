import { useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { donatePage, type ContributionsResult, type DonationCampaignTotals } from '@/lib/api';
import { dateLabel, formatINRExact, fromLocalDateInput, toLocalDateInput } from '@/lib/donationCampaign';
import type { ManualContribution, ManualContributionInput } from '@/types/donatePage';

interface Props {
  initial: ManualContribution[];
  totals: DonationCampaignTotals | null;
  /** Goal in rupees, for the "% of goal" hint; 0 = no goal. */
  goalAmount: number;
  canWrite: boolean;
  onTotals: (totals: DonationCampaignTotals) => void;
}

interface FormState { label: string; amount: string; receivedOn: string; note: string }

const today = () => toLocalDateInput(new Date());
const emptyForm = (): FormState => ({ label: '', amount: '', receivedOn: today(), note: '' });
const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Validate the form; returns the payload or a message. */
function toInput(form: FormState): { input?: ManualContributionInput; error?: string } {
  const label = form.label.trim();
  if (!label) return { error: 'Enter where this money came from (for example: Cash collection, Bank transfer).' };
  const amount = Math.round(Number(form.amount) * 100) / 100;
  if (!form.amount.trim() || !Number.isFinite(amount) || amount <= 0) return { error: 'Enter an amount greater than zero.' };
  return { input: { label, amount, receivedOn: fromLocalDateInput(form.receivedOn), note: form.note.trim() } };
}

function ContributionFields({ form, onChange, disabled }: { form: FormState; onChange: (patch: Partial<FormState>) => void; disabled: boolean }) {
  const amount = Number(form.amount);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,2fr)]">
      <div className="space-y-1.5">
        <Label className="text-xs">Source *</Label>
        <Input
          maxLength={120} disabled={disabled} value={form.label} placeholder="e.g. Cash collection, Bank transfer, Friday collection"
          onChange={(e) => onChange({ label: e.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Amount (₹) *</Label>
        <Input
          type="number" min={0.01} step="any" inputMode="decimal" disabled={disabled} value={form.amount} placeholder="500000"
          onChange={(e) => onChange({ amount: e.target.value })}
        />
        {amount > 0 && <p className="text-xs text-muted-foreground">{formatINRExact(amount)}</p>}
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Date received</Label>
        <Input type="date" disabled={disabled} value={form.receivedOn} max={today()} onChange={(e) => onChange({ receivedOn: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Note (office only)</Label>
        <Input maxLength={300} disabled={disabled} value={form.note} placeholder="Receipt no., reference…" onChange={(e) => onChange({ note: e.target.value })} />
      </div>
    </div>
  );
}

/**
 * Money received outside the payment gateway (cash, cheques, bank transfers…).
 * Each entry is saved on its own — no page Save needed — and adds to the
 * progress bar on the home page and /donate.
 */
export default function ManualContributionsEditor({ initial, totals, goalAmount, canWrite, onTotals }: Props) {
  const { toast } = useToast();
  const [items, setItems] = useState<ManualContribution[]>(initial);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<FormState>(emptyForm);
  const [confirmRemove, setConfirmRemove] = useState<ManualContribution | null>(null);
  const [busy, setBusy] = useState(false);
  // Guards double clicks before React re-renders the disabled buttons.
  const inFlight = useRef(false);

  const run = async (action: () => Promise<{ success: boolean; data?: ContributionsResult; message?: string }>, fallback: string) => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    try {
      const res = await action();
      if (!res.success || !res.data) throw new Error(res.message || fallback);
      setItems(res.data.contributions);
      onTotals(res.data.totals);
      if (res.message) toast({ title: res.message });
      return true;
    } catch (e) {
      toast({ title: 'Error', description: errorText(e, fallback), variant: 'destructive' });
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const handleAdd = async () => {
    const { input, error } = toInput(form);
    if (!input) return toast({ title: 'Check the entry', description: error, variant: 'destructive' });
    if (await run(() => donatePage.addContribution(input), 'Failed to add the amount')) setForm(emptyForm());
  };

  const startEdit = (c: ManualContribution) => {
    setEditingId(c._id);
    setEditForm({ label: c.label, amount: String(c.amount), receivedOn: toLocalDateInput(c.receivedOn), note: c.note || '' });
  };

  const handleUpdate = async () => {
    if (!editingId) return;
    const { input, error } = toInput(editForm);
    if (!input) return toast({ title: 'Check the entry', description: error, variant: 'destructive' });
    if (await run(() => donatePage.updateContribution(editingId, input), 'Failed to update the entry')) setEditingId(null);
  };

  const handleRemove = async () => {
    const target = confirmRemove;
    if (!target) return;
    setConfirmRemove(null);
    if (await run(() => donatePage.removeContribution(target._id), 'Failed to remove the entry') && editingId === target._id) {
      setEditingId(null);
    }
  };

  const listed = items.reduce((sum, c) => sum + c.amount, 0);
  const manual = totals?.manualRaised ?? listed;
  const online = totals?.onlineRaised ?? 0;
  const combined = totals?.raised ?? online + manual;
  const percent = goalAmount > 0 ? Math.min(100, (combined / goalAmount) * 100) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Other Contributions (offline)</CardTitle>
        <p className="text-sm text-muted-foreground">
          Money received outside the online gateway: cash, cheques, bank transfers, collections. Every entry here is added to the
          progress bar on the home page and the donation page as soon as you add it (no Save needed). Entries are never shown in the
          public supporters list, and they count whatever the campaign dates; remove them when you start a new campaign.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">Online payments (gateway)</p>
            <p className="text-lg font-bold">{formatINRExact(online)}</p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">Added here ({items.length} {items.length === 1 ? 'entry' : 'entries'})</p>
            <p className="text-lg font-bold">+ {formatINRExact(manual)}</p>
          </div>
          <div className="rounded-lg border border-primary/40 bg-primary/5 p-3">
            <p className="text-xs text-muted-foreground">Progress bar shows</p>
            <p className="text-lg font-bold">{formatINRExact(combined)}</p>
            {percent !== null && (
              <p className="text-xs text-muted-foreground">{percent.toFixed(percent < 10 ? 1 : 0)}% of {formatINRExact(goalAmount)} goal</p>
            )}
          </div>
        </div>

        {canWrite && (
          <div className="space-y-3 rounded-lg border border-dashed p-3">
            <p className="text-sm font-medium">Add an amount</p>
            <ContributionFields form={form} disabled={busy} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} />
            <div className="flex justify-end">
              <Button type="button" onClick={handleAdd} disabled={busy}>
                <Plus className="h-4 w-4 mr-1" />{busy && !editingId ? 'Adding…' : 'Add to progress bar'}
              </Button>
            </div>
          </div>
        )}

        {items.length === 0 ? (
          <p className="rounded-lg border bg-muted/30 px-3 py-6 text-center text-sm text-muted-foreground">
            No offline amounts yet — the progress bar shows online payments only.
          </p>
        ) : (
          <div className="divide-y rounded-lg border">
            {items.map((c) => (
              <div key={c._id} className="p-3">
                {editingId === c._id ? (
                  <div className="space-y-3">
                    <ContributionFields form={editForm} disabled={busy} onChange={(patch) => setEditForm((f) => ({ ...f, ...patch }))} />
                    <div className="flex justify-end gap-2">
                      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setEditingId(null)}>Cancel</Button>
                      <Button type="button" size="sm" disabled={busy} onClick={handleUpdate}>{busy ? 'Saving…' : 'Save entry'}</Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium">{c.label}</p>
                      <p className="break-words text-xs text-muted-foreground">
                        {c.receivedOn ? `Received ${dateLabel(new Date(c.receivedOn))}` : 'No date'}
                        {c.note ? ` · ${c.note}` : ''}
                      </p>
                    </div>
                    <p className="text-sm font-bold tabular-nums">{formatINRExact(c.amount)}</p>
                    {canWrite && (
                      <div className="flex gap-1">
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={`Edit ${c.label}`} disabled={busy} onClick={() => startEdit(c)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button" size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive"
                          aria-label={`Remove ${c.label}`} disabled={busy} onClick={() => setConfirmRemove(c)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div className="flex items-center justify-between bg-muted/30 p-3 text-sm font-semibold">
              <span>Total added here</span>
              <span className="tabular-nums">{formatINRExact(listed)}</span>
            </div>
          </div>
        )}
      </CardContent>

      <AlertDialog open={!!confirmRemove} onOpenChange={(open) => { if (!open) setConfirmRemove(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this amount?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmRemove && `${formatINRExact(confirmRemove.amount)} (${confirmRemove.label}) will be taken off the progress bar. This cannot be undone — you can add it again later if needed.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={handleRemove}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
