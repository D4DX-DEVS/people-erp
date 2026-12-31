import { useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BadgeCheck, ClipboardPaste, HandCoins, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { formatINRExact } from '@/lib/donationCampaign';
import { cn } from '@/lib/utils';
import {
  type AdminSponsorCases, type SponsorCaseAlign, type SponsorCaseColumn, type SponsorCaseRow,
  DEFAULT_ACTION_HEADER, SPONSORSHIP_STATUS_LABELS,
} from '@/types/sponsorCase';

/** Sponsors listed under a case before "+N more". */
const SPONSORS_SHOWN = 3;

export const MAX_COLUMNS = 12;
export const MAX_ROWS = 1000;

/** A row in the editor; `_key` is UI-only (React key for rows not saved yet) and stripped on save. */
export type EditorRow = SponsorCaseRow & { _key: string };

let seq = 0;
export const newKey = (prefix: string) => `${prefix}_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const toEditorRows = (rows: SponsorCaseRow[]): EditorRow[] => rows.map((r) => ({ ...r, cells: { ...r.cells }, _key: r._id || newKey('row') }));

const ALIGNS: Array<{ value: SponsorCaseAlign; Icon: typeof AlignLeft; label: string }> = [
  { value: 'left', Icon: AlignLeft, label: 'Align left' },
  { value: 'center', Icon: AlignCenter, label: 'Align centre' },
  { value: 'right', Icon: AlignRight, label: 'Align right' },
];

const move = <T,>(list: T[], from: number, to: number) => {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

interface Props {
  columns: SponsorCaseColumn[];
  rows: EditorRow[];
  actionHeader: string;
  /** row id → its funding and active sponsorships (saved rows) */
  funding: AdminSponsorCases['funding'];
  disabled?: boolean;
  onColumnsChange: (columns: SponsorCaseColumn[]) => void;
  onRowsChange: (rows: EditorRow[]) => void;
  /** Opens the "paste from Excel" dialog. */
  onPasteRows?: () => void;
  /** Opens the "offline payment" form for a saved case. */
  onAddOffline: (rowId: string) => void;
}

type Pending = { kind: 'column'; index: number } | { kind: 'row'; index: number } | null;

/**
 * Columns list (heading, alignment, order) and the rows grid for the
 * "Sponsor a Case" table. The Action column is added on the website itself.
 */
export default function SponsorCaseTableEditor({
  columns, rows, actionHeader, funding, disabled, onColumnsChange, onRowsChange, onPasteRows, onAddOffline,
}: Props) {
  const [pending, setPending] = useState<Pending>(null);

  const updateColumn = (index: number, patch: Partial<SponsorCaseColumn>) =>
    onColumnsChange(columns.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  const addColumn = () => {
    if (columns.length >= MAX_COLUMNS) return;
    onColumnsChange([...columns, { key: newKey('col'), label: `Column ${columns.length + 1}`, align: 'left' }]);
  };
  const removeColumn = (index: number) => {
    const key = columns[index].key;
    onColumnsChange(columns.filter((_, i) => i !== index));
    // Drop the column's cells so a column added later never inherits them.
    onRowsChange(rows.map((r) => {
      const { [key]: _drop, ...cells } = r.cells;
      return { ...r, cells };
    }));
  };
  const askRemoveColumn = (index: number) => {
    const key = columns[index].key;
    const hasData = rows.some((r) => (r.cells[key] || '').trim());
    if (hasData) setPending({ kind: 'column', index });
    else removeColumn(index);
  };

  const updateCell = (rowIndex: number, key: string, value: string) =>
    onRowsChange(rows.map((r, i) => (i === rowIndex ? { ...r, cells: { ...r.cells, [key]: value } } : r)));
  const addRow = () => {
    if (rows.length >= MAX_ROWS) return;
    onRowsChange([...rows, { cells: {}, _key: newKey('row') }]);
  };
  const removeRow = (index: number) => onRowsChange(rows.filter((_, i) => i !== index));
  const askRemoveRow = (index: number) => {
    const row = rows[index];
    const hasData = Object.values(row.cells).some((v) => (v || '').trim());
    if (hasData || (row._id && funding[row._id]?.sponsorCount)) setPending({ kind: 'row', index });
    else removeRow(index);
  };

  const pendingRow = pending?.kind === 'row' ? rows[pending.index] : null;
  const pendingRowFunding = pendingRow?._id ? funding[pendingRow._id] : undefined;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Columns</CardTitle>
            {!disabled && (
              <Button type="button" size="sm" variant="outline" onClick={addColumn} disabled={columns.length >= MAX_COLUMNS}>
                <Plus className="mr-1 h-4 w-4" />Add column
              </Button>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Headings in the order they appear, left to right (up to {MAX_COLUMNS}). Any language works. The last column,
            "{actionHeader || DEFAULT_ACTION_HEADER}", with the Sponsor / Sponsored button, is added automatically.
          </p>
        </CardHeader>
        <CardContent className="space-y-2">
          {columns.map((col, i) => (
            <div key={col.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 p-2">
              <span className="w-6 text-center text-xs font-semibold text-muted-foreground">{i + 1}</span>
              <Input
                className="h-9 min-w-[10rem] flex-1"
                maxLength={120}
                disabled={disabled}
                value={col.label}
                placeholder="Column heading"
                aria-label={`Column ${i + 1} heading`}
                onChange={(e) => updateColumn(i, { label: e.target.value })}
              />
              <div className="flex items-center rounded-md border border-border/60 p-0.5" role="group" aria-label="Text alignment">
                {ALIGNS.map(({ value, Icon, label }) => (
                  <button
                    key={value}
                    type="button"
                    disabled={disabled}
                    title={label}
                    aria-label={label}
                    aria-pressed={col.align === value}
                    onClick={() => updateColumn(i, { align: value })}
                    className={cn(
                      'flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition disabled:opacity-50',
                      col.align === value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
              {!disabled && (
                <div className="flex items-center">
                  <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="Move left" aria-label="Move column left" disabled={i === 0} onClick={() => onColumnsChange(move(columns, i, i - 1))}>
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="Move right" aria-label="Move column right" disabled={i === columns.length - 1} onClick={() => onColumnsChange(move(columns, i, i + 1))}>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="Remove column" aria-label="Remove column" disabled={columns.length <= 1} onClick={() => askRemoveColumn(i)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Cases ({rows.length})</CardTitle>
            {!disabled && (
              <div className="flex flex-wrap gap-2">
                {onPasteRows && (
                  <Button type="button" size="sm" variant="outline" onClick={onPasteRows} disabled={rows.length >= MAX_ROWS}>
                    <ClipboardPaste className="mr-1 h-4 w-4" />Paste from Excel
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" onClick={addRow} disabled={rows.length >= MAX_ROWS}>
                  <Plus className="mr-1 h-4 w-4" />Add row
                </Button>
              </div>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            One row per case. Visitors can sponsor part of a case; it turns "Sponsored" on the website once their pledges reach the amount in the
            amount column (a case without an amount closes at its first sponsor). Cancelling or deleting a sponsorship under the Sponsorships tab frees
            its share. If a sponsor paid outside the online gateway, use "Add offline payment" on the case so its progress bar counts it. Editing or moving a row keeps its sponsorships. Empty rows are removed on save.
          </p>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
              No cases yet.{!disabled && ' Use "Add row" to add one, or "Paste from Excel" to bring in a whole sheet.'}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-muted/50 text-left">
                    <th className="w-10 border-b px-2 py-2 text-center text-xs font-semibold text-muted-foreground">#</th>
                    {columns.map((col) => (
                      <th
                        key={col.key}
                        // Columns holding long text (a case summary) get room to read it.
                        className={cn(
                          'border-b border-l px-2 py-2 text-xs font-semibold',
                          rows.some((r) => (r.cells[col.key] || '').length > 60) ? 'min-w-[22rem]' : 'min-w-[10rem]',
                        )}
                      >
                        {col.label || '—'}
                      </th>
                    ))}
                    <th className="min-w-[12rem] border-b border-l px-2 py-2 text-xs font-semibold">{actionHeader || DEFAULT_ACTION_HEADER}</th>
                    {!disabled && <th className="w-[6.5rem] border-b border-l px-2 py-2" aria-label="Row controls" />}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, ri) => {
                    const fund = row._id ? funding[row._id] : undefined;
                    return (
                      <tr key={row._key} className={cn('align-top', fund?.sponsored && 'bg-emerald-50/60 dark:bg-emerald-950/20')}>
                        <td className="border-b px-2 py-2 text-center text-xs font-semibold text-muted-foreground">{ri + 1}</td>
                        {columns.map((col) => (
                          <td key={col.key} className="border-b border-l p-1">
                            <Textarea
                              rows={1}
                              maxLength={2000}
                              disabled={disabled}
                              value={row.cells[col.key] || ''}
                              aria-label={`Row ${ri + 1}, ${col.label}`}
                              onChange={(e) => updateCell(ri, col.key, e.target.value)}
                              className={cn(
                                'min-h-9 resize-y border-transparent bg-transparent px-2 py-1.5 text-sm shadow-none [field-sizing:content] focus-visible:border-input',
                                col.align === 'center' && 'text-center',
                                col.align === 'right' && 'text-right',
                              )}
                            />
                          </td>
                        ))}
                        <td className="border-b border-l px-2 py-2">
                          {fund?.sponsorCount ? (
                            <div className="space-y-1">
                              {fund.sponsored ? (
                                <Badge className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
                                  <BadgeCheck className="h-3.5 w-3.5" />Fully sponsored
                                </Badge>
                              ) : (
                                <Badge className="bg-amber-500 text-white hover:bg-amber-500">Partly sponsored</Badge>
                              )}
                              {fund.target != null && (
                                <p className="text-xs font-medium tabular-nums">
                                  {formatINRExact(fund.pledged)} of {formatINRExact(fund.target)}
                                  {!fund.sponsored && <span className="text-muted-foreground"> · {formatINRExact(fund.remaining ?? 0)} left</span>}
                                </p>
                              )}
                              <ul className="space-y-0.5 text-xs text-muted-foreground">
                                {fund.sponsors.slice(0, SPONSORS_SHOWN).map((sp) => (
                                  <li key={sp._id}>
                                    No. {sp.sponsorNumber} · {sp.name} · <span className="tabular-nums">{formatINRExact(sp.amount)}</span>
                                    {' '}({sp.source === 'offline' ? 'Paid offline' : SPONSORSHIP_STATUS_LABELS[sp.status]})
                                  </li>
                                ))}
                                {fund.sponsors.length > SPONSORS_SHOWN && (
                                  <li>+{fund.sponsors.length - SPONSORS_SHOWN} more under Sponsorships</li>
                                )}
                              </ul>
                            </div>
                          ) : (
                            <Badge variant="outline">{row._id ? 'Open — Sponsor' : 'New (unsaved)'}</Badge>
                          )}
                          {!disabled && row._id && !fund?.sponsored && (
                            <Button type="button" size="sm" variant="outline" className="mt-2 h-7 px-2 text-xs" onClick={() => onAddOffline(row._id!)}>
                              <HandCoins className="mr-1 h-3.5 w-3.5" />Add offline payment
                            </Button>
                          )}
                        </td>
                        {!disabled && (
                          <td className="border-b border-l px-1 py-1.5">
                            <div className="flex items-center">
                              <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="Move up" aria-label="Move row up" disabled={ri === 0} onClick={() => onRowsChange(move(rows, ri, ri - 1))}>
                                <ArrowUp className="h-4 w-4" />
                              </Button>
                              <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="Move down" aria-label="Move row down" disabled={ri === rows.length - 1} onClick={() => onRowsChange(move(rows, ri, ri + 1))}>
                                <ArrowDown className="h-4 w-4" />
                              </Button>
                              <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="Remove row" aria-label="Remove row" onClick={() => askRemoveRow(ri)}>
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!disabled && rows.length > 0 && (
            <Button type="button" size="sm" variant="outline" className="mt-3" onClick={addRow} disabled={rows.length >= MAX_ROWS}>
              <Plus className="mr-1 h-4 w-4" />Add row
            </Button>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!pending} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pending?.kind === 'column' ? 'Remove this column?' : 'Remove this case?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.kind === 'column'
                ? `"${columns[pending.index]?.label || 'This column'}" and everything typed in it, in every row, will be removed when you save.`
                : pendingRowFunding?.sponsorCount
                  ? `This case has ${pendingRowFunding.sponsorCount} active sponsorship${pendingRowFunding.sponsorCount === 1 ? '' : 's'} (${pendingRowFunding.sponsors.map((sp) => `No. ${sp.sponsorNumber} ${sp.name}`).join(', ')}). The row leaves the website when you save; the sponsorships stay under the Sponsorships tab with a copy of the case details.`
                  : 'The row and its details will be removed from the website when you save.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (pending?.kind === 'column') removeColumn(pending.index);
                else if (pending?.kind === 'row') removeRow(pending.index);
                setPending(null);
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
