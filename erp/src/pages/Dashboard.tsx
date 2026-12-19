import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Users, FolderKanban, FileCheck, IndianRupee, TrendingUp, TrendingDown, Loader2, AlertCircle, LayoutDashboard, ArrowRight, CalendarDays, Wallet } from "lucide-react";
import { StatsCard } from "@/components/ui/stats-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { dashboard, budgetApi, donationsApi } from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import { useRBAC } from "@/hooks/useRBAC";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import TasksTodoWidget from "@/components/tasks/TasksTodoWidget";

const statusColors = {
  pending: "bg-warning/10 text-warning border-warning/20",
  approved: "bg-success/10 text-success border-success/20",
  review: "bg-info/10 text-info border-info/20",
  rejected: "bg-destructive/10 text-destructive border-destructive/20",
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { getUserRole, isLoading: rbacLoading, hasPermission, hasAnyPermission } = useRBAC();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const [overview, setOverview] = useState<any>(null);
  const [recentApplications, setRecentApplications] = useState<any[]>([]);
  const [budgetOverview, setBudgetOverview] = useState<any>(null);
  const [donationStats, setDonationStats] = useState<any>(null);
  const [projectPerformance, setProjectPerformance] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canViewFinances = hasPermission('finances.read.regional');
  const canViewDonors = hasAnyPermission(['donors.read.regional', 'donors.read']);
  const canViewApplications = hasAnyPermission(['applications.read.all', 'applications.read.regional', 'applications.read.own']);
  
  // Check if user is a beneficiary and redirect
  useEffect(() => {
    const userRole = getUserRole();
    const beneficiaryToken = localStorage.getItem('beneficiary_token');
    
    if (userRole?.name === 'beneficiary' || beneficiaryToken) {
      navigate('/beneficiary/dashboard', { replace: true });
      return;
    }
  }, [navigate, getUserRole]);

  useEffect(() => {
    // Wait for auth and RBAC to finish loading before making API calls
    if (authLoading || rbacLoading) {
      return;
    }
    
    // Ensure user is authenticated before loading data
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    
    // Only load dashboard data if not a beneficiary
    const userRole = getUserRole();
    const beneficiaryToken = localStorage.getItem('beneficiary_token');
    
    if (userRole?.name !== 'beneficiary' && !beneficiaryToken) {
      loadDashboardData();
    } else {
      setLoading(false);
    }
  }, [isAuthenticated, authLoading, rbacLoading, getUserRole, canViewApplications]);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      setError(null);

      console.log('📊 Dashboard: Loading data from API...');
      const startTime = Date.now();

      // Build API calls based on user permissions to avoid 403 errors
      const basePromises: Promise<any>[] = [
        dashboard.getOverview(),
      ];

      // Only fetch applications data if user has the required permissions
      const applicationsPromise = canViewApplications ? dashboard.getRecentApplications(5) : Promise.resolve(null);

      // Only fetch finance/donation data if user has the required permissions
      const budgetOverviewPromise = canViewFinances ? budgetApi.getOverview() : Promise.resolve(null);
      const donationStatsPromise = canViewDonors ? donationsApi.getStats() : Promise.resolve(null);
      const projectBudgetPromise = canViewFinances ? budgetApi.getProjects() : Promise.resolve(null);

      // allSettled so one failing/slow call degrades gracefully instead of
      // blanking the whole dashboard
      const settled = await Promise.allSettled([
        ...basePromises,
        budgetOverviewPromise,
        donationStatsPromise,
        projectBudgetPromise,
        applicationsPromise,
      ]);
      const [overviewRes, budgetRes, donationRes, projectRes, applicationsRes] = settled.map(
        r => (r.status === 'fulfilled' ? r.value : null)
      );
      const failures = settled.filter(r => r.status === 'rejected') as PromiseRejectedResult[];
      // The overview call is the dashboard's backbone — surface its failure as before
      if (settled[0].status === 'rejected') {
        throw settled[0].reason;
      }
      if (failures.length > 0) {
        console.warn('⚠️ Dashboard: some data failed to load:', failures.map(f => f.reason?.message));
        toast({
          title: "Partial data",
          description: "Some dashboard data could not be loaded.",
          variant: "destructive",
        });
      }

      const loadTime = Date.now() - startTime;
      console.log(`✅ Dashboard: Data loaded from API in ${loadTime}ms`);

      // Log API responses to verify they're real data
      console.log('📈 API Response - Overview:', overviewRes);
      console.log('📋 API Response - Recent Applications:', applicationsRes);
      console.log('💰 API Response - Budget Overview:', budgetRes);
      console.log('💵 API Response - Donation Stats:', donationRes);
      console.log('📁 API Response - Projects:', projectRes);

      if (overviewRes?.success && overviewRes.data) {
        const overviewData = overviewRes.data as any;
        console.log('✅ Overview data loaded:', overviewData.overview);
        setOverview(overviewData.overview);
      }
      if (applicationsRes?.success && applicationsRes.data) {
        const applicationsData = applicationsRes.data as any;
        console.log('✅ Recent applications loaded:', applicationsData.applications);
        setRecentApplications(applicationsData.applications);
      }
      if (budgetRes?.success && budgetRes.data) {
        const budgetData = budgetRes.data as any;
        console.log('✅ Budget overview loaded:', budgetData.overview);
        setBudgetOverview(budgetData.overview);
      }
      if (donationRes?.success && donationRes.data) {
        const donationData = donationRes.data as any;
        console.log('✅ Donation stats loaded:', donationData.stats);
        setDonationStats(donationData.stats);
      }
      if (projectRes?.success && projectRes.data) {
        const projectData = projectRes.data as any;
        console.log('✅ Projects loaded:', projectData.projects);
        setProjectPerformance(projectData.projects.slice(0, 3));
      }

    } catch (err: any) {
      // Check if it's an authentication error
      if (err.message?.includes('401') || err.message?.includes('403') || err.message?.includes('Authentication') || err.message?.includes('Unauthorized') || (err as any).status === 401 || (err as any).status === 403) {
        setError('Authentication failed. Please login again.');
        toast({
          title: "Authentication Error",
          description: "Your session may have expired. Please login again.",
          variant: "destructive",
        });
        // Don't logout immediately - let user see the error and login again
      } else {
        setError(err.message || 'Failed to load dashboard data');
        toast({
          title: "Error",
          description: "Failed to load dashboard data",
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return `₹${(amount / 100000).toFixed(1)}L`;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  // Presentation-only helpers for the redesigned cards.
  const pct = (part: number, whole: number) =>
    whole > 0 ? Math.max(0, Math.min(100, Math.round((part / whole) * 100))) : 0;
  const initialsOf = (name?: string) =>
    (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const firstName = (user?.name || "").split(/\s+/)[0];

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      {/* ── Welcome band ── */}
      <div className="app-hero relative isolate overflow-hidden rounded-3xl px-5 py-6 text-white shadow-app-md sm:px-7 sm:py-7">
        <span aria-hidden className="app-dots absolute inset-0 -z-10 opacity-60 [mask-image:radial-gradient(ellipse_at_top_right,black_20%,transparent_70%)]" />
        <span aria-hidden className="absolute -right-16 -top-24 -z-10 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <span aria-hidden className="absolute -bottom-24 left-1/3 -z-10 h-56 w-56 rounded-full bg-primary/40 blur-3xl" />
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="flex items-start gap-4">
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-inset ring-white/20 backdrop-blur sm:flex">
              <LayoutDashboard className="h-6 w-6 text-white" />
            </div>
            <div>
              <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/90 backdrop-blur">
                Overview
              </span>
              <h1 className="text-lg font-bold text-white">Dashboard</h1>
              <p className="text-sm text-white/80 mt-0.5">
                {firstName ? `Welcome back, ${firstName}! ` : "Welcome back! "}Here's an overview of your NGO operations.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-9 items-center gap-2 rounded-xl bg-white/10 px-3 text-xs font-medium text-white/90 ring-1 ring-inset ring-white/15 backdrop-blur">
              <CalendarDays className="h-3.5 w-3.5" />
              {today}
            </span>
            {canViewApplications && (
              <Button
                size="sm"
                className="h-9 rounded-xl bg-white px-4 text-[13px] text-slate-900 shadow-[0_8px_20px_-10px_rgba(0,0,0,0.6)] hover:bg-white/90"
                onClick={() => navigate('/applications/all')}
              >
                Applications
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatsCard
          title="Total Projects"
          value={overview?.totalProjects?.toString() || "0"}
          icon={FolderKanban}
          trend={{ value: 12, isPositive: true }}
        />
        <StatsCard
          title="Total Applications"
          value={overview?.totalApplications?.toString() || "0"}
          icon={FileCheck}
          trend={{ value: overview?.recentActivity?.applications || 0, isPositive: true }}
        />
        <StatsCard
          title="Total Beneficiaries"
          value={overview?.totalBeneficiaries?.toString() || "0"}
          icon={Users}
          trend={{ value: overview?.recentActivity?.beneficiaries || 0, isPositive: true }}
        />
        {canViewFinances && (
          <StatsCard
            title="Budget Utilization"
            value={formatCurrency(overview?.totalSpent || 0)}
            icon={IndianRupee}
            trend={{ value: overview?.totalBudget > 0 && typeof overview?.totalSpent === 'number' ? Math.round((overview.totalSpent / overview.totalBudget) * 100) : 0, isPositive: false }}
          />
        )}
      </div>

      <TasksTodoWidget />

      <div className="grid gap-5 lg:grid-cols-5">
        {canViewApplications && (
          <Card className={cn("transition-all duration-300", canViewFinances ? "lg:col-span-3" : "lg:col-span-5")}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div>
                <CardTitle>Recent Applications</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">The latest submissions across your schemes</p>
              </div>
              <Button variant="ghost" size="sm" className="text-primary hover:text-primary" onClick={() => navigate('/applications/all')}>
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </CardHeader>
            <CardContent>
              <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60">
                {recentApplications.map((app) => (
                  <div
                    key={app._id || app.id}
                    className="group flex cursor-pointer items-center gap-3 bg-card px-4 py-3 transition-colors hover:bg-primary/[0.035]"
                    onClick={() => navigate(app._id ? `/applications/all?application=${app._id}` : '/applications/all')}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                      {initialsOf(app.applicant)}
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate font-semibold">{app.applicant}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {app.scheme} <span className="mx-1 text-border">•</span> {app.id} <span className="mx-1 text-border">•</span> {app.date}
                      </p>
                    </div>
                    <Badge variant="outline" className={cn("shrink-0 rounded-full capitalize", statusColors[app.status as keyof typeof statusColors])}>
                      {app.status}
                    </Badge>
                    <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100 sm:block" />
                  </div>
                ))}
                {recentApplications.length === 0 && (
                  <p className="py-8 text-center text-muted-foreground">No recent applications</p>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {canViewFinances && (
          <Card className={cn("transition-all duration-300", canViewApplications ? "lg:col-span-2" : "lg:col-span-5")}>
            <CardHeader className="pb-3">
              <CardTitle>Financial Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-5">
                <div className="relative overflow-hidden rounded-2xl bg-primary/[0.06] p-4 ring-1 ring-inset ring-primary/10">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">Total Budget</p>
                      <p className="mt-1 font-display text-3xl font-semibold tracking-tight">{formatCurrency(budgetOverview?.totalBudget || 0)}</p>
                    </div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-[0_8px_18px_-8px_hsl(var(--primary)/0.8)]">
                      <TrendingUp className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="mt-4">
                    <div className="mb-1.5 flex justify-between text-[11px] font-medium text-muted-foreground">
                      <span>Disbursed</span>
                      <span>{pct(budgetOverview?.totalDisbursed || 0, budgetOverview?.totalBudget || 0)}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-primary/10">
                      <div
                        className="h-full rounded-full bg-gradient-primary transition-all duration-700"
                        style={{ width: `${pct(budgetOverview?.totalDisbursed || 0, budgetOverview?.totalBudget || 0)}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex justify-between text-sm">
                    <span className="flex items-center gap-2 text-muted-foreground"><span className="h-2 w-2 rounded-full bg-primary" />Total Allocated</span>
                    <span className="font-semibold">{formatCurrency(budgetOverview?.totalAllocated || 0)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="flex items-center gap-2 text-muted-foreground"><span className="h-2 w-2 rounded-full bg-info" />Total Disbursed</span>
                    <span className="font-semibold">{formatCurrency(budgetOverview?.totalDisbursed || 0)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="flex items-center gap-2 text-muted-foreground"><span className="h-2 w-2 rounded-full bg-warning" />Pending Payments</span>
                    <span className="font-semibold text-warning">{formatCurrency(budgetOverview?.totalPending || 0)}</span>
                  </div>
                  {canViewDonors && (
                    <div className="flex justify-between border-t border-border/60 pt-2.5 text-sm">
                      <span className="flex items-center gap-2 text-muted-foreground"><span className="h-2 w-2 rounded-full bg-success" />Total Donations</span>
                      <span className="font-semibold text-success">{formatCurrency(donationStats?.overall?.totalAmount || 0)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between rounded-xl bg-success/10 px-3 py-2.5 text-sm font-bold">
                    <span className="flex items-center gap-2"><Wallet className="h-4 w-4 text-success" />Available Balance</span>
                    <span className="text-success">{formatCurrency(budgetOverview?.availableBalance || 0)}</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {canViewFinances && (
        <Card className="transition-all duration-300">
          <CardHeader className="pb-3">
            <CardTitle>Top Projects by Budget</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-3">
              {projectPerformance.map((project, idx) => (
                <div
                  key={project.id}
                  className="group relative overflow-hidden rounded-2xl border border-border/60 bg-card p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-app-md"
                >
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <h4 className="font-semibold leading-snug">{project.name}</h4>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 font-display text-xs font-semibold text-primary">
                      {idx + 1}
                    </span>
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Total Budget</span>
                      <span className="font-semibold">{formatCurrency(project.totalBudget)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Applications</span>
                      <span className="font-semibold">{project.applicationsCount || 0}</span>
                    </div>
                    <div>
                      <div className="mb-1.5 flex justify-between text-sm">
                        <span className="text-muted-foreground">Utilization</span>
                        <span className="font-semibold">{project.utilizationRate?.toFixed(1) || 0}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-gradient-primary"
                          style={{ width: `${Math.max(0, Math.min(100, Number(project.utilizationRate) || 0))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              {projectPerformance.length === 0 && (
                <div className="col-span-3 text-center text-muted-foreground py-8">
                  No project data available
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
