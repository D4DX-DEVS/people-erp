/**
 * Excel export of applications with admin-chosen columns.
 *
 * The admin picks the scope (current filters or every application they can
 * access) and the fields; with a scheme filter the scheme's form answers are
 * offered too. The last choice is remembered per browser (answers per scheme).
 */

import { useEffect, useMemo, useState } from "react";
import { FileSpreadsheet, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { applications, type ExportFieldGroup } from "@/lib/api";

const STANDARD_KEY = "applications.exportFields";
const answersKey = (schemeId: string) => `applications.exportFields.answers.${schemeId}`;

function readSaved(key: string): string[] | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return Array.isArray(value) ? value.filter((k) => typeof k === "string") : null;
  } catch {
    return null;
  }
}

// Saved keys still in the catalog, else the catalog's defaults
function initialSelection(groups: ExportFieldGroup[], saved: string[] | null): string[] {
  const fields = groups.flatMap((g) => g.fields);
  if (saved) {
    const known = new Set(fields.map((f) => f.key));
    const kept = saved.filter((k) => known.has(k));
    if (kept.length > 0) return kept;
  }
  return fields.filter((f) => f.default).map((f) => f.key);
}

interface ApplicationExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Current list filters (useApplicationFilters().getExportParams()) */
  filterParams: Record<string, unknown>;
  /** Scheme selected in the filters, if any: enables its form answers */
  schemeId: string | null;
  /** Number of applications matching the current filters */
  filteredTotal: number;
}

export function ApplicationExportDialog({ open, onOpenChange, filterParams, schemeId, filteredTotal }: ApplicationExportDialogProps) {
  const hasFilters = Object.keys(filterParams).length > 0;
  const [scope, setScope] = useState<"filtered" | "all">("filtered");
  const [groups, setGroups] = useState<ExportFieldGroup[]>([]);
  const [answerGroups, setAnswerGroups] = useState<ExportFieldGroup[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setScope(hasFilters ? "filtered" : "all");
    setSearch("");
    let cancelled = false;
    setLoading(true);
    applications
      .getExportFields(schemeId || undefined)
      .then((res) => {
        if (cancelled) return;
        const std = res.data?.groups || [];
        const answers = res.data?.answerGroups || [];
        setGroups(std);
        setAnswerGroups(answers);
        setSelected(new Set([
          ...initialSelection(std, readSaved(STANDARD_KEY)),
          ...(schemeId ? initialSelection(answers, readSaved(answersKey(schemeId))) : []),
        ]));
      })
      .catch((error) => {
        if (!cancelled) toast.error(error instanceof Error ? error.message : "Failed to load export fields");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when opened / scheme changes
  }, [open, schemeId]);

  // Form answers belong to one scheme's form: only with the scheme filter applied
  const answersAvailable = scope === "filtered" && !!schemeId && answerGroups.length > 0;
  const visibleGroups = useMemo(
    () => (answersAvailable ? [...groups, ...answerGroups] : groups),
    [groups, answerGroups, answersAvailable]
  );

  const query = search.trim().toLowerCase();
  const shownGroups = useMemo(
    () =>
      visibleGroups
        .map((g) => ({ ...g, fields: query ? g.fields.filter((f) => f.label.toLowerCase().includes(query)) : g.fields }))
        .filter((g) => g.fields.length > 0),
    [visibleGroups, query]
  );

  // Columns in catalog order, limited to what the current scope can export
  const chosenKeys = visibleGroups.flatMap((g) => g.fields.map((f) => f.key)).filter((k) => selected.has(k));

  const setKeys = (keys: string[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
      return next;
    });
  };

  const shownKeys = shownGroups.flatMap((g) => g.fields.map((f) => f.key));

  const resetDefaults = () => {
    setSelected(new Set(visibleGroups.flatMap((g) => g.fields).filter((f) => f.default).map((f) => f.key)));
  };

  const handleExport = async () => {
    if (chosenKeys.length === 0) return;
    try {
      setExporting(true);
      const blob = await applications.exportExcel(scope === "filtered" ? filterParams : {}, chosenKeys);
      const answerKeySet = new Set(answerGroups.flatMap((g) => g.fields.map((f) => f.key)));
      localStorage.setItem(STANDARD_KEY, JSON.stringify(chosenKeys.filter((k) => !answerKeySet.has(k))));
      if (answersAvailable && schemeId) {
        localStorage.setItem(answersKey(schemeId), JSON.stringify(chosenKeys.filter((k) => answerKeySet.has(k))));
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `applications_${new Date().toLocaleDateString("en-CA")}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("Excel file downloaded");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to export applications");
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !exporting && onOpenChange(next)}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            Export applications to Excel
          </DialogTitle>
          <DialogDescription>Choose which applications to export and which details to include as columns.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label className="text-sm font-medium">Applications</Label>
            <RadioGroup value={scope} onValueChange={(v) => setScope(v as "filtered" | "all")} className="grid gap-2 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${scope === "filtered" ? "border-primary bg-primary/5" : ""} ${!hasFilters ? "cursor-not-allowed opacity-60" : ""}`}
              >
                <RadioGroupItem value="filtered" disabled={!hasFilters} className="mt-0.5" />
                <div>
                  <div className="text-sm font-medium">With current filters</div>
                  <div className="text-xs text-muted-foreground">
                    {hasFilters ? `${filteredTotal.toLocaleString()} matching application${filteredTotal === 1 ? "" : "s"}` : "No filters applied"}
                  </div>
                </div>
              </label>
              <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${scope === "all" ? "border-primary bg-primary/5" : ""}`}>
                <RadioGroupItem value="all" className="mt-0.5" />
                <div>
                  <div className="text-sm font-medium">All applications</div>
                  <div className="text-xs text-muted-foreground">Every application you have access to, ignoring filters</div>
                </div>
              </label>
            </RadioGroup>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-sm font-medium">
                Fields to export <span className="font-normal text-muted-foreground">({chosenKeys.length} selected)</span>
              </Label>
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => setKeys(shownKeys, true)} disabled={loading}>
                  Select all
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setKeys(shownKeys, false)} disabled={loading}>
                  Clear
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={resetDefaults} disabled={loading}>
                  Defaults
                </Button>
              </div>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search fields..." className="pl-8" />
            </div>

            <div className="max-h-[45vh] overflow-y-auto rounded-lg border">
              {loading ? (
                <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading fields...
                </div>
              ) : shownGroups.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">No fields match "{search}"</p>
              ) : (
                shownGroups.map((group, index) => {
                  const keys = group.fields.map((f) => f.key);
                  const count = keys.filter((k) => selected.has(k)).length;
                  const isAnswers = group.id.startsWith("answers_");
                  return (
                    <div key={group.id} className={index > 0 ? "border-t" : ""}>
                      <label className="flex cursor-pointer items-center gap-2 bg-muted/40 px-3 py-2">
                        <Checkbox checked={count === keys.length} onCheckedChange={(on) => setKeys(keys, on === true)} />
                        <span className="text-sm font-semibold">{group.label}</span>
                        {isAnswers && <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium uppercase text-primary">Form answers</span>}
                        <span className="ml-auto text-xs text-muted-foreground">
                          {count}/{keys.length}
                        </span>
                      </label>
                      <div className="grid gap-x-4 gap-y-1.5 px-3 py-2 sm:grid-cols-2">
                        {group.fields.map((field) => (
                          <label key={field.key} className="flex cursor-pointer items-start gap-2 py-0.5 text-sm">
                            <Checkbox className="mt-0.5" checked={selected.has(field.key)} onCheckedChange={(on) => setKeys([field.key], on === true)} />
                            <span className="leading-snug">{field.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {!loading && !answersAvailable && (
              <p className="text-xs text-muted-foreground">
                {schemeId && scope === "all"
                  ? "Form answers can be added only when exporting with the scheme filter."
                  : schemeId
                    ? "This scheme's form has no answer fields to export."
                    : "Tip: filter by a scheme to also export its application form answers as columns."}
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={exporting}>
            Cancel
          </Button>
          <Button onClick={handleExport} disabled={loading || exporting || chosenKeys.length === 0}>
            {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-2 h-4 w-4" />}
            {exporting ? "Exporting..." : "Export Excel"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
