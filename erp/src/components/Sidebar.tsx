import { NavLink, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useRBAC } from "@/hooks/useRBAC";
import { useAuth } from "@/hooks/useAuth";
import { useConfig } from "@/hooks/useConfig";
import { useOrgLogoUrl } from "@/hooks/useOrgLogoUrl";
import defaultLogo from "@/assets/ppls-logo.png";
import { menuCategories, limitedAdminMenuCategories } from "@/lib/menuConfig";

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ isOpen = true, onClose }: SidebarProps) {
  const { hasAnyPermission } = useRBAC();
  const { user } = useAuth();
  const { menuStyle, sidebarSearchEnabled, org } = useConfig();
  const orgLogoUrl = useOrgLogoUrl();
  const location = useLocation();
  const [searchQuery, setSearchQuery] = useState("");

  // Menu style padding classes
  const menuPaddingClasses = {
    compact: 'py-1.5 px-2.5',
    comfortable: 'py-2 px-2.5',
    spacious: 'py-2.5 px-3'
  };

  const itemPaddingClass = menuPaddingClasses[menuStyle] || menuPaddingClasses.comfortable;

  // Check if user is a limited admin (area/district/unit/area_president)
  const isLimitedAdmin = user && ['area_admin', 'district_admin', 'unit_admin', 'area_president'].includes(user.role);

  // unit_admin and area_president don't have subordinates → hide Admin Hierarchy
  const hideHierarchy = user && ['unit_admin', 'area_president'].includes(user.role);

  // Filter menu items for limited admins
  const getFilteredMenuCategories = () => {
    if (!isLimitedAdmin) {
      return menuCategories;
    }

    if (!hideHierarchy) {
      return limitedAdminMenuCategories;
    }

    // Remove Admin Hierarchy item for unit_admin / area_president
    return limitedAdminMenuCategories.map(cat => ({
      ...cat,
      items: cat.items.filter((item: any) => item.to !== '/admin-hierarchy'),
    }));
  };

  const filteredMenuCategories = getFilteredMenuCategories();

  // Flatten all menu items for search
  const allNavItems = filteredMenuCategories.flatMap(cat =>
    cat.items.flatMap((item: any) => {
      if (item.submenu) {
        // For submenu items, inherit the parent icon
        return item.submenu.map((subItem: any) => ({
          ...subItem,
          icon: item.icon // Use parent icon for submenu items
        }));
      }
      return [item];
    })
  ) as Array<{ to: string; label: string; icon: any; permissions: string[] }>;

  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({
    "Projects Management": true,
    "Financial Management": true,
    "Administration": true,
    "Donors": true,
  });

  // Flyout submenu panel — holds the label of the menu item whose submenu is open
  const [activeFlyout, setActiveFlyout] = useState<string | null>(null);

  // Close the flyout whenever the route changes
  useEffect(() => {
    setActiveFlyout(null);
  }, [location.pathname, location.search]);

  const toggleCategory = (label: string) => {
    setOpenCategories(prev => ({ ...prev, [label]: !prev[label] }));
  };

  // Helper function to check if a submenu item is active based on URL and query params
  const isSubmenuItemActive = (itemPath: string) => {
    const currentPath = location.pathname;
    const searchParams = new URLSearchParams(location.search);
    const filterParam = searchParams.get('filter');

    // Check for payment tracking filter-based routes
    if (currentPath === '/payment-tracking/all') {
      if (filterParam) {
        // If there's a filter, match it to the corresponding submenu item
        const filterToPathMap: Record<string, string> = {
          'overdue': '/payment-tracking/overdue',
          'due-soon': '/payment-tracking/due-soon',
          'upcoming': '/payment-tracking/upcoming',
          'processing': '/payment-tracking/processing',
          'completed': '/payment-tracking/completed',
        };
        return filterToPathMap[filterParam] === itemPath;
      } else {
        // No filter means "All Payments" should be active
        return itemPath === '/payment-tracking/all';
      }
    }

    // Check for application filter-based routes
    if (currentPath === '/applications/all') {
      if (filterParam) {
        const filterToPathMap: Record<string, string> = {
          'pending': '/applications/pending',
          'interview-scheduled': '/applications/interview-scheduled',
          'approved': '/applications/approved',
          'rejected': '/applications/rejected',
          'completed': '/applications/completed',
        };
        return filterToPathMap[filterParam] === itemPath;
      } else {
        return itemPath === '/applications/all';
      }
    }

    // Direct path match for other routes
    if (currentPath === itemPath) {
      return true;
    }

    return false;
  };

  // Filter menu items based on permissions
  const hasAccessToItem = (item: any) => {
    // Check super admin requirement
    if (item.requireSuperAdmin && user?.role !== 'super_admin') {
      return false;
    }

    if (!item.permissions || item.permissions.length === 0) {
      return true; // No permissions required
    }
    return hasAnyPermission(item.permissions);
  };

  // Filter categories to only show items user has access to
  const filteredCategories = filteredMenuCategories.map(category => ({
    ...category,
    items: category.items.filter(hasAccessToItem)
  })).filter(category => category.items.length > 0);

  const filteredItems = searchQuery
    ? allNavItems.filter(item =>
        item.label.toLowerCase().includes(searchQuery.toLowerCase()) &&
        hasAccessToItem(item)
      )
    : null;

  // The currently open flyout item (with its submenu), if any
  const flyoutItem = activeFlyout
    ? filteredCategories
        .flatMap(cat => cat.items)
        .find((item: any) => item.submenu && item.label === activeFlyout)
    : null;

  const closeFlyout = () => setActiveFlyout(null);

  const handleFlyoutToggle = (label: string) => {
    setActiveFlyout(prev => (prev === label ? null : label));
  };

  // Is any submenu route of this item currently active?
  const isParentActive = (item: any) =>
    item.submenu?.some((subItem: any) => isSubmenuItemActive(subItem.to));

  // Nav item looks. The rail is dark (index.css → --app-ink, mixed from the
  // active colour theme), so idle items are translucent white and the active
  // item is a solid light pill with its icon in the brand colour.
  const itemBase =
    "group relative flex items-center gap-2.5 rounded-xl text-[13px] font-medium transition-all duration-200";
  const itemIdle = "text-white/65 hover:bg-white/[0.07] hover:text-white";
  const itemActive =
    "bg-white font-semibold text-[color:var(--app-ink)] shadow-[0_10px_24px_-12px_rgba(0,0,0,0.7)] [&>svg]:text-primary dark:bg-white/[0.12] dark:text-white dark:[&>svg]:text-white";

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-[hsl(224_52%_6%/0.5)] backdrop-blur-sm md:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={cn(
          "app-ink fixed inset-y-0 left-0 z-50 flex w-64 flex-col overflow-hidden text-white transition-transform duration-300 md:translate-x-0 md:shadow-[8px_0_32px_-16px_rgba(0,0,0,0.45)]",
          isOpen ? "translate-x-0 shadow-[8px_0_32px_-16px_rgba(0,0,0,0.45)]" : "-translate-x-full"
        )}
      >
        {/* Ambient light: a brand glow behind the logo and a faint dot grid at the foot. */}
        <span aria-hidden className="pointer-events-none absolute -left-16 -top-20 h-56 w-56 rounded-full bg-primary/40 blur-3xl" />
        <span aria-hidden className="app-dots pointer-events-none absolute inset-x-0 bottom-0 h-48 opacity-40 [mask-image:linear-gradient(to_top,black,transparent)]" />

        {/* Brand */}
        <div className="relative flex h-16 shrink-0 items-center gap-2.5 border-b border-white/[0.07] px-4">
          <div className="flex h-10 min-w-0 items-center rounded-xl bg-white px-2.5 shadow-[0_8px_20px_-10px_rgba(0,0,0,0.6)]">
            <img
              src={orgLogoUrl}
              alt={org.erpTitle}
              className="h-7 w-auto max-w-[8.5rem] object-contain"
              onError={(e) => { (e.target as HTMLImageElement).src = defaultLogo; }}
            />
          </div>
          <span className="ml-auto shrink-0 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">
            ERP
          </span>
        </div>

        {sidebarSearchEnabled && (
          <div className="relative shrink-0 px-3 pt-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
              <Input
                placeholder="Search menu..."
                className="h-9 rounded-xl border-white/10 bg-white/[0.06] pl-9 text-[13px] text-white shadow-none placeholder:text-white/40 hover:border-white/20 focus-visible:border-white/30 focus-visible:ring-white/10"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        )}

        <nav className="relative flex-1 space-y-1 overflow-y-auto px-3 py-3 scrollbar-hide">
          {filteredItems ? (
            // Search results
            filteredItems.length > 0 ? (
              filteredItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onClose}
                className={({ isActive }) =>
                  cn(itemBase, itemPaddingClass, isActive ? itemActive : itemIdle)
                }
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
              ))
            ) : (
              <div className="py-6 text-center text-[13px] text-white/45">
                No menu items found
              </div>
            )
          ) : (
            // Categorized menu
            filteredCategories.map((category, idx) => (
              <div key={idx} className="mb-4 last:mb-0">
                {category.label ? (
                  <Collapsible
                    open={openCategories[category.label] ?? true}
                    onOpenChange={() => toggleCategory(category.label!)}
                  >
                  <CollapsibleTrigger className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40 transition-colors hover:text-white/75">
                      {category.label}
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 transition-transform",
                          openCategories[category.label] && "transform rotate-180"
                        )}
                      />
                    </CollapsibleTrigger>
                    <CollapsibleContent className="mt-1 space-y-0.5">
                      {category.items.map((item) => (
                        item.submenu ? (
                          // Item with submenu → opens the right-side flyout panel
                          <button
                            key={item.label}
                            type="button"
                            onClick={() => handleFlyoutToggle(item.label)}
                            className={cn(
                              itemBase,
                              "w-full justify-between",
                              itemPaddingClass,
                              isParentActive(item) || activeFlyout === item.label
                                ? "bg-white/[0.1] text-white"
                                : itemIdle
                            )}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <item.icon className="h-4 w-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </div>
                            <ChevronRight
                              className={cn(
                                "h-3.5 w-3.5 shrink-0 opacity-60 transition-transform",
                                activeFlyout === item.label && "translate-x-0.5 opacity-100"
                              )}
                            />
                          </button>
                        ) : (
                          // Regular item
                          <NavLink
                            key={item.to}
                            to={item.to}
                            onClick={() => { closeFlyout(); onClose?.(); }}
                            className={({ isActive }) =>
                              cn(itemBase, itemPaddingClass, isActive ? itemActive : itemIdle)
                            }
                          >
                            <item.icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </NavLink>
                        )
                      ))}
                    </CollapsibleContent>
                  </Collapsible>
                ) : (
                  // Uncategorized items
                  <div className="space-y-0.5">
                    {category.items.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => { closeFlyout(); onClose?.(); }}
                        className={({ isActive }) =>
                          cn(itemBase, itemPaddingClass, isActive ? itemActive : itemIdle)
                        }
                      >
                        <item.icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </nav>
      </aside>

      {/* ── Flyout submenu panel (opens beside the sidebar) ── */}
      {flyoutItem && (
        <>
          {/* Click-away overlay over the content area */}
          <div
            className="fixed inset-0 z-40 bg-[hsl(224_52%_6%/0.3)] backdrop-blur-[2px]"
            onClick={closeFlyout}
          />
          <div
            className={cn(
              "fixed inset-y-0 z-50 w-64 overflow-y-auto border-l border-white/[0.07] text-white shadow-[16px_0_40px_-20px_rgba(0,0,0,0.6)] scrollbar-hide md:w-60",
              "left-0 md:left-64",
              "animate-in fade-in-0 slide-in-from-left-2 duration-200"
            )}
            style={{ backgroundColor: "var(--app-ink-raised)" }}
          >
            <div className="flex h-16 items-center justify-between border-b border-white/[0.07] px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                  <flyoutItem.icon className="h-4 w-4" />
                </span>
                <span className="truncate text-[13px] font-semibold">{flyoutItem.label}</span>
              </div>
              <button
                type="button"
                onClick={closeFlyout}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-white/55 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <nav className="space-y-0.5 p-3">
              {flyoutItem.submenu!.filter(hasAccessToItem).map((subItem: any) => (
                <NavLink
                  key={subItem.to}
                  to={subItem.to}
                  onClick={() => { closeFlyout(); onClose?.(); }}
                  className={() =>
                    cn(
                      itemBase,
                      itemPaddingClass,
                      isSubmenuItemActive(subItem.to) ? itemActive : itemIdle
                    )
                  }
                >
                  <span className="truncate">{subItem.label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        </>
      )}
    </>
  );
}
