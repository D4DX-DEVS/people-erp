import { useEffect, useState } from "react";
import { Gauge } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  DEFAULT_SCORE_FILTER,
  type ApplicationScoreFilter as ScoreFilterValue,
  type ApplicationSortBy,
} from "@/hooks/useApplicationFilters";

interface ApplicationScoreFilterProps {
  value: ScoreFilterValue;
  onChange: (value: ScoreFilterValue) => void;
  className?: string;
}

const SORT_OPTIONS: Array<{ value: ApplicationSortBy; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "score_desc", label: "Score: high to low" },
  { value: "score_asc", label: "Score: low to high" },
];

// Keep only a 0–100 number (or empty)
const clampPercent = (raw: string) => {
  if (raw.trim() === "") return "";
  const n = Number(raw);
  if (!Number.isFinite(n)) return "";
  return String(Math.min(100, Math.max(0, n)));
};

/**
 * Filter applications by eligibility score (percent) and choose the list
 * order. The score range is a draft until applied so typing does not refetch
 * on every keystroke; the sort applies at once.
 */
export function ApplicationScoreFilter({ value, onChange, className }: ApplicationScoreFilterProps) {
  const [minScore, setMinScore] = useState(value.minScore);
  const [maxScore, setMaxScore] = useState(value.maxScore);

  // Follow outside resets (e.g. "Clear filters")
  useEffect(() => {
    setMinScore(value.minScore);
    setMaxScore(value.maxScore);
  }, [value.minScore, value.maxScore]);

  const applyRange = () => {
    let min = clampPercent(minScore);
    let max = clampPercent(maxScore);
    if (min !== "" && max !== "" && Number(min) > Number(max)) [min, max] = [max, min];
    setMinScore(min);
    setMaxScore(max);
    onChange({ ...value, minScore: min, maxScore: max });
  };

  const isActive = value.minScore !== "" || value.maxScore !== "" || value.sortBy !== "newest";
  const rangeDirty = minScore !== value.minScore || maxScore !== value.maxScore;

  return (
    <div className={cn("rounded-lg border bg-card p-4", className)}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-2 self-center pr-2">
          <Gauge className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium">Eligibility score</span>
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Min %</label>
          <Input
            type="number"
            min={0}
            max={100}
            inputMode="decimal"
            placeholder="0"
            value={minScore}
            onChange={(e) => setMinScore(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && applyRange()}
            className="h-9 w-24"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Max %</label>
          <Input
            type="number"
            min={0}
            max={100}
            inputMode="decimal"
            placeholder="100"
            value={maxScore}
            onChange={(e) => setMaxScore(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && applyRange()}
            className="h-9 w-24"
          />
        </div>
        <Button size="sm" variant={rangeDirty ? "default" : "outline"} className="h-9" onClick={applyRange}>
          Apply
        </Button>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Sort by</label>
          <Select value={value.sortBy} onValueChange={(v) => onChange({ ...value, sortBy: v as ApplicationSortBy })}>
            <SelectTrigger className="h-9 w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {isActive && (
          <Button size="sm" variant="ghost" className="h-9" onClick={() => onChange(DEFAULT_SCORE_FILTER)}>
            Reset
          </Button>
        )}
      </div>
    </div>
  );
}
