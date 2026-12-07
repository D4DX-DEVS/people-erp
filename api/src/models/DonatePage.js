const mongoose = require('mongoose');
const franchisePlugin = require('../utils/franchisePlugin');
const { sectionSchema, heroSchema } = require('./pageSectionSchema');

/**
 * The public /donate page: online payment, the campaign's detailed progress,
 * the donors list and admin-built sections. One per franchise. A franchise
 * with no record gets these defaults (live), so the page works before anyone
 * opens the builder. The campaign itself (goal, dates) lives on
 * WebsiteSettings.donation, shared with the home page's progress bar.
 */
/**
 * Money the campaign received outside the payment gateway (cash, cheque,
 * bank transfer, events…), entered by an admin. Every entry adds to the
 * progress bar's raised total on the home page and /donate; entries never
 * appear in the public supporters list.
 */
const manualContributionSchema = new mongoose.Schema({
  label: { type: String, required: true, trim: true, maxlength: 120 },
  amount: { type: Number, required: true, min: 0.01, max: 100000000000 },
  receivedOn: { type: Date, default: null },
  note: { type: String, default: '', trim: true, maxlength: 300 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

const donatePageSchema = new mongoose.Schema({
  status: {
    type: String,
    enum: ['draft', 'published'],
    default: 'published'
  },
  hero: heroSchema,
  // The donate card beside the progress panel
  donateCard: {
    eyebrow: { type: String, default: '', maxlength: 60 },     // '' = "Support Our Mission"
    title: { type: String, default: '', maxlength: 120 },      // '' = "Make a Donation"
    description: { type: String, default: '', maxlength: 400 },
    presetAmounts: { type: [Number], default: [500, 1000, 2000, 5000, 10000, 25000] }
  },
  // Which figures the progress panel shows
  progress: {
    title: { type: String, default: '', maxlength: 120 },      // '' = campaign title / "Campaign Progress"
    showDays: { type: Boolean, default: true },
    showDates: { type: Boolean, default: true },
    showDonations: { type: Boolean, default: true },
    showDonors: { type: Boolean, default: true },
    showAverage: { type: Boolean, default: true },
    showHighest: { type: Boolean, default: false },
    showRemaining: { type: Boolean, default: true }
  },
  // Public list of recent payments, 10 per page
  donors: {
    visible: { type: Boolean, default: true },
    title: { type: String, default: '', maxlength: 120 },      // '' = "Recent Supporters"
    subtitle: { type: String, default: '', maxlength: 300 },
    // full: "Anita Joseph" · short: "Anita J." · anonymous: everyone shown as "Anonymous Donor"
    nameDisplay: { type: String, enum: ['full', 'short', 'anonymous'], default: 'short' },
    showAmounts: { type: Boolean, default: true }
  },
  // Account / UPI / QR from Website Settings → Donation
  showBankDetails: { type: Boolean, default: true },
  // Builder sections: 'top' = between the hero and the campaign block,
  // 'bottom' = after the campaign block (progress, donate card, donors list)
  sectionsPosition: { type: String, enum: ['top', 'bottom'], default: 'bottom' },
  sections: [sectionSchema],
  seo: {
    title: { type: String, default: '' },
    description: { type: String, default: '' }
  },
  // Written only through the contribution endpoints (atomic $push/$set/$pull),
  // never by the page save, and never sent to the public.
  manualContributions: [manualContributionSchema],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
  timestamps: true
});

// franchisePlugin already indexes `franchise`; one page per franchise is kept
// by the controller's find-then-save (a second index spec on the same key
// would clash with the plugin's).
donatePageSchema.plugin(franchisePlugin);

module.exports = mongoose.model('DonatePage', donatePageSchema);
