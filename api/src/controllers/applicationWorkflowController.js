/**
 * Undo and Hold for the application workflow.
 *
 * Undo works off Application.workflowHistory: every save that changes the
 * status / current stage / a stage's status records the state from before the
 * change (see models/Application.js). Undo puts that state back, so any step —
 * a stage completion, a forward, an interview result, an approval, a rejection,
 * a hold — can be rolled back, whichever screen made it.
 *
 * Money: undoing an approval (or withdrawing it as a rejection) cancels the
 * payment records the approval created. It is refused while any of them is
 * already paid out — that needs a refund, not an undo.
 */
const mongoose = require('mongoose');
const { Application } = require('../models');
const Payment = require('../models/Payment');
const RecurringPayment = require('../models/RecurringPayment');
const Interview = require('../models/Interview');
const notificationService = require('../services/notificationService');
const { getEffectiveUserForFilter, hasAccessToApplication } = require('./applicationController');

// Statuses reached by an approval: payment records exist from here on
const APPROVED_FAMILY = ['approved', 'disbursed', 'completed'];
// Money that has left (or is leaving) the organisation
const PAID_PAYMENT = ['completed', 'processing'];
const PAID_RECURRING = ['completed', 'processing'];
// Payment records that are already inactive
const INACTIVE_PAYMENT = ['cancelled', 'refunded', 'failed'];
const INACTIVE_RECURRING = ['cancelled', 'skipped', 'failed'];

const ADMIN_ROLES = ['super_admin', 'state_admin', 'district_admin', 'area_admin', 'area_president', 'unit_admin', 'project_coordinator', 'scheme_coordinator'];
const ROLE_LEVELS = {
  unit_admin: 1,
  area_president: 2,
  area_admin: 2,
  district_admin: 3,
  scheme_coordinator: 3,
  project_coordinator: 3,
  state_admin: 4,
  super_admin: 5
};

// Statuses an application can be put on hold from
const HOLDABLE = ['pending', 'under_review', 'field_verification', 'interview_scheduled', 'interview_completed', 'pending_committee_approval', 'approved'];

const STATUS_LABELS = {
  draft: 'Draft',
  pending: 'Pending',
  under_review: 'Under Review',
  field_verification: 'Field Verification',
  interview_scheduled: 'Interview Scheduled',
  interview_completed: 'Interview Completed',
  pending_committee_approval: 'Pending Committee Approval',
  approved: 'Approved',
  rejected: 'Rejected',
  on_hold: 'On Hold',
  cancelled: 'Cancelled',
  disbursed: 'Disbursed',
  completed: 'Completed'
};
const statusLabel = (status) => STATUS_LABELS[status] || status || '—';

class WorkflowError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const actorRole = (req) => req.userRole || req.user?.role;
const roleLevel = (role) => ROLE_LEVELS[role] || 0;
const isPlatformAdmin = (req) => !!req.user?.isSuperAdmin || actorRole(req) === 'super_admin';

const formatINR = (amount) => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

async function loadApplication(req) {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw new WorkflowError('Invalid application ID', 400);
  const application = await Application.findOne({ _id: id, franchise: req.franchiseId });
  if (!application) throw new WorkflowError('Application not found', 404);
  if (!ADMIN_ROLES.includes(actorRole(req)) && !req.user?.isSuperAdmin) {
    throw new WorkflowError('Only admins can change the application workflow', 403);
  }
  if (!hasAccessToApplication(getEffectiveUserForFilter(req), application)) {
    throw new WorkflowError('You do not have access to this application', 403);
  }
  return application;
}

/** The newest change that has not been undone, or null. */
function lastUndoableEntry(application) {
  const history = application.workflowHistory || [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (!history[i].undone) return history[i];
  }
  return null;
}

/**
 * Whether the acting admin may undo a change: the person who made it, or
 * anyone at the same or a higher level (a superior can correct a
 * subordinate's mistake, not the other way round).
 */
function undoPermission(req, entry) {
  if (isPlatformAdmin(req) || actorRole(req) === 'state_admin') return { allowed: true };
  if (entry.changedByRole === 'beneficiary') {
    return { allowed: false, reason: 'This change was made by the applicant and cannot be undone here.' };
  }
  if (entry.changedBy && entry.changedBy.toString() === req.user._id.toString()) return { allowed: true };
  if (!entry.changedByRole) {
    return { allowed: false, reason: 'This change was made by the system. Ask a state admin to undo it.' };
  }
  if (roleLevel(actorRole(req)) >= roleLevel(entry.changedByRole)) return { allowed: true };
  return {
    allowed: false,
    reason: `This change was made by a ${entry.changedByRole.replace(/_/g, ' ')}. Only they or a higher-level admin can undo it.`
  };
}

/**
 * Who may withdraw an approval: whoever approved it, or an admin at the same
 * or a higher level. Approvals recorded before workflow history existed fall
 * back to the approver or a district admin and above.
 */
function approvalWithdrawPermission(req, application) {
  const approval = [...(application.workflowHistory || [])].reverse().find(
    (e) => !e.undone && APPROVED_FAMILY.includes(e.toStatus) && !APPROVED_FAMILY.includes(e.fromStatus)
  );
  if (approval) return undoPermission(req, approval);
  if (isPlatformAdmin(req) || roleLevel(actorRole(req)) >= ROLE_LEVELS.district_admin) return { allowed: true };
  if (application.approvedBy && application.approvedBy.toString() === req.user._id.toString()) return { allowed: true };
  return { allowed: false, reason: 'Only the admin who approved it, or a district admin and above, can withdraw this approval.' };
}

/**
 * Payment records an undo / withdrawal would cancel. Throws when money has
 * already gone out. `since` limits the search to records created by the
 * change being undone.
 */
async function planPaymentCancellation(application, { since } = {}) {
  const filter = { application: application._id };
  if (since) filter.createdAt = { $gte: new Date(new Date(since).getTime() - 5000) };

  const [payments, recurring] = await Promise.all([
    Payment.find(filter).select('status amount paymentNumber').lean(),
    RecurringPayment.find(filter).select('status amount paymentNumber').lean()
  ]);

  const paid = [
    ...payments.filter(p => PAID_PAYMENT.includes(p.status)),
    ...recurring.filter(p => PAID_RECURRING.includes(p.status))
  ];
  if (paid.length > 0) {
    const total = paid.reduce((sum, p) => sum + (p.amount || 0), 0);
    throw new WorkflowError(
      `${formatINR(total)} has already been paid out (or is being processed) for this application ` +
      `(${paid.length} payment${paid.length > 1 ? 's' : ''}). Record the refund / cancel those payments in Payments first, then undo.`,
      409,
      { paidPayments: paid.map(p => ({ id: p._id, number: p.paymentNumber, status: p.status, amount: p.amount })) }
    );
  }

  return [
    ...payments.filter(p => !INACTIVE_PAYMENT.includes(p.status)).map(p => ({ kind: 'payment', id: p._id, previousStatus: p.status, amount: p.amount })),
    ...recurring.filter(p => !INACTIVE_RECURRING.includes(p.status)).map(p => ({ kind: 'recurring', id: p._id, previousStatus: p.status, amount: p.amount }))
  ];
}

async function applyPaymentCancellation(plan, note) {
  const paymentIds = plan.filter(p => p.kind === 'payment').map(p => p.id);
  const recurringIds = plan.filter(p => p.kind === 'recurring').map(p => p.id);
  await Promise.all([
    paymentIds.length && Payment.updateMany(
      { _id: { $in: paymentIds }, status: { $nin: [...PAID_PAYMENT, ...INACTIVE_PAYMENT] } },
      { $set: { status: 'cancelled', 'metadata.notes': note } }
    ),
    recurringIds.length && RecurringPayment.updateMany(
      { _id: { $in: recurringIds }, status: { $nin: [...PAID_RECURRING, ...INACTIVE_RECURRING] } },
      { $set: { status: 'cancelled', notes: note } }
    )
  ]);
}

/** Put back the payments a change cancelled (when that change is undone). */
async function reinstatePayments(cancelled) {
  for (const item of cancelled || []) {
    const Model = item.kind === 'recurring' ? RecurringPayment : Payment;
    await Model.updateOne({ _id: item.id, status: 'cancelled' }, { $set: { status: item.previousStatus || 'pending' } });
  }
}

/** Keep Interview records in step with the interview state being restored. */
async function syncInterviewsOnUndo(application, snapshot, since) {
  const after = new Date(new Date(since).getTime() - 5000);
  const restoredInterview = snapshot.interview || {};
  const restoredResultPending = !restoredInterview.result || restoredInterview.result === 'pending';
  const restoredScheduled = !!restoredInterview.scheduledDate;

  // The change completed an interview: re-open it
  if (restoredResultPending) {
    await Interview.updateMany(
      { application: application._id, status: 'completed', completedAt: { $gte: after } },
      { $set: { status: 'scheduled', result: 'pending' }, $unset: { completedAt: '', completedBy: '' } }
    );
  }
  // The change scheduled an interview that did not exist before: cancel it
  if (!restoredScheduled) {
    await Interview.updateMany(
      { application: application._id, status: 'scheduled', createdAt: { $gte: after } },
      { $set: { status: 'cancelled' } }
    );
  }
}

function describeEntry(entry) {
  const stageChanged = entry.fromStage !== entry.toStage;
  const statusChanged = entry.fromStatus !== entry.toStatus;
  let summary;
  if (entry.action === 'hold') summary = `Put on hold (was ${statusLabel(entry.fromStatus)})`;
  else if (entry.action === 'release_hold') summary = `Released from hold to ${statusLabel(entry.toStatus)}`;
  else if (entry.action === 'withdraw_reject') summary = `Approval withdrawn and rejected (was ${statusLabel(entry.fromStatus)})`;
  else if (statusChanged) summary = `${statusLabel(entry.fromStatus)} → ${statusLabel(entry.toStatus)}`;
  else if (stageChanged) summary = `Stage "${entry.fromStage}" → "${entry.toStage}"`;
  else summary = `Stage progress updated (${statusLabel(entry.toStatus)})`;
  return summary;
}

function sendError(res, error, fallback) {
  if (error instanceof WorkflowError) {
    return res.status(error.status).json({ success: false, message: error.message, ...error.extra });
  }
  console.error(`❌ ${fallback}:`, error);
  return res.status(500).json({ success: false, message: error.message || fallback });
}

/**
 * GET /api/applications/:id/undo
 * What "Undo" would do right now, for the confirm dialog.
 */
const getUndoInfo = async (req, res) => {
  try {
    const application = await loadApplication(req);
    await application.populate('workflowHistory.changedBy', 'name role');
    const entry = lastUndoableEntry(application);
    let canWithdrawReject = !['rejected', 'cancelled', 'draft'].includes(application.status);
    let withdrawReason = null;
    if (canWithdrawReject && APPROVED_FAMILY.includes(application.status)) {
      const permission = approvalWithdrawPermission(req, application);
      canWithdrawReject = permission.allowed;
      withdrawReason = permission.reason || null;
    }

    if (!entry) {
      return res.json({ success: true, data: { canUndo: false, canWithdrawReject, withdrawReason, reason: 'There is no recorded change to undo yet.' } });
    }

    const permission = undoPermission(req, { ...entry.toObject(), changedBy: entry.changedBy?._id || entry.changedBy });
    const outOfSync = entry.toStatus !== application.status;
    const snapshot = entry.snapshot || {};
    const leavingApproved = APPROVED_FAMILY.includes(application.status) && !APPROVED_FAMILY.includes(snapshot.status);

    let paymentsToCancel = [];
    let blocked = null;
    if (leavingApproved) {
      try {
        paymentsToCancel = await planPaymentCancellation(application, { since: entry.changedAt });
      } catch (err) {
        if (!(err instanceof WorkflowError)) throw err;
        blocked = err.message;
      }
    }

    return res.json({
      success: true,
      data: {
        canUndo: permission.allowed && !outOfSync && !blocked,
        reason: !permission.allowed ? permission.reason
          : outOfSync ? 'The application changed outside the workflow since this step, so it cannot be undone automatically.'
          : blocked,
        canWithdrawReject,
        withdrawReason,
        entry: {
          id: entry._id,
          summary: describeEntry(entry),
          fromStatus: entry.fromStatus,
          toStatus: entry.toStatus,
          fromStage: entry.fromStage,
          toStage: entry.toStage,
          action: entry.action || null,
          note: entry.note || null,
          changedAt: entry.changedAt,
          changedBy: entry.changedBy ? { id: entry.changedBy._id, name: entry.changedBy.name } : null,
          changedByRole: entry.changedByRole || null,
          restoresStatus: snapshot.status,
          restoresStage: snapshot.currentStage
        },
        paymentsToCancel: paymentsToCancel.map(p => ({ kind: p.kind, amount: p.amount, status: p.previousStatus })),
        paymentsToReinstate: (!APPROVED_FAMILY.includes(application.status) && APPROVED_FAMILY.includes(snapshot.status))
          ? (entry.cancelledPayments || []).length : 0
      }
    });
  } catch (error) {
    return sendError(res, error, 'Failed to load undo details');
  }
};

/**
 * POST /api/applications/:id/undo  { reason, mode: 'revert' | 'reject' }
 *  - revert: roll the last workflow change back
 *  - reject: withdraw the current decision (typically an approval made by
 *            mistake) and reject the application instead
 */
const undoLastChange = async (req, res) => {
  try {
    const reason = String(req.body?.reason || '').trim();
    const mode = req.body?.mode === 'reject' ? 'reject' : 'revert';
    if (!reason) throw new WorkflowError('Please give a reason for the undo');

    const application = await loadApplication(req);
    const actorId = req.user._id;
    const now = new Date();
    const fromStatus = application.status;

    if (mode === 'reject') {
      if (['rejected', 'cancelled', 'draft'].includes(application.status)) {
        throw new WorkflowError(`A ${statusLabel(application.status).toLowerCase()} application cannot be rejected`);
      }
      if (APPROVED_FAMILY.includes(application.status)) {
        const permission = approvalWithdrawPermission(req, application);
        if (!permission.allowed) throw new WorkflowError(permission.reason, 403);
      }

      // All live payment records go: the application is no longer approved
      const plan = APPROVED_FAMILY.includes(application.status) ? await planPaymentCancellation(application) : [];

      application.status = 'rejected';
      application.reviewedBy = actorId;
      application.reviewedAt = now;
      application.reviewComments = reason;
      application.updatedBy = actorId;
      if (application.renewalStatus && application.renewalStatus !== 'not_applicable') application.renewalStatus = 'not_applicable';
      if (application.isRecurring && application.recurringConfig) application.recurringConfig.status = 'cancelled';
      if (application.hold?.reason && !application.hold.releasedAt) {
        application.hold.releasedAt = now;
        application.hold.releasedBy = actorId;
        application.hold.releaseNotes = 'Rejected while on hold';
      }
      application.statusHistory.push({
        status: 'rejected',
        timestamp: now,
        updatedBy: actorId,
        comment: `Decision withdrawn (was ${statusLabel(fromStatus)}) and application rejected. Reason: ${reason}`
      });
      application.stageHistory.push({
        stageName: application.currentStage,
        status: 'rejected',
        timestamp: now,
        updatedBy: actorId,
        notes: `Withdrawn & rejected: ${reason}`
      });
      application.$locals.workflowMeta = {
        action: 'withdraw_reject',
        note: reason,
        cancelledPayments: plan.map(({ kind, id, previousStatus }) => ({ kind, id, previousStatus }))
      };
      await application.save();
      if (plan.length) await applyPaymentCancellation(plan, `Cancelled: application ${application.applicationNumber} withdrawn and rejected — ${reason}`);

      await application.populate([{ path: 'beneficiary', select: 'name phone userId' }, { path: 'scheme', select: 'name' }]);
      notificationService
        .notifyApplicationDecisionToBeneficiary(application, 'rejected', { createdBy: actorId })
        .catch(err => console.error('❌ Rejection notification failed:', err));

      return res.json({
        success: true,
        message: `Application rejected${plan.length ? ` and ${plan.length} pending payment(s) cancelled` : ''}.`,
        data: { status: application.status, cancelledPayments: plan.length }
      });
    }

    // ── revert ──
    const entry = lastUndoableEntry(application);
    if (!entry) throw new WorkflowError('There is no recorded change to undo');
    const permission = undoPermission(req, entry);
    if (!permission.allowed) throw new WorkflowError(permission.reason, 403);
    if (entry.toStatus !== application.status) {
      throw new WorkflowError('The application changed outside the workflow since this step, so it cannot be undone automatically.', 409);
    }

    const snapshot = entry.snapshot || {};
    const leavingApproved = APPROVED_FAMILY.includes(application.status) && !APPROVED_FAMILY.includes(snapshot.status);
    const enteringApproved = !APPROVED_FAMILY.includes(application.status) && APPROVED_FAMILY.includes(snapshot.status);
    const plan = leavingApproved ? await planPaymentCancellation(application, { since: entry.changedAt }) : [];

    Application.restoreWorkflowState(application, snapshot);
    application.updatedBy = actorId;
    entry.undone = true;
    entry.undoneAt = now;
    entry.undoneBy = actorId;
    entry.undoReason = reason;

    const summary = describeEntry(entry);
    application.statusHistory.push({
      status: application.status,
      timestamp: now,
      updatedBy: actorId,
      comment: `Undo: ${summary}. Restored to ${statusLabel(application.status)}${application.currentStage ? ` / ${application.currentStage}` : ''}. Reason: ${reason}`
    });
    application.stageHistory.push({
      stageName: entry.toStage || application.currentStage,
      status: 'undone',
      timestamp: now,
      updatedBy: actorId,
      notes: `Undo: ${reason}`,
      revertedTo: application.currentStage
    });

    // Restoring a state is not a new decision: no new history entry
    application.$locals.skipWorkflowHistory = true;
    await application.save();

    if (plan.length) await applyPaymentCancellation(plan, `Cancelled: approval of ${application.applicationNumber} undone — ${reason}`);
    if (enteringApproved) await reinstatePayments(entry.cancelledPayments);
    await syncInterviewsOnUndo(application, snapshot, entry.changedAt);

    return res.json({
      success: true,
      message: `Undone: ${summary}. The application is back to ${statusLabel(application.status)}.`,
      data: {
        status: application.status,
        currentStage: application.currentStage,
        cancelledPayments: plan.length,
        reinstatedPayments: enteringApproved ? (entry.cancelledPayments || []).length : 0
      }
    });
  } catch (error) {
    return sendError(res, error, 'Failed to undo the change');
  }
};

/**
 * POST /api/applications/:id/hold  { reason }
 */
const holdApplication = async (req, res) => {
  try {
    const reason = String(req.body?.reason || '').trim();
    if (!reason) throw new WorkflowError('Please give a reason for putting the application on hold');

    const application = await loadApplication(req);
    if (application.status === 'on_hold') throw new WorkflowError('The application is already on hold');
    if (!HOLDABLE.includes(application.status)) {
      throw new WorkflowError(`A ${statusLabel(application.status).toLowerCase()} application cannot be put on hold`);
    }

    const now = new Date();
    const actorId = req.user._id;
    const hold = {
      reason,
      heldBy: actorId,
      heldByRole: actorRole(req),
      heldAt: now,
      previousStatus: application.status,
      previousStage: application.currentStage
    };
    application.hold = hold;
    application.holdHistory.push({ ...hold });
    application.status = 'on_hold';
    application.updatedBy = actorId;
    application.statusHistory.push({ status: 'on_hold', timestamp: now, updatedBy: actorId, comment: `Put on hold: ${reason}` });
    application.$locals.workflowMeta = { action: 'hold', note: reason };
    await application.save();

    return res.json({ success: true, message: 'Application put on hold', data: { status: application.status, hold: application.hold } });
  } catch (error) {
    return sendError(res, error, 'Failed to put the application on hold');
  }
};

/**
 * POST /api/applications/:id/release-hold  { notes }
 * Back to the status the application had when it was held.
 */
const releaseHold = async (req, res) => {
  try {
    const notes = String(req.body?.notes || '').trim();
    const application = await loadApplication(req);
    if (application.status !== 'on_hold') throw new WorkflowError('The application is not on hold');

    const now = new Date();
    const actorId = req.user._id;
    const restoreTo = application.hold?.previousStatus && application.hold.previousStatus !== 'on_hold'
      ? application.hold.previousStatus
      : 'under_review';

    application.status = restoreTo;
    if (!application.hold) application.hold = {};
    application.hold.releasedBy = actorId;
    application.hold.releasedAt = now;
    application.hold.releaseNotes = notes || undefined;
    const lastHold = application.holdHistory[application.holdHistory.length - 1];
    if (lastHold && !lastHold.releasedAt) {
      lastHold.releasedBy = actorId;
      lastHold.releasedAt = now;
      lastHold.releaseNotes = notes || undefined;
    }
    application.updatedBy = actorId;
    application.statusHistory.push({
      status: restoreTo,
      timestamp: now,
      updatedBy: actorId,
      comment: `Released from hold${notes ? `: ${notes}` : ''}`
    });
    application.$locals.workflowMeta = { action: 'release_hold', note: notes || undefined };
    await application.save();

    return res.json({ success: true, message: `Released from hold — back to ${statusLabel(restoreTo)}`, data: { status: application.status } });
  } catch (error) {
    return sendError(res, error, 'Failed to release the hold');
  }
};

module.exports = {
  getUndoInfo,
  undoLastChange,
  holdApplication,
  releaseHold
};
