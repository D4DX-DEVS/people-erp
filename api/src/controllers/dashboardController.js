const { Project, Scheme, Application, Payment, User, Beneficiary, RecurringPayment } = require('../models');
const ResponseHelper = require('../utils/responseHelper');
const { buildFranchiseReadFilter, buildFranchiseMatchStage, getWriteFranchiseId } = require('../utils/franchiseFilterHelper');
const { getUserRegionalFilter } = require('./applicationController');
const { isCoordinatorRole } = require('../utils/coordinatorScope');

// Matches no document — used to fail closed when a scoped admin has no
// resolvable scope, so they never fall back to franchise-wide totals.
const MATCH_NOTHING = { _id: { $exists: false } };

/**
 * Scope for the dashboard figures. Only a super admin sees the complete
 * franchise totals; every other admin sees the slice they actually work on —
 * the same slice the Applications list gives them:
 *   - state_admin            → whole franchise (their scope is the state)
 *   - district/area/unit     → applications & beneficiaries in their region(s)
 *   - scheme/project coord.  → applications of their assigned schemes/projects
 * Returns { unrestricted, appFilter, role }.
 */
function buildDashboardScope(req) {
  const role = req.userFranchise?.role || req.userRole || req.user.role;
  const adminScope = req.userFranchise?.adminScope || req.user.adminScope;
  if (req.user.isSuperAdmin || role === 'super_admin' || role === 'state_admin') {
    return { unrestricted: true, appFilter: {}, role };
  }
  const scopeFilter = getUserRegionalFilter({ role, adminScope });
  return {
    unrestricted: false,
    appFilter: Object.keys(scopeFilter).length > 0 ? scopeFilter : MATCH_NOTHING,
    role
  };
}

class DashboardController {
  /**
   * Get dashboard overview statistics
   * GET /api/dashboard/overview
   */
  async getOverview(req, res) {
    try {
      const user = req.user;
      const franchiseFilter = buildFranchiseReadFilter(req);
      const scope = buildDashboardScope(req);

      // Applications visible to this admin (region or assignment scoped)
      const locationFilter = { ...scope.appFilter, ...franchiseFilter };

      let totalProjects;
      let totalSchemes;
      let totalBeneficiaries;
      let beneficiaryFilter;

      if (scope.unrestricted) {
        beneficiaryFilter = { ...franchiseFilter };
        [totalProjects, totalSchemes, totalBeneficiaries] = await Promise.all([
          Project.countDocuments(franchiseFilter),
          Scheme.countDocuments(franchiseFilter),
          Beneficiary.countDocuments(beneficiaryFilter)
        ]);
      } else {
        const adminScope = req.userFranchise?.adminScope || req.user.adminScope || {};
        const [appProjectIds, appSchemeIds, appBeneficiaryIds] = await Promise.all([
          Application.distinct('project', locationFilter),
          Application.distinct('scheme', locationFilter),
          isCoordinatorRole(scope.role) ? Application.distinct('beneficiary', locationFilter) : Promise.resolve(null)
        ]);

        const idSet = (list) => new Set((list || []).filter(Boolean).map(id => id.toString()));
        const projectIds = idSet(appProjectIds);
        const schemeIds = idSet(appSchemeIds);

        if (scope.role === 'project_coordinator') {
          (adminScope.projects || []).forEach(id => id && projectIds.add(id.toString()));
          const assignedSchemes = await Scheme.distinct('_id', { ...franchiseFilter, project: { $in: [...projectIds] } });
          assignedSchemes.forEach(id => schemeIds.add(id.toString()));
        } else if (scope.role === 'scheme_coordinator') {
          (adminScope.schemes || []).forEach(id => id && schemeIds.add(id.toString()));
          const schemeProjects = await Scheme.distinct('project', { ...franchiseFilter, _id: { $in: [...schemeIds] } });
          schemeProjects.filter(Boolean).forEach(id => projectIds.add(id.toString()));
        } else {
          // Regional admins: also count projects explicitly targeting their region(s)
          const regionIds = [
            ...(adminScope.regions || []),
            adminScope.district, adminScope.area, adminScope.unit
          ].filter(Boolean).map(id => (id._id || id).toString());
          if (regionIds.length > 0) {
            const targeted = await Project.distinct('_id', { ...franchiseFilter, targetRegions: { $in: regionIds } });
            targeted.forEach(id => projectIds.add(id.toString()));
          }
        }

        // Coordinators: beneficiaries who applied to their schemes/projects.
        // Regional admins: beneficiaries living in their region(s).
        beneficiaryFilter = appBeneficiaryIds
          ? { ...franchiseFilter, _id: { $in: appBeneficiaryIds.filter(Boolean) } }
          : { ...scope.appFilter, ...franchiseFilter };

        [totalProjects, totalSchemes, totalBeneficiaries] = await Promise.all([
          Project.countDocuments({ ...franchiseFilter, _id: { $in: [...projectIds] } }),
          Scheme.countDocuments({ ...franchiseFilter, _id: { $in: [...schemeIds] } }),
          Beneficiary.countDocuments(beneficiaryFilter)
        ]);
      }

      const [totalApplications, totalUsers] = await Promise.all([
        Application.countDocuments(locationFilter),
        User.countDocuments()
      ]);

      // Get application status breakdown with location filter
      const applicationStats = await Application.aggregate([
        { $match: locationFilter },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 }
          }
        }
      ]);

      // Get scheme-based application count by status
      const schemeBasedStats = await Application.aggregate([
        { $match: locationFilter },
        {
          $group: {
            _id: {
              scheme: '$scheme',
              status: '$status'
            },
            count: { $sum: 1 }
          }
        },
        {
          $lookup: {
            from: 'schemes',
            localField: '_id.scheme',
            foreignField: '_id',
            as: 'schemeDetails'
          }
        },
        {
          $project: {
            schemeName: { $arrayElemAt: ['$schemeDetails.name', 0] },
            status: '$_id.status',
            count: 1
          }
        },
        {
          $group: {
            _id: '$_id.scheme',
            schemeName: { $first: '$schemeName' },
            statusBreakdown: {
              $push: {
                status: '$status',
                count: '$count'
              }
            },
            totalCount: { $sum: '$count' }
          }
        },
        {
          $sort: { totalCount: -1 }
        }
      ]);

      // Get total budget and spending
      const budgetStats = await Project.aggregate([
        { $match: buildFranchiseMatchStage(req) },
        {
          $group: {
            _id: null,
            totalBudget: { $sum: '$budget.total' },
            totalSpent: { $sum: '$budget.spent' }
          }
        }
      ]);

      // Get recent activity counts
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const [
        recentApplications,
        recentPayments,
        recentRecurringPayments,
        recentBeneficiaries
      ] = await Promise.all([
        Application.countDocuments({ ...locationFilter, createdAt: { $gte: thirtyDaysAgo } }),
        Payment.countDocuments({ ...franchiseFilter, createdAt: { $gte: thirtyDaysAgo } }),
        RecurringPayment.countDocuments({ ...franchiseFilter, createdAt: { $gte: thirtyDaysAgo } }),
        Beneficiary.countDocuments({ ...beneficiaryFilter, createdAt: { $gte: thirtyDaysAgo } })
      ]);

      const budget = budgetStats[0] || { totalBudget: 0, totalSpent: 0 };
      const appStatusMap = applicationStats.reduce((acc, stat) => {
        acc[stat._id] = stat.count;
        return acc;
      }, {});

      // Format scheme-based statistics
      const schemeStats = schemeBasedStats.map(scheme => {
        const statusMap = {};
        scheme.statusBreakdown.forEach(item => {
          statusMap[item.status] = item.count;
        });
        return {
          schemeId: scheme._id,
          schemeName: scheme.schemeName || 'Unknown Scheme',
          totalApplications: scheme.totalCount,
          pending: statusMap.pending || 0,
          approved: statusMap.approved || 0,
          rejected: statusMap.rejected || 0,
          review: statusMap.review || 0,
          'under-review': statusMap['under-review'] || 0,
          'field-verification': statusMap['field-verification'] || 0,
          'interview-scheduled': statusMap['interview-scheduled'] || 0,
          completed: statusMap.completed || 0
        };
      });

      const overview = {
        totalProjects,
        totalSchemes,
        totalApplications, // Cumulative count
        totalBeneficiaries,
        totalUsers,
        totalBudget: budget.totalBudget,
        totalSpent: budget.totalSpent,
        availableBudget: budget.totalBudget - budget.totalSpent,
        // Application.status is stored snake_cased, so the hyphenated keys this
        // used to publish were always 0. Emit every status in the schema enum
        // under its real value instead.
        applicationStats: {
          draft: appStatusMap.draft || 0,
          pending: appStatusMap.pending || 0,
          under_review: appStatusMap.under_review || 0,
          field_verification: appStatusMap.field_verification || 0,
          interview_scheduled: appStatusMap.interview_scheduled || 0,
          interview_completed: appStatusMap.interview_completed || 0,
          pending_committee_approval: appStatusMap.pending_committee_approval || 0,
          approved: appStatusMap.approved || 0,
          rejected: appStatusMap.rejected || 0,
          on_hold: appStatusMap.on_hold || 0,
          cancelled: appStatusMap.cancelled || 0,
          disbursed: appStatusMap.disbursed || 0,
          completed: appStatusMap.completed || 0,
          // Legacy key still read by the ERP "Pending Review" tile.
          review: appStatusMap.under_review || 0
        },
        schemeBasedStats: schemeStats, // Scheme-based application count by status
        recentActivity: {
          applications: recentApplications,
          payments: recentPayments + recentRecurringPayments,
          beneficiaries: recentBeneficiaries
        },
        userScope: {
          role: user.role,
          area: user.adminScope?.area,
          district: user.adminScope?.district
        }
      };

      return ResponseHelper.success(res, { overview });
    } catch (error) {
      console.error('❌ Get Dashboard Overview Error:', error);
      return ResponseHelper.error(res, 'Failed to fetch dashboard overview', 500);
    }
  }

  /**
   * Get recent applications
   * GET /api/dashboard/recent-applications
   */
  async getRecentApplications(req, res) {
    try {
      const { limit = 10 } = req.query;
      // Same scope as the overview cards / Applications list
      const locationFilter = { ...buildDashboardScope(req).appFilter, ...buildFranchiseReadFilter(req) };

      // Exclude draft applications (not yet submitted)
      locationFilter.status = { $ne: 'draft' };

      const applications = await Application.find(locationFilter)
        .select('applicationNumber beneficiary scheme project district area unit status createdAt requestedAmount approvedAmount')
        .populate('beneficiary', 'name phone')
        .populate('scheme', 'name')
        .populate('project', 'name')
        .populate('district', 'name')
        .populate('area', 'name')
        .populate('unit', 'name')
        .sort({ createdAt: -1 })
        .limit(parseInt(limit))
        .lean();

      const recentApplications = applications.map(app => ({
        _id: app._id.toString(),
        id: app.applicationNumber,
        applicationNumber: app.applicationNumber,
        applicant: app.beneficiary?.name || 'Unknown',
        phone: app.beneficiary?.phone || '',
        district: app.district?.name || null,
        area: app.area?.name || null,
        unit: app.unit?.name || null,
        scheme: app.scheme?.name || 'Unknown Scheme',
        project: app.project?.name || 'Unknown Project',
        status: app.status,
        date: app.createdAt,
        amount: app.requestedAmount,
        approvedAmount: app.approvedAmount || 0
      }));

      return ResponseHelper.success(res, { applications: recentApplications });
    } catch (error) {
      console.error('❌ Get Recent Applications Error:', error);
      return ResponseHelper.error(res, 'Failed to fetch recent applications', 500);
    }
  }

  /**
   * Get recent payments
   * GET /api/dashboard/recent-payments
   */
  async getRecentPayments(req, res) {
    try {
      const { limit = 10 } = req.query;

      // Fetch both regular and recurring payments
      const paymentFilter = buildFranchiseReadFilter(req);
      const [payments, recurringPayments] = await Promise.all([
        Payment.find(paymentFilter)
          .populate('beneficiary', 'name')
          .populate('scheme', 'name')
          .populate('project', 'name')
          .sort({ createdAt: -1 })
          .limit(parseInt(limit)),
        RecurringPayment.find(paymentFilter)
          .populate('beneficiary', 'name')
          .populate('scheme', 'name')
          .populate('project', 'name')
          .sort({ createdAt: -1 })
          .limit(parseInt(limit))
      ]);

      const recentPayments = payments.map(payment => ({
        id: payment.paymentNumber,
        beneficiary: payment.beneficiary?.name || 'Unknown',
        scheme: payment.scheme?.name || 'Unknown Scheme',
        project: payment.project?.name || 'Unknown Project',
        amount: payment.amount,
        status: payment.status,
        date: payment.createdAt,
        method: payment.method,
        type: 'regular'
      }));

      const recentRecurringPayments = recurringPayments.map(payment => ({
        id: `RP-${payment.paymentNumber}`,
        beneficiary: payment.beneficiary?.name || 'Unknown',
        scheme: payment.scheme?.name || 'Unknown Scheme',
        project: payment.project?.name || 'Unknown Project',
        amount: payment.amount,
        status: payment.status,
        date: payment.createdAt,
        method: payment.paymentMethod || 'bank_transfer',
        type: 'recurring',
        cycle: payment.cycleNumber && payment.totalCycles ? `${payment.cycleNumber}/${payment.totalCycles}` : null,
        phase: payment.phaseNumber && payment.totalPhases ? `${payment.phaseNumber}/${payment.totalPhases}` : null
      }));

      // Merge and sort by date
      const allPayments = [...recentPayments, ...recentRecurringPayments]
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, parseInt(limit));

      return ResponseHelper.success(res, { payments: allPayments });
    } catch (error) {
      console.error('❌ Get Recent Payments Error:', error);
      return ResponseHelper.error(res, 'Failed to fetch recent payments', 500);
    }
  }

  /**
   * Get monthly trends
   * GET /api/dashboard/monthly-trends
   */
  async getMonthlyTrends(req, res) {
    try {
      const { months = 6 } = req.query;
      const startDate = new Date();
      startDate.setMonth(startDate.getMonth() - months);

      // Get application trends
      const applicationTrends = await Application.aggregate([
        {
          $match: { createdAt: { $gte: startDate }, ...buildFranchiseMatchStage(req) }
        },
        {
          $group: {
            _id: {
              year: { $year: '$createdAt' },
              month: { $month: '$createdAt' }
            },
            applications: { $sum: 1 },
            approved: {
              $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] }
            }
          }
        },
        {
          $sort: { '_id.year': 1, '_id.month': 1 }
        }
      ]);

      // Get payment trends
      const paymentTrends = await Payment.aggregate([
        {
          $match: { 
            createdAt: { $gte: startDate },
            status: 'completed',
            ...buildFranchiseMatchStage(req)
          }
        },
        {
          $group: {
            _id: {
              year: { $year: '$createdAt' },
              month: { $month: '$createdAt' }
            },
            totalAmount: { $sum: '$amount' },
            paymentCount: { $sum: 1 }
          }
        },
        {
          $sort: { '_id.year': 1, '_id.month': 1 }
        }
      ]);

      const trends = {
        applications: applicationTrends.map(trend => ({
          month: `${trend._id.year}-${String(trend._id.month).padStart(2, '0')}`,
          applications: trend.applications,
          approved: trend.approved
        })),
        payments: paymentTrends.map(trend => ({
          month: `${trend._id.year}-${String(trend._id.month).padStart(2, '0')}`,
          amount: trend.totalAmount,
          count: trend.paymentCount
        }))
      };

      return ResponseHelper.success(res, { trends });
    } catch (error) {
      console.error('❌ Get Monthly Trends Error:', error);
      return ResponseHelper.error(res, 'Failed to fetch monthly trends', 500);
    }
  }

  /**
   * Get project performance
   * GET /api/dashboard/project-performance
   */
  async getProjectPerformance(req, res) {
    try {
      const projectFilter = { status: 'active' };
      Object.assign(projectFilter, buildFranchiseReadFilter(req));
      const projects = await Project.find(projectFilter)
        .select('name budget statistics')
        .sort({ 'budget.total': -1 })
        .limit(10);

      const performance = projects.map(project => ({
        id: project._id,
        name: project.name,
        budget: project.budget.total,
        spent: project.budget.spent,
        utilization: project.budget.total > 0 ? (project.budget.spent / project.budget.total) * 100 : 0,
        beneficiaries: project.statistics?.totalBeneficiaries || 0,
        applications: project.statistics?.totalApplications || 0
      }));

      return ResponseHelper.success(res, { projects: performance });
    } catch (error) {
      console.error('❌ Get Project Performance Error:', error);
      return ResponseHelper.error(res, 'Failed to fetch project performance', 500);
    }
  }
}

module.exports = new DashboardController();