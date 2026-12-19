import { Bell, User, Menu, LogOut, Search, Clock, KeyRound, CheckCheck, FileText, AlertTriangle, X, RefreshCw, Loader2, ListTodo } from "lucide-react";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { useNotifications } from "@/hooks/useNotifications";
import { getTimeAgo } from "@/services/notificationService";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAuth, type RoleInfo } from "@/hooks/useAuth";
import { useRBAC } from "@/hooks/useRBAC";
import { useNavigate } from "react-router-dom";
import { toast } from "@/hooks/use-toast";
import { api } from "@/lib/api";
import { useConfig } from "@/contexts/ConfigContext";
import { useOrgLogoUrl } from "@/hooks/useOrgLogoUrl";
import defaultLogo from "@/assets/ppls-logo.png";

interface HeaderProps {
  onMenuClick?: () => void;
}

/** Format a relative time string like "2 mins ago", "3 hours ago", etc. */
function formatRelativeTime(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSecs < 60) return 'Just now';
  if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Notification icon based on category */
function NotificationIcon({ category }: { category: string }) {
  switch (category) {
    case 'application_status':
      return <FileText className="h-4 w-4 text-blue-500 shrink-0" />;
    case 'reminder':
      return <Clock className="h-4 w-4 text-yellow-500 shrink-0" />;
    case 'alert':
      return <AlertTriangle className="h-4 w-4 text-red-500 shrink-0" />;
    case 'task':
      return <ListTodo className="h-4 w-4 text-primary shrink-0" />;
    default:
      return <Bell className="h-4 w-4 text-muted-foreground shrink-0" />;
  }
}

/** Real notification bell with API integration */
function NotificationBell() {
  const { notifications, unreadCount, loading, markAsRead, markAllAsRead, removeNotification } = useNotifications({ limit: 10 });
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-10 w-10 rounded-xl text-muted-foreground hover:text-foreground">
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <Badge className="absolute -right-0.5 -top-0.5 h-5 min-w-5 rounded-full p-0 px-1 text-[10px] bg-destructive text-destructive-foreground ring-2 ring-card flex items-center justify-center">
              {unreadCount > 99 ? '99+' : unreadCount}
            </Badge>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-96 bg-popover max-h-[480px] overflow-hidden flex flex-col p-0">
        <div className="flex items-center justify-between px-4 py-3">
          <DropdownMenuLabel className="p-0 font-display text-base">Notifications</DropdownMenuLabel>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs gap-1 text-muted-foreground hover:text-foreground"
              onClick={(e) => { e.preventDefault(); markAllAsRead(); }}
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </Button>
          )}
        </div>
        <DropdownMenuSeparator className="my-0" />
        <div className="overflow-y-auto max-h-[380px] flex-1">
          {loading ? (
            <div className="p-6 text-center text-sm text-muted-foreground">Loading...</div>
          ) : notifications.length === 0 ? (
            <div className="p-6 text-center">
              <Bell className="h-8 w-8 mx-auto mb-2 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">No notifications</p>
            </div>
          ) : (
            notifications.map((notification) => {
              const isUnread = notification.recipients?.some(
                (r) => r.status !== 'read'
              );
              return (
                <div
                  key={notification._id}
                  className={`group flex items-start gap-3 px-4 py-3 border-b border-border/30 cursor-pointer hover:bg-muted/50 transition-colors ${
                    isUnread ? 'bg-muted/20' : ''
                  }`}
                  onClick={() => {
                    if (isUnread) markAsRead(notification._id);
                    // In-app links (e.g. a task) open their page; external links are left to the Notifications page
                    if (notification.linkUrl?.startsWith('/')) {
                      setOpen(false);
                      navigate(notification.linkUrl);
                    }
                  }}
                >
                          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <NotificationIcon category={notification.category} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm leading-tight ${isUnread ? 'font-semibold' : 'font-medium text-muted-foreground'}`}>
                      {notification.title}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                      {notification.message}
                    </p>
                    <p className="text-[11px] text-muted-foreground/60 mt-1">
                      {getTimeAgo(notification.createdAt)}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                    onClick={(e) => { e.stopPropagation(); removeNotification(notification._id); }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                  {isUnread && (
                    <div className="h-2 w-2 rounded-full bg-blue-500 shrink-0 mt-1.5" />
                  )}
                </div>
              );
            })
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Map role key → human-readable label */
function roleLabel(role: string): string {
  const labels: Record<string, string> = {
    super_admin: 'Super Admin',
    state_admin: 'State Admin',
    district_admin: 'District Admin',
    area_admin: 'Area Admin',
    unit_admin: 'Unit Admin',
    area_president: 'Area President',
    project_coordinator: 'Project Coordinator',
    scheme_coordinator: 'Scheme Coordinator',
  };
  return labels[role] || role.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

/** Navigate to the correct dashboard after a role switch */
function getRouteForRole(role: string): string {
  if (role === 'area_president') return '/area-president-dashboard';
  if (role === 'super_admin' || role === 'state_admin') return '/dashboard';
  return '/dashboard';
}

/** Modal that lets a logged-in user switch their active role */
function SwitchRoleModal({
  open,
  onOpenChange,
  currentRole,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  currentRole: string;
}) {
  const { user, switchRole, getMyRoles } = useAuth();
  const navigate = useNavigate();
  const [roles, setRoles] = useState<RoleInfo[]>([]);
  const [selected, setSelected] = useState<string>(currentRole);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);

  // Fetch roles whenever the modal opens
  useEffect(() => {
    if (!open) return;
    setFetching(true);
    getMyRoles()
      .then(r => {
        setRoles(r);
        setSelected(currentRole);
      })
      .finally(() => setFetching(false));
  }, [open]);

  const handleSwitch = async () => {
    if (!selected || selected === currentRole || !user?.franchiseId) return;
    setLoading(true);
    try {
      await switchRole(user.franchiseId, selected);
      toast({ title: 'Role Switched', description: `Now using: ${roleLabel(selected)}` });
      onOpenChange(false);
      navigate(getRouteForRole(selected), { replace: true });
    } catch (err: any) {
      toast({ title: 'Error', description: err.message || 'Failed to switch role', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Switch Role</DialogTitle>
          <DialogDescription>
            Select the role you want to use for this session.
          </DialogDescription>
        </DialogHeader>

        {fetching ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : roles.length <= 1 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">
            You only have one role in this organisation.
          </p>
        ) : (
          <RadioGroup value={selected} onValueChange={setSelected} className="space-y-2 py-2">
            {roles.map(r => (
              <div
                key={r.role}
                className={`flex items-center gap-3 rounded-lg border px-4 py-3 cursor-pointer transition-colors ${
                  selected === r.role ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'
                }`}
                onClick={() => setSelected(r.role)}
              >
                <RadioGroupItem value={r.role} id={`role-${r.role}`} />
                <Label htmlFor={`role-${r.role}`} className="cursor-pointer flex-1">
                  {r.displayName}
                  {r.role === currentRole && (
                    <span className="ml-2 text-xs text-muted-foreground">(current)</span>
                  )}
                </Label>
              </div>
            ))}
          </RadioGroup>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button
            onClick={handleSwitch}
            disabled={loading || fetching || roles.length <= 1 || selected === currentRole}
          >
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Switch
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Header({ onMenuClick }: HeaderProps) {
  const { user, logout } = useAuth();
  const { hasPermission } = useRBAC();
  const navigate = useNavigate();
  const { org } = useConfig();
  const orgLogoUrl = useOrgLogoUrl();
  const [lastLogin, setLastLogin] = useState<string | null>(null);
  const [lastLoginDevice, setLastLoginDevice] = useState<string | null>(null);
  const [switchRoleOpen, setSwitchRoleOpen] = useState(false);

  // Fetch last login for current user — only if user has login_logs.read permission
  useEffect(() => {
    if (!user?.id) return;
    const token = localStorage.getItem('token');
    if (!token) return;
    if (!hasPermission('login_logs.read')) return;

    (async () => {
      try {
        const res = await api.request<any>(`/login-logs?userId=${user.id}&status=success&limit=2&sortBy=timestamp&sortOrder=desc`);
        const logs = res?.data?.logs;
        // The first entry is the *current* session — the second is the previous login
        if (logs && logs.length >= 2) {
          setLastLogin(logs[1].timestamp);
          const dev = logs[1].device;
          if (dev) {
            setLastLoginDevice([dev.browser, dev.os].filter(Boolean).join(' · ') || null);
          }
        } else if (logs && logs.length === 1) {
          // First ever login
          setLastLogin(logs[0].timestamp);
          const dev = logs[0].device;
          if (dev) {
            setLastLoginDevice([dev.browser, dev.os].filter(Boolean).join(' · ') || null);
          }
        }
      } catch {
        // Silently ignore — last login is a nice-to-have
      }
    })();
  }, [user?.id]);

  const handleLogout = async () => {
    try {
      await logout();
      toast({
        title: "Logged out",
        description: "You have been successfully logged out.",
      });
      navigate("/login", { replace: true });
    } catch (error) {
      console.error("Logout error:", error);
      toast({
        title: "Error",
        description: "Failed to logout properly.",
        variant: "destructive",
      });
    }
  };

  /** Open the Command Palette (simulates Cmd/Ctrl + K) */
  const openCommandPalette = () => {
    const event = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: navigator.platform.includes('Mac'),
      ctrlKey: !navigator.platform.includes('Mac'),
      bubbles: true,
    });
    document.dispatchEvent(event);
  };

  const initials = (user?.name || "User")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  return (
    <>
    <header className="sticky top-0 z-30 w-full border-b border-border/60 bg-card/75 backdrop-blur-xl supports-[backdrop-filter]:bg-card/65">
      <div className="relative flex h-16 items-center justify-between gap-3 px-3 md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {onMenuClick && (
            <Button variant="ghost" size="icon" onClick={onMenuClick} className="h-10 w-10 rounded-xl md:hidden">
              <Menu className="h-5 w-5" />
            </Button>
          )}
          {/* Logo lives in the sidebar on desktop; phones still see it here. */}
          <img src={orgLogoUrl} alt={org.erpTitle} className="h-8 w-auto object-contain md:hidden" onError={(e) => { (e.target as HTMLImageElement).src = defaultLogo; }} />
          <div className="hidden min-w-0 md:block">
            <h1 className="truncate font-display text-[1.0625rem] font-semibold leading-tight text-foreground">{org.erpTitle}</h1>
            <p className="truncate text-xs text-muted-foreground">{org.erpSubtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* ── Command Palette Trigger ── */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                onClick={openCommandPalette}
                className="hidden h-10 items-center gap-2 rounded-xl border-border/70 bg-muted/40 px-3 text-sm font-medium text-muted-foreground shadow-none hover:bg-muted hover:text-foreground sm:inline-flex lg:w-64 lg:justify-start"
              >
                <Search className="h-4 w-4" />
                <span className="hidden lg:inline">Search menus…</span>
                <kbd className="pointer-events-none ml-auto hidden h-5 select-none items-center gap-0.5 rounded-md border border-border/70 bg-card px-1.5 font-mono text-[10px] font-medium text-muted-foreground md:inline-flex">
                  <span className="text-xs">⌘</span>K
                </kbd>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Search menus & actions (⌘K)</TooltipContent>
          </Tooltip>

          {/* ── Last Login Info ── */}
          {lastLogin && (
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="hidden h-10 cursor-default select-none items-center gap-1.5 rounded-xl border border-border/60 bg-muted/40 px-3 text-xs font-medium text-muted-foreground xl:flex">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-nowrap">{formatRelativeTime(lastLogin)}</span>
                </div>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-xs">
                <div className="space-y-1">
                  <p className="text-xs font-medium">Last Login</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(lastLogin).toLocaleString('en-IN', {
                      day: 'numeric', month: 'short', year: 'numeric',
                      hour: '2-digit', minute: '2-digit',
                    })}
                  </p>
                  {lastLoginDevice && (
                    <p className="text-xs text-muted-foreground">{lastLoginDevice}</p>
                  )}
                </div>
              </TooltipContent>
            </Tooltip>
          )}

          <NotificationBell />

          <span aria-hidden className="mx-1 hidden h-6 w-px bg-border md:block" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-10 gap-2.5 rounded-xl pl-1.5 pr-2 md:pr-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-primary text-[11px] font-bold text-primary-foreground shadow-[0_4px_12px_-4px_hsl(var(--primary)/0.7)] ring-2 ring-card">
                  {initials || <User className="h-4 w-4" />}
                </span>
                <span className="hidden min-w-0 flex-col items-start text-left leading-tight md:flex">
                  <span className="max-w-[10rem] truncate text-[13px] font-semibold text-foreground">{user?.name || "User"}</span>
                  {user?.role && (
                    <span className="max-w-[10rem] truncate text-[11px] font-medium text-muted-foreground">{roleLabel(user.role)}</span>
                  )}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 bg-popover">
              <DropdownMenuLabel className="p-2">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-primary text-xs font-bold text-primary-foreground">
                    {initials || <User className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{user?.name}</p>
                    <p className="text-xs font-medium text-muted-foreground capitalize">
                      {user?.role?.replace('_', ' ')}
                    </p>
                  </div>
                </div>
                {lastLogin && (
                  <p className="mt-2 flex items-center gap-1 rounded-lg bg-muted/60 px-2 py-1 text-[11px] font-normal text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    Last login: {formatRelativeTime(lastLogin)}
                  </p>
                )}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("/profile")}>
                <User className="mr-2 h-4 w-4" />
                Profile
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("/settings")}>
                <KeyRound className="mr-2 h-4 w-4" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSwitchRoleOpen(true)}>
                <RefreshCw className="mr-2 h-4 w-4" />
                Switch Role
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive focus:bg-destructive/10 focus:text-destructive" onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4" />
                Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>

    <SwitchRoleModal
      open={switchRoleOpen}
      onOpenChange={setSwitchRoleOpen}
      currentRole={user?.role ?? ''}
    />
    </>
  );
}
