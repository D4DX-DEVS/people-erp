import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { ShortlistModal } from "@/components/modals/ShortlistModal";
import { ReportsModal } from "@/components/modals/ReportsModal";
import { Eye, CheckCircle, XCircle, Clock, CalendarIcon, FileText, Loader2, UserCheck, Grid, List, Filter, AlertTriangle, FileSpreadsheet } from "lucide-react";
import { useRBAC } from "@/hooks/useRBAC";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApplicationViewModal } from "@/components/modals/ApplicationViewModal";
import { ApplicationDetailModal } from "@/components/modals/ApplicationDetailModal";
import { TransferApplicationButton } from "@/components/applications/TransferApplicationButton";
import { ApplicationExportDialog } from "@/components/applications/ApplicationExportDialog";
import { GenericFilters } from "@/components/filters/GenericFilters";
import { FormQuestionFilters } from "@/components/filters/FormQuestionFilters";
import { ApplicationScoreFilter } from "@/components/filters/ApplicationScoreFilter";
import { useApplicationFilters } from "@/hooks/useApplicationFilters";
import { useExport } from '@/hooks/useExport';
import ExportButton from '@/components/common/ExportButton';
import { applicationExportColumns } from '@/utils/exportColumns';
import { toast } from "@/hooks/use-toast";
import { TablePagination } from "@/components/ui/pagination";
import { applications } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { getApplicationDisplay } from "@/utils/applicationDisplay";

interface Application {
  _id: string;
  applicationNumber: string;
  beneficiary?: { _id: string; name?: string | null; phone?: string | null; } | null;
  scheme?: { 
    _id: string; 
    name?: string | null; 
    code: string; 
    requiresInterview?: boolean;
    applicationSettings?: {
      requiresInterview?: boolean;
    };
  } | null;
  project?: { _id: string; name?: string | null; code: string; } | null;
  status: string;
  requestedAmount: number;
  approvedAmount?: number;
  state?: { _id: string; name?: string | null; code: string; } | null;
  district?: { _id: string; name?: string | null; code: string; } | null;
  area?: { _id: string; name?: string | null; code: string; } | null;
  unit?: { _id: string; name?: string | null; code: string; } | null;
  createdAt: string;
  submittedAt?: string;
  updatedAt: string;
  interview?: any;
  eligibilityScore?: {
    totalPoints: number;
    maxPoints: number;
    percentage: number;
    meetsThreshold: boolean;
    autoRejected: boolean;
  };
  duplicateInfo?: {
    isDuplicate: boolean;
    matchedFields?: Array<{ fieldType: string; fieldLabel: string }>;
    checkedAt?: string;
  };
}

const statusConfig = {
  draft: { color: "bg-amber-500/10 text-amber-600 border-amber-500/20", icon: FileText },
  pending: { color: "bg-warning/10 text-warning border-warning/20", icon: Clock },
  under_review: { color: "bg-info/10 text-info border-info/20", icon: Eye },
  field_verification: { color: "bg-blue-500/10 text-blue-500 border-blue-500/20", icon: FileText },
  interview_scheduled: { color: "bg-purple-500/10 text-purple-500 border-purple-500/20", icon: CalendarIcon },
  interview_completed: { color: "bg-indigo-500/10 text-indigo-500 border-indigo-500/20", icon: CheckCircle },
  approved: { color: "bg-success/10 text-success border-success/20", icon: CheckCircle },
  rejected: { color: "bg-destructive/10 text-destructive border-destructive/20", icon: XCircle },
  on_hold: { color: "bg-orange-500/10 text-orange-500 border-orange-500/20", icon: Clock },
  cancelled: { color: "bg-gray-500/10 text-gray-500 border-gray-500/20", icon: XCircle },
  disbursed: { color: "bg-green-600/10 text-green-600 border-green-600/20", icon: CheckCircle },
  completed: { color: "bg-success/10 text-success border-success/20", icon: CheckCircle },
};

export default function AllApplications() {
  const { user } = useAuth();
  const { hasAnyPermission, hasPermission } = useRBAC();
  
  // Use the reusable filter hook
  const filterHook = useApplicationFilters();
  const { exportCSV, exportPDF, printData, exporting } = useExport({
    apiCall: (params) => applications.export(params),
    filenamePrefix: 'applications',
    pdfTitle: 'Applications Report',
    pdfColumns: applicationExportColumns,
    getFilterParams: () => filterHook.getExportParams(),
  });
  
  const [applicationList, setApplicationList] = useState<Application[]>([]);
  const [selectedApp, setSelectedApp] = useState<Application | null>(null);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null);
  const [showShortlistModal, setShowShortlistModal] = useState(false);
  const [showReportsModal, setShowReportsModal] = useState(false);
  const [modalMode, setModalMode] = useState<"view" | "approve" | "reject">("view");
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ current: 1, pages: 1, total: 0, limit: 10 });
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('table');
  const [showFilters, setShowFilters] = useState(false);
  const [showExcelExport, setShowExcelExport] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0); // Force refresh trigger
  const [searchParams, setSearchParams] = useSearchParams();

  const canViewApplications = hasAnyPermission(['applications.read.all', 'applications.read.regional', 'applications.read.own']);
  const canApproveApplications = hasPermission('applications.approve');
  const hasAdminAccess = user && ['super_admin', 'state_admin', 'district_admin', 'area_admin', 'area_president', 'unit_admin', 'project_coordinator', 'scheme_coordinator'].includes(user.role);
  
  // Only state_admin and super_admin can review/approve applications
  const canReviewApplications = user && ['super_admin', 'state_admin'].includes(user.role);
  // Interview access follows the same RBAC permissions the API enforces
  // (interviews.schedule / interviews.update), so granting a role those
  // permissions is enough — no role list to keep in sync here.
  const canScheduleInterviews = hasPermission('interviews.schedule');
  const canRescheduleInterviews = hasPermission('interviews.update');

  useEffect(() => {
    if (!hasAdminAccess) {
      setLoading(false);
      return;
    }

    const loadApplications = async () => {
      try {
        setLoading(true);
        const params = filterHook.getApiParams(filterHook.filters.currentPage, pagination.limit);
        
        const response = await applications.getAll(params);
        
        if (response.success) {
          setApplicationList(response.data.applications);
          setPagination(response.data.pagination);
        } else {
          toast({
            title: "Error",
            description: response.message || "Failed to load applications",
            variant: "destructive",
          });
        }
      } catch (error) {
        console.error('Error loading applications:', error);
        toast({
          title: "Error",
          description: error instanceof Error ? error.message : "Failed to load applications",
          variant: "destructive",
        });
      } finally {
        setLoading(false);
      }
    };

    loadApplications();
  }, [
    hasAdminAccess,
    filterHook.filters.currentPage,
    filterHook.filters.searchTerm,
    filterHook.filters.statusFilter,
    filterHook.filters.projectFilter,
    filterHook.filters.districtFilter,
    filterHook.filters.areaFilter,
    filterHook.filters.unitFilter,
    filterHook.filters.schemeFilter,
    filterHook.filters.formFilters,
    filterHook.filters.formRules,
    filterHook.filters.fromDate,
    filterHook.filters.toDate,
    filterHook.filters.quickDateFilter,
    filterHook.filters.scoreFilter,
    pagination.limit,
    refreshKey, // Add refreshKey to trigger re-fetch
  ]);

  // Deep link support: /applications/all?application=<id> opens that application's
  // detail modal directly, so dashboards can land on the actionable view.
  const deepLinkApplicationId = searchParams.get('application');
  useEffect(() => {
    if (deepLinkApplicationId) {
      setSelectedApplicationId(deepLinkApplicationId);
      setShowDetailModal(true);
    }
  }, [deepLinkApplicationId]);

  if (!canViewApplications) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <h3 className="text-lg font-semibold mb-2">Access Denied</h3>
          <p className="text-muted-foreground">You don't have permission to view applications.</p>
        </div>
      </div>
    );
  }

  const handleViewApplication = (app: Application, mode: "view" | "approve" | "reject" = "view") => {
    setSelectedApp(app);
    setModalMode(mode);
    setShowViewModal(true);
  };

  const handleApprove = async (id: string, remarks: string, _distributionTimeline?: any[], _forwardToCommittee?: boolean, _interviewReport?: string, _isRecurring?: boolean, _recurringConfig?: any, approvedAmountFromModal?: number) => {
    try {
      await applications.approve(id, { approvedAmount: approvedAmountFromModal || selectedApp?.requestedAmount, comments: remarks });
      // request() throws on non-2xx, so reaching here means success
      setRefreshKey(prev => prev + 1);
      toast({ title: "Application Approved", description: `Application ${id} has been approved successfully.` });
    } catch (error) {
      toast({ title: "Error", description: "Failed to approve application", variant: "destructive" });
    }
  };

  const handleReject = async (id: string, remarks: string) => {
    try {
      await applications.review(id, { status: 'rejected', comments: remarks });
      // request() throws on non-2xx, so reaching here means success
      setRefreshKey(prev => prev + 1);
      toast({ title: "Application Rejected", description: `Application ${id} has been rejected.`, variant: "destructive" });
    } catch (error) {
      toast({ title: "Error", description: "Failed to reject application", variant: "destructive" });
    }
  };

  const handleApplicationActionComplete = () => {
    // Force refresh by updating refreshKey
    setRefreshKey(prev => prev + 1);
  };

  const getActionButton = (app: Application, isTableView: boolean = false) => {
    // Every branch below gates itself on the interview permission it needs, so
    // there is no blanket role check here — that one used to hide the interview
    // buttons from any role outside super_admin / state_admin.
    const hasInterviewScheduled = app.interview?.scheduledDate != null;
    const terminalStatuses = ['approved', 'rejected', 'completed', 'disbursed', 'cancelled'];

    // No action buttons for terminal states
    if (terminalStatuses.includes(app.status)) {
      return null;
    }

    // Interview already scheduled — show Reschedule button
    if (hasInterviewScheduled || app.status === 'interview_scheduled') {
      if (!canRescheduleInterviews) return null;
      return isTableView ? (
        <Button variant="outline" size="sm" onClick={() => { setSelectedApp(app); setShowShortlistModal(true); }}>
          <CalendarIcon className="h-4 w-4" />
        </Button>
      ) : (
        <Button variant="outline" size="sm" onClick={() => { setSelectedApp(app); setShowShortlistModal(true); }} className="flex-1">
          <CalendarIcon className="mr-2 h-4 w-4" />Reschedule
        </Button>
      );
    }

    // Schedule interview
    if (['pending', 'under_review', 'field_verification', 'on_hold'].includes(app.status)) {
      if (!canScheduleInterviews) return null;
      return isTableView ? (
        <Button variant="outline" size="sm" onClick={() => { setSelectedApp(app); setShowShortlistModal(true); }}>
          <UserCheck className="h-4 w-4" />
        </Button>
      ) : (
        <Button variant="outline" size="sm" onClick={() => { setSelectedApp(app); setShowShortlistModal(true); }} className="flex-1">
          <UserCheck className="mr-2 h-4 w-4" />Schedule Interview
        </Button>
      );
    }

    return null;
  };

  return (
    <div className="space-y-6">
      <ApplicationExportDialog
        open={showExcelExport}
        onOpenChange={setShowExcelExport}
        filterParams={filterHook.getExportParams()}
        schemeId={filterHook.filters.schemeFilter !== "all" ? filterHook.filters.schemeFilter : null}
        filteredTotal={pagination.total}
      />
      <ApplicationViewModal open={showViewModal} onOpenChange={setShowViewModal} application={selectedApp} mode={modalMode} onApprove={handleApprove} onReject={handleReject} canApprove={!!canReviewApplications} />
      
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-bold">All Applications</h1>
          <p className="text-muted-foreground mt-1">View and manage all scheme applications</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setShowExcelExport(true)}>
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            Export Excel
          </Button>
          <ExportButton
            onExportCSV={() => exportCSV()}
            onExportPDF={() => exportPDF()}
            onPrint={() => printData()}
            exporting={exporting}
            extraItems={filterHook.filters.schemeFilter !== "all" ? [
              // One column per question of the selected scheme's form
              { label: "CSV with form answers", onClick: () => exportCSV({ includeAnswers: "true" }) },
            ] : []}
          />
          <div className="flex items-center border rounded-lg p-1">
            <Button variant={viewMode === 'cards' ? 'default' : 'ghost'} size="sm" onClick={() => setViewMode('cards')}>
              <Grid className="h-4 w-4" />
            </Button>
            <Button variant={viewMode === 'table' ? 'default' : 'ghost'} size="sm" onClick={() => setViewMode('table')}>
              <List className="h-4 w-4" />
            </Button>
          </div>
          <Button
            variant={showFilters ? "default" : "outline"}
            size="sm"
            onClick={() => setShowFilters(!showFilters)}
          >
            <Filter className="mr-2 h-4 w-4" />
            {showFilters ? "Hide Filters" : "Show Filters"}
          </Button>
        </div>
      </div>

      {showFilters && (
      <>
      <GenericFilters
        searchTerm={filterHook.filters.searchTerm}
        onSearchChange={filterHook.setSearchTerm}
        searchPlaceholder="Search by name or ID..."
        showStatusFilter={true}
        statusFilter={filterHook.filters.statusFilter}
        onStatusChange={filterHook.setStatusFilter}
        showProjectFilter={true}
        projectFilter={filterHook.filters.projectFilter}
        onProjectChange={filterHook.setProjectFilter}
        projectOptions={filterHook.dropdownOptions.projectOptions}
        showDistrictFilter={true}
        districtFilter={filterHook.filters.districtFilter}
        onDistrictChange={filterHook.setDistrictFilter}
        districtOptions={filterHook.dropdownOptions.districtOptions}
        showAreaFilter={true}
        areaFilter={filterHook.filters.areaFilter}
        onAreaChange={filterHook.setAreaFilter}
        areaOptions={filterHook.dropdownOptions.areaOptions}
        showUnitFilter={true}
        unitFilter={filterHook.filters.unitFilter}
        onUnitChange={filterHook.setUnitFilter}
        unitOptions={filterHook.dropdownOptions.unitOptions}
        showSchemeFilter={true}
        schemeFilter={filterHook.filters.schemeFilter}
        onSchemeChange={filterHook.setSchemeFilter}
        schemeOptions={filterHook.dropdownOptions.schemeOptions}
        customFilters={filterHook.formFilterFields}
        customFilterValues={filterHook.filters.formFilters}
        onCustomFilterChange={filterHook.setFormFilter}
        showGenderFilter={true}
        genderFilter={filterHook.filters.genderFilter}
        onGenderChange={filterHook.setGenderFilter}
        showDateFilters={true}
        fromDate={filterHook.filters.fromDate}
        onFromDateChange={filterHook.setFromDate}
        toDate={filterHook.filters.toDate}
        onToDateChange={filterHook.setToDate}
        showQuickDateFilter={true}
        quickDateFilter={filterHook.filters.quickDateFilter}
        onQuickDateFilterChange={filterHook.setQuickDateFilter}
        onClearFilters={filterHook.clearAllFilters}
      />
      <ApplicationScoreFilter value={filterHook.filters.scoreFilter} onChange={filterHook.setScoreFilter} />
      {filterHook.questionFields.length > 0 && (
        <FormQuestionFilters
          key={filterHook.filters.schemeFilter}
          questions={filterHook.questionFields}
          value={filterHook.filters.formRules}
          onApply={filterHook.setFormRules}
        />
      )}
      </>
      )}

      <Card>
        <CardContent className="p-6 pt-6">
          {loading ? (
            <div className="flex items-center justify-center py-8"><Loader2 className="h-8 w-8 animate-spin" /><span className="ml-2">Loading applications...</span></div>
          ) : applicationList.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">No applications found</p>
          ) : viewMode === 'cards' ? (
            <div className="space-y-4">
              {applicationList.map((app) => {
                const statusInfo = statusConfig[app.status as keyof typeof statusConfig] || statusConfig.pending;
                const StatusIcon = statusInfo.icon;
                const display = getApplicationDisplay(app);
                
                return (
                  <div key={app._id} className="border rounded-lg p-4 hover:shadow-elegant transition-shadow">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-2 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold">{display.beneficiaryName}</h3>
                          <Badge variant="outline" className="text-xs">{app.applicationNumber}</Badge>
                          {app.duplicateInfo?.isDuplicate && (
                            <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-300 text-xs flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3" />
                              Duplicate Detected
                            </Badge>
                          )}
                          <div className="text-sm text-muted-foreground"><span className="font-medium">Amount:</span> ₹{app.requestedAmount.toLocaleString()}</div>
                        </div>
                        <div className="grid md:grid-cols-2 gap-2 text-sm text-muted-foreground">
                          <div><span className="font-medium">Scheme:</span> {display.schemeName}</div>
                          <div><span className="font-medium">Project:</span> {display.projectName}</div>
                          <div><span className="font-medium">District:</span> {display.districtName}</div>
                          <div><span className="font-medium">Area:</span> {display.areaName}</div>
                          <div><span className="font-medium">Applied:</span> {new Date(app.submittedAt || app.createdAt).toLocaleDateString()}</div>
                          <div><span className="font-medium">Phone:</span> {display.beneficiaryPhone}</div>
                        </div>
                      </div>
                      <div className="flex flex-col gap-2 items-end">
                        <Badge variant="outline" className={statusInfo.color}>
                          <StatusIcon className="mr-1 h-3 w-3" />
                          {app.status.replace('_', ' ').toUpperCase()}
                        </Badge>
                        <div className="flex flex-col gap-2 w-full">
                          <div className="flex gap-2">
                            <Button 
                              variant="outline" 
                              size="sm" 
                              onClick={() => {
                                setSelectedApplicationId(app._id);
                                setShowDetailModal(true);
                              }} 
                              className="flex-1"
                            >
                              <Eye className="mr-2 h-4 w-4" />Details
                            </Button>
                            <TransferApplicationButton application={app} onTransferred={handleApplicationActionComplete} variant="default" />
                            {getActionButton(app)}
                          </div>
                          <Button variant="secondary" size="sm" onClick={() => { setSelectedApp(app); setShowReportsModal(true); }} className="w-full">
                            <FileText className="mr-2 h-4 w-4" />Reports
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Applicant</TableHead>
                  <TableHead>Application #</TableHead>
                  <TableHead>Scheme</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {applicationList.map((app) => {
                  const statusInfo = statusConfig[app.status as keyof typeof statusConfig] || statusConfig.pending;
                  const StatusIcon = statusInfo.icon;
                  const display = getApplicationDisplay(app);
                  
                  return (
                    <TableRow key={app._id}>
                      <TableCell>
                        <div>
                          <div className="font-medium">{display.beneficiaryName}</div>
                          <div className="text-sm text-muted-foreground">{display.beneficiaryPhone}</div>
                          <Badge variant="outline" className={`${statusInfo.color} mt-1`}>
                            <StatusIcon className="mr-1 h-3 w-3" />
                            {app.status.replace('_', ' ').toUpperCase()}
                          </Badge>
                          {app.duplicateInfo?.isDuplicate && (
                            <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-300 text-xs flex items-center gap-1 mt-1">
                              <AlertTriangle className="h-3 w-3" />
                              Duplicate
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-mono text-sm">{app.applicationNumber}</div>
                        <div className="text-xs text-muted-foreground">{new Date(app.submittedAt || app.createdAt).toLocaleDateString()}</div>
                        <div className="text-sm font-medium mt-1">₹{app.requestedAmount.toLocaleString()}</div>
                      </TableCell>
                      <TableCell>{display.schemeName}</TableCell>
                      <TableCell>{display.projectName}</TableCell>
                      <TableCell>
                        <div className="text-sm">
                          <div>{display.districtName}</div>
                          <div className="text-muted-foreground">{display.areaName}</div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {app.eligibilityScore && app.eligibilityScore.maxPoints > 0 ? (
                          <Badge variant="outline" className={`${
                            app.eligibilityScore.percentage >= 70 ? 'bg-green-50 text-green-700 border-green-200' :
                            app.eligibilityScore.percentage >= 40 ? 'bg-yellow-50 text-yellow-700 border-yellow-200' :
                            'bg-red-50 text-red-700 border-red-200'
                          }`}>
                            {app.eligibilityScore.percentage}%
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={() => {
                              setSelectedApplicationId(app._id);
                              setShowDetailModal(true);
                            }}
                            title="View Details"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => { setSelectedApp(app); setShowReportsModal(true); }} title="Reports">
                            <FileText className="h-4 w-4" />
                          </Button>
                          <TransferApplicationButton application={app} onTransferred={handleApplicationActionComplete} />
                          {getActionButton(app, true)}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </div>
          )}

          {pagination.pages > 1 && (
            <div className="mt-6">
              <TablePagination
                currentPage={filterHook.filters.currentPage}
                totalPages={pagination.pages}
                totalItems={pagination.total}
                itemsPerPage={pagination.limit}
                onPageChange={filterHook.setCurrentPage}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {selectedApp && (
        <>
          <ShortlistModal isOpen={showShortlistModal} onClose={() => { setShowShortlistModal(false); setSelectedApp(null); }} applicationId={selectedApp.applicationNumber} applicantName={getApplicationDisplay(selectedApp).beneficiaryName} mode={selectedApp.status === 'interview_scheduled' ? 'reschedule' : 'schedule'} existingInterview={selectedApp.status === 'interview_scheduled' ? selectedApp.interview : undefined} onSuccess={() => { setRefreshKey(prev => prev + 1); }} />
          <ReportsModal isOpen={showReportsModal} onClose={() => { setShowReportsModal(false); setSelectedApp(null); }} applicationId={selectedApp.applicationNumber} applicantName={getApplicationDisplay(selectedApp).beneficiaryName} />
        </>
      )}

      {/* Application Detail Modal */}
      <ApplicationDetailModal
        isOpen={showDetailModal}
        applicationId={selectedApplicationId}
        onClose={() => {
          setShowDetailModal(false);
          setSelectedApplicationId(null);
          if (searchParams.has('application')) {
            const next = new URLSearchParams(searchParams);
            next.delete('application');
            setSearchParams(next, { replace: true });
          }
        }}
        onActionComplete={handleApplicationActionComplete}
        canApprove={!!canReviewApplications}
      />
    </div>
  );
}
