import { useState, useEffect, useCallback } from "react";
import { ReportsModal } from "@/components/modals/ReportsModal";
import { Eye, PauseCircle, FileText, Loader2, Grid, List, Filter , AlertTriangle } from "lucide-react";
import { useRBAC } from "@/hooks/useRBAC";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApplicationDetailModal } from "@/components/modals/ApplicationDetailModal";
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
import { formatWorkflowStatus } from "@/components/applications/ApplicationWorkflowActions";

interface Application {
  _id: string;
  applicationNumber: string;
  beneficiary: { _id: string; name: string; phone: string; };
  scheme: { _id: string; name: string; code: string; };
  project?: { _id: string; name: string; code: string; };
  status: string;
  requestedAmount: number;
  district: { _id: string; name: string; code: string; };
  area: { _id: string; name: string; code: string; };
  unit: { _id: string; name: string; code: string; };
  createdAt: string;
  submittedAt?: string;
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
  hold?: {
    reason?: string;
    heldBy?: { _id: string; name: string } | null;
    heldByRole?: string;
    heldAt?: string;
    previousStatus?: string;
    previousStage?: string;
  };
}

export default function OnHoldApplications() {
  const { user } = useAuth();
  const { hasAnyPermission } = useRBAC();
  
  const filterHook = useApplicationFilters('on_hold');
  const { exportCSV, exportPDF, printData, exporting } = useExport({
    apiCall: (params) => applications.export(params),
    filenamePrefix: 'applications',
    pdfTitle: 'On Hold Applications Report',
    pdfColumns: applicationExportColumns,
    getFilterParams: () => filterHook.getExportParams(),
  });
  
  const [applicationList, setApplicationList] = useState<Application[]>([]);
  const [selectedApp, setSelectedApp] = useState<Application | null>(null);
  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showReportsModal, setShowReportsModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ current: 1, pages: 1, total: 0, limit: 10 });
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('table');
  const [showFilters, setShowFilters] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const canViewApplications = hasAnyPermission(['applications.read.all', 'applications.read.regional', 'applications.read.own']);
  const hasAdminAccess = user && ['super_admin', 'state_admin', 'district_admin', 'area_admin', 'area_president', 'unit_admin', 'project_coordinator', 'scheme_coordinator'].includes(user.role);
  // Only area_admin, state_admin, and super_admin can review/approve applications
  const canReviewApplications = user && ['super_admin', 'state_admin'].includes(user.role);

  useEffect(() => {
    if (!hasAdminAccess) {
      setLoading(false);
      return;
    }

    const loadData = async () => {
      try {
        setLoading(true);
        const params = filterHook.getApiParams(filterHook.filters.currentPage, pagination.limit);
        const response = await applications.getAll(params);
        if (response.success) {
          setApplicationList(response.data.applications);
          setPagination(response.data.pagination);
        }
      } catch (error) {
        toast({ title: "Error", description: "Failed to load applications", variant: "destructive" });
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [
    hasAdminAccess,
    reloadKey,
    filterHook.filters.currentPage,
    filterHook.filters.searchTerm,
    filterHook.filters.statusFilter,
    filterHook.filters.projectFilter,
    filterHook.filters.districtFilter,
    filterHook.filters.areaFilter,
    filterHook.filters.schemeFilter,
    filterHook.filters.formFilters,
    filterHook.filters.formRules,
    filterHook.filters.unitFilter,
    filterHook.filters.fromDate,
    filterHook.filters.toDate,
    filterHook.filters.quickDateFilter,
    filterHook.filters.scoreFilter,
    pagination.limit,
  ]);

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

  const handleViewApplication = (app: Application) => {
    setSelectedApplicationId(app._id);
    setShowDetailModal(true);
  };

  return (
    <div className="space-y-6">
      <ApplicationDetailModal 
        isOpen={showDetailModal} 
        applicationId={selectedApplicationId}
        onClose={() => {
          setShowDetailModal(false);
          setSelectedApplicationId(null);
        }}
        onActionComplete={() => setReloadKey((k) => k + 1)}
        canApprove={!!canReviewApplications}
      />
      
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-bold">On Hold Applications</h1>
          <p className="text-muted-foreground mt-1">Applications paused with a reason. Open one to release it.</p>
        </div>
        <div className="flex items-center gap-2">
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
            <div className="flex items-center justify-center py-8"><Loader2 className="h-8 w-8 animate-spin" /><span className="ml-2">Loading...</span></div>
          ) : applicationList.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">No applications on hold</p>
          ) : viewMode === 'cards' ? (
            <div className="space-y-4">
              {applicationList.map((app) => (
                <div key={app._id} className="border rounded-lg p-4 hover:shadow-elegant transition-shadow">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-2 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold">{getApplicationDisplay(app).beneficiaryName}</h3>
                        <Badge variant="outline" className="text-xs">{app.applicationNumber}</Badge>
                          {app.duplicateInfo?.isDuplicate && (
                            <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-300 text-xs flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3" />
                              Duplicate Detected
                            </Badge>
                          )}
                        <div className="text-sm text-muted-foreground"><span className="font-medium">Requested Amount:</span> ₹{app.requestedAmount.toLocaleString()}</div>
                      </div>
                      <div className="grid md:grid-cols-2 gap-2 text-sm text-muted-foreground">
                        <div><span className="font-medium">Scheme:</span> {getApplicationDisplay(app).schemeName}</div>
                        <div><span className="font-medium">Project:</span> {getApplicationDisplay(app).projectName}</div>
                        <div><span className="font-medium">District:</span> {getApplicationDisplay(app).districtName}</div>
                        <div><span className="font-medium">Area:</span> {getApplicationDisplay(app).areaName}</div>
                        <div><span className="font-medium">Applied:</span> {new Date(app.submittedAt || app.createdAt).toLocaleDateString()}</div>
                        <div><span className="font-medium">Phone:</span> {getApplicationDisplay(app).beneficiaryPhone}</div>
                      </div>
                      {app.hold?.reason && (
                        <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
                          <span className="font-medium">Hold reason:</span> {app.hold.reason}
                          <div className="text-xs text-amber-800 mt-1">
                            {app.hold.heldBy?.name ? `By ${app.hold.heldBy.name}` : 'Held'}
                            {app.hold.heldAt ? ` · ${new Date(app.hold.heldAt).toLocaleString()}` : ''}
                            {app.hold.previousStatus ? ` · was ${formatWorkflowStatus(app.hold.previousStatus)}` : ''}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-2 items-end">
                      <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-300"><PauseCircle className="mr-1 h-3 w-3" />ON HOLD</Badge>
                      <div className="flex flex-col gap-2 w-full">
                        <Button variant="outline" size="sm" onClick={() => handleViewApplication(app)} className="w-full"><Eye className="mr-2 h-4 w-4" />View</Button>
                        <Button variant="secondary" size="sm" onClick={() => { setSelectedApp(app); setShowReportsModal(true); }} className="w-full"><FileText className="mr-2 h-4 w-4" />Reports</Button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Applicant</TableHead>
                  <TableHead>Application #</TableHead>
                  <TableHead>Scheme</TableHead>
                  <TableHead>Hold Reason</TableHead>
                  <TableHead>Held By</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {applicationList.map((app) => (
                  <TableRow key={app._id}>
                    <TableCell>
                      <div>
                        <div className="font-medium">{getApplicationDisplay(app).beneficiaryName}</div>
                        <div className="text-sm text-muted-foreground">{getApplicationDisplay(app).beneficiaryPhone}</div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-mono text-sm">{app.applicationNumber}</div>
                      <div className="text-xs text-muted-foreground">{new Date(app.submittedAt || app.createdAt).toLocaleDateString()}</div>
                      <div className="text-sm font-medium mt-1">₹{app.requestedAmount.toLocaleString()}</div>
                    </TableCell>
                    <TableCell>{getApplicationDisplay(app).schemeName}</TableCell>
                    <TableCell className="max-w-[260px]">
                      <div className="text-sm whitespace-pre-wrap break-words">{app.hold?.reason || '—'}</div>
                      {app.hold?.previousStatus && (
                        <div className="text-xs text-muted-foreground mt-1">Was {formatWorkflowStatus(app.hold.previousStatus)}{app.hold.previousStage ? ` · ${app.hold.previousStage}` : ''}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">{app.hold?.heldBy?.name || '—'}</div>
                      {app.hold?.heldByRole && <div className="text-xs text-muted-foreground">{formatWorkflowStatus(app.hold.heldByRole)}</div>}
                      {app.hold?.heldAt && <div className="text-xs text-muted-foreground">{new Date(app.hold.heldAt).toLocaleDateString()}</div>}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">
                        <div>{getApplicationDisplay(app).districtName}</div>
                        <div className="text-muted-foreground">{getApplicationDisplay(app).areaName}</div>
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
                        <Button variant="outline" size="sm" onClick={() => handleViewApplication(app)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => { setSelectedApp(app); setShowReportsModal(true); }}>
                          <FileText className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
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
        <ReportsModal isOpen={showReportsModal} onClose={() => { setShowReportsModal(false); setSelectedApp(null); }} applicationId={selectedApp.applicationNumber} applicantName={getApplicationDisplay(selectedApp).beneficiaryName} />
      )}
    </div>
  );
}
