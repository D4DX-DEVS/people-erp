const mongoose = require('mongoose');
const franchisePlugin = require('../utils/franchisePlugin');

const applicationSchema = new mongoose.Schema({
  // Application Details
  applicationNumber: {
    type: String,
    required: true
  },
  
  // Beneficiary
  beneficiary: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Beneficiary',
    required: true
  },
  
  // Scheme
  scheme: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Scheme',
    required: true
  },
  
  // Project (if applicable)
  project: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Project'
  },
  
  // Application Status
  status: {
    type: String,
    enum: [
      'draft', 'pending', 'under_review', 'field_verification', 'interview_scheduled', 'interview_completed', 'pending_committee_approval',
      'approved', 'rejected', 'on_hold', 'cancelled', 'disbursed', 'completed'
    ],
    default: 'pending'
  },
  
  // Amount
  requestedAmount: {
    type: Number,
    default: 0
  },
  approvedAmount: {
    type: Number,
    default: 0
  },
  
  // Documents
  documents: [{
    name: String,
    url: String,
    uploadedAt: {
      type: Date,
      default: Date.now
    }
  }],
  
  // Form Data - Custom fields submitted by beneficiary
  formData: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },

  // When the beneficiary finally clicked Submit (not when the draft/application was started)
  submittedAt: {
    type: Date
  },

  // Draft metadata
  draftMetadata: {
    lastSavedAt: { type: Date },
    currentPage: { type: Number, default: 0 },
    completedPages: [{ type: Number }],
    autoSaved: { type: Boolean, default: false }
  },

  // Eligibility Score - Calculated from form data against scoring rules
  eligibilityScore: {
    totalPoints: {
      type: Number,
      default: 0
    },
    maxPoints: {
      type: Number,
      default: 0
    },
    percentage: {
      type: Number,
      default: 0
    },
    meetsThreshold: {
      type: Boolean,
      default: true
    },
    threshold: {
      type: Number,
      default: 0
    },
    fieldScores: [{
      fieldId: Number,
      fieldLabel: String,
      earnedPoints: {
        type: Number,
        default: 0
      },
      maxPoints: {
        type: Number,
        default: 0
      },
      appliedRule: String,
      answerValue: mongoose.Schema.Types.Mixed
    }],
    autoRejected: {
      type: Boolean,
      default: false
    },
    calculatedAt: Date
  },
  
  // Review Information
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  reviewedAt: {
    type: Date
  },
  reviewComments: {
    type: String
  },
  
  // Approval Information
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  approvedAt: {
    type: Date
  },
  approvalComments: {
    type: String
  },
  
  // Post-approval modification tracking
  lastModifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  lastModifiedAt: {
    type: Date
  },
  modificationHistory: [{
    modifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    modifiedAt: {
      type: Date,
      default: Date.now
    },
    reason: {
      type: String,
      required: true
    },
    previousAmount: {
      type: Number
    },
    newAmount: {
      type: Number
    },
    previousComments: {
      type: String
    }
  }],
  
  // Committee Approval Information
  interviewReport: {
    type: String
  },
  committeeApprovedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  committeeApprovedAt: {
    type: Date
  },
  committeeComments: {
    type: String
  },
  
  // Distribution Timeline (for installment payments)
  distributionTimeline: [{
    description: {
      type: String,
      required: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    percentage: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },
    expectedDate: {
      type: Date,
      required: true
    },
    status: {
      type: String,
      enum: ['pending', 'scheduled', 'processing', 'completed', 'failed'],
      default: 'pending'
    },
    actualDate: Date,
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment'
    },
    notes: String
  }],

  // Recurring Payment Configuration
  isRecurring: {
    type: Boolean,
    default: false
  },
  recurringConfig: {
    enabled: {
      type: Boolean,
      default: false
    },
    period: {
      type: String,
      enum: ['monthly', 'quarterly', 'semi_annually', 'annually'],
      required: function() { 
        return this.isRecurring && this.status !== 'pending_committee_approval'; 
      }
    },
    numberOfPayments: {
      type: Number,
      min: 1,
      max: 60,
      required: function() { 
        return this.isRecurring && this.status !== 'pending_committee_approval'; 
      }
    },
    amountPerPayment: {
      type: Number,
      min: 0,
      required: function() { 
        return this.isRecurring && this.status !== 'pending_committee_approval'; 
      }
    },
    startDate: {
      type: Date,
      required: function() { 
        return this.isRecurring && this.status !== 'pending_committee_approval'; 
      }
    },
    endDate: {
      type: Date
    },
    customAmounts: [{
      paymentNumber: {
        type: Number,
        required: true,
        min: 1
      },
      amount: {
        type: Number,
        required: true,
        min: 0
      },
      description: {
        type: String,
        maxlength: 200
      }
    }],
    totalRecurringAmount: {
      type: Number,
      default: 0
    },
    completedPayments: {
      type: Number,
      default: 0
    },
    nextPaymentDate: {
      type: Date
    },
    lastPaymentDate: {
      type: Date
    },
    status: {
      type: String,
      enum: ['active', 'paused', 'completed', 'cancelled'],
      default: 'active'
    },
    notes: {
      type: String,
      maxlength: 500
    }
  },

  // Application Workflow Stages (from scheme configuration)
  applicationStages: [{
    name: {
      type: String,
      required: true
    },
    description: String,
    order: {
      type: Number,
      required: true
    },
    isRequired: {
      type: Boolean,
      default: true
    },
    allowedRoles: [{
      type: String,
      enum: ['super_admin', 'state_admin', 'district_admin', 'area_admin', 'unit_admin', 'area_president', 'project_coordinator', 'scheme_coordinator']
    }],
    autoTransition: {
      type: Boolean,
      default: false
    },
    transitionConditions: String,
    completedAt: Date,
    completedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'completed', 'skipped', 'reverted'],
      default: 'pending'
    },
    notes: String,
    // Per-role comment configuration (copied from scheme)
    commentConfig: {
      unitAdmin: {
        enabled: { type: Boolean, default: false },
        required: { type: Boolean, default: false }
      },
      areaPresident: {
        enabled: { type: Boolean, default: false },
        required: { type: Boolean, default: false }
      },
      areaAdmin: {
        enabled: { type: Boolean, default: false },
        required: { type: Boolean, default: false }
      },
      districtAdmin: {
        enabled: { type: Boolean, default: false },
        required: { type: Boolean, default: false }
      }
    },
    // Actual comments from each role
    comments: {
      unitAdmin: {
        comment: String,
        commentedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        commentedAt: Date
      },
      areaPresident: {
        comment: String,
        commentedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        commentedAt: Date
      },
      areaAdmin: {
        comment: String,
        commentedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        commentedAt: Date
      },
      districtAdmin: {
        comment: String,
        commentedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        commentedAt: Date
      }
    },
    // Required documents for this stage (copied from scheme + upload tracking)
    requiredDocuments: [{
      name: {
        type: String,
        required: true,
        maxlength: 200
      },
      description: {
        type: String,
        maxlength: 500
      },
      isRequired: {
        type: Boolean,
        default: true
      },
      uploadedFile: String,
      uploadedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      },
      uploadedAt: Date
    }],
    // Optional supporting files attached by whoever works the stage (unit /
    // area / district admin). Every superior reviewing the application sees
    // them alongside the stage comments.
    attachments: [{
      name: {
        type: String,
        maxlength: 200
      },
      url: {
        type: String,
        required: true
      },
      key: String,
      mimeType: String,
      size: Number,
      note: {
        type: String,
        maxlength: 500
      },
      uploadedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      },
      uploadedByRole: String,
      uploadedAt: {
        type: Date,
        default: Date.now
      }
    }]
  }],

  // Current Stage in the workflow
  currentStage: {
    type: String,
    default: 'Application Received'
  },

  // Stage History for tracking
  stageHistory: [{
    stageName: String,
    status: String,
    timestamp: {
      type: Date,
      default: Date.now
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    notes: String,
    revertedTo: String // Target stage name when action is revert
  }],

  // Status History for tracking status changes
  statusHistory: [{
    status: {
      type: String,
      required: true
    },
    timestamp: {
      type: Date,
      default: Date.now
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    comment: String
  }],
  
  // Interview Information
  interview: {
    scheduledDate: {
      type: Date
    },
    scheduledTime: {
      type: String
    },
    type: {
      type: String,
      enum: ['offline', 'online'],
      default: 'offline'
    },
    location: {
      type: String
    },
    meetingLink: {
      type: String
    },
    interviewers: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }],
    scheduledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    scheduledAt: {
      type: Date
    },
    completedAt: {
      type: Date
    },
    notes: {
      type: String
    },
    result: {
      type: String,
      enum: ['pending', 'passed', 'failed'],
      default: 'pending'
    }
  },

  // Interview History (tracks all schedule/reschedule changes)
  interviewHistory: [{
    scheduledDate: {
      type: Date,
      required: true
    },
    scheduledTime: {
      type: String,
      required: true
    },
    type: {
      type: String,
      enum: ['offline', 'online'],
      required: true
    },
    location: String,
    meetingLink: String,
    scheduledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    scheduledAt: {
      type: Date,
      default: Date.now
    },
    action: {
      type: String,
      enum: ['scheduled', 'rescheduled', 'cancelled'],
      default: 'scheduled'
    },
    reason: String
  }],
  
  // Location Information (inherited from beneficiary)
  state: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Location',
    default: null
  },
  district: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Location',
    required: true
  },
  area: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Location',
    required: true
  },
  unit: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Location',
    required: true
  },
  
  // Renewal Tracking
  isRenewal: {
    type: Boolean,
    default: false
  },
  parentApplication: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Application',
    default: null
  },
  renewalNumber: {
    type: Number,
    default: 0 // 0 = original, 1 = first renewal, etc.
  },
  expiryDate: {
    type: Date,
    default: null
  },
  renewalDueDate: {
    type: Date,
    default: null
  },
  renewalStatus: {
    type: String,
    enum: ['not_applicable', 'active', 'due_for_renewal', 'expired', 'renewed'],
    default: 'not_applicable'
  },
  renewalNotificationSent: {
    type: Boolean,
    default: false
  },

  // Duplicate Application Detection
  // Populated at submission time by checking phone/aadhaar/ration card fields
  // across other applications for the same scheme. Never auto-rejects — just flags.
  duplicateInfo: {
    isDuplicate: {
      type: Boolean,
      default: false
    },
    matchedFields: [{
      fieldType: {
        type: String,
        enum: ['phone', 'aadhaar', 'ration_card', 'custom']
      },
      fieldLabel: String,
      fieldId: Number,
      matchedApplicationIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Application'
      }]
    }],
    checkedAt: {
      type: Date
    }
  },

  // Original (reference) location — snapshot of where the application first arrived.
  // Captured once, on the first transfer, so the original submission location is
  // always visible even after the application has been moved.
  originalLocation: {
    state: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    district: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    area: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    unit: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    capturedAt: { type: Date }
  },

  // Location Change History — tracks when admins transfer the application
  locationChangeHistory: [{
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    changedAt: {
      type: Date,
      default: Date.now
    },
    previousDistrict: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    previousArea: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    previousUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    newDistrict: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    newArea: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    newUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    reason: String
  }],

  // Hold — an admin paused the application and must say why. While on hold
  // the application cannot be approved, rejected or moved between stages
  // until it is released back to the status it had (hold.previousStatus).
  hold: {
    reason: String,
    heldBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    heldByRole: String,
    heldAt: Date,
    previousStatus: String,
    previousStage: String,
    releasedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    releasedAt: Date,
    releaseNotes: String
  },
  holdHistory: [{
    reason: String,
    heldBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    heldByRole: String,
    heldAt: Date,
    previousStatus: String,
    releasedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    releasedAt: Date,
    releaseNotes: String
  }],

  // Workflow history for "Undo". Every save that changes the status, the
  // current stage or any stage's status records the workflow state from
  // BEFORE the change (see the pre-save hook below), so an admin can roll a
  // wrong decision back regardless of which screen made it.
  workflowHistory: [{
    fromStatus: String,
    toStatus: String,
    fromStage: String,
    toStage: String,
    changedAt: { type: Date, default: Date.now },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    changedByRole: String,
    // Groups several saves of one request into a single undo step
    requestId: String,
    // Optional label for the action (e.g. 'hold', 'withdraw_reject')
    action: String,
    note: String,
    snapshot: { type: mongoose.Schema.Types.Mixed },
    // Payments this change cancelled, with the status each had, so undoing
    // the change can reinstate them
    cancelledPayments: [{
      kind: { type: String, enum: ['payment', 'recurring'] },
      id: mongoose.Schema.Types.ObjectId,
      previousStatus: String
    }],
    undone: { type: Boolean, default: false },
    undoneAt: Date,
    undoneBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    undoReason: String
  }],

  // Metadata
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Indexes for better performance
applicationSchema.index({ applicationNumber: 1 });
applicationSchema.index({ beneficiary: 1 });
applicationSchema.index({ scheme: 1 });
applicationSchema.index({ project: 1 });
applicationSchema.index({ status: 1 });
applicationSchema.index({ state: 1, district: 1, area: 1, unit: 1 });
applicationSchema.index({ createdAt: -1 });
applicationSchema.index({ submittedAt: -1 });
applicationSchema.index({ isRecurring: 1, 'recurringConfig.status': 1 });
applicationSchema.index({ 'recurringConfig.nextPaymentDate': 1 });
applicationSchema.index({ renewalStatus: 1, expiryDate: 1 });
applicationSchema.index({ parentApplication: 1 });
applicationSchema.index({ isRenewal: 1 });
// Compound indexes for hot lookups (existing-application check & duplicate detection)
applicationSchema.index({ scheme: 1, status: 1 });
applicationSchema.index({ beneficiary: 1, scheme: 1, status: 1 });

// ─── Workflow history (Undo) ──────────────────────────────────────────────────

// Top-level fields an undo restores. Stage statuses are restored separately
// (per stage, by _id) so comments / documents / attachments added since stay.
const WORKFLOW_FIELDS = [
  'status', 'currentStage',
  'approvedAmount', 'approvedBy', 'approvedAt', 'approvalComments',
  'reviewedBy', 'reviewedAt', 'reviewComments',
  'committeeApprovedBy', 'committeeApprovedAt', 'committeeComments', 'interviewReport',
  'interview', 'distributionTimeline', 'isRecurring', 'recurringConfig',
  'expiryDate', 'renewalDueDate', 'renewalStatus', 'renewalNotificationSent',
  'hold'
];
const MAX_WORKFLOW_HISTORY = 25;

// Deep copy that keeps Dates / ObjectIds and drops mongoose wrappers
function cloneWorkflowValue(value) {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof mongoose.Types.ObjectId) return new mongoose.Types.ObjectId(value.toString());
  if (typeof value.toObject === 'function') return cloneWorkflowValue(value.toObject({ depopulate: true, virtuals: false }));
  if (Array.isArray(value)) return value.map(cloneWorkflowValue);
  if (typeof value === 'object') {
    if (value._bsontype === 'ObjectId' || value._bsontype === 'ObjectID') return new mongoose.Types.ObjectId(value.toString());
    const out = {};
    Object.keys(value).forEach((key) => { out[key] = cloneWorkflowValue(value[key]); });
    return out;
  }
  return value;
}

const refId = (ref) => (ref && ref._id ? ref._id : ref) || null;

/** Workflow state of an application document (cheap: never touches formData). */
function captureWorkflowState(doc) {
  const snapshot = {};
  // Only paths the query loaded: a projected document must never make undo
  // wipe fields it simply did not read.
  WORKFLOW_FIELDS.forEach((field) => {
    if (!doc.isSelected(field)) return;
    const populatedId = doc.populated(field);
    snapshot[field] = cloneWorkflowValue(populatedId || doc.get(field));
  });
  if (!doc.isSelected('applicationStages')) return snapshot;
  snapshot.stages = (doc.applicationStages || []).map((stage) => ({
    _id: stage._id,
    name: stage.name,
    status: stage.status,
    completedAt: stage.completedAt || null,
    completedBy: cloneWorkflowValue(refId(stage.completedBy)),
    notes: stage.notes || null
  }));
  return snapshot;
}

function workflowSignature(state) {
  return [state.status, state.currentStage, ...(state.stages || []).map(s => `${s._id}:${s.status}`)].join('|');
}

/** Put a captured workflow state back on the document. */
function restoreWorkflowState(doc, snapshot) {
  WORKFLOW_FIELDS.forEach((field) => {
    if (!Object.prototype.hasOwnProperty.call(snapshot, field)) return;
    const value = snapshot[field];
    doc.set(field, value === null ? undefined : cloneWorkflowValue(value));
  });
  (snapshot.stages || []).forEach((saved) => {
    const stage = doc.applicationStages && doc.applicationStages.id(saved._id);
    if (!stage) return;
    stage.status = saved.status;
    stage.completedAt = saved.completedAt || undefined;
    stage.completedBy = saved.completedBy || undefined;
    stage.notes = saved.notes || undefined;
  });
}

applicationSchema.statics.captureWorkflowState = captureWorkflowState;
applicationSchema.statics.restoreWorkflowState = restoreWorkflowState;
applicationSchema.statics.WORKFLOW_FIELDS = WORKFLOW_FIELDS;

applicationSchema.post('init', function () {
  this.$locals.workflowOriginal = captureWorkflowState(this);
});

applicationSchema.pre('save', function (next) {
  try {
    const original = this.$locals.workflowOriginal;
    if (this.isNew || !original || this.$locals.skipWorkflowHistory) return next();
    // Writing the array on a projection that left it out would overwrite it
    if (!this.isSelected('workflowHistory') || !this.isSelected('status')) return next();
    // A beneficiary submitting their own draft is not a workflow decision
    if (original.status === 'draft') return next();

    const current = captureWorkflowState(this);
    if (workflowSignature(original) === workflowSignature(current)) return next();

    const { getRequestContext } = require('../utils/requestContext');
    const ctx = getRequestContext();
    const actor = ctx?.req?.user;
    const meta = this.$locals.workflowMeta || {};
    if (!Array.isArray(this.workflowHistory)) this.workflowHistory = [];
    const last = this.workflowHistory[this.workflowHistory.length - 1];

    if (ctx && last && last.requestId === ctx.id && !last.undone) {
      // Another save in the same request: one undo step, keep the first snapshot
      last.toStatus = this.status;
      last.toStage = this.currentStage;
      if (meta.action) last.action = meta.action;
      if (meta.note) last.note = meta.note;
      if (meta.cancelledPayments?.length) last.cancelledPayments.push(...meta.cancelledPayments);
    } else {
      this.workflowHistory.push({
        fromStatus: original.status,
        toStatus: this.status,
        fromStage: original.currentStage,
        toStage: this.currentStage,
        changedAt: new Date(),
        changedBy: actor?._id || refId(this.updatedBy) || undefined,
        changedByRole: ctx?.req?.userRole || actor?.role || undefined,
        requestId: ctx?.id,
        action: meta.action,
        note: meta.note,
        snapshot: original,
        cancelledPayments: meta.cancelledPayments || []
      });
      if (this.workflowHistory.length > MAX_WORKFLOW_HISTORY) {
        this.workflowHistory.splice(0, this.workflowHistory.length - MAX_WORKFLOW_HISTORY);
      }
    }
    this.$locals.workflowMeta = null;
    next();
  } catch (err) {
    // History must never block a real save
    console.error('⚠️ workflowHistory hook failed:', err.message);
    next();
  }
});

applicationSchema.post('save', function () {
  this.$locals.workflowOriginal = captureWorkflowState(this);
  this.$locals.skipWorkflowHistory = false;
});

// Pre-save middleware to generate application number (atomic, race-condition safe)
applicationSchema.pre('save', async function(next) {
  if (this.isNew && !this.applicationNumber) {
    try {
      const { generateApplicationNumber } = require('../utils/applicationNumberGenerator');
      this.applicationNumber = await generateApplicationNumber({
        franchiseId: this.franchise || null,
        ApplicationModel: this.constructor
      });
    } catch (err) {
      return next(err);
    }
  }
  next();
});

// Franchise multi-tenancy — compound unique per franchise
applicationSchema.plugin(franchisePlugin);
applicationSchema.index({ applicationNumber: 1, franchise: 1 }, { unique: true });

module.exports = mongoose.model('Application', applicationSchema);