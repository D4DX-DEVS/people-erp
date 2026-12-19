import { useEffect, useState } from "react";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ImageUploadField } from "@/components/site/PageSectionsEditor";
import { GalleryImagesEditor } from "@/components/site/GalleryImagesEditor";
import { ChecklistPicker, type ChecklistOption } from "@/components/site/ChecklistPicker";
import { website } from "@/lib/api";
import { slugifyProject } from "@/lib/siteProjects";

const slugify = (text?: string) => slugifyProject(text) || "location";
import {
  emptyLocationPage, type ProjectLocationPage, type ProjectLocationPoint, type ProjectLocationUpdate,
} from "@/types/projectPage";

const MAX_UPDATES = 30;

// Published News & Events posts, fetched once per session for the picker.
let newsOptionsCache: Promise<ChecklistOption[]> | null = null;
function loadNewsOptions(): Promise<ChecklistOption[]> {
  if (!newsOptionsCache) {
    newsOptionsCache = website.getAllNews({ status: "published", limit: 200 })
      .then((res: any) => (res?.data?.newsEvents || []).map((n: any) => ({
        value: n._id,
        label: n.title,
        imageUrl: n.imageUrl,
        hint: [n.category?.replace(/_/g, " "), n.publishDate && new Date(n.publishDate).toLocaleDateString()].filter(Boolean).join(" · "),
      })))
      .catch((e) => { newsOptionsCache = null; throw e; });
  }
  return newsOptionsCache;
}

const toDateInput = (d?: string) => (d ? new Date(d).toISOString().slice(0, 10) : "");

/**
 * Admin dialog on the project page builder's map card: the public page of one
 * location — intro, cover, photos / Gallery albums, linked News & Events posts
 * and updates written for the place. Changes go back into the map's point and
 * are saved with the project page.
 */
export function LocationPageEditor({
  point, projectSlug, open, onOpenChange, onSave, disabled,
}: {
  point: ProjectLocationPoint | null;
  projectSlug?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (page: ProjectLocationPage) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<ProjectLocationPage>(emptyLocationPage());
  const [newsOptions, setNewsOptions] = useState<ChecklistOption[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);

  useEffect(() => {
    if (!open || !point) return;
    setDraft({ ...emptyLocationPage(), ...(point.page || {}), enabled: point.page ? point.page.enabled : true });
  }, [open, point]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setNewsLoading(true);
    loadNewsOptions()
      .then((opts) => alive && setNewsOptions(opts))
      .catch(() => {})
      .finally(() => alive && setNewsLoading(false));
    return () => { alive = false; };
  }, [open]);

  if (!point) return null;

  const patch = (next: Partial<ProjectLocationPage>) => setDraft((d) => ({ ...d, ...next }));
  const updates = draft.updates || [];
  const setUpdate = (i: number, next: Partial<ProjectLocationUpdate>) =>
    patch({ updates: updates.map((u, idx) => (idx === i ? { ...u, ...next } : u)) });

  const slug = slugify(draft.slug || point.name);
  const publicPath = projectSlug ? `/projects-hub/${projectSlug}/locations/${slug}` : "";
  const canPreview = !!(point.page?.enabled && point.page.slug && projectSlug);
  const incompleteUpdate = updates.some((u) => !u.title?.trim());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Location page · {point.name}</DialogTitle>
          <DialogDescription>
            A public page for this place with its photos and news. Visitors open it from the map pin or the list on the project page.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <Label className="text-sm font-medium">Show this page on the website</Label>
              <p className="text-xs text-muted-foreground">Off keeps everything saved but hides the page and its link.</p>
            </div>
            <Switch checked={draft.enabled} disabled={disabled} onCheckedChange={(v) => patch({ enabled: v })} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Page address</Label>
              <Input
                disabled={disabled}
                value={draft.slug || ""}
                placeholder={slugify(point.name)}
                onChange={(e) => patch({ slug: e.target.value })}
              />
              {publicPath && <p className="break-all text-[11px] text-muted-foreground">{publicPath}</p>}
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Cover image (top of the page)</Label>
              <ImageUploadField
                compact
                disabled={disabled}
                imageUrl={draft.coverImageUrl}
                onUploaded={(url, key) => patch({ coverImageUrl: url, coverImageKey: key })}
                onRemove={() => patch({ coverImageUrl: "", coverImageKey: "" })}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">About this place</Label>
            <Textarea
              rows={4}
              disabled={disabled}
              value={draft.intro || ""}
              placeholder={point.description || "What the project does here, who it reaches, what has been done so far…"}
              onChange={(e) => patch({ intro: e.target.value })}
            />
            <p className="text-[11px] text-muted-foreground">Empty uses the location's note.</p>
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-semibold">Photos</Label>
            <GalleryImagesEditor
              disabled={disabled}
              images={(draft.images || []).map((img) => ({ imageUrl: img.imageUrl, imageKey: img.imageKey || "", caption: img.caption || "" }))}
              albums={draft.galleryAlbums || []}
              onChange={(next) => {
                if (next.images) patch({ images: next.images.map((img: any) => ({ imageUrl: img.imageUrl, imageKey: img.imageKey, caption: img.caption })) });
                if (next.galleryAlbums) patch({ galleryAlbums: next.galleryAlbums });
              }}
            />
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-semibold">News &amp; Events posts about this place</Label>
            <ChecklistPicker
              options={newsOptions}
              value={draft.news || []}
              onChange={(news) => patch({ news })}
              disabled={disabled}
              loading={newsLoading}
              searchPlaceholder="Search published news…"
              emptyText="No published News & Events posts yet."
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-semibold">Updates for this place</Label>
              {!disabled && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={updates.length >= MAX_UPDATES}
                  onClick={() => patch({ updates: [{ title: "", date: new Date().toISOString() }, ...updates] })}
                >
                  <Plus className="mr-1 h-4 w-4" /> Add update
                </Button>
              )}
            </div>
            {updates.length === 0 ? (
              <p className="rounded-lg border border-dashed p-3 text-center text-xs text-muted-foreground">
                Short news written just for this place, e.g. "20 houses handed over".
              </p>
            ) : (
              <div className="space-y-3">
                {updates.map((u, i) => (
                  <div key={u._id || i} className="space-y-2 rounded-lg border p-3">
                    <div className="flex gap-2">
                      <Input
                        disabled={disabled}
                        value={u.title}
                        placeholder="Title *"
                        className={!u.title?.trim() ? "border-destructive" : undefined}
                        onChange={(e) => setUpdate(i, { title: e.target.value })}
                      />
                      <Input
                        type="date"
                        disabled={disabled}
                        className="w-40 shrink-0"
                        value={toDateInput(u.date)}
                        onChange={(e) => setUpdate(i, { date: e.target.value ? new Date(e.target.value).toISOString() : undefined })}
                      />
                      {!disabled && (
                        <Button type="button" variant="ghost" size="icon" className="shrink-0" title="Remove" onClick={() => patch({ updates: updates.filter((_, idx) => idx !== i) })}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                    <Textarea
                      rows={3}
                      disabled={disabled}
                      value={u.body || ""}
                      placeholder="Details"
                      onChange={(e) => setUpdate(i, { body: e.target.value })}
                    />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <ImageUploadField
                        compact
                        disabled={disabled}
                        imageUrl={u.imageUrl}
                        onUploaded={(url, key) => setUpdate(i, { imageUrl: url, imageKey: key })}
                        onRemove={() => setUpdate(i, { imageUrl: "", imageKey: "" })}
                      />
                      <Input
                        disabled={disabled}
                        value={u.link || ""}
                        placeholder="Read-more link (optional), e.g. /news/… or https://…"
                        onChange={(e) => setUpdate(i, { link: e.target.value })}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          {canPreview ? (
            <Button type="button" variant="ghost" onClick={() => window.open(`/projects-hub/${projectSlug}/locations/${point.page!.slug}`, "_blank")}>
              <ExternalLink className="mr-1 h-4 w-4" /> View saved page
            </Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            {!disabled && (
              <Button
                type="button"
                disabled={incompleteUpdate}
                onClick={() => {
                  onSave({ ...draft, slug: draft.slug?.trim() ? slugify(draft.slug) : "" });
                  onOpenChange(false);
                }}
              >
                Apply
              </Button>
            )}
          </div>
        </DialogFooter>
        {!disabled && (
          <p className="text-right text-[11px] text-muted-foreground">Apply, then save the project page to publish the changes.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
