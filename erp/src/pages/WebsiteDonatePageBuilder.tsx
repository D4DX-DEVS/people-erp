import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { donatePage, type DonationCampaignTotals } from '@/lib/api';
import { fromLocalDateInput, toLocalDateInput } from '@/lib/donationCampaign';
import { useRBAC } from '@/hooks/useRBAC';
import { SectionsEditor, HeroEditor, stripSections } from '@/components/site/PageSectionsEditor';
import ManualContributionsEditor from '@/components/site/ManualContributionsEditor';
import {
  type DonatePage, type DonatePageProgress, type DonatePageDonors, type DonatePageCard, type DonateCampaignForm,
  type DonorNameDisplay, type DonateSectionsPosition, type ManualContribution,
  NAME_DISPLAY_LABELS, SECTIONS_POSITION_LABELS, DONATE_PAGE_PATH,
} from '@/types/donatePage';

const MAX_PRESETS = 8;

const inr = (n: number) => `₹ ${Math.round(n).toLocaleString('en-IN')}`;

const PROGRESS_TOGGLES: Array<{ key: keyof Omit<DonatePageProgress, 'title'>; label: string; hint: string }> = [
  { key: 'showDays', label: 'Days', hint: 'Days left (with "Day N of M"), or days running when there is no end date.' },
  { key: 'showDates', label: 'Campaign dates', hint: 'Start and end dates with a time-elapsed track.' },
  { key: 'showDonations', label: 'Total payments', hint: 'How many successful online payments.' },
  { key: 'showDonors', label: 'Supporters', hint: 'Distinct people who paid (by phone number).' },
  { key: 'showAverage', label: 'Average gift', hint: 'Online amount ÷ number of online payments.' },
  { key: 'showHighest', label: 'Largest gift', hint: 'The single biggest payment. Off by default.' },
  { key: 'showRemaining', label: 'Still needed', hint: 'Goal minus amount raised (only with a goal).' },
];

export default function WebsiteDonatePageBuilder() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const { hasAnyPermission } = useRBAC();
  const canWrite = hasAnyPermission(['website.write']);

  const [page, setPage] = useState<DonatePage | null>(null);
  const [campaign, setCampaign] = useState<DonateCampaignForm>({
    goalEnabled: false, goalAmount: '', goalTitle: '', goalStartDate: '', goalEndDate: '',
  });
  const [totals, setTotals] = useState<DonationCampaignTotals | null>(null);
  const [contributions, setContributions] = useState<ManualContribution[]>([]);
  const [exists, setExists] = useState(false);
  const [onlineEnabled, setOnlineEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newPreset, setNewPreset] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await donatePage.get();
        if (res.success && res.data) {
          const d = res.data;
          setPage(d.page);
          setExists(d.exists);
          setOnlineEnabled(d.onlineEnabled);
          setTotals(d.totals);
          setContributions(d.contributions || []);
          setCampaign({
            goalEnabled: d.campaign.goalEnabled,
            goalAmount: d.campaign.goalAmount ? String(d.campaign.goalAmount) : '',
            goalTitle: d.campaign.goalTitle || '',
            goalStartDate: toLocalDateInput(d.campaign.goalStartDate),
            goalEndDate: toLocalDateInput(d.campaign.goalEndDate),
          });
        }
      } catch (e) {
        toast({ title: 'Error', description: e instanceof Error && e.message ? e.message : 'Failed to load the donation page', variant: 'destructive' });
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updatePage = (patch: Partial<DonatePage>) => setPage((p) => (p ? { ...p, ...patch } : p));
  const updateCard = (patch: Partial<DonatePageCard>) => setPage((p) => (p ? { ...p, donateCard: { ...p.donateCard, ...patch } } : p));
  const updateProgress = (patch: Partial<DonatePageProgress>) => setPage((p) => (p ? { ...p, progress: { ...p.progress, ...patch } } : p));
  const updateDonors = (patch: Partial<DonatePageDonors>) => setPage((p) => (p ? { ...p, donors: { ...p.donors, ...patch } } : p));
  const updateCampaign = (patch: Partial<DonateCampaignForm>) => setCampaign((c) => ({ ...c, ...patch }));

  const presets = page?.donateCard.presetAmounts || [];
  const addPreset = () => {
    const value = Math.round(Number(newPreset));
    if (!(value >= 1) || presets.includes(value) || presets.length >= MAX_PRESETS) return;
    updateCard({ presetAmounts: [...presets, value].sort((a, b) => a - b) });
    setNewPreset('');
  };

  const campaignDays = (() => {
    if (!campaign.goalStartDate || !campaign.goalEndDate) return null;
    const start = new Date(`${campaign.goalStartDate}T00:00:00`);
    const end = new Date(`${campaign.goalEndDate}T00:00:00`);
    return Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  })();

  const handleSave = async () => {
    if (!page) return;
    if (campaign.goalEnabled && !(Number(campaign.goalAmount) > 0)) {
      toast({ title: 'Goal amount needed', description: 'Enter the fundraising goal amount, or turn the goal off.', variant: 'destructive' });
      return;
    }
    if (campaignDays !== null && campaignDays < 1) {
      toast({ title: 'Check the dates', description: 'The campaign end date is before its start date.', variant: 'destructive' });
      return;
    }
    try {
      setSaving(true);
      const res = await donatePage.save({
        status: page.status,
        hero: page.hero,
        donateCard: page.donateCard,
        progress: page.progress,
        donors: page.donors,
        showBankDetails: page.showBankDetails,
        sectionsPosition: page.sectionsPosition,
        sections: stripSections(page.sections),
        seo: page.seo,
        campaign: {
          goalEnabled: campaign.goalEnabled,
          goalAmount: Number(campaign.goalAmount) || 0,
          goalTitle: campaign.goalTitle,
          goalStartDate: fromLocalDateInput(campaign.goalStartDate),
          goalEndDate: fromLocalDateInput(campaign.goalEndDate),
        },
      });
      if (res.success && res.data) {
        toast({ title: 'Saved', description: exists ? 'Donation page updated' : 'Donation page created' });
        setExists(true);
        setPage(res.data);
      }
    } catch (e) {
      toast({ title: 'Error', description: e instanceof Error && e.message ? e.message : 'Failed to save the donation page', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center h-64"><div className="text-lg">Loading donation page...</div></div>;
  if (!page) {
    return <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">The donation page could not be loaded.</CardContent></Card>;
  }

  const live = page.status === 'published';

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Donation Page</h1>
          <p className="text-sm text-muted-foreground">{DONATE_PAGE_PATH} — online payment, campaign progress and the supporters list</p>
        </div>
        <div className="flex items-center gap-2">
          <Select disabled={!canWrite} value={page.status} onValueChange={(v) => updatePage({ status: v as DonatePage['status'] })}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="published">Published</SelectItem>
              <SelectItem value="draft">Draft (hidden)</SelectItem>
            </SelectContent>
          </Select>
          {live && (
            <Button variant="outline" onClick={() => window.open(DONATE_PAGE_PATH, '_blank')}>
              <Eye className="h-4 w-4 mr-2" />View Page
            </Button>
          )}
          {canWrite && (
            <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save'}</Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Status</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={live ? 'secondary' : 'destructive'}>{live ? 'Live on the website' : 'Hidden (draft)'}</Badge>
            <Badge variant={onlineEnabled ? 'secondary' : 'outline'}>
              {onlineEnabled ? 'Online payment on (Easebuzz)' : 'Online payment off'}
            </Badge>
          </div>
          {totals && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Raised in this campaign</p>
                <p className="text-lg font-bold">{inr(totals.raised)}</p>
                {totals.manualRaised > 0 && (
                  <p className="text-xs text-muted-foreground">{inr(totals.onlineRaised)} online + {inr(totals.manualRaised)} offline</p>
                )}
              </div>
              <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Online payments</p><p className="text-lg font-bold">{totals.donations.toLocaleString('en-IN')}</p></div>
              <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Supporters</p><p className="text-lg font-bold">{totals.donors.toLocaleString('en-IN')}</p></div>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Raised = successful online payments inside the campaign dates (as last saved) + the amounts under Other Contributions below.
            Payments and supporters count online payments only. Donations recorded elsewhere in the ERP are not counted unless you add them below.
            {!onlineEnabled && ' Online payment is switched on per franchise on the server (Easebuzz keys); until then "Donate" sends visitors to the payment link or the bank details.'}
          </p>
          {!exists && (
            <p className="text-xs text-muted-foreground">
              Not customised yet — visitors see this page with the default content below. Saving keeps your changes.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Add the page to the site menu under Website Settings → Navigation (destination "Donation page").
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">Campaign & Goal</CardTitle>
            <div className="flex items-center gap-2">
              <Label className="text-xs">Fundraising goal</Label>
              <Switch disabled={!canWrite} checked={campaign.goalEnabled} onCheckedChange={(v) => updateCampaign({ goalEnabled: v })} />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Shared with the home page's progress bar (also editable under Website Settings → Donation Section). The dates decide which online
            payments count; leave them empty to count every online payment so far. Offline amounts (below) always count.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label className="text-xs">Goal amount (₹){campaign.goalEnabled && ' *'}</Label>
              <Input
                type="number" min={1} inputMode="numeric" disabled={!canWrite}
                value={campaign.goalAmount} placeholder="10000000"
                onChange={(e) => updateCampaign({ goalAmount: e.target.value })}
              />
              {Number(campaign.goalAmount) > 0 && <p className="text-xs text-muted-foreground">{inr(Number(campaign.goalAmount))}</p>}
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Campaign title</Label>
              <Input
                maxLength={120} disabled={!canWrite} value={campaign.goalTitle} placeholder="Our Fundraising Goal"
                onChange={(e) => updateCampaign({ goalTitle: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Start date</Label>
              <Input type="date" disabled={!canWrite} value={campaign.goalStartDate} onChange={(e) => updateCampaign({ goalStartDate: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">End date</Label>
              <Input
                type="date" disabled={!canWrite} value={campaign.goalEndDate} min={campaign.goalStartDate || undefined}
                onChange={(e) => updateCampaign({ goalEndDate: e.target.value })}
              />
              <p className={`text-xs ${campaignDays !== null && campaignDays < 1 ? 'text-destructive' : 'text-muted-foreground'}`}>
                {campaignDays === null
                  ? 'Empty = no end; the page shows how many days the campaign has run.'
                  : campaignDays < 1 ? 'The end date is before the start date.' : `${campaignDays.toLocaleString('en-IN')}-day campaign, counting the end date in full.`}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <ManualContributionsEditor
        initial={contributions}
        totals={totals}
        goalAmount={campaign.goalEnabled ? Number(campaign.goalAmount) || 0 : 0}
        canWrite={canWrite}
        onTotals={setTotals}
      />

      <HeroEditor
        hero={page.hero}
        disabled={!canWrite}
        titlePlaceholder={campaign.goalTitle || 'Donate'}
        onChange={(hero) => updatePage({ hero })}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Donate Card</CardTitle>
          <p className="text-sm text-muted-foreground">The panel with the amount buttons and "Donate Now", pinned beside the progress on large screens.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label className="text-xs">Small heading</Label>
              <Input maxLength={60} disabled={!canWrite} value={page.donateCard.eyebrow || ''} placeholder="Support Our Mission" onChange={(e) => updateCard({ eyebrow: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Title</Label>
              <Input maxLength={120} disabled={!canWrite} value={page.donateCard.title || ''} placeholder="Make a Donation" onChange={(e) => updateCard({ title: e.target.value })} />
            </div>
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Description</Label>
            <Textarea rows={2} maxLength={400} disabled={!canWrite} value={page.donateCard.description || ''} placeholder="Every rupee brings a family closer to a brighter tomorrow." onChange={(e) => updateCard({ description: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Amount buttons (₹) — up to {MAX_PRESETS}</Label>
            <div className="flex flex-wrap items-center gap-2">
              {presets.map((value) => (
                <span key={value} className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-1 pl-3 pr-1 text-sm font-semibold">
                  {inr(value)}
                  {canWrite && (
                    <button
                      type="button"
                      aria-label={`Remove ${inr(value)}`}
                      onClick={() => updateCard({ presetAmounts: presets.filter((p) => p !== value) })}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </span>
              ))}
              {canWrite && presets.length < MAX_PRESETS && (
                <span className="inline-flex items-center gap-1">
                  <Input
                    type="number" min={1} inputMode="numeric" className="h-8 w-28" placeholder="Amount"
                    value={newPreset}
                    onChange={(e) => setNewPreset(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPreset(); } }}
                  />
                  <Button type="button" size="sm" variant="outline" className="h-8" onClick={addPreset}><Plus className="h-3.5 w-3.5 mr-1" />Add</Button>
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">Visitors can always type any other amount.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Progress Panel</CardTitle>
          <p className="text-sm text-muted-foreground">Amount raised, percentage and the progress bar always show (bar and percentage need a goal). Pick the extra figures:</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:max-w-md">
            <Label className="text-xs">Panel title</Label>
            <Input maxLength={120} disabled={!canWrite} value={page.progress.title || ''} placeholder={campaign.goalTitle || 'Our Fundraising Goal'} onChange={(e) => updateProgress({ title: e.target.value })} />
            <p className="text-xs text-muted-foreground">Empty = the campaign title.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {PROGRESS_TOGGLES.map((t) => (
              <div key={t.key} className="flex items-start justify-between gap-3 rounded-lg border border-border/60 p-3">
                <div>
                  <Label className="text-sm">{t.label}</Label>
                  <p className="text-xs text-muted-foreground">{t.hint}</p>
                </div>
                <Switch disabled={!canWrite} checked={!!page.progress[t.key]} onCheckedChange={(v) => updateProgress({ [t.key]: v })} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">Supporters List</CardTitle>
            <div className="flex items-center gap-2">
              <Label className="text-xs">Show</Label>
              <Switch disabled={!canWrite} checked={page.donors.visible} onCheckedChange={(v) => updateDonors({ visible: v })} />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            The latest online payments, newest first, 10 per page with pagination. Phone numbers and emails are never shown; donors who tick
            "Keep my name private" at checkout always appear as "Anonymous Donor".
          </p>
        </CardHeader>
        {page.donors.visible && (
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label className="text-xs">Title</Label>
                <Input maxLength={120} disabled={!canWrite} value={page.donors.title || ''} placeholder="Recent Supporters" onChange={(e) => updateDonors({ title: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Subtitle</Label>
                <Input maxLength={300} disabled={!canWrite} value={page.donors.subtitle || ''} placeholder="Thank you to everyone standing with us." onChange={(e) => updateDonors({ subtitle: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Donor names</Label>
                <Select disabled={!canWrite} value={page.donors.nameDisplay} onValueChange={(v) => updateDonors({ nameDisplay: v as DonorNameDisplay })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(NAME_DISPLAY_LABELS) as DonorNameDisplay[]).map((k) => (
                      <SelectItem key={k} value={k}>{NAME_DISPLAY_LABELS[k]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-start justify-between gap-3 rounded-lg border border-border/60 p-3">
                <div>
                  <Label className="text-sm">Show amounts</Label>
                  <p className="text-xs text-muted-foreground">Each payment's amount beside the name.</p>
                </div>
                <Switch disabled={!canWrite} checked={page.donors.showAmounts} onCheckedChange={(v) => updateDonors({ showAmounts: v })} />
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">Bank Transfer / UPI Details</CardTitle>
            <Switch disabled={!canWrite} checked={page.showBankDetails} onCheckedChange={(v) => updatePage({ showBankDetails: v })} />
          </div>
          <p className="text-sm text-muted-foreground">
            Shows the account, IFSC, UPI ID and QR code from Website Settings → Donation Section (only when that section is enabled and has an account), with copy buttons.
          </p>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Sponsor a Case</CardTitle>
            <Button type="button" variant="outline" size="sm" onClick={() => navigate('/website-sponsor-cases')}>
              Manage cases & sponsorships<ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            A table of cases above or below the campaign progress, each with a Sponsor button and form. Its columns, rows, position and the
            submitted sponsorships are managed on their own page (Website → Sponsor a Case) and saved there.
          </p>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Custom Sections</CardTitle>
          <p className="text-sm text-muted-foreground">Tell the campaign's story with text, images, galleries, videos, stats, FAQs and more.</p>
        </CardHeader>
        <CardContent>
          <div className="space-y-2 sm:max-w-md">
            <Label className="text-xs">Position on the page</Label>
            <Select disabled={!canWrite} value={page.sectionsPosition} onValueChange={(v) => updatePage({ sectionsPosition: v as DonateSectionsPosition })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(SECTIONS_POSITION_LABELS) as DonateSectionsPosition[]).map((k) => (
                  <SelectItem key={k} value={k}>{SECTIONS_POSITION_LABELS[k]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <SectionsEditor sections={page.sections} disabled={!canWrite} onChange={(sections) => updatePage({ sections })} />

      <Card>
        <CardHeader><CardTitle className="text-base">SEO</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label className="text-xs">SEO Title</Label>
            <Input disabled={!canWrite} placeholder={campaign.goalTitle || 'Donate'} value={page.seo?.title || ''} onChange={(e) => updatePage({ seo: { ...page.seo, title: e.target.value } })} />
          </div>
          <div>
            <Label className="text-xs">SEO Description</Label>
            <Input disabled={!canWrite} value={page.seo?.description || ''} onChange={(e) => updatePage({ seo: { ...page.seo, description: e.target.value } })} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
