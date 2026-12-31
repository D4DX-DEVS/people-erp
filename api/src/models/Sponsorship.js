const mongoose = require('mongoose');
const franchisePlugin = require('../utils/franchisePlugin');

/**
 * A visitor's pledge towards one row of the "Sponsor a Case" table on
 * /donate. A case can have many sponsors: the active (not cancelled) amounts
 * add up to what is sponsored, and the row shows "Sponsored" once they reach
 * the case's amount. An admin cancelling (or deleting) one frees its share.
 */
const STATUSES = ['new', 'contacted', 'paid', 'cancelled'];
/** website = the sponsor form on /donate; offline = an admin recorded money received outside the gateway */
const SOURCES = ['website', 'offline'];
const fromWebsite = function () { return this.source !== 'offline'; };

const sponsorshipSchema = new mongoose.Schema({
  source: { type: String, enum: SOURCES, default: 'website' },
  // Per-franchise series from the atomic Counter, starting at 0
  sponsorNumber: { type: Number, required: true, min: 0 },
  // SponsorCaseTable.rows._id
  row: { type: mongoose.Schema.Types.ObjectId, required: true },
  // The row as it read when sponsored (column label → cell), so the record
  // still makes sense after the table is edited or the row removed.
  caseDetails: [{
    _id: false,
    label: { type: String, default: '' },
    value: { type: String, default: '' }
  }],
  name: { type: String, required: true, trim: true, maxlength: 120 },
  mobile: { type: String, required: fromWebsite, default: '', trim: true, maxlength: 20 },
  email: { type: String, default: '', trim: true, lowercase: true, maxlength: 160 }, // optional
  country: { type: String, required: fromWebsite, default: '', trim: true, maxlength: 80 },
  city: { type: String, required: fromWebsite, default: '', trim: true, maxlength: 80 },
  amount: { type: Number, required: true, min: 1 },
  status: { type: String, enum: STATUSES, default: 'new' },
  // status !== 'cancelled' — the pledges that count towards the case
  active: { type: Boolean, default: true },
  // The sponsor's "Pay now" online payment, once Easebuzz confirmed it
  // (set by easebuzzController; the first confirmed payment only).
  payment: {
    txnid: String,
    donation: { type: mongoose.Schema.Types.ObjectId, ref: 'Donation' },
    amount: Number,
    mode: String,
    paidAt: Date
  },
  // Offline entries only: when the money came in, and an office-only note
  receivedOn: { type: Date, default: null },
  note: { type: String, default: '', trim: true, maxlength: 300 },
  ipAddress: { type: String, default: '' },
  handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
  timestamps: true
});

sponsorshipSchema.plugin(franchisePlugin);
sponsorshipSchema.index({ franchise: 1, sponsorNumber: 1 }, { unique: true });
// Summing a case's active pledges. (The old unique index
// one_active_sponsor_per_case is dropped at startup by config/database.js.)
sponsorshipSchema.index({ franchise: 1, row: 1, active: 1 });
sponsorshipSchema.index({ franchise: 1, createdAt: -1 });

sponsorshipSchema.statics.STATUSES = STATUSES;

module.exports = mongoose.model('Sponsorship', sponsorshipSchema);
