const mongoose = require('mongoose');
const franchisePlugin = require('../utils/franchisePlugin');

/**
 * A visitor's offer to sponsor one row of the "Sponsor a Case" table on
 * /donate. While a sponsorship is active the row shows "Sponsored"; an admin
 * cancelling it (or deleting it) opens the case again.
 */
const STATUSES = ['new', 'contacted', 'paid', 'cancelled'];

const sponsorshipSchema = new mongoose.Schema({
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
  mobile: { type: String, required: true, trim: true, maxlength: 20 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
  country: { type: String, required: true, trim: true, maxlength: 80 },
  city: { type: String, required: true, trim: true, maxlength: 80 },
  amount: { type: Number, required: true, min: 1 },
  status: { type: String, enum: STATUSES, default: 'new' },
  // status !== 'cancelled'; kept as its own field for the partial unique index
  // (equality filters work on every MongoDB version, $in/$ne do not).
  active: { type: Boolean, default: true },
  ipAddress: { type: String, default: '' },
  handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
  timestamps: true
});

sponsorshipSchema.plugin(franchisePlugin);
sponsorshipSchema.index({ franchise: 1, sponsorNumber: 1 }, { unique: true });
// One active sponsor per case: two visitors submitting at once cannot both win.
sponsorshipSchema.index(
  { franchise: 1, row: 1 },
  { unique: true, partialFilterExpression: { active: true }, name: 'one_active_sponsor_per_case' }
);
sponsorshipSchema.index({ franchise: 1, createdAt: -1 });

sponsorshipSchema.statics.STATUSES = STATUSES;

module.exports = mongoose.model('Sponsorship', sponsorshipSchema);
