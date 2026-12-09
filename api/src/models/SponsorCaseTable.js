const mongoose = require('mongoose');
const franchisePlugin = require('../utils/franchisePlugin');

/**
 * The "Sponsor a Case" table on the public /donate page. One per franchise.
 * Admins manage the columns and rows; each row gets a "Sponsor" button in a
 * last Action column. How far a row is sponsored is NOT stored here: it comes
 * from the Sponsorship collection (the active pledges on the row id), so
 * saving the table can never undo a visitor's sponsorship.
 */
const columnSchema = new mongoose.Schema({
  // Stable id the row cells are keyed by; renaming the label keeps the data.
  key: { type: String, required: true, trim: true, maxlength: 40 },
  label: { type: String, default: '', trim: true, maxlength: 120 },
  align: { type: String, enum: ['left', 'center', 'right'], default: 'left' }
}, { _id: false });

// Row _id is kept across saves: sponsorships point at it.
const rowSchema = new mongoose.Schema({
  cells: { type: Map, of: String, default: {} }
});

const DEFAULT_COLUMNS = [
  { key: 'sl_no', label: 'Sl No', align: 'center' },
  { key: 'application_no', label: 'Application No', align: 'center' },
  { key: 'need', label: 'Need', align: 'left' },
  { key: 'summary', label: 'Case Summary', align: 'left' },
  { key: 'amount', label: 'Amount Required', align: 'right' },
  { key: 'area', label: 'Area', align: 'left' }
];

const sponsorCaseTableSchema = new mongoose.Schema({
  // Off until an admin turns it on, so the donate page is unchanged by default.
  enabled: { type: Boolean, default: false },
  // Relative to the campaign block (progress bar, donate card, supporters)
  position: { type: String, enum: ['above', 'below'], default: 'above' },
  title: { type: String, default: '', maxlength: 120 },        // '' = "Sponsor a Case"
  subtitle: { type: String, default: '', maxlength: 400 },
  actionHeader: { type: String, default: '', maxlength: 40 },  // '' = "Action"
  // Column whose value is what each case needs in all ('' = none: a case closes at its first sponsor)
  amountColumn: { type: String, default: 'amount', maxlength: 40 },
  columns: { type: [columnSchema], default: () => DEFAULT_COLUMNS.map((c) => ({ ...c })) },
  rows: [rowSchema],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
  timestamps: true
});

// franchisePlugin indexes `franchise`; one table per franchise is kept by the
// controller's find-then-save, like DonatePage.
sponsorCaseTableSchema.plugin(franchisePlugin);

module.exports = mongoose.model('SponsorCaseTable', sponsorCaseTableSchema);
