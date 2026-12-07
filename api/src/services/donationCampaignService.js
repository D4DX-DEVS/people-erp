const { Donation } = require('../models');
const DonatePage = require('../models/DonatePage');

const DAY_MS = 24 * 60 * 60 * 1000;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * The fundraising campaign lives on WebsiteSettings.donation (goalEnabled,
 * goalAmount, goalTitle, goalStartDate, goalEndDate) and feeds both the home
 * page's progress bar and the /donate page. Dates are stored as the local
 * midnight the admin picked, so the end date counts the whole of that day.
 */
function campaignFromSettings(donation) {
  const d = donation || {};
  return {
    goalEnabled: !!d.goalEnabled,
    title: d.goalTitle || '',
    target: Number(d.goalAmount) || 0,
    startDate: d.goalStartDate || null,
    endDate: d.goalEndDate || null,
  };
}

/**
 * Donations the campaign counts: completed payments through the gateway
 * (a Donation exists only once Easebuzz confirmed it), inside the campaign
 * dates. No start date = from the first gateway donation; no end = open.
 */
function campaignMatch(franchiseId, campaign) {
  const createdAt = {};
  if (campaign.startDate) createdAt.$gte = new Date(campaign.startDate);
  if (campaign.endDate) createdAt.$lt = new Date(new Date(campaign.endDate).getTime() + DAY_MS);
  return {
    franchise: franchiseId,
    'paymentDetails.online.gateway': 'easebuzz',
    status: 'completed',
    ...(Object.keys(createdAt).length && { createdAt }),
  };
}

/**
 * Money an admin recorded as received outside the gateway (DonatePage.
 * manualContributions). Every entry counts, whatever its date: the admin adds
 * them for the running campaign and removes them when a new one starts.
 */
async function manualTotals(franchiseId) {
  const page = await DonatePage.findOne({ franchise: franchiseId || null })
    .select('manualContributions.amount')
    .lean();
  const list = page?.manualContributions || [];
  return {
    manualRaised: round2(list.reduce((sum, c) => sum + (Number(c.amount) || 0), 0)),
    manualEntries: list.length,
  };
}

/**
 * Raised so far (gateway + manual entries), plus the gateway-only figures:
 * number of payments, distinct donors, average and largest gift.
 */
async function campaignTotals(franchiseId, campaign) {
  const [[row], manual] = await Promise.all([
    Donation.aggregate([
      { $match: campaignMatch(franchiseId, campaign) },
      {
        $group: {
          _id: null,
          raised: { $sum: '$amount' },
          donations: { $sum: 1 },
          highest: { $max: '$amount' },
          lastDonationAt: { $max: '$createdAt' },
          // Same person paying twice is one supporter: phone is required by the
          // gateway form, so it is the steadiest key.
          donorKeys: { $addToSet: { $ifNull: ['$anonymousDonor.phone', '$anonymousDonor.email'] } },
        },
      },
    ]),
    manualTotals(franchiseId),
  ]);
  const onlineRaised = round2(row?.raised);
  const donations = row?.donations || 0;
  return {
    raised: round2(onlineRaised + manual.manualRaised),
    onlineRaised,
    manualRaised: manual.manualRaised,
    manualEntries: manual.manualEntries,
    donations,
    donors: row ? row.donorKeys.filter(Boolean).length || donations : 0,
    average: donations ? Math.round(onlineRaised / donations) : 0,
    highest: row?.highest || 0,
    lastDonationAt: row?.lastDonationAt || null,
  };
}

module.exports = { campaignFromSettings, campaignMatch, campaignTotals, manualTotals, round2, DAY_MS };
