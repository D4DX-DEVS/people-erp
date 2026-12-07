import { createContext, useContext, type ReactNode } from "react";

/**
 * Marks the signed-in surfaces (admin panel, beneficiary portal, Global Admin).
 *
 * The shadcn primitives in this folder are shared with the public website and
 * the login page, which have their own finished look. Inside an <AppSurface>
 * the primitives switch to the app design system (see index.css → "App design
 * system"); everywhere else they render exactly as before. Page-level
 * className overrides still win in both modes, because the app classes are
 * merged through cn() before the caller's className.
 */
const AppSurfaceContext = createContext(false);

export function AppSurface({ children }: { children: ReactNode }) {
  return <AppSurfaceContext.Provider value>{children}</AppSurfaceContext.Provider>;
}

export const useAppSurface = () => useContext(AppSurfaceContext);
