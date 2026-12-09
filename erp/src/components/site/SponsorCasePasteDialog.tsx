import { useMemo, useState } from 'react';
import { ArrowRight, ClipboardPaste } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { SponsorCaseColumn } from '@/types/sponsorCase';
import { MAX_COLUMNS, MAX_ROWS, newKey, type EditorRow } from './SponsorCaseTableEditor';

const MAX_CELL = 2000;
const PREVIEW_ROWS = 5;

/**
 * Cells copied from Excel or Google Sheets arrive as tab-separated lines.
 * A cell holding a line break, tab or quote is wrapped in quotes, with
 * inner quotes doubled; anything else is taken as it is.
 */
export function parseClipboardTable(text: string): string[][] {
  const s = text.replace(/\r\n?/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let atCellStart = true;
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (atCellStart && ch === '"') {
      let j = i + 1;
      let value = '';
      let closed = false;
      while (j < s.length) {
        if (s[j] === '"') {
          if (s[j + 1] === '"') { value += '"'; j += 2; continue; }
          closed = true;
          j += 1;
          break;
        }
        value += s[j];
        j += 1;
      }
      if (closed && (j >= s.length || s[j] === '\t' || s[j] === '\n')) {
        cell = value;
        i = j;
        atCellStart = false;
        continue;
      }
      // Not a quoted cell after all: keep the quote as text.
    }
    if (ch === '\t') {
      row.push(cell); cell = ''; atCellStart = true;
    } else if (ch === '\n') {
      row.push(cell); rows.push(row); row = []; cell = ''; atCellStart = true;
    } else {
      cell += ch; atCellStart = false;
    }
    i += 1;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return rows
    .map((r) => r.map((c) => c.trim().slice(0, MAX_CELL)))
    .filter((r) => r.some(Boolean));
}

const norm = (label: string) => label.toLowerCase().replace(/\s+/g, ' ').trim();

type Target =
  | { kind: 'existing'; column: SponsorCaseColumn }
  | { kind: 'new'; column: SponsorCaseColumn }
  | { kind: 'skip'; reason: string };

interface Plan {
  /** The table's columns after the paste. */
  columns: SponsorCaseColumn[];
  /** For each pasted column, where its cells go. */
  targets: Target[];
  pastedHeadings: string[];
  rows: EditorRow[];
  /** Pasted data rows that did not fit under the row limit. */
  droppedRows: number;
  replacesColumns: boolean;
}

function buildPlan(grid: string[][], columns: SponsorCaseColumn[], headings: boolean, tableIsEmpty: boolean, existingRows: number): Plan {
  const width = Math.max(0, ...grid.map((r) => r.length));
  const header = headings ? grid[0] || [] : [];
  const data = headings ? grid.slice(1) : grid;
  const hasData = (j: number) => data.some((r) => (r[j] || '').trim());
  const pastedHeadings = Array.from({ length: width }, (_, j) => header[j] || '');

  // An empty table takes the pasted headings as its columns; otherwise the
  // pasted columns are matched to the existing ones.
  const replacesColumns = headings && tableIsEmpty;
  const out: SponsorCaseColumn[] = replacesColumns ? [] : [...columns];
  const used = new Set<string>();
  const targets: Target[] = [];

  for (let j = 0; j < width; j += 1) {
    const label = pastedHeadings[j];
    if (!label && !hasData(j)) { targets.push({ kind: 'skip', reason: 'empty' }); continue; }

    let match: SponsorCaseColumn | undefined;
    if (headings && label) {
      match = columns.find((c) => !used.has(c.key) && norm(c.label) === norm(label));
    } else if (!headings && j < columns.length) {
      match = columns[j];
    }
    if (match) {
      used.add(match.key);
      if (replacesColumns) out.push(match);
      targets.push({ kind: 'existing', column: match });
      continue;
    }
    if (!hasData(j) && !replacesColumns) { targets.push({ kind: 'skip', reason: 'empty' }); continue; }
    if (out.length >= MAX_COLUMNS) { targets.push({ kind: 'skip', reason: `over the ${MAX_COLUMNS}-column limit` }); continue; }
    const column: SponsorCaseColumn = { key: newKey('col'), label: label || `Column ${out.length + 1}`, align: 'left' };
    out.push(column);
    targets.push({ kind: 'new', column });
  }

  const room = Math.max(0, MAX_ROWS - existingRows);
  const rows: EditorRow[] = data.slice(0, room).map((r) => {
    const cells: Record<string, string> = {};
    targets.forEach((t, j) => {
      if (t.kind !== 'skip' && r[j]) cells[t.column.key] = r[j];
    });
    return { cells, _key: newKey('row') };
  }).filter((r) => Object.keys(r.cells).length > 0);

  return { columns: out, targets, pastedHeadings, rows, droppedRows: Math.max(0, data.length - room), replacesColumns };
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  columns: SponsorCaseColumn[];
  rowCount: number;
  onImport: (columns: SponsorCaseColumn[], rows: EditorRow[]) => void;
}

/** Paste cells copied from Excel / Google Sheets and add them as cases. */
export default function SponsorCasePasteDialog({ open, onOpenChange, columns, rowCount, onImport }: Props) {
  const [text, setText] = useState('');
  // null = follow the automatic guess (first row repeats a column heading)
  const [headingsChoice, setHeadingsChoice] = useState<boolean | null>(null);

  const grid = useMemo(() => parseClipboardTable(text), [text]);
  const guessedHeadings = useMemo(() => {
    const first = grid[0] || [];
    return grid.length > 1 && first.some((cell) => cell && columns.some((c) => norm(c.label) === norm(cell)));
  }, [grid, columns]);
  const headings = headingsChoice ?? guessedHeadings;
  const plan = useMemo(
    () => (grid.length ? buildPlan(grid, columns, headings, rowCount === 0, rowCount) : null),
    [grid, columns, headings, rowCount],
  );
  const shownColumns = plan ? plan.targets.filter((t) => t.kind !== 'skip') : [];

  const reset = () => { setText(''); setHeadingsChoice(null); };
  const close = (next: boolean) => { if (!next) reset(); onOpenChange(next); };
  const confirm = () => {
    if (!plan || plan.rows.length === 0) return;
    onImport(plan.columns, plan.rows);
    close(false);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Paste cases from Excel</DialogTitle>
          <DialogDescription>
            In Excel or Google Sheets, select the cells (with or without the heading row), copy them (Ctrl+C / ⌘C) and paste
            below (Ctrl+V / ⌘V). Each spreadsheet row becomes one case, added after the existing rows.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          autoFocus
          value={text}
          onChange={(e) => { setText(e.target.value); setHeadingsChoice(null); }}
          placeholder="Paste the copied cells here"
          aria-label="Pasted cells"
          className="min-h-32 font-mono text-xs [field-sizing:fixed]"
          rows={6}
        />

        {plan && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Checkbox id="paste-headings" checked={headings} onCheckedChange={(v) => setHeadingsChoice(v === true)} />
              <Label htmlFor="paste-headings" className="cursor-pointer font-normal">The first pasted row is the heading row</Label>
            </div>

            <div className="space-y-1.5">
              <p className="text-sm font-medium">Where each pasted column goes</p>
              {plan.replacesColumns && (
                <p className="text-xs text-muted-foreground">The table has no cases yet, so its columns become the pasted headings.</p>
              )}
              <ul className="grid gap-1 text-sm sm:grid-cols-2">
                {plan.targets.map((t, j) => (
                  <li key={j} className="flex items-center gap-1.5 rounded-md border border-border/60 px-2 py-1">
                    <span className="truncate text-muted-foreground">{plan.pastedHeadings[j] || `Pasted column ${j + 1}`}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    {t.kind === 'skip' ? (
                      <span className="text-muted-foreground italic">left out ({t.reason})</span>
                    ) : (
                      <span className="truncate font-medium">
                        {t.column.label}
                        {t.kind === 'new' && !plan.replacesColumns && <span className="ml-1 text-xs font-normal text-emerald-700">new column</span>}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {plan.rows.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-sm font-medium">
                  Preview{plan.rows.length > PREVIEW_ROWS ? ` (first ${PREVIEW_ROWS} of ${plan.rows.length})` : ''}
                </p>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-muted/50 text-left">
                        {shownColumns.map((t, i) => (
                          <th key={i} className="whitespace-nowrap border-b px-2 py-1.5 font-semibold">{t.column.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {plan.rows.slice(0, PREVIEW_ROWS).map((r) => (
                        <tr key={r._key} className="align-top">
                          {shownColumns.map((t, i) => (
                            <td key={i} className="max-w-[16rem] border-b px-2 py-1.5">
                              <span className="line-clamp-3 whitespace-pre-line">{r.cells[t.column.key] || ''}</span>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {plan.droppedRows > 0 && (
              <p className="text-sm text-destructive">
                {plan.droppedRows} row{plan.droppedRows === 1 ? '' : 's'} left out: a table holds at most {MAX_ROWS} cases.
              </p>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={() => close(false)}>Cancel</Button>
          <Button type="button" onClick={confirm} disabled={!plan || plan.rows.length === 0}>
            <ClipboardPaste className="mr-2 h-4 w-4" />
            {plan && plan.rows.length > 0 ? `Add ${plan.rows.length} case${plan.rows.length === 1 ? '' : 's'}` : 'Add cases'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
