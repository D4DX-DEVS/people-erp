import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Layout } from "./components/Layout";
import { AuthGuard } from "./components/AuthGuard";
import { AuthProvider } from "./hooks/useAuth";
import { RBACProvider } from "./hooks/useRBAC";
import { CrossFranchiseProvider } from "./hooks/useCrossFranchise";
import { ConfigProvider } from "./contexts/ConfigContext";
import { FranchiseProvider } from "./contexts/FranchiseContext";
import CommandPalette from "./components/CommandPalette";
import { AppSurface } from "./components/ui/app-surface";
import Index from "./pages/Index";
import SiteHome from "./pages/site/SiteHome";
import GalleryAlbumPage from "./pages/site/GalleryAlbumPage";
import BlogDetailPage from "./pages/site/BlogDetailPage";
import PrivacyPolicy from "./pages/site/PrivacyPolicy";
import TermsAndConditions from "./pages/site/TermsAndConditions";
import RefundPolicy from "./pages/site/RefundPolicy";
import DonationStatus from "./pages/site/DonationStatus";
import DonatePage from "./pages/site/DonatePage";
import SitePageView from "./pages/site/SitePageView";
import NewsListPage from "./pages/site/NewsListPage";
import NewsDetailPage, { OldNewsRedirect } from "./pages/site/NewsDetailPage";
import BlogListPage from "./pages/site/BlogListPage";
import GalleryListPage from "./pages/site/GalleryListPage";
import VideosListPage from "./pages/site/VideosListPage";
import ProjectsListPage from "./pages/site/ProjectsListPage";
import ProjectDetailPage from "./pages/site/ProjectDetailPage";
import ProjectLocationPage from "./pages/site/ProjectLocationPage";
import MediaListPage from "./pages/site/MediaListPage";
import SchemeDetailPage from "./pages/site/SchemeDetailPage";
import SchemesListPage from "./pages/site/SchemesListPage";
import DownloadsPage from "./pages/site/DownloadsPage";
import Dashboard from "./pages/Dashboard";
import Projects from "./pages/Projects";
import Schemes from "./pages/Schemes";
import Applications from "./pages/Applications";
import AllApplications from "./pages/applications/AllApplications";
import PendingApplications from "./pages/applications/PendingApplications";
import UnderReviewApplications from "./pages/applications/UnderReviewApplications";
import FieldVerificationApplications from "./pages/applications/FieldVerificationApplications";
import InterviewScheduledApplications from "./pages/applications/InterviewScheduledApplications";
import ApprovedApplications from "./pages/applications/ApprovedApplications";
import RejectedApplications from "./pages/applications/RejectedApplications";
import OnHoldApplications from "./pages/applications/OnHoldApplications";
import CompletedApplications from "./pages/applications/CompletedApplications";
import CommitteeApproval from "./pages/CommitteeApproval";
import Donors from "./pages/Donors";
import AllDonors from "./pages/donors/AllDonors";
import AllPayments from "./pages/payments/AllPayments";
import OverduePayments from "./pages/payments/OverduePayments";
import DueSoonPayments from "./pages/payments/DueSoonPayments";
import UpcomingPayments from "./pages/payments/UpcomingPayments";
import ProcessingPayments from "./pages/payments/ProcessingPayments";
import CompletedPayments from "./pages/payments/CompletedPayments";
import Receipts from "./pages/receipts/Receipts";
import FundDistribution from "./pages/FundDistribution";
import RecurringPaymentsDashboard from "./pages/recurring-payments/RecurringPaymentsDashboard";
import ScheduleOverview from "./pages/recurring-payments/ScheduleOverview";
import PaymentScheduleView from "./pages/recurring-payments/PaymentScheduleView";
import BudgetForecastPage from "./pages/recurring-payments/BudgetForecastPage";


import FollowUpDashboard from "./pages/donors/FollowUpDashboard";
import AnonymousDonation from "./pages/donors/AnonymousDonation";
import DonationHistory from "./pages/donors/DonationHistory";
import Donations from "./pages/donors/Donations";
import Budget from "./pages/Budget";
import Locations from "./pages/Locations";
import Districts from "./pages/Districts";
import Areas from "./pages/Areas";
import Units from "./pages/Units";
import UserManagement from "./pages/UserManagement";
import RoleManagement from "./pages/RoleManagement";
import Communications from "./pages/Communications";
import Notifications from "./pages/Notifications";
import Downloads from "./pages/Downloads";
import Settings from "./pages/Settings";
import Auth from "./pages/Auth";
import Beneficiaries from "./pages/Beneficiaries";
import BeneficiaryPayments from "./pages/BeneficiaryPayments";
import NotFound from "./pages/NotFound";
import PublicSchemes from "./pages/PublicSchemes";
import Login from "./pages/Login";
import BeneficiaryLogin from "./pages/BeneficiaryLogin";
import BeneficiaryProfileCompletion from "./pages/BeneficiaryProfileCompletion";
import BeneficiaryDashboard from "./pages/BeneficiaryDashboard";
import BeneficiarySchemes from "./pages/BeneficiarySchemes";
import BeneficiaryApplication from "./pages/BeneficiaryApplication";
import BeneficiaryAuthGuard from "./components/BeneficiaryAuthGuard";
import ApplicationTracking from "./pages/ApplicationTracking";
import BeneficiaryCoordinators from "./pages/BeneficiaryCoordinators";
import ActivityLogs from "./pages/ActivityLogs";
import ActivityLogAnalytics from "./pages/ActivityLogAnalytics";
import UserActivity from "./pages/UserActivity";
import SecurityEvents from "./pages/SecurityEvents";
import SystemEvents from "./pages/SystemEvents";
import LoginLogs from "./pages/LoginLogs";
import LoginAnalytics from "./pages/LoginAnalytics";
import SuspiciousActivity from "./pages/SuspiciousActivity";
import AreaPresidentDashboard from "./pages/AreaPresidentDashboard";
import AdminHierarchy from "./pages/AdminHierarchy";
import ErrorLogs from "./pages/ErrorLogs";
import ErrorAnalytics from "./pages/ErrorAnalytics";
import TimelineDemo from "./pages/TimelineDemo";
import WebsiteSettings from "./pages/WebsiteSettings";
import NewsEvents from "./pages/NewsEvents";
import EventRegistrations from "./pages/EventRegistrations";
import EventRegistrationManage from "./pages/EventRegistrationManage";
import EventRegisterPage from "./pages/site/EventRegisterPage";
import Brochures from "./pages/Brochures";
import Partners from "./pages/Partners";
import Banners from "./pages/Banners";
import WebsiteFAQs from "./pages/WebsiteFAQs";
import WebsiteGallery from "./pages/WebsiteGallery";
import WebsiteVideos from "./pages/WebsiteVideos";
import WebsiteBlogs from "./pages/WebsiteBlogs";
import WebsiteMedia from "./pages/WebsiteMedia";
import WebsiteTestimonials from "./pages/WebsiteTestimonials";
import WebsitePopup from "./pages/WebsitePopup";
import WebsiteContactMessages from "./pages/WebsiteContactMessages";
import WebsiteVolunteers from "./pages/WebsiteVolunteers";
import WebsitePages from "./pages/WebsitePages";
import WebsitePageBuilder from "./pages/WebsitePageBuilder";
import WebsiteProjectPages from "./pages/WebsiteProjectPages";
import WebsiteSchemePages from "./pages/WebsiteSchemePages";
import WebsiteSchemePageBuilder from "./pages/WebsiteSchemePageBuilder";
import WebsiteDonatePageBuilder from "./pages/WebsiteDonatePageBuilder";
import WebsiteSponsorCases from "./pages/WebsiteSponsorCases";
import WebsiteProjectPageBuilder from "./pages/WebsiteProjectPageBuilder";
import FormBuilder from "./pages/FormBuilder";
import ApplicationConsolidation from "./pages/ApplicationConsolidation";
import ConsolidatedReports from "./pages/ConsolidatedReports";
import AdminReports from "./pages/AdminReports";
import AdminReportFormBuilder from "./pages/AdminReportFormBuilder";
import AdminReportFill from "./pages/AdminReportFill";
import Tasks from "./pages/Tasks";
import TaskDetail from "./pages/TaskDetail";
import ProgramReports from "./pages/ProgramReports";
import Profile from "./pages/Profile";
import GlobalAdmin from "./pages/GlobalAdmin";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <FranchiseProvider>
        <AuthProvider>
          <CrossFranchiseProvider>
          <RBACProvider>
            <ConfigProvider>
              {/* Admin tool: styled as part of the signed-in app. */}
              <AppSurface>
                <CommandPalette />
              </AppSurface>
              <Routes>
            <Route path="/" element={<SiteHome />} />
            <Route path="/home-legacy" element={<Index />} />
            <Route path="/gallery" element={<GalleryListPage />} />
            <Route path="/gallery/:id" element={<GalleryAlbumPage />} />
            <Route path="/blog/:slug" element={<BlogDetailPage />} />
            <Route path="/blogs" element={<BlogListPage />} />
            <Route path="/events" element={<NewsListPage />} />
            <Route path="/events/:id" element={<NewsDetailPage />} />
            <Route path="/events/:eventId/register" element={<EventRegisterPage />} />
            {/* News & Events became Events: old links (shared posts, saved menus) still work */}
            <Route path="/news" element={<Navigate to="/events" replace />} />
            <Route path="/news/:id" element={<OldNewsRedirect />} />
            <Route path="/videos" element={<VideosListPage />} />
            <Route path="/media" element={<MediaListPage />} />
            <Route path="/projects-hub" element={<ProjectsListPage />} />
            <Route path="/projects-hub/:slug" element={<ProjectDetailPage />} />
            <Route path="/projects-hub/:slug/locations/:locationSlug" element={<ProjectLocationPage />} />
            <Route path="/schemes" element={<SchemesListPage />} />
            <Route path="/schemes/:slug" element={<SchemeDetailPage />} />
            <Route path="/p/:slug" element={<SitePageView />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
            <Route path="/refund-and-cancellation-policy" element={<RefundPolicy />} />
            <Route path="/donate" element={<DonatePage />} />
            <Route path="/donate/status" element={<DonationStatus />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/login" element={<Login />} />
            <Route path="/beneficiary-login" element={<BeneficiaryLogin />} />
            <Route path="/public-schemes" element={<PublicSchemes />} />
            <Route path="/download" element={<DownloadsPage />} />

            {/* Beneficiary Routes */}
            <Route path="/beneficiary/profile-completion" element={<BeneficiaryAuthGuard requireVerification={false}><BeneficiaryProfileCompletion /></BeneficiaryAuthGuard>} />
            <Route path="/beneficiary/dashboard" element={<BeneficiaryAuthGuard><BeneficiaryDashboard /></BeneficiaryAuthGuard>} />
            <Route path="/beneficiary/schemes" element={<BeneficiaryAuthGuard><BeneficiarySchemes /></BeneficiaryAuthGuard>} />
            <Route path="/beneficiary/apply/:schemeId" element={<BeneficiaryAuthGuard><BeneficiaryApplication /></BeneficiaryAuthGuard>} />
            {/* Renewal flow navigates to /beneficiary/apply?renew=<id> (no scheme segment) */}
            <Route path="/beneficiary/apply" element={<BeneficiaryAuthGuard><BeneficiaryApplication /></BeneficiaryAuthGuard>} />
            {/* "View my applications" — the dashboard's default tab lists the user's applications */}
            <Route path="/beneficiary/applications" element={<Navigate to="/beneficiary/dashboard" replace />} />
            <Route path="/beneficiary/track/:id" element={<BeneficiaryAuthGuard><ApplicationTracking /></BeneficiaryAuthGuard>} />
            <Route path="/beneficiary/coordinators" element={<BeneficiaryAuthGuard><BeneficiaryCoordinators /></BeneficiaryAuthGuard>} />

            {/* Admin Routes - Protected */}
            <Route path="/dashboard" element={<AuthGuard><Layout><Dashboard /></Layout></AuthGuard>} />
            <Route path="/area-president-dashboard" element={<AuthGuard><Layout><AreaPresidentDashboard /></Layout></AuthGuard>} />
            <Route path="/admin-hierarchy" element={<AuthGuard><Layout><AdminHierarchy /></Layout></AuthGuard>} />
            <Route path="/projects" element={<AuthGuard><Layout><Projects /></Layout></AuthGuard>} />
            <Route path="/scheme-management" element={<AuthGuard><Layout><Schemes /></Layout></AuthGuard>} />
            <Route path="/applications" element={<AuthGuard><Layout><Applications /></Layout></AuthGuard>} />
            <Route path="/applications/consolidation" element={<AuthGuard><Layout><ApplicationConsolidation /></Layout></AuthGuard>} />
            <Route path="/reports/consolidated" element={<AuthGuard><Layout><ConsolidatedReports /></Layout></AuthGuard>} />
            <Route path="/form-builder" element={<AuthGuard><Layout><FormBuilder /></Layout></AuthGuard>} />
            <Route path="/admin-reports" element={<AuthGuard><Layout><AdminReports /></Layout></AuthGuard>} />
            <Route path="/admin-reports/form-builder" element={<AuthGuard><Layout><AdminReportFormBuilder /></Layout></AuthGuard>} />
            <Route path="/admin-reports/fill" element={<AuthGuard><Layout><AdminReportFill /></Layout></AuthGuard>} />
            <Route path="/tasks" element={<AuthGuard><Layout><Tasks /></Layout></AuthGuard>} />
            <Route path="/tasks/:id" element={<AuthGuard><Layout><TaskDetail /></Layout></AuthGuard>} />
            <Route path="/program-reports" element={<AuthGuard><Layout><ProgramReports /></Layout></AuthGuard>} />
            <Route path="/applications/all" element={<AuthGuard><Layout><AllApplications /></Layout></AuthGuard>} />
            <Route path="/applications/pending" element={<AuthGuard><Layout><PendingApplications /></Layout></AuthGuard>} />
            <Route path="/applications/under-review" element={<AuthGuard><Layout><UnderReviewApplications /></Layout></AuthGuard>} />
            <Route path="/applications/field-verification" element={<AuthGuard><Layout><FieldVerificationApplications /></Layout></AuthGuard>} />
            <Route path="/applications/interview-scheduled" element={<AuthGuard><Layout><InterviewScheduledApplications /></Layout></AuthGuard>} />
            <Route path="/applications/approved" element={<AuthGuard><Layout><ApprovedApplications /></Layout></AuthGuard>} />
            <Route path="/applications/rejected" element={<AuthGuard><Layout><RejectedApplications /></Layout></AuthGuard>} />
            <Route path="/applications/on-hold" element={<AuthGuard><Layout><OnHoldApplications /></Layout></AuthGuard>} />
            <Route path="/applications/completed" element={<AuthGuard><Layout><CompletedApplications /></Layout></AuthGuard>} />
            <Route path="/upcoming-interviews" element={<AuthGuard><Layout><InterviewScheduledApplications /></Layout></AuthGuard>} />
            <Route path="/committee-approval" element={<AuthGuard><Layout><CommitteeApproval /></Layout></AuthGuard>} />
            <Route path="/beneficiaries" element={<AuthGuard><Layout><Beneficiaries /></Layout></AuthGuard>} />
            <Route path="/payment-tracking" element={<AuthGuard><Layout><BeneficiaryPayments /></Layout></AuthGuard>} />
            <Route path="/payment-tracking/all" element={<AuthGuard><Layout><AllPayments /></Layout></AuthGuard>} />
            <Route path="/payment-tracking/overdue" element={<AuthGuard><Layout><OverduePayments /></Layout></AuthGuard>} />
            <Route path="/payment-tracking/due-soon" element={<AuthGuard><Layout><DueSoonPayments /></Layout></AuthGuard>} />
            <Route path="/payment-tracking/upcoming" element={<AuthGuard><Layout><UpcomingPayments /></Layout></AuthGuard>} />
            <Route path="/payment-tracking/processing" element={<AuthGuard><Layout><ProcessingPayments /></Layout></AuthGuard>} />
            <Route path="/payment-tracking/completed" element={<AuthGuard><Layout><CompletedPayments /></Layout></AuthGuard>} />

            {/* Receipts */}
            <Route path="/fund-distribution" element={<AuthGuard><Layout><FundDistribution /></Layout></AuthGuard>} />
            <Route path="/receipts" element={<AuthGuard><Layout><Receipts /></Layout></AuthGuard>} />
            
            {/* Recurring Payments Routes */}
            <Route path="/recurring-payments" element={<AuthGuard><Layout><RecurringPaymentsDashboard /></Layout></AuthGuard>} />
            <Route path="/recurring-payments/dashboard" element={<AuthGuard><Layout><RecurringPaymentsDashboard /></Layout></AuthGuard>} />
            <Route path="/recurring-payments/schedule" element={<AuthGuard><Layout><ScheduleOverview /></Layout></AuthGuard>} />
            <Route path="/recurring-payments/schedule/:applicationId" element={<AuthGuard><Layout><PaymentScheduleView /></Layout></AuthGuard>} />
            <Route path="/recurring-payments/forecast" element={<AuthGuard><Layout><BudgetForecastPage /></Layout></AuthGuard>} />
            
            {/* Donor Routes */}
            <Route path="/donors" element={<AuthGuard><Layout><Donors /></Layout></AuthGuard>} />
            <Route path="/donors/all" element={<AuthGuard><Layout><AllDonors /></Layout></AuthGuard>} />
            <Route path="/donors/donations" element={<AuthGuard><Layout><Donations /></Layout></AuthGuard>} />
            <Route path="/donors/history" element={<AuthGuard><Layout><DonationHistory /></Layout></AuthGuard>} />
            <Route path="/donors/followups" element={<AuthGuard><Layout><FollowUpDashboard /></Layout></AuthGuard>} />
            <Route path="/budget" element={<AuthGuard><Layout><Budget /></Layout></AuthGuard>} />
            <Route path="/locations" element={<AuthGuard><Layout><Locations /></Layout></AuthGuard>} />
            <Route path="/locations/districts" element={<AuthGuard><Layout><Districts /></Layout></AuthGuard>} />
            <Route path="/locations/areas" element={<AuthGuard><Layout><Areas /></Layout></AuthGuard>} />
            <Route path="/locations/units" element={<AuthGuard><Layout><Units /></Layout></AuthGuard>} />
            <Route path="/users" element={<AuthGuard><Layout><UserManagement /></Layout></AuthGuard>} />
            <Route path="/roles" element={<AuthGuard><Layout><RoleManagement /></Layout></AuthGuard>} />

            <Route path="/communications" element={<AuthGuard><Layout><Communications /></Layout></AuthGuard>} />
            <Route path="/notifications" element={<AuthGuard><Layout><Notifications /></Layout></AuthGuard>} />
            <Route path="/downloads" element={<AuthGuard><Layout><Downloads /></Layout></AuthGuard>} />
            <Route path="/settings" element={<AuthGuard><Layout><Settings /></Layout></AuthGuard>} />
            <Route path="/profile" element={<AuthGuard><Layout><Profile /></Layout></AuthGuard>} />
            <Route path="/activity-logs" element={<AuthGuard><Layout><ActivityLogs /></Layout></AuthGuard>} />
            <Route path="/activity-logs/analytics" element={<AuthGuard><Layout><ActivityLogAnalytics /></Layout></AuthGuard>} />
            <Route path="/activity-logs/user-activity" element={<AuthGuard><Layout><UserActivity /></Layout></AuthGuard>} />
            <Route path="/activity-logs/security-events" element={<AuthGuard><Layout><SecurityEvents /></Layout></AuthGuard>} />
            <Route path="/activity-logs/system-events" element={<AuthGuard><Layout><SystemEvents /></Layout></AuthGuard>} />
            
            {/* Login Logs Routes */}
            <Route path="/login-logs" element={<AuthGuard><Layout><LoginLogs /></Layout></AuthGuard>} />
            <Route path="/login-logs/analytics" element={<AuthGuard><Layout><LoginAnalytics /></Layout></AuthGuard>} />
            <Route path="/login-logs/suspicious" element={<AuthGuard><Layout><SuspiciousActivity /></Layout></AuthGuard>} />
            
            {/* Error Logs Routes */}
            <Route path="/error-logs" element={<AuthGuard><Layout><ErrorLogs /></Layout></AuthGuard>} />
            <Route path="/error-logs/analytics" element={<AuthGuard><Layout><ErrorAnalytics /></Layout></AuthGuard>} />
            
            <Route path="/timeline-demo" element={<AuthGuard><Layout><TimelineDemo /></Layout></AuthGuard>} />
            
            {/* Website Management Routes */}
            <Route path="/website-settings" element={<AuthGuard><Layout><WebsiteSettings /></Layout></AuthGuard>} />
            <Route path="/website-pages" element={<AuthGuard><Layout><WebsitePages /></Layout></AuthGuard>} />
            <Route path="/website-pages/new" element={<AuthGuard><Layout><WebsitePageBuilder /></Layout></AuthGuard>} />
            <Route path="/website-pages/:id" element={<AuthGuard><Layout><WebsitePageBuilder /></Layout></AuthGuard>} />
            <Route path="/website-project-pages" element={<AuthGuard><Layout><WebsiteProjectPages /></Layout></AuthGuard>} />
            <Route path="/website-project-pages/:projectId" element={<AuthGuard><Layout><WebsiteProjectPageBuilder /></Layout></AuthGuard>} />
            <Route path="/website-scheme-pages" element={<AuthGuard><Layout><WebsiteSchemePages /></Layout></AuthGuard>} />
            <Route path="/website-scheme-pages/:schemeId" element={<AuthGuard><Layout><WebsiteSchemePageBuilder /></Layout></AuthGuard>} />
            <Route path="/website-donate-page" element={<AuthGuard><Layout><WebsiteDonatePageBuilder /></Layout></AuthGuard>} />
            <Route path="/website-sponsor-cases" element={<AuthGuard><Layout><WebsiteSponsorCases /></Layout></AuthGuard>} />
            <Route path="/banners" element={<AuthGuard><Layout><Banners /></Layout></AuthGuard>} />
            <Route path="/news-events" element={<AuthGuard><Layout><NewsEvents /></Layout></AuthGuard>} />
            <Route path="/event-registrations" element={<AuthGuard><Layout><EventRegistrations /></Layout></AuthGuard>} />
            <Route path="/event-registrations/:id" element={<AuthGuard><Layout><EventRegistrationManage /></Layout></AuthGuard>} />
            <Route path="/brochures" element={<AuthGuard><Layout><Brochures /></Layout></AuthGuard>} />
            <Route path="/partners" element={<AuthGuard><Layout><Partners /></Layout></AuthGuard>} />
            <Route path="/website-faqs" element={<AuthGuard><Layout><WebsiteFAQs /></Layout></AuthGuard>} />
            <Route path="/website-gallery" element={<AuthGuard><Layout><WebsiteGallery /></Layout></AuthGuard>} />
            <Route path="/website-videos" element={<AuthGuard><Layout><WebsiteVideos /></Layout></AuthGuard>} />
            <Route path="/website-blogs" element={<AuthGuard><Layout><WebsiteBlogs /></Layout></AuthGuard>} />
            <Route path="/website-popup" element={<AuthGuard><Layout><WebsitePopup /></Layout></AuthGuard>} />
            <Route path="/website-media" element={<AuthGuard><Layout><WebsiteMedia /></Layout></AuthGuard>} />
            <Route path="/website-testimonials" element={<AuthGuard><Layout><WebsiteTestimonials /></Layout></AuthGuard>} />
            <Route path="/website-messages" element={<AuthGuard><Layout><WebsiteContactMessages /></Layout></AuthGuard>} />
            <Route path="/website-volunteers" element={<AuthGuard><Layout><WebsiteVolunteers /></Layout></AuthGuard>} />
            
            {/* Global Super Admin — standalone, no Layout */}
            <Route path="/global-admin" element={<AuthGuard><GlobalAdmin /></AuthGuard>} />

            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
            </Routes>
            </ConfigProvider>
          </RBACProvider>
          </CrossFranchiseProvider>
        </AuthProvider>
        </FranchiseProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
