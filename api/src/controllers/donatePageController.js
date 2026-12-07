const mongoose = require('mongoose');
const { Donation, WebsiteSettings } = require('../models');
const DonatePage = require('../models/DonatePage');
const easebuzz = require('../services/easebuzzService');
const { hydrateSections } = require('../utils/siteContent');
const { campaignFromSettings, campaignMatch, campaignTotals, round2 } = require('../services/donationCampaignService');

// The donors list always pages ten at a time, newest first.
const DONORS_PER_PAGE = 10;
const MAX_PRESETS = 8;
const MAX_AMOUNT = 9999999; // Easebuzz's per-transaction ceiling
const NAME_DISPLAYS = ['full', 'short', 'anonymous'];
const SECTION_POSITIONS = ['top', 'bottom'];
// Manual (non-gateway) contributions: a sanity cap on entries and per-entry amount
const MAX_CONTRIBUTIONS = 200;
const MAX_CONTRIBUTION = 100000000000; // ₹10,000 crore

const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** The schema defaults, as a plain object — what a franchise without a saved page gets. */
function defaultPage() {
  const page = new DonatePage({}).toObject({ versionKey: false });
  delete page._id;
  delete page.manualContributions;
  return page;
}

async function loadPage(franchiseId) {
  return DonatePage.findOne({ franchise: franchiseId })
    .select('-createdBy -updatedBy -__v -manualContributions')
    .lean();
}

async function loadCampaign(franchiseId) {
  const site = await WebsiteSettings.findOne({ franchise: franchiseId }).select('donation').lean();
  return { site, campaign: campaignFromSettings(site?.donation) };
}

/** Title-case a name typed all lower or all upper case; mixed case is the donor's own. */
function tidyName(name) {
  const raw = String(name || '').replace(/\s+/g, ' ').trim();
  if (raw !== raw.toLowerCase() && raw !== raw.toUpperCase()) return raw;
  return raw.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, lead, ch) => lead + ch.toUpperCase());
}

/**
 * The name the public list shows, or null for "Anonymous Donor".
 * short: given name + one initial — "Mohammed Ashraf K T" → "Mohammed A.",
 * "K T Ashraf" → "Ashraf" (lone initials are skipped as the given name).
 */
function publicName(name, mode, isAnonymous) {
  if (isAnonymous || mode === 'anonymous') return null;
  const full = tidyName(name);
  if (!full) return null;
  if (mode === 'full') return full;
  const words = full.split(' ');
  const long = words.filter((w) => w.replace(/\./g, '').length > 1);
  const given = long[0] || words[0];
  const next = long[1];
  return next ? `${given} ${next[0].toUpperCase()}.` : given;
}

function sanitizePresets(input, current) {
  if (!Array.isArray(input)) return current;
  const amounts = [...new Set(input.map((n) => Math.round(Number(n))))]
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= MAX_AMOUNT)
    .sort((a, b) => a - b)
    .slice(0, MAX_PRESETS);
  return amounts;
}

/** Apply the builder's payload onto the page document, field by field. */
function applyPageFields(page, body) {
  const { status, hero, donateCard, progress, donors, showBankDetails, sectionsPosition, sections, seo } = body;
  if (status === 'draft' || status === 'published') page.status = status;
  if (hero !== undefined) page.hero = hero || {};

  if (donateCard && typeof donateCard === 'object') {
    const cur = page.donateCard || {};
    page.donateCard = {
      eyebrow: donateCard.eyebrow !== undefined ? cleanText(donateCard.eyebrow, 60) : cur.eyebrow,
      title: donateCard.title !== undefined ? cleanText(donateCard.title, 120) : cur.title,
      description: donateCard.description !== undefined ? cleanText(donateCard.description, 400) : cur.description,
      presetAmounts: sanitizePresets(donateCard.presetAmounts, cur.presetAmounts),
    };
  }

  if (progress && typeof progress === 'object') {
    const cur = page.progress || {};
    const bool = (key) => (progress[key] !== undefined ? !!progress[key] : cur[key]);
    page.progress = {
      title: progress.title !== undefined ? cleanText(progress.title, 120) : cur.title,
      showDays: bool('showDays'),
      showDates: bool('showDates'),
      showDonations: bool('showDonations'),
      showDonors: bool('showDonors'),
      showAverage: bool('showAverage'),
      showHighest: bool('showHighest'),
      showRemaining: bool('showRemaining'),
    };
  }

  if (donors && typeof donors === 'object') {
    const cur = page.donors || {};
    page.donors = {
      visible: donors.visible !== undefined ? !!donors.visible : cur.visible,
      title: donors.title !== undefined ? cleanText(donors.title, 120) : cur.title,
      subtitle: donors.subtitle !== undefined ? cleanText(donors.subtitle, 300) : cur.subtitle,
      nameDisplay: NAME_DISPLAYS.includes(donors.nameDisplay) ? donors.nameDisplay : cur.nameDisplay,
      showAmounts: donors.showAmounts !== undefined ? !!donors.showAmounts : cur.showAmounts,
    };
  }

  if (showBankDetails !== undefined) page.showBankDetails = !!showBankDetails;
  if (SECTION_POSITIONS.includes(sectionsPosition)) page.sectionsPosition = sectionsPosition;
  if (sections !== undefined) page.sections = Array.isArray(sections) ? sections : [];
  if (seo !== undefined) page.seo = { title: cleanText(seo?.title, 200), description: cleanText(seo?.description, 500) };
}

const toDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

/** Validate the builder's campaign card; returns { values } or { error }. */
function parseCampaign(input) {
  const goalEnabled = !!input.goalEnabled;
  const goalAmount = Math.max(0, Math.round(Number(input.goalAmount) || 0));
  const goalStartDate = toDate(input.goalStartDate);
  const goalEndDate = toDate(input.goalEndDate);
  if (goalStartDate === undefined || goalEndDate === undefined) return { error: 'Enter valid campaign dates' };
  if (goalEnabled && goalAmount <= 0) return { error: 'Enter the fundraising goal amount, or turn the goal off' };
  if (goalStartDate && goalEndDate && goalEndDate < goalStartDate) return { error: 'The campaign end date is before its start date' };
  return {
    values: { goalEnabled, goalAmount, goalTitle: cleanText(input.goalTitle, 120), goalStartDate, goalEndDate },
  };
}

/** Newest first: by the date received, else by when the entry was made. */
function sortContributions(list) {
  const when = (c) => new Date(c.receivedOn || c.createdAt || 0).getTime();
  return [...(list || [])].sort((a, b) => when(b) - when(a) || new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

/** Validate a manual contribution; returns { values } or { error }. */
function parseContribution(input) {
  const label = cleanText(input.label, 120);
  if (!label) return { error: 'Enter where this money came from (for example: Cash collection, Bank transfer)' };
  // Number(), not parseFloat(): "5,00,000" must be rejected, not read as 5.
  const raw = typeof input.amount === 'number' || typeof input.amount === 'string' ? Number(input.amount) : NaN;
  const amount = round2(raw);
  if (!Number.isFinite(raw) || amount <= 0) return { error: 'Enter an amount greater than zero' };
  if (amount > MAX_CONTRIBUTION) return { error: 'That amount is too large — check the figure' };
  const receivedOn = toDate(input.receivedOn);
  if (receivedOn === undefined) return { error: 'Enter a valid date received' };
  return { values: { label, amount, receivedOn, note: cleanText(input.note, 300) } };
}

/** The admin's list and the fresh totals, after a contribution change. */
async function contributionsResponse(res, franchiseId, doc, status = 200, message) {
  const { campaign } = await loadCampaign(franchiseId);
  const totals = await campaignTotals(franchiseId, campaign);
  return res.status(status).json({
    success: true,
    data: { contributions: sortContributions(doc?.manualContributions), totals },
    ...(message && { message }),
  });
}

const userId = (req) => (req.user?.id && mongoose.Types.ObjectId.isValid(req.user.id) ? req.user.id : undefined);

/**
 * Public: the page (published or default), campaign progress and whether
 * online payment is on for this franchise.
 * GET /api/donate-page/public
 */
exports.getPublic = async (req, res) => {
  try {
    const scope = { franchise: req.franchiseId };
    const [saved, { campaign }] = await Promise.all([loadPage(req.franchiseId), loadCampaign(req.franchiseId)]);
    if (saved && saved.status !== 'published') {
      return res.status(404).json({ success: false, message: 'Donation page not available' });
    }
    const page = saved || defaultPage();
    page.sections = await hydrateSections(page.sections || [], scope);
    const totals = await campaignTotals(req.franchiseId, campaign);

    res.json({
      success: true,
      data: {
        page,
        campaign: { ...campaign, ...totals },
        onlineEnabled: easebuzz.isEnabledFor(req.franchise),
      },
    });
  } catch (error) {
    console.error('Get public donate page error:', error);
    res.status(500).json({ success: false, message: 'Failed to load the donation page' });
  }
};

/**
 * Public: completed gateway donations in the campaign, newest first, ten per
 * page. Names follow the page's display setting and the donor's own
 * "keep my name private" choice; nothing else about the donor leaves the API.
 * GET /api/donate-page/public/donors?page=1
 */
exports.getPublicDonors = async (req, res) => {
  try {
    const [saved, { campaign }] = await Promise.all([loadPage(req.franchiseId), loadCampaign(req.franchiseId)]);
    const page = saved || defaultPage();
    if (page.status !== 'published' || !page.donors?.visible) {
      return res.status(404).json({ success: false, message: 'Donors list not available' });
    }

    const match = campaignMatch(req.franchiseId, campaign);
    const total = await Donation.countDocuments(match);
    const pages = Math.max(1, Math.ceil(total / DONORS_PER_PAGE));
    const current = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), pages);

    const rows = await Donation.find(match)
      .sort({ createdAt: -1, _id: -1 })
      .skip((current - 1) * DONORS_PER_PAGE)
      .limit(DONORS_PER_PAGE)
      .select('amount createdAt anonymousDonor.name preferences.isAnonymous')
      .lean();

    const { nameDisplay, showAmounts } = page.donors;
    res.json({
      success: true,
      data: {
        items: rows.map((d) => ({
          name: publicName(d.anonymousDonor?.name, nameDisplay, d.preferences?.isAnonymous),
          ...(showAmounts && { amount: d.amount }),
          createdAt: d.createdAt,
        })),
        page: current,
        pages,
        total,
        perPage: DONORS_PER_PAGE,
      },
    });
  } catch (error) {
    console.error('Get public donors error:', error);
    res.status(500).json({ success: false, message: 'Failed to load donors' });
  }
};

/**
 * Admin: the saved page (or the defaults), the campaign fields and live totals.
 * GET /api/donate-page
 */
exports.getAdmin = async (req, res) => {
  try {
    const [saved, { site, campaign }] = await Promise.all([
      DonatePage.findOne({ franchise: req.franchiseId }).lean(),
      loadCampaign(req.franchiseId),
    ]);
    const d = site?.donation || {};
    const { manualContributions, ...page } = saved || defaultPage();
    res.json({
      success: true,
      data: {
        page,
        exists: !!saved,
        contributions: sortContributions(manualContributions),
        campaign: {
          goalEnabled: !!d.goalEnabled,
          goalAmount: d.goalAmount || 0,
          goalTitle: d.goalTitle || '',
          goalStartDate: d.goalStartDate || null,
          goalEndDate: d.goalEndDate || null,
        },
        totals: await campaignTotals(req.franchiseId, campaign),
        onlineEnabled: easebuzz.isEnabledFor(req.franchise),
      },
    });
  } catch (error) {
    console.error('Get donate page error:', error);
    res.status(500).json({ success: false, message: 'Failed to load the donation page' });
  }
};

/**
 * Admin: save the page and, when sent, the campaign (goal + dates), which is
 * written to WebsiteSettings.donation so the home page bar follows it too.
 * PUT /api/donate-page
 */
exports.save = async (req, res) => {
  try {
    let campaign = null;
    if (req.body.campaign && typeof req.body.campaign === 'object') {
      const parsed = parseCampaign(req.body.campaign);
      if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
      campaign = parsed.values;
    }

    // Contributions are left out: the page save must never write them (a missing
    // array would otherwise be saved as its default [] over a concurrent $push).
    let page = await DonatePage.findOne({ franchise: req.franchiseId }).select('-manualContributions');
    const created = !page;
    if (created) {
      page = new DonatePage({ franchise: req.franchiseId || null, createdBy: req.user.id });
    }
    applyPageFields(page, req.body);
    page.updatedBy = req.user.id;
    await page.save();

    if (campaign) {
      let settings = await WebsiteSettings.findOne({ franchise: req.franchiseId });
      if (!settings) settings = new WebsiteSettings({ franchise: req.franchiseId || null });
      // Only the goal paths: the rest of the donation block belongs to Website Settings.
      Object.entries(campaign).forEach(([key, value]) => settings.set(`donation.${key}`, value));
      if (req.user?.id && mongoose.Types.ObjectId.isValid(req.user.id)) settings.updatedBy = req.user.id;
      await settings.save();
    }

    const data = page.toObject({ versionKey: false });
    delete data.manualContributions;
    res.status(created ? 201 : 200).json({
      success: true,
      data,
      message: created ? 'Donation page created' : 'Donation page saved',
    });
  } catch (error) {
    console.error('Save donate page error:', error);
    res.status(500).json({ success: false, message: 'Failed to save the donation page', error: error.message });
  }
};

/**
 * Admin: record money received outside the gateway. It adds to the progress
 * bar's raised total at once. Atomic $push, so it never races the page save.
 * POST /api/donate-page/contributions
 */
exports.addContribution = async (req, res) => {
  try {
    const parsed = parseContribution(req.body || {});
    if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });

    const franchise = req.franchiseId || null;
    const existing = await DonatePage.findOne({ franchise }).select('_id manualContributions._id').lean();
    if ((existing?.manualContributions?.length || 0) >= MAX_CONTRIBUTIONS) {
      return res.status(400).json({
        success: false,
        message: `You can keep up to ${MAX_CONTRIBUTIONS} entries — combine or remove older ones first`,
      });
    }

    const by = userId(req);
    const entry = { ...parsed.values, createdBy: by, updatedBy: by };
    const doc = await DonatePage.findOneAndUpdate(
      existing ? { _id: existing._id, franchise } : { franchise },
      // A franchise without a saved page gets one with the defaults (published,
      // like the page it was already seeing), holding just this entry.
      { $push: { manualContributions: entry }, ...(!existing && { $setOnInsert: { createdBy: by, updatedBy: by } }) },
      { new: true, upsert: !existing, setDefaultsOnInsert: true, runValidators: true }
    ).select('manualContributions').lean();
    if (!doc) return res.status(409).json({ success: false, message: 'The donation page changed — reload and try again' });

    return contributionsResponse(res, req.franchiseId, doc, 201, 'Amount added to the progress bar');
  } catch (error) {
    console.error('Add contribution error:', error);
    res.status(500).json({ success: false, message: 'Failed to add the amount', error: error.message });
  }
};

/**
 * Admin: correct a manual contribution.
 * PUT /api/donate-page/contributions/:id
 */
exports.updateContribution = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ success: false, message: 'Entry not found' });
    const parsed = parseContribution(req.body || {});
    if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });

    const set = {};
    Object.entries(parsed.values).forEach(([key, value]) => { set[`manualContributions.$.${key}`] = value; });
    const by = userId(req);
    if (by) set['manualContributions.$.updatedBy'] = by;
    set['manualContributions.$.updatedAt'] = new Date();

    const doc = await DonatePage.findOneAndUpdate(
      { franchise: req.franchiseId || null, 'manualContributions._id': id },
      { $set: set },
      { new: true, runValidators: true }
    ).select('manualContributions').lean();
    if (!doc) return res.status(404).json({ success: false, message: 'Entry not found — it may have been removed' });

    return contributionsResponse(res, req.franchiseId, doc, 200, 'Entry updated');
  } catch (error) {
    console.error('Update contribution error:', error);
    res.status(500).json({ success: false, message: 'Failed to update the entry', error: error.message });
  }
};

/**
 * Admin: remove a manual contribution (its amount leaves the progress bar).
 * DELETE /api/donate-page/contributions/:id
 */
exports.removeContribution = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ success: false, message: 'Entry not found' });

    const doc = await DonatePage.findOneAndUpdate(
      { franchise: req.franchiseId || null, 'manualContributions._id': id },
      { $pull: { manualContributions: { _id: id } } },
      { new: true }
    ).select('manualContributions').lean();
    if (!doc) return res.status(404).json({ success: false, message: 'Entry not found — it may have been removed already' });

    return contributionsResponse(res, req.franchiseId, doc, 200, 'Entry removed');
  } catch (error) {
    console.error('Remove contribution error:', error);
    res.status(500).json({ success: false, message: 'Failed to remove the entry', error: error.message });
  }
};
