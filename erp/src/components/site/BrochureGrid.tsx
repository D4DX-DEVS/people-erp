import { Download, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BrochureGridItem {
  _id: string;
  title: string;
  description?: string;
  fileUrl: string;
  coverImageUrl?: string;
}

/**
 * Public brochure download cards (Downloads page and "brochures" page sections).
 * When any brochure has a cover image they render as cover cards (brochures
 * without one get a PDF placeholder so the grid lines up); otherwise as the
 * compact icon rows.
 */
export function BrochureGrid({ items, className }: { items: BrochureGridItem[]; className?: string }) {
  const withCovers = items.some((br) => br.coverImageUrl);

  if (!withCovers) {
    return (
      <div className={cn("grid gap-4", className)}>
        {items.map((br) => (
          <a
            key={br._id}
            href={br.fileUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-4 rounded-2xl border border-border/60 bg-card p-5 transition-shadow hover:shadow-lg"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileText className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-semibold">{br.title}</h3>
              {br.description && <p className="line-clamp-1 text-sm text-muted-foreground">{br.description}</p>}
            </div>
            <Download className="h-5 w-5 shrink-0 text-muted-foreground" />
          </a>
        ))}
      </div>
    );
  }

  return (
    <div className={cn("grid gap-6", className)}>
      {items.map((br) => (
        <a
          key={br._id}
          href={br.fileUrl}
          target="_blank"
          rel="noreferrer"
          className="group flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
        >
          <div className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-gradient-to-br from-primary/10 via-muted/50 to-primary/5 p-6">
            {br.coverImageUrl ? (
              <img
                src={br.coverImageUrl}
                alt={`${br.title} cover`}
                loading="lazy"
                className="max-h-full max-w-full rounded-md object-contain shadow-[0_12px_28px_-10px_rgba(0,0,0,0.45)] transition-transform duration-300 group-hover:scale-[1.04]"
              />
            ) : (
              <div className="flex aspect-[3/4] h-full flex-col items-center justify-center gap-2 rounded-md bg-card text-primary shadow-[0_12px_28px_-10px_rgba(0,0,0,0.3)]">
                <FileText className="h-10 w-10" />
                <span className="text-xs font-semibold tracking-widest text-muted-foreground">PDF</span>
              </div>
            )}
          </div>
          <div className="flex flex-1 items-start gap-3 border-t border-border/60 p-5">
            <div className="min-w-0 flex-1">
              <h3 className="line-clamp-2 font-semibold leading-snug">{br.title}</h3>
              {br.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{br.description}</p>}
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
              <Download className="h-4 w-4" />
            </span>
          </div>
        </a>
      ))}
    </div>
  );
}
