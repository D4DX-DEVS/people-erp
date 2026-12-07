import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOrgLogoUrl } from "@/hooks/useOrgLogoUrl";
import defaultLogo from "@/assets/ppls-logo.png";

interface PortalHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Shows a back button before the logo. */
  onBack?: () => void;
  backLabel?: string;
  /** Right-hand buttons; each page keeps its own handlers. */
  actions?: ReactNode;
}

/**
 * The beneficiary portal's top bar: logo in the same white pill as the login
 * page, the page title in the display face, frosted over the app canvas.
 * Purely presentational — pages pass their existing buttons in `actions`.
 */
export function PortalHeader({ title, subtitle, onBack, backLabel = "Back", actions }: PortalHeaderProps) {
  const orgLogoUrl = useOrgLogoUrl();
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-card/80 backdrop-blur-xl supports-[backdrop-filter]:bg-card/70">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          {onBack && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onBack}
              className="h-9 shrink-0 rounded-xl px-2.5 text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{backLabel}</span>
            </Button>
          )}
          <div className="flex h-10 shrink-0 items-center rounded-xl border border-border/60 bg-white px-2 shadow-app-xs">
            <img
              src={orgLogoUrl}
              alt="Logo"
              className="h-7 w-auto max-w-[7rem] object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).src = defaultLogo;
              }}
            />
          </div>
          <span aria-hidden className="hidden h-7 w-px bg-border sm:block" />
          <div className="min-w-0">
            <h1 className="truncate font-display text-base font-semibold leading-tight sm:text-lg">{title}</h1>
            {subtitle && <p className="hidden truncate text-xs text-muted-foreground sm:block">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">{actions}</div>}
      </div>
    </header>
  );
}
