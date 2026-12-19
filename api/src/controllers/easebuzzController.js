const crypto = require('crypto');
const { Donation, Franchise, WebsiteSettings } = require('../models');
const orgConfig = require('../config/orgConfig');
const EasebuzzTransaction = require('../models/EasebuzzTransaction');
const Sponsorship = require('../models/Sponsorship');
const easebuzz = require('../services/easebuzzService');
const PDFReceiptService = require('../services/pdfReceiptService');
const ResponseHelper = require('../utils/responseHelper');
const { isAllowedOrigin } = require('../utils/allowedOrigin');
const config = require('../config/environment');
const { campaignFromSettings, campaignTotals } = require('../services/donationCampaignService');

// Statuses that will not change again on their own — the status page stops
// asking Easebuzz once a transaction reaches one of these.
const FINAL_STATUSES = ['success', 'failure', 'usercancelled', 'dropped', 'bounced', 'autorefunded', 'initiate_failed', 'amount_mismatch'];

// Easebuzz's default per-transaction ceiling (₹99,99,999)
const MAX_AMOUNT = 9999999;

// Donations above this (₹) need the donor's PAN for the receipt and the
// trust's donor reporting. The site's donate dialog asks for it at the same line.
const PAN_THRESHOLD = 50000;
const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const bypass = { bypassFranchise: true };

const receipts = new PDFReceiptService();

// Easebuzz's payment mode codes, spelled out for the receipt
const PAYMENT_MODES = { CC: 'Credit Card', DC: 'Debit Card', NB: 'Net Banking', UPI: 'UPI', MW: 'Wallet', EMI: 'EMI', OM: 'Ola Money' };

/** The receipt link is public, so show only the last four characters of the PAN. */
function maskPan(pan) {
  return pan ? `XXXXXX${pan.slice(-4)}` : undefined;
}

/**
 * Organisation details for the receipt header, picked in the same order as the
 * public site's footer: Website Settings → Contact Details, then the franchise's
 * own settings, then the deployment's org config. The preset registration
 * number is a placeholder, so only a real one (franchise or ORG_REG_NUMBER) prints.
 */
async function receiptOrg(franchiseId) {
  const [franchise, site] = await Promise.all([
    Franchise.findById(franchiseId).select('displayName regNumber settings').lean(),
    WebsiteSettings.findOne({ franchise: franchiseId }).select('contactDetails').lean(),
  ]);
  const s = franchise?.settings || {};
  const contact = site?.contactDetails || {};
  return {
    name: franchise?.displayName || orgConfig.displayName,
    regNumber: s.regNumber || franchise?.regNumber || process.env.ORG_REG_NUMBER || '',
    address: contact.address || s.address || orgConfig.address,
    phone: contact.phone || s.contactPhone || orgConfig.phone,
    email: contact.email || s.contactEmail || orgConfig.email,
    website: s.websiteUrl || orgConfig.website,
    letterhead: orgConfig.receiptLetterhead || null, // receipt header lines, when the deployment sets them
  };
}

/** Easebuzz accepts letters, digits and & - . _ ( ) / , @ in the name. */
function cleanName(name) {
  return String(name || '').replace(/[^a-zA-Z0-9&\-._ ()/,@]/g, '').replace(/\s+/g, ' ').trim().slice(0, 150);
}

function apiBaseUrl(req) {
  const proto = (req.get('x-forwarded-proto') || req.protocol).split(',')[0].trim();
  const host = (req.get('x-forwarded-host') || req.get('host')).split(',')[0].trim();
  return `${proto}://${host}`;
}

/** The site origin the donor came from — only one this API already trusts. */
function returnUrlFor(req) {
  const origin = req.get('origin');
  return origin && isAllowedOrigin(origin) ? origin : config.FRONTEND_URL.replace(/\/$/, '');
}

function statusPageUrl(txn) {
  return `${txn.returnUrl}/donate/status?txnid=${encodeURIComponent(txn.txnid)}`;
}

/** Create the Donation for a paid transaction exactly once (surl and webhook can race). */
async function recordDonation(txn) {
  const idempotencyKey = `easebuzz_${txn.txnid}`;
  try {
    const donation = await Donation.create({
      amount: txn.amount,
      method: 'online',
      status: 'completed',
      anonymousDonor: { name: txn.donor.name, email: txn.donor.email || undefined, phone: txn.donor.phone },
      ...(txn.donor.pan && { tax: { panRequired: true, panNumber: txn.donor.pan } }),
      ...(txn.donor.anonymous && { preferences: { isAnonymous: true } }),
      paymentDetails: {
        online: {
          gateway: 'easebuzz',
          transactionId: txn.txnid,
          paymentId: txn.easepayid,
          orderId: txn.bankRefNum,
          status: 'success',
        },
      },
      campaign: { source: 'website' },
      verification: { status: 'verified', verifiedAt: new Date(), notes: 'Confirmed by Easebuzz' },
      idempotencyKey,
      notes: `Online donation via Easebuzz${txn.mode ? ` (${txn.mode})` : ''}`
        + (txn.sponsorship ? ` — Sponsor a Case, sponsor No. ${txn.sponsorNumber}` : ''),
      franchise: txn.franchise,
    });
    return donation._id;
  } catch (error) {
    if (error.code !== 11000) throw error;
    const existing = await Donation.findOne({ idempotencyKey, franchise: txn.franchise }).select('_id');
    if (!existing) throw error;
    return existing._id;
  }
}

/**
 * A paid "Pay now" for a Sponsor a Case pledge: record the payment on the
 * pledge and mark it "Payment received". Only the first confirmed payment is
 * recorded. A pledge cancelled meanwhile keeps its status (an admin decides
 * whether to reopen it) but still shows the payment.
 */
async function markSponsorshipPaid(txn) {
  const payment = { txnid: txn.txnid, donation: txn.donation, amount: txn.amount, mode: txn.mode, paidAt: new Date() };
  const unpaid = { _id: txn.sponsorship, franchise: txn.franchise, 'payment.txnid': { $exists: false } };
  const { modifiedCount } = await Sponsorship.updateOne({ ...unpaid, active: true }, { $set: { payment, status: 'paid' } });
  if (!modifiedCount) await Sponsorship.updateOne(unpaid, { $set: { payment } });
}

/** Apply a hash-verified Easebuzz payload (surl/furl, webhook or Transaction API). */
async function applyResult(txn, result, via) {
  const status = String(result.status || '').toLowerCase();
  // Webhooks arrive in any order — a late "pending" must not undo a payment.
  if (txn.status === 'success' && status !== 'success') return txn;

  const amountMatches = Math.abs(parseFloat(result.amount) - txn.amount) < 0.005;
  txn.status = amountMatches ? status : 'amount_mismatch';
  txn.errorMessage = amountMatches
    ? result.error_Message || result.error || ''
    : `Easebuzz reported ${result.amount}, expected ${txn.amount}`;
  txn.easepayid = result.easepayid || txn.easepayid;
  txn.mode = result.mode || txn.mode;
  txn.bankRefNum = result.bank_ref_num || txn.bankRefNum;
  txn.updatedVia = via;

  if (txn.status === 'success' && !txn.donation) {
    txn.donation = await recordDonation(txn);
    // Before txn.save(): if this fails, the next callback or status check retries both.
    if (txn.sponsorship) await markSponsorshipPaid(txn);
  }
  await txn.save();
  return txn;
}

/** GET /api/easebuzz/config — whether this franchise takes online payments. */
exports.getConfig = (req, res) => {
  return ResponseHelper.success(res, { enabled: easebuzz.isEnabledFor(req.franchise) });
};

/**
 * GET /api/easebuzz/goal — public: the fundraising goal set under Website
 * Settings → Donation (or the Donation Page builder), and how much the gateway
 * has raised towards it inside the campaign dates. Counts only completed
 * Easebuzz donations, so the bar moves with each successful payment.
 */
exports.getGoal = async (req, res) => {
  try {
    if (!req.franchiseId) return ResponseHelper.success(res, { enabled: false });
    const site = await WebsiteSettings.findOne({ franchise: req.franchiseId }).select('donation').lean();
    const campaign = campaignFromSettings(site?.donation);
    if (!campaign.goalEnabled || campaign.target <= 0) return ResponseHelper.success(res, { enabled: false });

    const totals = await campaignTotals(req.franchiseId, campaign);
    return ResponseHelper.success(res, {
      enabled: true,
      title: campaign.title,
      target: campaign.target,
      raised: totals.raised,
      onlineRaised: totals.onlineRaised,
      manualRaised: totals.manualRaised,
      donations: totals.donations,
    });
  } catch (error) {
    console.error('[easebuzz] goal error:', error);
    return ResponseHelper.error(res, 'Failed to load the donation goal', 500);
  }
};

/** POST /api/easebuzz/initiate — public: start a donation, returns the checkout URL. */
exports.initiate = async (req, res) => {
  try {
    if (!easebuzz.isEnabledFor(req.franchise)) {
      return ResponseHelper.error(res, 'Online payment is not available', 403);
    }

    // "Pay now" after a Sponsor a Case pledge: the payment is that pledge, for
    // its full amount (not what the form sends), and marks it paid on success.
    let sponsorship = null;
    if (req.body.sponsorship) {
      const id = String(req.body.sponsorship);
      sponsorship = /^[a-f0-9]{24}$/i.test(id)
        ? await Sponsorship.findOne({ _id: id, franchise: req.franchiseId || null }).select('sponsorNumber amount status active').lean()
        : null;
      if (!sponsorship) return ResponseHelper.error(res, 'This sponsorship was not found — please contact us to pay for it', 404);
      if (!sponsorship.active) return ResponseHelper.error(res, 'This sponsorship has been cancelled — please contact us to pay for it', 409);
      if (sponsorship.status === 'paid') return ResponseHelper.error(res, 'This sponsorship has already been paid. Thank you!', 409);
    }

    const amount = sponsorship ? sponsorship.amount : Math.round(parseFloat(req.body.amount) * 100) / 100;
    const name = cleanName(req.body.name);
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = String(req.body.phone || '').replace(/[\s()-]/g, '');
    // Donor asked to stay off the public donors list on /donate
    const anonymous = req.body.anonymous === true || req.body.anonymous === 'true';
    const panRequired = amount > PAN_THRESHOLD;
    const pan = panRequired ? String(req.body.pan || '').replace(/\s/g, '').toUpperCase() : undefined;

    if (!Number.isFinite(amount) || amount < 1 || amount > MAX_AMOUNT) {
      return ResponseHelper.error(res, `Enter an amount between ₹1 and ₹${MAX_AMOUNT.toLocaleString('en-IN')}`, 400);
    }
    if (name.length < 2) {
      return ResponseHelper.error(res, 'Enter your name (English letters)', 400);
    }
    // Email is optional for the donor; a given one must be valid.
    if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200)) {
      return ResponseHelper.error(res, 'Enter a valid email address, or leave it blank', 400);
    }
    if (!/^\+?\d{10,15}$/.test(phone)) {
      return ResponseHelper.error(res, 'Enter a valid phone number', 400);
    }
    if (panRequired && !PAN_PATTERN.test(pan)) {
      return ResponseHelper.error(res, `PAN is required for donations above ₹${PAN_THRESHOLD.toLocaleString('en-IN')}. Enter a valid PAN (e.g. ABCDE1234F)`, 400);
    }

    // Easebuzz requires an email. Without the donor's, the organisation's
    // contact email goes to the gateway only; the donor's records stay blank.
    const gatewayEmail = email || (await receiptOrg(req.franchiseId)).email;
    if (!gatewayEmail) {
      return ResponseHelper.error(res, 'Enter your email address to continue', 400);
    }

    const txnid = `DN${Date.now().toString(36)}${crypto.randomBytes(5).toString('hex')}`.toUpperCase();
    const txn = await EasebuzzTransaction.create({
      txnid,
      amount,
      donor: { name, email, phone, pan, anonymous },
      ...(sponsorship && { sponsorship: sponsorship._id, sponsorNumber: sponsorship.sponsorNumber }),
      returnUrl: returnUrlFor(req),
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
      franchise: req.franchiseId,
    });

    const callbackUrl = `${apiBaseUrl(req)}/api/easebuzz/callback/response`;
    try {
      const { checkoutUrl } = await easebuzz.initiatePayment({
        txnid,
        amount: amount.toFixed(2),
        productinfo: 'Donation',
        firstname: name,
        email: gatewayEmail,
        phone: phone.replace(/^\+/, ''),
        surl: callbackUrl,
        furl: callbackUrl,
      });
      return ResponseHelper.success(res, { txnid, checkoutUrl }, 'Payment initiated');
    } catch (error) {
      console.error(`[easebuzz] initiate failed for ${txnid}:`, error.message);
      txn.status = 'initiate_failed';
      txn.errorMessage = error.message;
      await txn.save();
      return ResponseHelper.error(res, 'Could not start the payment. Please try again in a moment.', 502);
    }
  } catch (error) {
    console.error('[easebuzz] initiate error:', error);
    return ResponseHelper.error(res, 'Could not start the payment. Please try again in a moment.', 500);
  }
};

/**
 * POST /api/easebuzz/callback/response — surl and furl. Easebuzz form-posts
 * the result from the donor's browser; we record it and send them back to the
 * site's status page. An unverifiable post changes nothing — the status page
 * then asks the Transaction API instead.
 */
exports.handleResponse = async (req, res) => {
  const result = req.body || {};
  const txn = result.txnid
    ? await EasebuzzTransaction.findOne({ txnid: String(result.txnid) }).setOptions(bypass).catch(() => null)
    : null;
  if (!txn) return res.status(404).send('Unknown transaction');

  try {
    if (easebuzz.verifyResponse(result)) await applyResult(txn, result, 'surl');
    else console.warn(`[easebuzz] response hash mismatch for ${txn.txnid}`);
  } catch (error) {
    console.error(`[easebuzz] response handling failed for ${txn.txnid}:`, error);
  }
  return res.redirect(303, statusPageUrl(txn));
};

/**
 * POST /api/easebuzz/callback/webhook — transaction webhook configured in the
 * Easebuzz dashboard. Easebuzz retries anything but a 200, so unknown txnids
 * (other payments on the same merchant account) are acknowledged too.
 */
exports.webhook = async (req, res) => {
  const result = req.body || {};
  if (!easebuzz.verifyResponse(result)) return res.status(400).send('Invalid hash');

  try {
    const txn = await EasebuzzTransaction.findOne({ txnid: String(result.txnid) }).setOptions(bypass);
    if (txn) await applyResult(txn, result, 'webhook');
    return res.status(200).send('OK');
  } catch (error) {
    console.error(`[easebuzz] webhook failed for ${result.txnid}:`, error);
    return res.status(500).send('Error');
  }
};

/** GET /api/easebuzz/status/:txnid — public: result for the site's status page. */
exports.getStatus = async (req, res) => {
  try {
    const txn = await EasebuzzTransaction.findOne({ txnid: String(req.params.txnid), franchise: req.franchiseId });
    if (!txn) return ResponseHelper.error(res, 'Transaction not found', 404);

    if (!FINAL_STATUSES.includes(txn.status) && easebuzz.isEnabledFor(req.franchise)) {
      try {
        const result = await easebuzz.retrieveTransaction(txn.txnid);
        if (result) await applyResult(txn, result, 'status_api');
      } catch (error) {
        console.warn(`[easebuzz] status lookup failed for ${txn.txnid}:`, error.message);
      }
    }

    const donation = txn.donation
      ? await Donation.findOne({ _id: txn.donation, franchise: txn.franchise }).select('donationNumber')
      : null;

    return ResponseHelper.success(res, {
      txnid: txn.txnid,
      status: txn.status,
      final: FINAL_STATUSES.includes(txn.status),
      amount: txn.amount,
      mode: txn.mode || null,
      easepayid: txn.easepayid || null,
      donationNumber: donation?.donationNumber || null,
      sponsorNumber: txn.sponsorship ? txn.sponsorNumber : null,
      createdAt: txn.createdAt,
    });
  } catch (error) {
    console.error('[easebuzz] status error:', error);
    return ResponseHelper.error(res, 'Failed to load payment status', 500);
  }
};

/** GET /api/easebuzz/receipt/:txnid — public: PDF receipt for a successful donation. */
exports.getReceipt = async (req, res) => {
  try {
    const txn = await EasebuzzTransaction.findOne({ txnid: String(req.params.txnid), franchise: req.franchiseId });
    if (!txn || txn.status !== 'success') return ResponseHelper.error(res, 'Receipt not available', 404);

    const donation = txn.donation
      ? await Donation.findOne({ _id: txn.donation, franchise: txn.franchise }).select('donationNumber createdAt')
      : null;
    const receiptNumber = donation?.donationNumber || txn.txnid;

    const pdf = await receipts.generateDonationReceipt({
      org: await receiptOrg(txn.franchise),
      receiptNumber,
      date: donation?.createdAt || txn.updatedAt,
      amount: txn.amount,
      donor: { ...txn.donor.toObject(), pan: maskPan(txn.donor.pan) },
      payment: {
        mode: PAYMENT_MODES[txn.mode] || txn.mode,
        paymentId: txn.easepayid,
        reference: txn.txnid,
        bankRef: txn.bankRefNum,
      },
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="donation-receipt-${receiptNumber}.pdf"`);
    return res.send(pdf);
  } catch (error) {
    console.error('[easebuzz] receipt error:', error);
    return ResponseHelper.error(res, 'Failed to generate the receipt', 500);
  }
};

// Offline payment methods, spelled out for the receipt
const METHOD_LABELS = {
  online: 'Online', bank_transfer: 'Bank Transfer', cash: 'Cash', cheque: 'Cheque',
  card: 'Card', upi: 'UPI', digital_wallet: 'Wallet',
};

/**
 * PDF receipt for any completed donation, for admins re-issuing a receipt the
 * donor missed at checkout. Online (Easebuzz) gifts produce exactly the
 * receipt the donor could download; donations recorded in the ERP use the
 * donor and payment details stored on the Donation.
 * Returns { pdf, receiptNumber }, or null when the donation is not receiptable.
 */
exports.buildDonationReceipt = async (donation) => {
  if (!donation || donation.status !== 'completed') return null;
  const franchiseId = donation.franchise;
  const receiptNumber = donation.donationNumber || String(donation._id);

  const txn = await EasebuzzTransaction.findOne({ donation: donation._id, franchise: franchiseId, status: 'success' });
  if (txn) {
    const pdf = await receipts.generateDonationReceipt({
      org: await receiptOrg(franchiseId),
      receiptNumber,
      date: donation.createdAt || txn.updatedAt,
      amount: txn.amount,
      donor: { ...txn.donor.toObject(), pan: maskPan(txn.donor.pan) },
      payment: {
        mode: PAYMENT_MODES[txn.mode] || txn.mode,
        paymentId: txn.easepayid,
        reference: txn.txnid,
        bankRef: txn.bankRefNum,
      },
    });
    return { pdf, receiptNumber };
  }

  // Recorded in the ERP: named donor, or the payer details on the donation
  const donor = donation.donor && typeof donation.donor === 'object' && donation.donor.name ? donation.donor : null;
  const payer = donation.anonymousDonor || {};
  const pd = donation.paymentDetails || {};
  const pan = donation.tax?.panNumber || donor?.taxDetails?.panNumber;
  const paymentId = pd.online?.paymentId || pd.upi?.transactionId || pd.bankTransfer?.transactionId
    || pd.card?.transactionId || pd.cheque?.chequeNumber || pd.cash?.receiptNumber;
  const reference = pd.online?.transactionId || pd.bankTransfer?.utrNumber || donation.donationNumber;

  const pdf = await receipts.generateDonationReceipt({
    org: await receiptOrg(franchiseId),
    receiptNumber,
    date: donation.timeline?.completedAt || donation.createdAt,
    amount: donation.amount,
    donor: {
      name: donor?.name || payer.name || 'Well-wisher',
      phone: donor?.phone || payer.phone || '',
      email: donor?.email || payer.email || '',
      pan: maskPan(pan),
    },
    payment: {
      mode: METHOD_LABELS[donation.method] || donation.method,
      paymentId: paymentId || '-',
      reference: reference || '-',
      bankRef: pd.online?.orderId || pd.bankTransfer?.bankName || pd.cheque?.bankName || '-',
    },
  });
  return { pdf, receiptNumber };
};

/**
 * Gateway details of an online donation for the admin detail view
 * (full PAN — admins only), or null for donations recorded in the ERP.
 */
exports.gatewayDetailsForDonation = async (donation) => {
  const txn = await EasebuzzTransaction.findOne({ donation: donation._id, franchise: donation.franchise })
    .select('txnid status mode easepayid bankRefNum donor sponsorNumber sponsorship returnUrl createdAt updatedAt')
    .lean();
  if (!txn) return null;
  return {
    gateway: 'easebuzz',
    txnid: txn.txnid,
    status: txn.status,
    mode: PAYMENT_MODES[txn.mode] || txn.mode || null,
    paymentId: txn.easepayid || null,
    bankRef: txn.bankRefNum || null,
    pan: txn.donor?.pan || null,
    keepNamePrivate: !!txn.donor?.anonymous,
    sponsorNumber: txn.sponsorship ? txn.sponsorNumber : null,
    startedAt: txn.createdAt,
    confirmedAt: txn.updatedAt,
  };
};
