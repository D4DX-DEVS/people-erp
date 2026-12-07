import { LucideIcon, TrendingDown, TrendingUp } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatsCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  trend?: {
    value: number;
    isPositive: boolean;
  };
  /** Small caption under the figure (shown when there is no trend). */
  description?: string;
  className?: string;
}

export function StatsCard({ title, value, icon: Icon, trend, description, className }: StatsCardProps) {
  const TrendIcon = trend?.isPositive ? TrendingUp : TrendingDown;
  return (
    <Card
      className={cn(
        "group relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-app-md",
        className,
      )}
    >
      {/* Soft brand wash in the corner, brighter on hover. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/[0.07] blur-2xl transition-opacity duration-300 group-hover:opacity-100 opacity-70"
      />
      <CardContent className="relative p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <p className="text-[0.8125rem] font-medium text-muted-foreground">{title}</p>
            <p className="font-display text-[1.75rem] font-semibold leading-none tracking-[-0.02em] text-foreground">
              {value}
            </p>
            {trend && (
              <p
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold",
                  trend.isPositive ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
                )}
              >
                <TrendIcon className="h-3 w-3" />
                {trend.isPositive ? "+" : ""}
                {trend.value}% from last month
              </p>
            )}
            {!trend && description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/15 transition-transform duration-300 group-hover:scale-105">
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
