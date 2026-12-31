import { useCallback, useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useRBAC } from '@/hooks/useRBAC';
import { sponsorCases } from '@/lib/api';
import SponsorCaseTableEditor, { type EditorRow, toEditorRows } from '@/components/site/SponsorCaseTableEditor';
import SponsorCasePasteDialog from '@/components/site/SponsorCasePasteDialog';
import OfflineSponsorDialog, { type OfflineSponsorTarget } from '@/components/site/OfflineSponsorDialog';
import SponsorshipsList from '@/components/site/SponsorshipsList';
import { DONATE_PAGE_PATH } from '@/types/donatePage';
import {
  type AdminSponsorCases, type SponsorCasePosition, type SponsorCaseTable,
  DEFAULT_ACTION_HEADER, DEFAULT_SPONSOR_TITLE, SPONSOR_POSITION_LABELS,
} from '@/types/sponsorCase';

type Settings = Omit<SponsorCaseTable, 'rows' | 'updatedAt'>;
const NO_AMOUNT = '__none__';

/**
 * Website → Sponsor a Case: the table shown on /donate (columns, rows,
 * position) and the sponsorships visitors submit from its Sponsor buttons.
 */
export default function WebsiteSponsorCases() {
  const { toast } = useToast();
  const { hasAnyPermission } = useRBAC();
  const canWrite = hasAnyPermission(['website.write']);
  const canDelete = hasAnyPermission(['website.delete']);

  const [settings, setSettings] = useState<Settings | null>(null);
  const [rows, setRows] = useState<EditorRow[]>([]);
  const [funding, setFunding] = useState<AdminSponsorCases['funding']>({});
  const [exists, setExists] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('table');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [offline, setOffline] = useState<OfflineSponsorTarget | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await sponsorCases.get();
        if (res.success && res.data) {
          const { rows: savedRows, updatedAt: _u, ...rest } = res.data.table;
          setSettings(rest);
          setRows(toEditorRows(savedRows || []));
          setFunding(res.data.funding || {});
          setExists(res.data.exists);
        }
      } catch (e) {
        toast({ title: 'Error', description: e instanceof Error && e.message ? e.message : 'Failed to load the cases table', variant: 'destructive' });
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sponsorship changes (offline payment, cancel, delete) change how far each case is funded;
  // refresh only that map so unsaved table edits are kept.
  const refreshSponsored = useCallback(async () => {
    try {
      const res = await sponsorCases.get();
      if (res.success && res.data) setFunding(res.data.funding || {});
    } catch {
      /* the next page load shows it */
    }
  }, []);

  // Leaving with unsaved table edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const update = (patch: Partial<Settings>) => {
    setSettings((s) => (s ? { ...s, ...patch } : s));
    setDirty(true);
  };
  const updateRows = (next: EditorRow[]) => {
    setRows(next);
    setDirty(true);
  };

  const handleSave = async () => {
    if (!settings) return;
    const blank = settings.columns.findIndex((c) => !c.label.trim());
    if (blank >= 0) {
      toast({ title: 'Column heading needed', description: `Column ${blank + 1} has no heading.`, variant: 'destructive' });
      return;
    }
    try {
      setSaving(true);
      const sent = rows.length;
      const res = await sponsorCases.save({
        enabled: settings.enabled,
        position: settings.position,
        title: settings.title,
        subtitle: settings.subtitle,
        actionHeader: settings.actionHeader,
        amountColumn: settings.amountColumn,
        columns: settings.columns.map((c) => ({ ...c, label: c.label.trim() })),
        rows: rows.map(({ _key, ...row }) => row),
      });
      if (res.success && res.data) {
        const { rows: savedRows, updatedAt: _u, ...rest } = res.data;
        setSettings(rest);
        setRows(toEditorRows(savedRows || []));
        setExists(true);
        setDirty(false);
        refreshSponsored(); // new rows and changed amounts
        const dropped = sent - (savedRows?.length || 0);
        toast({
          title: 'Saved',
          description: dropped > 0
            ? `Sponsor a Case table saved. ${dropped} empty row${dropped === 1 ? ' was' : 's were'} removed.`
            : 'Sponsor a Case table saved.',
        });
      }
    } catch (e) {
      toast({ title: 'Error', description: e instanceof Error && e.message ? e.message : 'Failed to save the table', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex h-64 items-center justify-center"><div className="text-lg">Loading cases…</div></div>;
  if (!settings) {
    return <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">The Sponsor a Case table could not be loaded.</CardContent></Card>;
  }

  const fullCount = rows.filter((r) => r._id && funding[r._id]?.sponsored).length;
  const partCount = rows.filter((r) => r._id && funding[r._id]?.sponsorCount && !funding[r._id].sponsored).length;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Sponsor a Case</h1>
          <p className="text-sm text-muted-foreground">
            A table of cases on the donation page ({DONATE_PAGE_PATH}); visitors pick one and submit the sponsor form
          </p>
        </div>
        <div className="flex items-center gap-2">
          {exists && settings.enabled && (
            <Button variant="outline" onClick={() => window.open(DONATE_PAGE_PATH, '_blank')}>
              <Eye className="mr-2 h-4 w-4" />View Page
            </Button>
          )}
          {canWrite && tab === 'table' && (
            <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : dirty ? 'Save changes' : 'Save'}</Button>
          )}
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => { setTab(v); if (v === 'table') refreshSponsored(); }} className="space-y-6">
        <TabsList>
          <TabsTrigger value="table">Cases table</TabsTrigger>
          <TabsTrigger value="sponsorships">Sponsorships</TabsTrigger>
        </TabsList>

        <TabsContent value="table" className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">Section</CardTitle>
                <div className="flex items-center gap-2">
                  <Label className="text-xs" htmlFor="sponsor-enabled">Show on the donation page</Label>
                  <Switch id="sponsor-enabled" disabled={!canWrite} checked={settings.enabled} onCheckedChange={(v) => update({ enabled: v })} />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Badge variant={exists && settings.enabled ? 'secondary' : 'outline'}>
                  {exists && settings.enabled ? 'Live on the donation page' : 'Hidden from the website'}
                </Badge>
                <Badge variant="outline">{rows.length} case{rows.length === 1 ? '' : 's'}</Badge>
                <Badge variant="outline">{fullCount} fully sponsored</Badge>
                {partCount > 0 && <Badge variant="outline">{partCount} partly sponsored</Badge>}
                {dirty && <Badge variant="destructive">Unsaved changes</Badge>}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label className="text-xs">Title</Label>
                  <Input maxLength={120} disabled={!canWrite} value={settings.title} placeholder={DEFAULT_SPONSOR_TITLE} onChange={(e) => update({ title: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Position on the donation page</Label>
                  <Select disabled={!canWrite} value={settings.position} onValueChange={(v) => update({ position: v as SponsorCasePosition })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(Object.keys(SPONSOR_POSITION_LABELS) as SponsorCasePosition[]).map((k) => (
                        <SelectItem key={k} value={k}>{SPONSOR_POSITION_LABELS[k]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Subtitle</Label>
                <Textarea rows={2} maxLength={400} disabled={!canWrite} value={settings.subtitle} placeholder="Choose a family to stand with. We will contact you with the details." onChange={(e) => update({ subtitle: e.target.value })} />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label className="text-xs">Last column heading</Label>
                  <Input maxLength={40} disabled={!canWrite} value={settings.actionHeader} placeholder={DEFAULT_ACTION_HEADER} onChange={(e) => update({ actionHeader: e.target.value })} />
                  <p className="text-xs text-muted-foreground">The column with the Sponsor / Sponsored button.</p>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Amount column</Label>
                  <Select
                    disabled={!canWrite}
                    value={settings.amountColumn && settings.columns.some((c) => c.key === settings.amountColumn) ? settings.amountColumn : NO_AMOUNT}
                    onValueChange={(v) => update({ amountColumn: v === NO_AMOUNT ? '' : v })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_AMOUNT}>None — the sponsor types the amount</SelectItem>
                      {settings.columns.map((c) => (
                        <SelectItem key={c.key} value={c.key}>{c.label || 'Untitled column'}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Its figure (e.g. ₹12,00,000) is what the case needs: the website shows how much is sponsored and left, and a sponsor can pledge up to what is left.</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <SponsorCaseTableEditor
            columns={settings.columns}
            rows={rows}
            actionHeader={settings.actionHeader}
            funding={funding}
            disabled={!canWrite}
            onColumnsChange={(columns) => update({ columns })}
            onRowsChange={updateRows}
            onPasteRows={() => setPasteOpen(true)}
            onAddOffline={(rowId) => {
              const row = rows.find((r) => r._id === rowId);
              const caseLabel = settings.columns.map((c) => row?.cells[c.key]).filter(Boolean).slice(0, 3).join(' · ');
              setOffline({ kind: 'add', rowId, caseLabel, funding: funding[rowId] });
            }}
          />

          <OfflineSponsorDialog target={offline} onClose={() => setOffline(null)} onSaved={refreshSponsored} />

          <SponsorCasePasteDialog
            open={pasteOpen}
            onOpenChange={setPasteOpen}
            columns={settings.columns}
            rowCount={rows.length}
            onImport={(columns, pasted) => {
              // Pasted headings can replace the columns: keep the amount column
              // pointing at one that still exists, or one named like an amount.
              const amountColumn = columns.some((c) => c.key === settings.amountColumn)
                ? settings.amountColumn
                : columns.find((c) => /amount|തുക/i.test(c.label))?.key || '';
              update({ columns, amountColumn });
              updateRows([...rows, ...pasted]);
              toast({ title: `${pasted.length} case${pasted.length === 1 ? '' : 's'} added`, description: 'Check them, then save to publish.' });
            }}
          />

          {canWrite && (
            <div className="flex justify-end">
              <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : dirty ? 'Save changes' : 'Save'}</Button>
            </div>
          )}
        </TabsContent>

        <TabsContent value="sponsorships">
          <SponsorshipsList canWrite={canWrite} canDelete={canDelete} onChanged={refreshSponsored} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
