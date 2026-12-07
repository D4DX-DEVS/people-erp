import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

export type { ClassValue };

// The app design system adds its own shadow scale (tailwind.config → boxShadow
// app-*). Registering it lets a page's `shadow-sm` replace a primitive's
// `shadow-app-sm` the same way it replaces a stock shadow.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      shadow: [{ shadow: ["app-xs", "app-sm", "app-md", "app-lg"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
