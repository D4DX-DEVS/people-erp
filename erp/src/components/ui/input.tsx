import * as React from "react";

import { cn } from "@/lib/utils";
import { useAppSurface } from "@/components/ui/app-surface";

/** Signed-in app field look, shared by Input, Textarea and the Select trigger. */
export const APP_FIELD =
  "rounded-xl bg-card shadow-app-xs transition-[border-color,box-shadow] placeholder:text-muted-foreground/75 hover:border-foreground/20 focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:ring-offset-0";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    const app = useAppSurface();
    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          app && APP_FIELD,
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
