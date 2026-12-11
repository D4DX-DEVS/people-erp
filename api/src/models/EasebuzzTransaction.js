const mongoose = require('mongoose');
const franchisePlugin = require('../utils/franchisePlugin');

/**
 * One online donation attempt through Easebuzz. The Donation itself is only
 * created once Easebuzz confirms success, so abandoned checkouts never show up
 * as "pending" donations in the ERP.
 */
const easebuzzTransactionSchema = new mongoose.Schema({
  // Our reference, sent to Easebuzz as `txnid`
  txnid: { type: String, required: true, unique: true },
  amount: { type: Number, required: true, min: 1 },
  donor: {
    name: { type: String, required: true },
    // Optional; '' when the donor left it blank (Easebuzz got the
    // organisation's contact email instead — see easebuzzController.initiate).
    email: { type: String, default: '' },
    phone: { type: String, required: true },
    // Collected only for gifts above PAN_THRESHOLD (see easebuzzController)
    pan: { type: String, uppercase: true, trim: true },
    // Keep the name off the public donors list (/donate); copied to
    // Donation.preferences.isAnonymous on success.
    anonymous: { type: Boolean, default: false },
  },

  // Easebuzz status as reported: initiated, pending, success, failure,
  // usercancelled, dropped, bounced, autorefunded… (kept free-form so a new
  // gateway status never fails validation).
  status: { type: String, default: 'initiated' },
  easepayid: String,
  mode: String,
  bankRefNum: String,
  errorMessage: String,
  // Which channel last updated the status: 'surl', 'webhook' or 'status_api'
  updatedVia: String,

  // Site origin the donor started on — where the result redirect sends them back
  returnUrl: String,
  donation: { type: mongoose.Schema.Types.ObjectId, ref: 'Donation', default: null },
  // "Pay now" for a Sponsor a Case pledge: the payment is that pledge in full
  // and marks it paid on success.
  sponsorship: { type: mongoose.Schema.Types.ObjectId, ref: 'Sponsorship', default: null },
  sponsorNumber: Number,
  ipAddress: String,
  userAgent: String,
}, { timestamps: true });

easebuzzTransactionSchema.plugin(franchisePlugin);

module.exports = mongoose.model('EasebuzzTransaction', easebuzzTransactionSchema);
