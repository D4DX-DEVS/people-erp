import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import VoiceTextarea from "@/components/ui/VoiceTextarea";
import { useToast } from "@/hooks/use-toast";
import { website, config as configApi, type LogoVariant } from "@/lib/api";
import { Loader2, Plus, Trash2, Save, Globe, Users, Phone, Mail, MapPin, Facebook, Instagram, Youtube, Twitter, Upload, X, ImageIcon, Menu, Palette, ArrowUp, ArrowDown, Heart, LayoutList, Images, Brush, ImagePlus } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useRBAC } from "@/hooks/useRBAC";
import { useConfig } from "@/contexts/ConfigContext";
import { resolveOrgAssetUrl } from "@/hooks/useOrgLogoUrl";
import { LogoSlotUploader, LOGO_SLOTS } from "@/components/branding/LogoSlotUploader";
import { NavigationBuilder } from "@/components/site/NavigationBuilder";
import { normalizeNavigation, type NavigationSettings } from "@/types/siteNavigation";
import { IconPicker } from "@/components/site/IconPicker";
import { HomeLayoutEditor } from "@/components/site/HomeLayoutEditor";
import { resolveHomeLayout, type HomeLayoutItem } from "@/types/siteHome";
import { ColorPicker } from "@/components/site/ColorPicker";
import { THEME_PRESETS, themeStyle, colorValue, isHex } from "@/lib/siteColors";
import { HeroTextFormat } from "@/components/site/HeroTextFormat";
import { HERO_PAGES, isHeroTextCustomised, type HeroPageKey } from "@/lib/heroText";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import type { HeroTextStyle } from "@/types/sitePage";
import type { SiteValue } from "@/hooks/useSiteData";

/** The two shapes the homepage's opening band can take, chosen per franchise. */
const HERO_STYLES = [
  {
    value: "illustrated" as const,
    label: "Illustrated",
    icon: Brush,
    description: "The built-in artwork hero with the heading and buttons set below.",
  },
  {
    value: "slider" as const,
    label: "Image slider",
    icon: Images,
    description: "A photo slider built from this site's banners — one slide per banner.",
  },
];

/** Pickers hand back swatch names; the site-wide palette is stored as hex ("" = app default). */
const toHex = (v: string) => (isHex(v) ? v : v && v !== "primary" ? colorValue(v) : "");

/** A stored date as the local yyyy-mm-dd a date input expects ("" when unset). */
const toLocalDateInput = (value?: string | null) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** One built-in page's hero as the form edits it (Website Settings → Page Heroes). */
interface PageHeroForm {
  title: string;
  subtitle: string;
  titleStyle: HeroTextStyle;
  subtitleStyle: HeroTextStyle;
}
type PageHeroForms = Record<HeroPageKey, PageHeroForm>;

const toPageHeroForms = (saved?: Record<string, Partial<PageHeroForm>>): PageHeroForms =>
  Object.fromEntries(
    HERO_PAGES.map(({ key }) => [key, {
      title: saved?.[key]?.title || "",
      subtitle: saved?.[key]?.subtitle || "",
      titleStyle: saved?.[key]?.titleStyle || {},
      subtitleStyle: saved?.[key]?.subtitleStyle || {},
    }]),
  ) as PageHeroForms;

interface Counter {
  _id?: string;
  title: string;
  count: number;
  icon: string;
  color?: string;
  order: number;
}

export default function WebsiteSettings() {
  const { toast } = useToast();
  const { hasAnyPermission } = useRBAC();
  
  const canEdit = hasAnyPermission(['website.write', 'settings.write']);
  const { org, refreshConfig } = useConfig();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  
  // About Us
  const [aboutTitle, setAboutTitle] = useState("");
  const [aboutDescription, setAboutDescription] = useState("");
  const [aboutImageUrl, setAboutImageUrl] = useState("");
  const [aboutImageUploading, setAboutImageUploading] = useState(false);
  
  // Counters
  const [counters, setCounters] = useState<Counter[]>([]);
  const [newCounter, setNewCounter] = useState({ title: "", count: 0, icon: "users" });
  
  // Contact Details
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  
  // Social Media
  const [facebook, setFacebook] = useState("");
  const [instagram, setInstagram] = useState("");
  const [youtube, setYoutube] = useState("");
  const [twitter, setTwitter] = useState("");

  // Hero
  const [hero, setHero] = useState<{
    style: "illustrated" | "slider";
    title: string; subtitle: string; titleStyle: HeroTextStyle; subtitleStyle: HeroTextStyle; ctaText: string; ctaLink: string;
    secondaryCtaText: string; secondaryCtaLink: string;
  }>({ style: "illustrated", title: "", subtitle: "", titleStyle: {}, subtitleStyle: {}, ctaText: "", ctaLink: "", secondaryCtaText: "", secondaryCtaLink: "" });
  // Hero band of each built-in inner page (Videos, Gallery, …)
  const [pageHeroes, setPageHeroes] = useState<PageHeroForms>(() => toPageHeroForms());
  const updatePageHero = (key: HeroPageKey, patch: Partial<PageHeroForm>) =>
    setPageHeroes((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  // Vision & Mission
  const [vision, setVision] = useState({ title: "", description: "", icon: "", color: "" });
  const [mission, setMission] = useState({ title: "", description: "", icon: "", color: "" });
  // Core values
  const [values, setValues] = useState<SiteValue[]>([]);
  // Site-wide colour palette
  const [appearance, setAppearance] = useState({ primaryColor: "", gradientColor: "" });
  // Home page section order / visibility
  const [homeLayout, setHomeLayout] = useState<HomeLayoutItem[]>(() => resolveHomeLayout([]));
  // Donation
  const [donation, setDonation] = useState({
    enabled: false, heading: "", description: "", accountName: "", accountNumber: "", bankName: "", ifsc: "", upiId: "", paymentLink: "",
    // The two columns of the home page's Volunteer + Donate band
    donateEyebrow: "", donateBackgroundColor: "", donateTextColor: "",
    volunteerEyebrow: "", volunteerTitle: "", volunteerDescription: "", volunteerBackgroundColor: "", volunteerTextColor: "",
    // Fundraising goal progress bar. goalStartDate/goalEndDate are local yyyy-mm-dd.
    goalEnabled: false, goalAmount: "", goalTitle: "", goalStartDate: "", goalEndDate: "",
  });
  // SEO
  const [seo, setSeo] = useState({ title: "", description: "", keywords: "" });
  // Footer
  const [footer, setFooter] = useState({ description: "", copyrightText: "" });
  // Header & navigation
  const [navigation, setNavigation] = useState<NavigationSettings>(() => normalizeNavigation(null));

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      setLoading(true);
      const response = await website.getSettings();
      
      if (response.success && (response.data as any).settings) {
        const settings = (response.data as any).settings;
        
        setAboutTitle(settings.aboutUs?.title || "");
        setAboutDescription(settings.aboutUs?.description || "");
        setAboutImageUrl(settings.aboutUs?.imageUrl || "");
        setCounters(Array.isArray(settings.counts) ? settings.counts : []);
        setPhone(settings.contactDetails?.phone || "");
        setEmail(settings.contactDetails?.email || "");
        setAddress(settings.contactDetails?.address || "");
        setWhatsapp(settings.contactDetails?.whatsapp || "");
        setFacebook(settings.socialMedia?.facebook || "");
        setInstagram(settings.socialMedia?.instagram || "");
        setYoutube(settings.socialMedia?.youtube || "");
        setTwitter(settings.socialMedia?.twitter || "");
        setHero({
          style: settings.hero?.style === "slider" ? "slider" : "illustrated",
          title: settings.hero?.title || "",
          subtitle: settings.hero?.subtitle || "",
          titleStyle: settings.hero?.titleStyle || {},
          subtitleStyle: settings.hero?.subtitleStyle || {},
          ctaText: settings.hero?.ctaText || "",
          ctaLink: settings.hero?.ctaLink || "",
          secondaryCtaText: settings.hero?.secondaryCtaText || "",
          secondaryCtaLink: settings.hero?.secondaryCtaLink || "",
        });
        setPageHeroes(toPageHeroForms(settings.pageHeroes));
        setVision({ title: settings.vision?.title || "", description: settings.vision?.description || "", icon: settings.vision?.icon || "", color: settings.vision?.color || "" });
        setMission({ title: settings.mission?.title || "", description: settings.mission?.description || "", icon: settings.mission?.icon || "", color: settings.mission?.color || "" });
        setValues(Array.isArray(settings.values) ? settings.values : []);
        setAppearance({ primaryColor: settings.appearance?.primaryColor || "", gradientColor: settings.appearance?.gradientColor || "" });
        setHomeLayout(resolveHomeLayout(settings.homeLayout));
        setDonation({
          enabled: !!settings.donation?.enabled,
          heading: settings.donation?.heading || "",
          description: settings.donation?.description || "",
          accountName: settings.donation?.accountName || "",
          accountNumber: settings.donation?.accountNumber || "",
          bankName: settings.donation?.bankName || "",
          ifsc: settings.donation?.ifsc || "",
          upiId: settings.donation?.upiId || "",
          paymentLink: settings.donation?.paymentLink || "",
          donateEyebrow: settings.donation?.donateEyebrow || "",
          donateBackgroundColor: settings.donation?.donateBackgroundColor || "",
          donateTextColor: settings.donation?.donateTextColor || "",
          volunteerEyebrow: settings.donation?.volunteerEyebrow || "",
          volunteerTitle: settings.donation?.volunteerTitle || "",
          volunteerDescription: settings.donation?.volunteerDescription || "",
          volunteerBackgroundColor: settings.donation?.volunteerBackgroundColor || "",
          volunteerTextColor: settings.donation?.volunteerTextColor || "",
          goalEnabled: !!settings.donation?.goalEnabled,
          goalAmount: settings.donation?.goalAmount ? String(settings.donation.goalAmount) : "",
          goalTitle: settings.donation?.goalTitle || "",
          goalStartDate: toLocalDateInput(settings.donation?.goalStartDate),
          goalEndDate: toLocalDateInput(settings.donation?.goalEndDate),
        });
        setSeo({
          title: settings.seo?.title || "",
          description: settings.seo?.description || "",
          keywords: Array.isArray(settings.seo?.keywords) ? settings.seo.keywords.join(", ") : (settings.seo?.keywords || ""),
        });
        setFooter({ description: settings.footer?.description || "", copyrightText: settings.footer?.copyrightText || "" });
        setNavigation(normalizeNavigation(settings.navigation));
      }
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to load settings",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (donation.goalEnabled && !(Number(donation.goalAmount) > 0)) {
      toast({ title: "Goal amount needed", description: "Enter the fundraising goal amount, or turn the progress bar off.", variant: "destructive" });
      return;
    }
    if (donation.goalStartDate && donation.goalEndDate && donation.goalEndDate < donation.goalStartDate) {
      toast({ title: "Check the campaign dates", description: "The end date is before the start date.", variant: "destructive" });
      return;
    }
    try {
      setSaving(true);
      
      const data = {
        aboutUs: {
          title: aboutTitle,
          description: aboutDescription,
          imageUrl: aboutImageUrl
        },
        counts: counters,
        contactDetails: {
          phone,
          email,
          address,
          whatsapp
        },
        socialMedia: {
          facebook,
          instagram,
          youtube,
          twitter
        },
        hero,
        pageHeroes,
        vision,
        mission,
        donation: {
          ...donation,
          goalAmount: Number(donation.goalAmount) || 0,
          // Local midnight, so a donation made early on the start day still counts
          goalStartDate: donation.goalStartDate ? new Date(`${donation.goalStartDate}T00:00:00`).toISOString() : null,
          // Also local midnight; the API counts the whole end day
          goalEndDate: donation.goalEndDate ? new Date(`${donation.goalEndDate}T00:00:00`).toISOString() : null,
        },
        seo: {
          ...seo,
          keywords: seo.keywords.split(",").map((k) => k.trim()).filter(Boolean),
        },
        footer,
        // Drop the builder's UI-only expand/collapse flags before saving
        navigation: {
          ...navigation,
          items: navigation.items.map(({ _expanded, ...item }) => item),
          buttons: navigation.buttons.map(({ _expanded, ...button }) => button),
        },
        appearance,
        homeLayout,
        values: values.map((v, i) => ({ ...v, order: i }))
      };

      await website.updateSettings(data);
      
      toast({
        title: "Success",
        description: "Settings updated successfully"
      });
      
      // Reload to get updated settings
      loadSettings();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to update settings",
        variant: "destructive"
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAboutImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Error", description: "Image must be under 5 MB", variant: "destructive" });
      return;
    }
    try {
      setAboutImageUploading(true);
      const fd = new FormData();
      fd.append('image', file);
      const res = await website.uploadAboutImage(fd);
      if ((res as any).success) {
        setAboutImageUrl((res as any).data.imageUrl);
        toast({ title: "Success", description: "About Us image uploaded" });
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message || "Upload failed", variant: "destructive" });
    } finally {
      setAboutImageUploading(false);
      e.target.value = '';
    }
  };

  const handleLogoUpload = async (file: File, variant: LogoVariant) => {
    try {
      const response = await configApi.uploadLogo(file, variant);
      if ((response as any).success) {
        toast({ title: "Success", description: "Image uploaded" });
        await refreshConfig();
      } else {
        toast({ title: "Error", description: (response as any).message || "Upload failed", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message || "Upload failed", variant: "destructive" });
    }
  };

  const handleLogoRemove = async (variant: LogoVariant) => {
    try {
      const response = await configApi.deleteLogo(variant);
      if ((response as any).success) {
        toast({ title: "Success", description: "Image removed" });
        await refreshConfig();
      } else {
        toast({ title: "Error", description: (response as any).message || "Remove failed", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message || "Remove failed", variant: "destructive" });
    }
  };

  const handleAddCounter = () => {
    if (!newCounter.title || newCounter.count < 0) {
      toast({
        title: "Error",
        description: "Please fill all counter fields",
        variant: "destructive"
      });
      return;
    }

    const maxOrder = counters.length > 0 ? Math.max(...counters.map(c => c.order)) : 0;
    
    setCounters([...counters, {
      ...newCounter,
      order: maxOrder + 1
    }]);
    
    setNewCounter({ title: "", count: 0, icon: "users" });
  };

  const handleRemoveCounter = (index: number) => {
    setCounters(counters.filter((_, i) => i !== index));
  };

  const handleUpdateCounter = (index: number, field: keyof Counter, value: any) => {
    const updated = [...counters];
    updated[index] = { ...updated[index], [field]: value };
    setCounters(updated);
  };

  const updateValue = (index: number, patch: Partial<SiteValue>) =>
    setValues(values.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  const moveValue = (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= values.length) return;
    const next = values.slice();
    [next[index], next[j]] = [next[j], next[index]];
    setValues(next);
  };

  const palette = themeStyle(appearance.primaryColor, appearance.gradientColor);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-bold">Website Settings</h1>
          <p className="text-muted-foreground">Manage website content and information</p>
        </div>
        {canEdit && (
          <Button onClick={handleSave} disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" />
                Save Changes
              </>
            )}
          </Button>
        )}
      </div>

      {/* Branding: header logo, footer logo, favicon */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ImagePlus className="h-5 w-5" />
            Branding
          </CardTitle>
          <CardDescription>
            Upload the marks used across the website — the header logo, the footer logo and the browser tab favicon.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {LOGO_SLOTS.map((slot) => (
            <LogoSlotUploader
              key={slot.variant}
              variant={slot.variant}
              title={slot.title}
              description={slot.description}
              darkPreview={slot.darkPreview}
              currentUrl={resolveOrgAssetUrl(
                slot.variant === 'primary' ? org.logoUrl
                  : slot.variant === 'footer' ? org.footerLogoUrl
                  : org.faviconUrl
              )}
              disabled={!canEdit}
              onUpload={handleLogoUpload}
              onRemove={handleLogoRemove}
            />
          ))}
        </CardContent>
      </Card>

      {/* Header & Navigation */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Menu className="h-5 w-5" />
            Header & Navigation
          </CardTitle>
          <CardDescription>
            Choose which links, dropdown menus and buttons appear in the top bar of your website, what they are called, and where they sit.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <NavigationBuilder
            value={navigation}
            onChange={setNavigation}
            disabled={!canEdit}
            themeStyle={palette}
          />
        </CardContent>
      </Card>

      {/* Colours & Appearance */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Palette className="h-5 w-5" />
            Colours & Appearance
          </CardTitle>
          <CardDescription>
            Pick a palette for the whole website. Buttons, links, badges, icons and the hero gradient all follow the brand colour.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label>Quick palettes</Label>
            <div className="flex flex-wrap gap-2">
              {THEME_PRESETS.map((p) => {
                const active = appearance.primaryColor === p.primary && appearance.gradientColor === p.gradient;
                return (
                  <button
                    key={p.name}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setAppearance({ primaryColor: p.primary, gradientColor: p.gradient })}
                    className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors hover:bg-muted disabled:opacity-60 ${active ? "border-primary bg-primary/10" : "border-border"}`}
                  >
                    <span className="flex -space-x-1">
                      <span className="h-4 w-4 rounded-full border border-white" style={{ background: p.primary || "hsl(199 89% 45%)" }} />
                      <span className="h-4 w-4 rounded-full border border-white" style={{ background: p.gradient || "hsl(199 85% 55%)" }} />
                    </span>
                    {p.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Brand colour</Label>
              <ColorPicker
                value={appearance.primaryColor}
                defaultLabel="App default (blue)"
                disabled={!canEdit}
                onChange={(v) => setAppearance({ ...appearance, primaryColor: toHex(v) })}
              />
              <p className="text-xs text-muted-foreground">Main colour for buttons, links, badges and icons.</p>
            </div>
            <div className="space-y-2">
              <Label>Gradient accent</Label>
              <ColorPicker
                value={appearance.gradientColor}
                defaultLabel="Auto (lighter brand colour)"
                disabled={!canEdit}
                onChange={(v) => setAppearance({ ...appearance, gradientColor: toHex(v) })}
              />
              <p className="text-xs text-muted-foreground">Second colour of the hero and call-to-action gradients.</p>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Preview</Label>
            <div className="rounded-xl border border-border/60 bg-background p-4" style={palette}>
              <div className="rounded-2xl bg-gradient-hero p-6 text-primary-foreground">
                <p className="text-xs uppercase tracking-wider opacity-80">Hero banner</p>
                <p className="text-xl font-bold">Empowering communities</p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button type="button" className="pointer-events-none rounded-full shadow-glow">Donate</Button>
                <Button type="button" variant="outline" className="pointer-events-none rounded-full">Learn more</Button>
                <span className="inline-block rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary">Section label</span>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Heart className="h-5 w-5" /></span>
                <span className="text-sm font-medium text-primary">Read more →</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Home Page Layout */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LayoutList className="h-5 w-5" />
            Home Page Layout
          </CardTitle>
          <CardDescription>Choose the order of the sections on your home page and hide the ones you don't want to show.</CardDescription>
        </CardHeader>
        <CardContent>
          <HomeLayoutEditor value={homeLayout} onChange={setHomeLayout} disabled={!canEdit} />
        </CardContent>
      </Card>

      {/* About Us Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5" />
            About Us
          </CardTitle>
          <CardDescription>Main content for the About Us section</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Title</Label>
            <Input
              value={aboutTitle}
              onChange={(e) => setAboutTitle(e.target.value)}
              placeholder={`About ${org.erpTitle}`}
              disabled={!canEdit}
            />
          </div>
          <div className="space-y-2">
            <Label>Description</Label>
            <VoiceTextarea
              value={aboutDescription}
              onChange={(e) => setAboutDescription(e.target.value)}
              placeholder="Enter about us description..."
              rows={6}
              disabled={!canEdit}
            />
          </div>

          {/* About Us Image */}
          <div className="space-y-2">
            <Label>Section Image</Label>
            {aboutImageUrl ? (
              <div className="relative w-full overflow-hidden rounded-xl border">
                <img src={aboutImageUrl} alt="About Us" className="h-48 w-full object-cover" />
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setAboutImageUrl("")}
                    className="absolute right-2 top-2 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
                    title="Remove image"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex h-40 w-full items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/30">
                <div className="text-center text-muted-foreground">
                  <ImageIcon className="mx-auto h-10 w-10 mb-2 opacity-40" />
                  <p className="text-sm">No image set</p>
                </div>
              </div>
            )}
            {canEdit && (
              <label className="flex cursor-pointer items-center gap-2 w-fit">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={aboutImageUploading}
                  asChild
                >
                  <span>
                    {aboutImageUploading ? (
                      <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Uploading...</>
                    ) : (
                      <><Upload className="mr-2 h-4 w-4" /> {aboutImageUrl ? "Change Image" : "Upload Image"}</>
                    )}
                  </span>
                </Button>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAboutImageUpload}
                  disabled={aboutImageUploading}
                />
              </label>
            )}
            <p className="text-xs text-muted-foreground">
              1200 × 900 px (4:3). Shown beside the About text at its own aspect ratio, never cropped. Max 5MB.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Stats Counters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Statistics Counters
          </CardTitle>
          <CardDescription>Dynamic counters displayed on the website</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Existing Counters */}
          {counters.map((counter, index) => (
            <div key={index} className="flex flex-wrap gap-2 items-end p-4 border rounded-lg">
              <div className="flex-1 space-y-2">
                <Label>Title</Label>
                <Input
                  value={counter.title}
                  onChange={(e) => handleUpdateCounter(index, 'title', e.target.value)}
                  disabled={!canEdit}
                />
              </div>
              <div className="w-32 space-y-2">
                <Label>Count</Label>
                <Input
                  type="number"
                  value={counter.count}
                  onChange={(e) => handleUpdateCounter(index, 'count', parseInt(e.target.value) || 0)}
                  disabled={!canEdit}
                />
              </div>
              <div className="w-44 space-y-2">
                <Label>Icon</Label>
                <IconPicker value={counter.icon} color={counter.color} disabled={!canEdit} onChange={(v) => handleUpdateCounter(index, 'icon', v)} />
              </div>
              <div className="w-36 space-y-2">
                <Label>Colour</Label>
                <ColorPicker value={counter.color} defaultLabel="Brand" disabled={!canEdit} onChange={(v) => handleUpdateCounter(index, 'color', v)} />
              </div>
              {canEdit && (
                <Button
                  variant="destructive"
                  size="icon"
                  onClick={() => handleRemoveCounter(index)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}

          {/* Add New Counter */}
          {canEdit && (
            <div className="flex gap-2 items-end p-4 border-2 border-dashed rounded-lg">
              <div className="flex-1 space-y-2">
                <Label>New Counter Title</Label>
                <Input
                  value={newCounter.title}
                  onChange={(e) => setNewCounter({ ...newCounter, title: e.target.value })}
                  placeholder="e.g., Total Beneficiaries"
                />
              </div>
              <div className="w-32 space-y-2">
                <Label>Count</Label>
                <Input
                  type="number"
                  value={newCounter.count}
                  onChange={(e) => setNewCounter({ ...newCounter, count: parseInt(e.target.value) || 0 })}
                />
              </div>
              <Button onClick={handleAddCounter}>
                <Plus className="h-4 w-4 mr-2" />
                Add
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Contact Details */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Phone className="h-5 w-5" />
            Contact Details
          </CardTitle>
          <CardDescription>Organization contact information</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Phone className="h-4 w-4" />
                Phone
              </Label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 471 1234567"
                disabled={!canEdit}
              />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Mail className="h-4 w-4" />
                Email
              </Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={org.email}
                disabled={!canEdit}
              />
            </div>
            <div className="space-y-2">
              <Label>WhatsApp</Label>
              <Input
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+91 XXXXXXXXXX"
                disabled={!canEdit}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              Address
            </Label>
            <VoiceTextarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Enter organization address..."
              rows={3}
              disabled={!canEdit}
            />
          </div>
        </CardContent>
      </Card>

      {/* Social Media Links */}
      <Card>
        <CardHeader>
          <CardTitle>Social Media</CardTitle>
          <CardDescription>Social media profile links</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Facebook className="h-4 w-4" />
                Facebook
              </Label>
              <Input
                value={facebook}
                onChange={(e) => setFacebook(e.target.value)}
                placeholder="https://facebook.com/..."
                disabled={!canEdit}
              />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Instagram className="h-4 w-4" />
                Instagram
              </Label>
              <Input
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="https://instagram.com/..."
                disabled={!canEdit}
              />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Youtube className="h-4 w-4" />
                YouTube
              </Label>
              <Input
                value={youtube}
                onChange={(e) => setYoutube(e.target.value)}
                placeholder="https://youtube.com/..."
                disabled={!canEdit}
              />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Twitter className="h-4 w-4" />
                Twitter
              </Label>
              <Input
                value={twitter}
                onChange={(e) => setTwitter(e.target.value)}
                placeholder="https://twitter.com/..."
                disabled={!canEdit}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Hero Section */}
      <Card>
        <CardHeader>
          <CardTitle>Hero Section</CardTitle>
          <CardDescription>The opening band of the homepage — its style, heading and call-to-action</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Hero style. Stored on this franchise's website settings, so each
              franchise chooses independently. */}
          <div className="space-y-2">
            <Label>Hero style</Label>
            <div className="grid gap-3 sm:grid-cols-2">
              {HERO_STYLES.map(option => {
                const active = hero.style === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setHero({ ...hero, style: option.value })}
                    className={cn(
                      "rounded-xl border p-3 text-left transition disabled:opacity-60",
                      active ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40",
                    )}
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <option.icon className="h-4 w-4" />
                      {option.label}
                      {active && <Badge variant="secondary" className="ml-auto text-[10px]">Active</Badge>}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">{option.description}</span>
                  </button>
                );
              })}
            </div>
            {hero.style === "slider" && (
              <p className="text-xs text-muted-foreground">
                Slides come from <Link to="/banners" className="font-medium underline underline-offset-4">Website → Banners</Link> —
                each banner's image, title, text and link becomes one slide, ordered by its Order field.
                With no active banners the homepage falls back to the illustrated hero.
              </p>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label>{hero.style === "slider" ? "Fallback title" : "Title"}</Label>
              <Input value={hero.title} onChange={(e) => setHero({ ...hero, title: e.target.value })} disabled={!canEdit} placeholder="Empowering communities" />
              <HeroTextFormat label="Title" disabled={!canEdit} value={hero.titleStyle} onChange={(titleStyle) => setHero({ ...hero, titleStyle })} /></div>
            <div className="space-y-2"><Label>{hero.style === "slider" ? "Fallback subtitle" : "Subtitle"}</Label>
              <Input value={hero.subtitle} onChange={(e) => setHero({ ...hero, subtitle: e.target.value })} disabled={!canEdit} />
              <HeroTextFormat label="Subtitle" disabled={!canEdit} value={hero.subtitleStyle} onChange={(subtitleStyle) => setHero({ ...hero, subtitleStyle })} /></div>
            <div className="space-y-2"><Label>Primary Button Text</Label>
              <Input value={hero.ctaText} onChange={(e) => setHero({ ...hero, ctaText: e.target.value })} disabled={!canEdit} placeholder="Donate Now" /></div>
            <div className="space-y-2"><Label>Primary Button Link</Label>
              <Input value={hero.ctaLink} onChange={(e) => setHero({ ...hero, ctaLink: e.target.value })} disabled={!canEdit} placeholder="#donate" /></div>
            <div className="space-y-2"><Label>Secondary Button Text</Label>
              <Input value={hero.secondaryCtaText} onChange={(e) => setHero({ ...hero, secondaryCtaText: e.target.value })} disabled={!canEdit} /></div>
            <div className="space-y-2"><Label>Secondary Button Link</Label>
              <Input value={hero.secondaryCtaLink} onChange={(e) => setHero({ ...hero, secondaryCtaLink: e.target.value })} disabled={!canEdit} /></div>
          </div>
        </CardContent>
      </Card>

      {/* Page Heroes — the banner on each built-in inner page */}
      <Card>
        <CardHeader>
          <CardTitle>Page Heroes</CardTitle>
          <CardDescription>
            The banner at the top of each built-in page. Change its wording, format the text (font, size, weight, colour)
            or hide it. Pages built under Website → Pages, Project Pages and Scheme Pages have their own hero in their editor.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Accordion type="multiple" className="w-full">
            {HERO_PAGES.map((page) => {
              const form = pageHeroes[page.key];
              const formatted = isHeroTextCustomised({ ...form.titleStyle, hidden: false }) || isHeroTextCustomised({ ...form.subtitleStyle, hidden: false });
              return (
                <AccordionItem key={page.key} value={page.key}>
                  <AccordionTrigger className="py-3 text-left hover:no-underline">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{page.label}</span>
                      {(form.title || form.subtitle) && <Badge variant="secondary" className="text-[10px]">Custom text</Badge>}
                      {formatted && <Badge variant="secondary" className="text-[10px]">Formatted</Badge>}
                      {form.titleStyle.hidden && <Badge variant="outline" className="text-[10px]">Title hidden</Badge>}
                      {form.subtitleStyle.hidden && <Badge variant="outline" className="text-[10px]">Subtitle hidden</Badge>}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="space-y-4 pb-4">
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div className="space-y-2">
                        <Label>Title</Label>
                        <Input value={form.title} onChange={(e) => updatePageHero(page.key, { title: e.target.value })} disabled={!canEdit} placeholder={page.title} maxLength={200} />
                        <HeroTextFormat label="Title" disabled={!canEdit} value={form.titleStyle} onChange={(titleStyle) => updatePageHero(page.key, { titleStyle })} />
                      </div>
                      <div className="space-y-2">
                        <Label>Subtitle</Label>
                        <Input value={form.subtitle} onChange={(e) => updatePageHero(page.key, { subtitle: e.target.value })} disabled={!canEdit} placeholder={page.subtitle} maxLength={300} />
                        <HeroTextFormat label="Subtitle" disabled={!canEdit} value={form.subtitleStyle} onChange={(subtitleStyle) => updatePageHero(page.key, { subtitleStyle })} />
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Leave the text empty to keep the built-in wording. Changes show on{" "}
                      <a href={page.path} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-4">{page.path}</a>{" "}
                      after you save. A hidden title is still read by screen readers.
                    </p>
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
        </CardContent>
      </Card>

      {/* Vision & Mission */}
      <Card>
        <CardHeader>
          <CardTitle>Vision & Mission</CardTitle>
          <CardDescription>Your organization's vision and mission statements</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label>Vision Title</Label>
              <Input value={vision.title} onChange={(e) => setVision({ ...vision, title: e.target.value })} disabled={!canEdit} placeholder="Our Vision" /></div>
            <div className="space-y-2"><Label>Mission Title</Label>
              <Input value={mission.title} onChange={(e) => setMission({ ...mission, title: e.target.value })} disabled={!canEdit} placeholder="Our Mission" /></div>
            <div className="space-y-2"><Label>Vision Description</Label>
              <VoiceTextarea rows={4} value={vision.description} onChange={(e) => setVision({ ...vision, description: e.target.value })} disabled={!canEdit} /></div>
            <div className="space-y-2"><Label>Mission Description</Label>
              <VoiceTextarea rows={4} value={mission.description} onChange={(e) => setMission({ ...mission, description: e.target.value })} disabled={!canEdit} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2"><Label>Vision Icon</Label>
                <IconPicker value={vision.icon} color={vision.color} placeholder="Default (eye)" allowNone={false} disabled={!canEdit} onChange={(v) => setVision({ ...vision, icon: v })} /></div>
              <div className="space-y-2"><Label>Colour</Label>
                <ColorPicker value={vision.color} defaultLabel="Brand" disabled={!canEdit} onChange={(v) => setVision({ ...vision, color: v })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2"><Label>Mission Icon</Label>
                <IconPicker value={mission.icon} color={mission.color} placeholder="Default (target)" allowNone={false} disabled={!canEdit} onChange={(v) => setMission({ ...mission, icon: v })} /></div>
              <div className="space-y-2"><Label>Colour</Label>
                <ColorPicker value={mission.color} defaultLabel="Brand" disabled={!canEdit} onChange={(v) => setMission({ ...mission, color: v })} /></div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Core Values */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Heart className="h-5 w-5" />
            Core Values
          </CardTitle>
          <CardDescription>The step cards shown under the About section on the home page. Each has its own icon, accent colour and card background.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {values.length === 0 && (
            <p className="text-sm text-muted-foreground">No values yet. Add one below — for example “Compassion”, “Transparency” or “Community first”.</p>
          )}
          {values.map((v, index) => (
            <div key={v._id || index} className="space-y-3 rounded-lg border p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">Value {index + 1}</span>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={index === 0} onClick={() => moveValue(index, -1)}>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={index === values.length - 1} onClick={() => moveValue(index, 1)}>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => setValues(values.filter((_, i) => i !== index))}>
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-[1fr_200px_170px_170px]">
                <div className="space-y-2"><Label>Title</Label>
                  <Input value={v.title || ""} placeholder="e.g. Compassion" disabled={!canEdit} onChange={(e) => updateValue(index, { title: e.target.value })} /></div>
                <div className="space-y-2"><Label>Icon</Label>
                  <IconPicker value={v.icon} color={v.color} disabled={!canEdit} onChange={(icon) => updateValue(index, { icon })} /></div>
                <div className="space-y-2"><Label>Accent colour</Label>
                  <ColorPicker value={v.color} defaultLabel="Orange (default)" disabled={!canEdit} onChange={(color) => updateValue(index, { color })} />
                  <p className="text-xs text-muted-foreground">Icon, number, underline and arrow.</p></div>
                <div className="space-y-2"><Label>Card background</Label>
                  <ColorPicker value={v.backgroundColor} defaultLabel="White (default)" disabled={!canEdit} onChange={(backgroundColor) => updateValue(index, { backgroundColor })} />
                  <p className="text-xs text-muted-foreground">Text turns white on dark colours.</p></div>
              </div>
              <div className="space-y-2"><Label>Description</Label>
                <VoiceTextarea rows={2} value={v.description || ""} disabled={!canEdit} onChange={(e) => updateValue(index, { description: e.target.value })} /></div>
            </div>
          ))}
          {canEdit && (
            <Button type="button" variant="outline" size="sm" onClick={() => setValues([...values, { title: "", description: "", icon: "heart", color: "", backgroundColor: "" }])}>
              <Plus className="mr-2 h-4 w-4" /> Add Value
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Donation */}
      <Card>
        <CardHeader>
          <CardTitle>Donation Section</CardTitle>
          <CardDescription>Bank and payment details shown in the donation section</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={donation.enabled} onChange={(e) => setDonation({ ...donation, enabled: e.target.checked })} disabled={!canEdit} />
            Show donation section on website
          </label>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label>Heading</Label>
              <Input value={donation.heading} onChange={(e) => setDonation({ ...donation, heading: e.target.value })} disabled={!canEdit} placeholder="Support Our Cause" /></div>
            <div className="space-y-2"><Label>Payment Link</Label>
              <Input value={donation.paymentLink} onChange={(e) => setDonation({ ...donation, paymentLink: e.target.value })} disabled={!canEdit} placeholder="https://..." /></div>
          </div>
          <div className="space-y-2"><Label>Description</Label>
            <VoiceTextarea rows={2} value={donation.description} onChange={(e) => setDonation({ ...donation, description: e.target.value })} disabled={!canEdit} /></div>

          {/* The home page band: Become a Volunteer beside Support Our Mission */}
          <div className="grid gap-4 border-t border-border/60 pt-4 md:grid-cols-2">
            <div className="space-y-3 rounded-lg border p-4">
              <p className="text-sm font-medium">Volunteer column</p>
              <div className="space-y-2"><Label>Small label</Label>
                <Input value={donation.volunteerEyebrow} onChange={(e) => setDonation({ ...donation, volunteerEyebrow: e.target.value })} disabled={!canEdit} placeholder="Get Involved" /></div>
              <div className="space-y-2"><Label>Title</Label>
                <Input value={donation.volunteerTitle} onChange={(e) => setDonation({ ...donation, volunteerTitle: e.target.value })} disabled={!canEdit} placeholder="Become a Volunteer" /></div>
              <div className="space-y-2"><Label>Text</Label>
                <VoiceTextarea rows={2} value={donation.volunteerDescription} onChange={(e) => setDonation({ ...donation, volunteerDescription: e.target.value })} disabled={!canEdit} placeholder="Join hands with us to make a difference in the community…" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2"><Label>Background</Label>
                  <ColorPicker value={donation.volunteerBackgroundColor} defaultLabel="Default (light)" disabled={!canEdit} onChange={(v) => setDonation({ ...donation, volunteerBackgroundColor: v })} /></div>
                <div className="space-y-2"><Label>Text colour</Label>
                  <ColorPicker value={donation.volunteerTextColor} defaultLabel="Default" disabled={!canEdit} onChange={(v) => setDonation({ ...donation, volunteerTextColor: v })} /></div>
              </div>
            </div>
            <div className="space-y-3 rounded-lg border p-4">
              <p className="text-sm font-medium">Donate column</p>
              <p className="text-xs text-muted-foreground">Its title and text are the Heading and Description above.</p>
              <div className="space-y-2"><Label>Small label</Label>
                <Input value={donation.donateEyebrow} onChange={(e) => setDonation({ ...donation, donateEyebrow: e.target.value })} disabled={!canEdit} placeholder="Support Our Mission" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2"><Label>Background</Label>
                  <ColorPicker value={donation.donateBackgroundColor} defaultLabel="Default (brand gradient)" disabled={!canEdit} onChange={(v) => setDonation({ ...donation, donateBackgroundColor: v })} /></div>
                <div className="space-y-2"><Label>Text colour</Label>
                  <ColorPicker value={donation.donateTextColor} defaultLabel="Default (white)" disabled={!canEdit} onChange={(v) => setDonation({ ...donation, donateTextColor: v })} /></div>
              </div>
            </div>
          </div>

          {/* Progress bar in the donate column, filled by gateway payments */}
          <div className="space-y-3 rounded-lg border p-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={donation.goalEnabled} onChange={(e) => setDonation({ ...donation, goalEnabled: e.target.checked })} disabled={!canEdit} />
              Show fundraising goal progress bar
            </label>
            <p className="text-xs text-muted-foreground">
              The bar fills with online donations paid through the payment gateway (Easebuzz) — it updates after each successful payment. Bank transfers and cash entered in the ERP are not counted.
            </p>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-2"><Label>Goal amount (₹)</Label>
                <Input type="number" min={1} inputMode="numeric" value={donation.goalAmount} onChange={(e) => setDonation({ ...donation, goalAmount: e.target.value })} disabled={!canEdit} placeholder="10000000" />
                {Number(donation.goalAmount) > 0 && (
                  <p className="text-xs text-muted-foreground">₹ {Number(donation.goalAmount).toLocaleString("en-IN")}</p>
                )}
              </div>
              <div className="space-y-2"><Label>Goal title (optional)</Label>
                <Input value={donation.goalTitle} maxLength={120} onChange={(e) => setDonation({ ...donation, goalTitle: e.target.value })} disabled={!canEdit} placeholder="Our fundraising goal" /></div>
              <div className="space-y-2"><Label>Count donations from (optional)</Label>
                <Input type="date" value={donation.goalStartDate} onChange={(e) => setDonation({ ...donation, goalStartDate: e.target.value })} disabled={!canEdit} />
                <p className="text-xs text-muted-foreground">Empty = every gateway donation so far.</p>
              </div>
              <div className="space-y-2"><Label>Campaign ends on (optional)</Label>
                <Input type="date" value={donation.goalEndDate} min={donation.goalStartDate || undefined} onChange={(e) => setDonation({ ...donation, goalEndDate: e.target.value })} disabled={!canEdit} />
                <p className="text-xs text-muted-foreground">Empty = no end date. Shown as days left on the Donation Page.</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">The same campaign drives the Donation Page (/donate) — Website → Donation Page has the full set of options.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label>Account Name</Label>
              <Input value={donation.accountName} onChange={(e) => setDonation({ ...donation, accountName: e.target.value })} disabled={!canEdit} /></div>
            <div className="space-y-2"><Label>Account Number</Label>
              <Input value={donation.accountNumber} onChange={(e) => setDonation({ ...donation, accountNumber: e.target.value })} disabled={!canEdit} /></div>
            <div className="space-y-2"><Label>Bank Name</Label>
              <Input value={donation.bankName} onChange={(e) => setDonation({ ...donation, bankName: e.target.value })} disabled={!canEdit} /></div>
            <div className="space-y-2"><Label>IFSC Code</Label>
              <Input value={donation.ifsc} onChange={(e) => setDonation({ ...donation, ifsc: e.target.value })} disabled={!canEdit} /></div>
            <div className="space-y-2"><Label>UPI ID</Label>
              <Input value={donation.upiId} onChange={(e) => setDonation({ ...donation, upiId: e.target.value })} disabled={!canEdit} /></div>
          </div>
        </CardContent>
      </Card>

      {/* SEO */}
      <Card>
        <CardHeader>
          <CardTitle>SEO</CardTitle>
          <CardDescription>Search engine metadata for your website</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label>Meta Title</Label>
            <Input value={seo.title} onChange={(e) => setSeo({ ...seo, title: e.target.value })} disabled={!canEdit} /></div>
          <div className="space-y-2"><Label>Meta Description</Label>
            <VoiceTextarea rows={2} value={seo.description} onChange={(e) => setSeo({ ...seo, description: e.target.value })} disabled={!canEdit} /></div>
          <div className="space-y-2"><Label>Keywords (comma-separated)</Label>
            <Input value={seo.keywords} onChange={(e) => setSeo({ ...seo, keywords: e.target.value })} disabled={!canEdit} /></div>
        </CardContent>
      </Card>

      {/* Footer */}
      <Card>
        <CardHeader>
          <CardTitle>Footer</CardTitle>
          <CardDescription>Footer description and copyright text</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label>Footer Description</Label>
            <VoiceTextarea rows={2} value={footer.description} onChange={(e) => setFooter({ ...footer, description: e.target.value })} disabled={!canEdit} /></div>
          <div className="space-y-2"><Label>Copyright Text</Label>
            <Input value={footer.copyrightText} onChange={(e) => setFooter({ ...footer, copyrightText: e.target.value })} disabled={!canEdit} /></div>
        </CardContent>
      </Card>
    </div>
  );
}
