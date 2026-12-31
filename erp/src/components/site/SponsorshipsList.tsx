import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Download, Eye, FileSpreadsheet, FileText, HandHeart, Loader2, Mail, MapPin, Pencil, Phone, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { sponsorCases } from '@/lib/api';
import OfflineSponsorDialog, { type OfflineSponsorTarget } from '@/components/site/OfflineSponsorDialog';
import { dateLabel, formatINRExact } from '@/lib/donationCampaign';
import { cn } from '@/lib/utils';
import {
  type Sponsorship, type SponsorshipStatus, type SponsorshipsPage, SPONSORSHIP_STATUS_LABELS,
} from '@/types/sponsorCase';

const STATUSES = Object.keys(SPONSORSHIP_STATUS_LABELS) as SponsorshipStatus[];
const PER_PAGE = 20;

const STATUS_STYLES: Record<SponsorshipStatus, string> = {
  new: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200',
  contacted: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  paid: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  cancelled: 'bg-muted text-muted-foreground',
};

const dateTime = (value: string) =>
  new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

const caseLine = (s: Sponsorship) => s.caseDetails.map((d) => d.value).filter(Boolean).slice(0, 3).join(' · ');

function StatusBadge({ status }: { status: SponsorshipStatus }) {
  return <span className={cn('inline-flex rounded px-2 py-0.5 text-xs font-medium', STATUS_STYLES[status])}>{SPONSORSHIP_STATUS_LABELS[status]}</span>;
}

interface Props {
  canWrite: boolean;
  canDelete: boolean;
  /** A change here (edit, cancel, reopen, delete) changes which rows are sponsored. */
  onChanged?: () => void;
}

/** Sponsorships from the /donate "Sponsor a Case" table, and the offline payments recorded on its cases. */
export default function SponsorshipsList({ canWrite, canDelete, onChanged }: Props) {
  const { toast } = useToast();
  const [status, setStatus] = useState<SponsorshipStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SponsorshipsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<Sponsorship | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'cancel' | 'delete'; item: Sponsorship } | null>(null);
  const [editing, setEditing] = useState<OfflineSponsorTarget | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);

  // Search waits for a pause in typing.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await sponsorCases.sponsorships({ page, limit: PER_PAGE, status: status === 'all' ? '' : status, q: query });
      if (res.success && res.data) setData(res.data);
    } catch (e) {
      toast({ title: 'Error', description: e instanceof Error && e.message ? e.message : 'Failed to load sponsorships', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [page, status, query, toast]);

  useEffect(() => { load(); }, [load]);

  const changeStatus = async (item: Sponsorship, next: SponsorshipStatus) => {
    try {
      setBusyId(item._id);
      const res = await sponsorCases.updateSponsorship(item._id, next);
      if (res.success && res.data) {
        const updated = res.data;
        setViewing((v) => (v && v._id === item._id ? updated : v));
        toast({
          title: 'Sponsorship updated',
          description: next === 'cancelled'
            ? 'Its amount no longer counts towards the case, so others can sponsor that share.'
            : item.status === 'cancelled' ? 'Its amount counts towards the case again.' : SPONSORSHIP_STATUS_LABELS[next],
        });
        await load();
        onChanged?.();
      }
    } catch (e) {
      toast({ title: 'Could not update', description: e instanceof Error && e.message ? e.message : 'Failed to update the sponsorship', variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const requestStatus = (item: Sponsorship, next: SponsorshipStatus) => {
    if (next === item.status) return;
    if (next === 'cancelled') setConfirm({ kind: 'cancel', item });
    else changeStatus(item, next);
  };

  const remove = async (item: Sponsorship) => {
    try {
      setBusyId(item._id);
      const res = await sponsorCases.removeSponsorship(item._id);
      if (res.success) {
        toast({ title: 'Deleted', description: item.active ? 'Sponsorship deleted — its amount is free on the case again.' : 'Sponsorship deleted.' });
        setViewing((v) => (v && v._id === item._id ? null : v));
        await load();
        onChanged?.();
      }
    } catch (e) {
      toast({ title: 'Error', description: e instanceof Error && e.message ? e.message : 'Failed to delete', variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const counts = data?.counts;
  const items = data?.items || [];
  const pagination = data?.pagination;

  const statusControl = (item: Sponsorship) =>
    canWrite ? (
      <Select value={item.status} disabled={busyId === item._id} onValueChange={(v) => requestStatus(item, v as SponsorshipStatus)}>
        <SelectTrigger className="h-8 w-[10.5rem]" aria-label={`Status of sponsorship ${item.sponsorNumber}`}><SelectValue /></SelectTrigger>
        <SelectContent>
          {/* Offline money was already received: it counts, or it is cancelled. */}
          {STATUSES.filter((s) => item.source !== 'offline' || s === 'paid' || s === 'cancelled').map((s) => <SelectItem key={s} value={s}>{SPONSORSHIP_STATUS_LABELS[s]}</SelectItem>)}
        </SelectContent>
      </Select>
    ) : (
      <StatusBadge status={item.status} />
    );

  const exportScope = [
    status === 'all' ? 'All sponsorships' : SPONSORSHIP_STATUS_LABELS[status],
    query ? `matching "${query}"` : '',
    data ? `(${data.pagination.total})` : '',
  ].filter(Boolean).join(' ');

  const runExport = async (format: 'xlsx' | 'pdf') => {
    setExporting(format);
    try {
      const { blob, filename } = await sponsorCases.exportSponsorships(format, { status: status === 'all' ? '' : status, q: query });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast({ title: 'Export failed', description: err instanceof Error ? err.message : 'Could not export sponsorships', variant: 'destructive' });
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['all', ...STATUSES] as const).map((s) => (
            <Button
              key={s}
              type="button"
              size="sm"
              variant={status === s ? 'default' : 'outline'}
              className="h-8"
              onClick={() => { setStatus(s); setPage(1); }}
            >
              {s === 'all' ? 'All' : SPONSORSHIP_STATUS_LABELS[s]}
              {counts && <span className="ml-1.5 tabular-nums opacity-75">{counts[s] ?? 0}</span>}
            </Button>
          ))}
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search no., name, mobile, email, case…"
              className="pl-9"
            />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" className="shrink-0" disabled={!!exporting || !data || data.pagination.total === 0}>
                {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Export
                <ChevronDown className="ml-1.5 h-3.5 w-3.5 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="font-normal">
                <span className="block text-xs text-muted-foreground">Exports the list as filtered now</span>
                <span className="block font-medium">{exportScope}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => runExport('xlsx')}>
                <FileSpreadsheet className="mr-2 h-4 w-4 text-emerald-600" />Excel sheet (.xlsx)
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => runExport('pdf')}>
                <FileText className="mr-2 h-4 w-4 text-red-600" />PDF
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex h-40 items-center justify-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading sponsorships…</div>
      ) : items.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center justify-center py-12 text-center">
          <HandHeart className="mb-4 h-12 w-12 text-muted-foreground" />
          <p className="text-lg font-medium">{query || status !== 'all' ? 'No sponsorships match' : 'No sponsorships yet'}</p>
          <p className="mt-1 text-sm text-muted-foreground">Submissions from the Sponsor button on the donation page and offline payments added to a case appear here.</p>
        </CardContent></Card>
      ) : (
        <Card>
          <CardContent className={cn('p-0', loading && 'opacity-60')}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">No.</TableHead>
                  <TableHead>Sponsor</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Case</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-20" aria-label="Actions" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((s) => (
                  <TableRow key={s._id} className={cn(!s.active && 'text-muted-foreground')}>
                    <TableCell className="font-semibold tabular-nums">{s.sponsorNumber}</TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">{s.name}</div>
                      <div className="text-xs text-muted-foreground">{[s.city, s.country].filter(Boolean).join(', ')}</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {s.mobile && <a href={`tel:${s.mobile}`} className="flex items-center gap-1 hover:underline"><Phone className="h-3 w-3" />{s.mobile}</a>}
                      {s.email && <a href={`mailto:${s.email}`} className="mt-0.5 flex items-center gap-1 break-all hover:underline"><Mail className="h-3 w-3 shrink-0" />{s.email}</a>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">{formatINRExact(s.amount)}</TableCell>
                    <TableCell className="max-w-[16rem]">
                      <p className="line-clamp-2 text-xs" title={caseLine(s)}>{caseLine(s) || '—'}</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{dateTime(s.createdAt)}</TableCell>
                    <TableCell>
                      {statusControl(s)}
                      {s.payment?.txnid && <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Paid online</p>}
                      {s.source === 'offline' && <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Paid offline</p>}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end">
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="View details" aria-label={`View sponsorship ${s.sponsorNumber}`} onClick={() => setViewing(s)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        {canWrite && s.source === 'offline' && (
                          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="Edit" aria-label={`Edit offline payment ${s.sponsorNumber}`} onClick={() => setEditing({ kind: 'edit', item: s })}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="Delete" aria-label={`Delete sponsorship ${s.sponsorNumber}`} disabled={busyId === s._id} onClick={() => setConfirm({ kind: 'delete', item: s })}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {pagination && pagination.pages > 1 && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">
            {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
          </span>
          <div className="flex items-center gap-1">
            <Button type="button" size="sm" variant="outline" disabled={pagination.page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="mr-1 h-4 w-4" />Previous
            </Button>
            <span className="px-2 tabular-nums text-muted-foreground">{pagination.page} / {pagination.pages}</span>
            <Button type="button" size="sm" variant="outline" disabled={pagination.page >= pagination.pages || loading} onClick={() => setPage((p) => p + 1)}>
              Next<ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      <Dialog open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {viewing && (
            <>
              <DialogHeader>
                <DialogTitle>Sponsorship No. {viewing.sponsorNumber}</DialogTitle>
                <DialogDescription>{viewing.source === 'offline' ? 'Offline payment added' : 'Submitted'} {dateTime(viewing.createdAt)}</DialogDescription>
              </DialogHeader>
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  {statusControl(viewing)}
                  {!viewing.active && <Badge variant="outline">Not counted on the case</Badge>}
                  {viewing.handledBy?.name && <span className="text-xs text-muted-foreground">Last updated by {viewing.handledBy.name}</span>}
                </div>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                  {[
                    ['Sponsor number', String(viewing.sponsorNumber)],
                    ['Sponsor amount', formatINRExact(viewing.amount)],
                    ['Name', viewing.name],
                    ['Mobile', viewing.mobile || '—'],
                    ...(viewing.source === 'offline'
                      ? [['Date received', viewing.receivedOn ? dateLabel(new Date(viewing.receivedOn)) : '—'], ['Note', viewing.note || '—']]
                      : [['Email', viewing.email || '—'], ['Country', viewing.country], ['City', viewing.city]]),
                    ...(viewing.payment?.txnid
                      ? [['Paid online', `${formatINRExact(viewing.payment.amount)} on ${dateTime(viewing.payment.paidAt)}${viewing.payment.mode ? ` (${viewing.payment.mode})` : ''} · Easebuzz ref ${viewing.payment.txnid}`]]
                      : []),
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
                    </div>
                  ))}
                </dl>
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><MapPin className="h-4 w-4 text-primary" />Case sponsored</p>
                  {viewing.caseDetails.length ? (
                    <dl className="divide-y rounded-lg border text-sm">
                      {viewing.caseDetails.map((d, i) => (
                        <div key={`${d.label}-${i}`} className="grid grid-cols-1 gap-1 px-3 py-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-3">
                          <dt className="text-xs font-medium text-muted-foreground">{d.label}</dt>
                          <dd className="whitespace-pre-line [overflow-wrap:anywhere]">{d.value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="text-sm text-muted-foreground">No case details were recorded.</p>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">As the row read when {viewing.source === 'offline' ? 'the payment was added' : 'the sponsor submitted the form'}.</p>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <OfflineSponsorDialog target={editing} onClose={() => setEditing(null)} onSaved={() => { load(); onChanged?.(); }} />

      <AlertDialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === 'cancel' ? `Cancel sponsorship No. ${confirm.item.sponsorNumber}?` : `Delete sponsorship No. ${confirm?.item.sponsorNumber}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === 'cancel'
                ? 'Its amount stops counting towards the case on the website, so others can sponsor that share. You can reopen this sponsorship later only if the case still has room for it.'
                : confirm?.item.active
                  ? 'This removes the record for good, and its amount stops counting towards the case on the website. This cannot be undone.'
                  : 'This removes the record for good. This cannot be undone.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!confirm) return;
                if (confirm.kind === 'cancel') changeStatus(confirm.item, 'cancelled');
                else remove(confirm.item);
                setConfirm(null);
              }}
            >
              {confirm?.kind === 'cancel' ? 'Cancel sponsorship' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
