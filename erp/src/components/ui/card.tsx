import * as React from "react";

import { cn } from "@/lib/utils";
import { useAppSurface } from "@/components/ui/app-surface";

// Two looks: the public site keeps its translucent card; the signed-in app
// (inside <AppSurface>) gets a solid, crisp card on the tinted app canvas.
// They are separate strings rather than one merged list so the app card does
// not inherit the `supports-[backdrop-filter]:bg-card/70` fallback, which used
// to beat a page's own `bg-amber-50` and similar tints.
const SITE_CARD =
  "rounded-xl border border-border/60 bg-card/80 text-card-foreground shadow-elegant transition-shadow duration-300 backdrop-blur supports-[backdrop-filter]:bg-card/70";
const APP_CARD =
  "rounded-2xl border border-border/70 bg-card text-card-foreground shadow-app-sm transition-shadow duration-300";

const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => {
  const app = useAppSurface();
  return <div ref={ref} className={cn(app ? APP_CARD : SITE_CARD, className)} {...props} />;
});
Card.displayName = "Card";

const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => {
    const app = useAppSurface();
    return <div ref={ref} className={cn("flex flex-col space-y-1 p-4", app && "space-y-1.5 p-5", className)} {...props} />;
  },
);
CardHeader.displayName = "CardHeader";

const CardTitle = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => {
    const app = useAppSurface();
    return (
      <h3
        ref={ref}
        className={cn(
          "text-base font-semibold leading-none tracking-tight",
          app && "font-display text-[1.0625rem] leading-snug tracking-[-0.01em]",
          className,
        )}
        {...props}
      />
    );
  },
);
CardTitle.displayName = "CardTitle";

const CardDescription = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLParagraphElement>>(
  ({ className, ...props }, ref) => {
    const app = useAppSurface();
    return (
      <p
        ref={ref}
        className={cn("text-xs text-muted-foreground", app && "text-[0.8125rem] leading-relaxed", className)}
        {...props}
      />
    );
  },
);
CardDescription.displayName = "CardDescription";

const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => {
    const app = useAppSurface();
    return <div ref={ref} className={cn("p-4 pt-0", app && "p-5 pt-0", className)} {...props} />;
  },
);
CardContent.displayName = "CardContent";

const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => {
    const app = useAppSurface();
    return <div ref={ref} className={cn("flex items-center p-4 pt-0", app && "p-5 pt-0", className)} {...props} />;
  },
);
CardFooter.displayName = "CardFooter";

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent };
