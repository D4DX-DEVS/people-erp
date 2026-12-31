const mongoose = require('mongoose');
const Counter = require('../models/Counter');
const SponsorCaseTable = require('../models/SponsorCaseTable');
const Sponsorship = require('../models/Sponsorship');
const { buildFranchiseReadFilter } = require('../utils/franchiseFilterHelper');
const orgConfig = require('../config/orgConfig');
const exporter = require('../services/sponsorshipExportService');

const { STATUSES } = Sponsorship;
const MAX_COLUMNS = 12;
const MAX_ROWS = 1000;
const MAX_CELL = 2000;
const MAX_AMOUNT = 10000000000; // ₹1,000 crore — a sanity cap, not a business rule
const COLUMN_KEY = /^[A-Za-z0-9_-]{1,40}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MOBILE_PATTERN = /^\+?\d{7,15}$/;
const ALIGNS = ['left', 'center', 'right'];
const POSITIONS = ['above', 'below'];
const LIST_LIMIT_MAX = 100;

const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const isId = (value) => typeof value === 'string' && mongoose.Types.ObjectId.isValid(value) && String(new mongoose.Types.ObjectId(value)) === value;
const userId = (req) => (req.user?.id && mongoose.Types.ObjectId.isValid(req.user.id) ? req.user.id : undefined);
const round2 = (n) => Math.round(n * 100) / 100;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toPaise = (n) => Math.round(n * 100);
const inr = (n) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** The schema defaults as a plain object — what a franchise without a saved table gets. */
function defaultTable() {
  const table = new SponsorCaseTable({}).toObject({ versionKey: false, flattenMaps: true });
  delete table._id;
  return table;
}

/** A row's cells as a plain object, whether it came from .lean() (object) or a document (Map). */
function cellsOf(row) {
  const cells = row?.cells;
  if (!cells) return {};
  return cells instanceof Map ? Object.fromEntries(cells) : { ...cells };
}

async function loadTable(franchiseId) {
  return SponsorCaseTable.findOne({ franchise: franchiseId || null })
    .select('-createdBy -updatedBy -__v')
    .lean();
}

// ── Funding: a case can take many sponsors ─────────────────────────────────

/**
 * The number in a cell such as "₹12,00,000", "48,000" or "Rs. 6000/-", or
 * null when there is none. Same rule as amountFromCell on the website.
 */
function amountFromCell(text) {
  if (typeof text !== 'string' || !text) return null;
  const match = text.replace(/,/g, '').match(/\d+(\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : null;
}

/** What a case needs in all, read from the table's amount column; null when it names none. */
function targetOf(table, row) {
  return table.amountColumn ? amountFromCell(cellsOf(row)[table.amountColumn]) : null;
}

/** row id → { pledged, count, sponsors } over the active sponsorships (every row, or one). */
async function pledgesByRow(franchiseId, rowId, select = 'row amount') {
  const filter = { franchise: franchiseId || null, active: true };
  if (rowId) filter.row = rowId;
  const list = await Sponsorship.find(filter).select(select).sort({ sponsorNumber: 1 }).lean();
  const byRow = new Map();
  for (const s of list) {
    const key = String(s.row);
    const entry = byRow.get(key) || { pledged: 0, count: 0, sponsors: [] };
    entry.pledged = round2(entry.pledged + s.amount);
    entry.count += 1;
    entry.sponsors.push(s);
    byRow.set(key, entry);
  }
  return byRow;
}

/**
 * A case's funding. With an amount, it stays open until the active pledges
 * reach it; without one, the first sponsor closes it (nothing to count down).
 */
function fundingOf(target, entry) {
  const pledged = entry?.pledged || 0;
  const sponsorCount = entry?.count || 0;
  if (target == null) return { target: null, pledged, remaining: null, sponsorCount, sponsored: sponsorCount > 0 };
  const remaining = Math.max(0, toPaise(target) - toPaise(pledged)) / 100;
  // Under ₹1 left cannot be pledged (the minimum), so that counts as covered.
  return { target, pledged, remaining, sponsorCount, sponsored: remaining < 1 };
}

/** Why `amount` cannot be pledged on a case with this funding, or null when it can. */
function pledgeProblem(funding, amount) {
  if (funding.sponsored) return { code: 'ALREADY_SPONSORED', message: 'This case has just been fully sponsored. Please choose another one.' };
  if (funding.remaining != null && toPaise(amount) > toPaise(funding.remaining)) {
    return { code: 'AMOUNT_TOO_HIGH', message: `This case needs only ${inr(funding.remaining)} more. Please lower your amount.` };
  }
  return null;
}

/** The same check for money the office records as received offline, in the admin's terms. */
function offlineProblem(funding, amount) {
  const how = 'cancel an unpaid sponsorship on it or raise the case amount first';
  if (funding.sponsored) return `This case is already fully sponsored. To record more, ${how}.`;
  if (pledgeProblem(funding, amount)) return `This case has room for at most ${inr(funding.remaining)} from this payment. To record more, ${how}.`;
  return null;
}

/** The row as it reads now (column label → cell), kept on each sponsorship. */
function caseSnapshot(table, row) {
  const cells = cellsOf(row);
  return table.columns
    .map((c) => ({ label: c.label, value: cells[c.key] || '' }))
    .filter((c) => c.value);
}

// ── Per-case lock ──────────────────────────────────────────────────────────
// "Is there room for this pledge?" and the insert must not interleave with
// another visitor's, or two pledges could together overshoot the case. A
// short lease in the counters collection (seq = lease expiry, epoch ms)
// serialises them per case across API instances; a crashed holder's lease
// simply runs out.
const LOCK_LEASE_MS = 10000;
const LOCK_WAIT_MS = 5000;

async function withCaseLock(rowId, work) {
  const key = `sponsorcase_lock_${rowId}`;
  const giveUpAt = Date.now() + LOCK_WAIT_MS;
  let lease;
  for (;;) {
    const now = Date.now();
    try {
      // Held (lease in the future) → no match → the upsert's insert hits the
      // existing _id → E11000. Free or expired → this caller takes it.
      const doc = await Counter.findOneAndUpdate(
        { _id: key, seq: { $lt: now } },
        { $set: { seq: now + LOCK_LEASE_MS } },
        { upsert: true, new: true }
      ).setOptions({ bypassFranchise: true });
      lease = doc.seq;
      break;
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    if (Date.now() > giveUpAt) throw Object.assign(new Error('Case is busy'), { code: 'CASE_BUSY' });
    await new Promise((resolve) => setTimeout(resolve, 40 + Math.random() * 60));
  }
  try {
    return await work();
  } finally {
    // Only our own lease: if it ran out and someone else holds the lock, leave it.
    await Counter.updateOne({ _id: key, seq: lease }, { $set: { seq: 0 } })
      .setOptions({ bypassFranchise: true })
      .catch(() => {});
  }
}

const busy = (res) => res.status(503).json({
  success: false,
  code: 'CASE_BUSY',
  message: 'Many people are sponsoring this case right now — please try again in a moment.',
});

// ── Sponsor numbers: 0, 1, 2… per franchise ────────────────────────────────
// Counter.seq is the count of numbers handed out, so a number is seq - 1.
const counterKey = (franchiseId) => `sponsorship_${franchiseId ? String(franchiseId) : 'global'}`;

async function highestNumber(franchiseId) {
  const last = await Sponsorship.findOne({ franchise: franchiseId || null })
    .sort({ sponsorNumber: -1 })
    .select('sponsorNumber')
    .lean();
  return last ? last.sponsorNumber : -1;
}

/** If the counter is missing (first use, or deleted), start it after the highest saved number. */
async function seedCounter(franchiseId) {
  const key = counterKey(franchiseId);
  const existing = await Counter.findOne({ _id: key }).setOptions({ bypassFranchise: true }).lean();
  if (existing) return;
  const highest = await highestNumber(franchiseId);
  if (highest < 0) return; // the first $inc creates it at 1 → number 0
  try {
    await Counter.updateOne({ _id: key }, { $setOnInsert: { seq: highest + 1 } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error; // a concurrent seed won — fine
  }
}

async function takeNumber(franchiseId) {
  await seedCounter(franchiseId);
  const counter = await Counter.findOneAndUpdate(
    { _id: counterKey(franchiseId) },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  ).setOptions({ bypassFranchise: true });
  return counter.seq - 1;
}

/** Save a sponsorship under the next number. Call inside the case lock, after checking there is room. */
async function createNumbered(franchise, fields) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const sponsorNumber = await takeNumber(franchise);
    try {
      return await Sponsorship.create({ ...fields, sponsorNumber, active: true, franchise });
    } catch (error) {
      // Only a sponsorNumber clash (a counter reset behind saved numbers) is retried, with the next number.
      if (error.code !== 11000 || !('sponsorNumber' in (error.keyPattern || {}))) throw error;
    }
  }
  throw new Error('Could not assign a unique sponsor number');
}

/** The number the next sponsorship should get (a preview; the real one is taken on submit). */
async function peekNumber(franchiseId) {
  const counter = await Counter.findOne({ _id: counterKey(franchiseId) }).setOptions({ bypassFranchise: true }).lean();
  if (counter) return counter.seq;
  return (await highestNumber(franchiseId)) + 1;
}

// ── Table payload ──────────────────────────────────────────────────────────

/** Validate the admin's columns and rows; returns { values } or { error }. */
function parseTable(body) {
  const values = {};
  if (body.enabled !== undefined) values.enabled = !!body.enabled;
  if (POSITIONS.includes(body.position)) values.position = body.position;
  if (body.title !== undefined) values.title = cleanText(body.title, 120);
  if (body.subtitle !== undefined) values.subtitle = cleanText(body.subtitle, 400);
  if (body.actionHeader !== undefined) values.actionHeader = cleanText(body.actionHeader, 40);

  if (body.columns !== undefined) {
    if (!Array.isArray(body.columns) || body.columns.length === 0) return { error: 'Add at least one column' };
    if (body.columns.length > MAX_COLUMNS) return { error: `A table can have up to ${MAX_COLUMNS} columns` };
    const seen = new Set();
    const columns = [];
    for (const col of body.columns) {
      const key = typeof col?.key === 'string' ? col.key.trim() : '';
      if (!COLUMN_KEY.test(key) || seen.has(key)) return { error: 'A column has an invalid or duplicate id — reload the page and try again' };
      seen.add(key);
      const label = cleanText(col.label, 120);
      if (!label) return { error: 'Every column needs a heading' };
      columns.push({ key, label, align: ALIGNS.includes(col.align) ? col.align : 'left' });
    }
    values.columns = columns;
  }

  if (body.rows !== undefined) {
    if (!Array.isArray(body.rows)) return { error: 'Rows must be a list' };
    if (body.rows.length > MAX_ROWS) return { error: `A table can have up to ${MAX_ROWS} rows` };
    const keys = (values.columns || []).map((c) => c.key);
    const seenIds = new Set();
    const rows = [];
    for (const row of body.rows) {
      const cells = {};
      for (const key of keys) {
        const text = cleanText(row?.cells?.[key], MAX_CELL);
        if (text) cells[key] = text;
      }
      // A row with nothing in it would show an empty line with a Sponsor button.
      if (Object.keys(cells).length === 0) continue;
      const out = { cells };
      // Keep the id of an existing row (sponsorships point at it); new rows get one from Mongoose.
      if (isId(row?._id) && !seenIds.has(row._id)) {
        out._id = row._id;
        seenIds.add(row._id);
      }
      rows.push(out);
    }
    values.rows = rows;
  }

  // Checked against the final columns in save()
  if (body.amountColumn !== undefined) values.amountColumn = cleanText(body.amountColumn, 40);
  return { values };
}

function parseAmount(value) {
  // Number(), not parseFloat(): "5,00,000" must be rejected, not read as 5.
  const raw = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  const amount = round2(raw);
  if (!Number.isFinite(raw) || amount < 1) return { error: 'Enter a sponsor amount of at least ₹1' };
  if (amount > MAX_AMOUNT) return { error: 'That amount is too large — check the figure' };
  return { amount };
}

/** Validate a visitor's sponsorship form; returns { values } or { error, field }. */
function parseSponsor(body) {
  const name = cleanText(body.name, 120).replace(/\s+/g, ' ');
  if (name.length < 2) return { error: 'Enter your full name', field: 'name' };
  const mobile = cleanText(body.mobile, 30).replace(/[\s()-]/g, '');
  if (!MOBILE_PATTERN.test(mobile)) return { error: 'Enter a valid mobile number', field: 'mobile' };
  const email = cleanText(body.email, 160).toLowerCase();
  // Email is optional; a given one must be valid.
  if (email && !EMAIL_PATTERN.test(email)) return { error: 'Enter a valid email address, or leave it blank', field: 'email' };
  const country = cleanText(body.country, 80);
  if (country.length < 2) return { error: 'Select your country', field: 'country' };
  const city = cleanText(body.city, 80);
  if (city.length < 2) return { error: 'Enter your city', field: 'city' };
  const { amount, error } = parseAmount(body.amount);
  if (error) return { error, field: 'amount' };
  return { values: { name, mobile, email, country, city, amount } };
}

/** Validate an admin's offline entry (only the name and amount are needed); returns { values } or { error, field }. */
function parseOffline(body) {
  const name = cleanText(body.name, 120).replace(/\s+/g, ' ');
  if (name.length < 2) return { error: "Enter the sponsor's name", field: 'name' };
  const mobile = cleanText(body.mobile, 30).replace(/[\s()-]/g, '');
  if (mobile && !MOBILE_PATTERN.test(mobile)) return { error: 'Enter a valid mobile number, or leave it blank', field: 'mobile' };
  const { amount, error } = parseAmount(body.amount);
  if (error) return { error, field: 'amount' };
  const receivedOn = body.receivedOn ? new Date(body.receivedOn) : null;
  if (receivedOn && Number.isNaN(receivedOn.getTime())) return { error: 'Enter a valid date received', field: 'receivedOn' };
  return { values: { name, mobile, amount, receivedOn, note: cleanText(body.note, 300) } };
}

// ── Public ─────────────────────────────────────────────────────────────────

/**
 * Public: the table with each row's funding (amount needed, pledged so far,
 * left, number of sponsors, fully sponsored), or null when the section is
 * off. Sponsors' details never leave the API here.
 * GET /api/sponsor-cases/public
 */
exports.getPublic = async (req, res) => {
  try {
    const table = await loadTable(req.franchiseId);
    if (!table || !table.enabled) return res.json({ success: true, data: null });

    const pledges = await pledgesByRow(req.franchiseId);
    const keys = new Set(table.columns.map((c) => c.key));
    res.json({
      success: true,
      data: {
        title: table.title,
        subtitle: table.subtitle,
        position: table.position,
        actionHeader: table.actionHeader,
        amountColumn: table.amountColumn,
        columns: table.columns,
        rows: (table.rows || []).map((row) => {
          const cells = cellsOf(row);
          return {
            _id: String(row._id),
            cells: Object.fromEntries(Object.entries(cells).filter(([k]) => keys.has(k))),
            ...fundingOf(targetOf(table, row), pledges.get(String(row._id))),
          };
        }),
      },
    });
  } catch (error) {
    console.error('Get public sponsor cases error:', error);
    res.status(500).json({ success: false, message: 'Failed to load the cases' });
  }
};

/**
 * Public: the sponsor number the form shows. The number is only taken on
 * submit, so the saved one can be higher if someone else submits first.
 * GET /api/sponsor-cases/public/next-number
 */
exports.getNextNumber = async (req, res) => {
  try {
    res.json({ success: true, data: { sponsorNumber: await peekNumber(req.franchiseId) } });
  } catch (error) {
    console.error('Peek sponsor number error:', error);
    res.status(500).json({ success: false, message: 'Failed to load the sponsor number' });
  }
};

/**
 * Public: pledge towards one case. The amount may be at most what the case
 * still needs; the row turns "Sponsored" once the pledges cover it. The case
 * lock makes sure simultaneous visitors cannot overshoot it together.
 * POST /api/sponsor-cases/public/sponsor
 */
exports.sponsor = async (req, res) => {
  try {
    const body = req.body || {};
    // Honeypot: a hidden field people never see; form-filling bots do.
    if (body.website) return res.status(400).json({ success: false, message: 'Your submission could not be accepted' });

    const parsed = parseSponsor(body);
    if (parsed.error) return res.status(400).json({ success: false, message: parsed.error, field: parsed.field });
    if (!isId(body.rowId)) return res.status(400).json({ success: false, message: 'Choose a case to sponsor' });

    const franchise = req.franchiseId || null;
    const table = await loadTable(franchise);
    if (!table || !table.enabled) {
      return res.status(404).json({ success: false, message: 'Case sponsorship is not open right now' });
    }
    const row = (table.rows || []).find((r) => String(r._id) === body.rowId);
    if (!row) {
      return res.status(404).json({ success: false, code: 'CASE_NOT_FOUND', message: 'This case is no longer listed — please refresh the page' });
    }

    const target = targetOf(table, row);

    return await withCaseLock(String(row._id), async () => {
      const funding = fundingOf(target, (await pledgesByRow(franchise, row._id)).get(String(row._id)));
      // Checked before a number is taken, so a refused visitor does not leave a gap.
      const problem = pledgeProblem(funding, parsed.values.amount);
      if (problem) {
        return res.status(409).json({
          success: false, ...problem, ...(problem.code === 'AMOUNT_TOO_HIGH' && { field: 'amount' }), data: funding,
        });
      }

      const doc = await createNumbered(franchise, {
        ...parsed.values,
        row: row._id,
        caseDetails: caseSnapshot(table, row),
        status: 'new',
        ipAddress: String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64),
      });
      return res.status(201).json({
        success: true,
        message: 'Thank you for sponsoring this case',
        data: {
          _id: String(doc._id), // lets "Pay now" link the payment to this pledge
          sponsorNumber: doc.sponsorNumber,
          name: doc.name,
          amount: doc.amount,
          rowId: String(row._id),
          funding: fundingOf(target, { pledged: round2(funding.pledged + doc.amount), count: funding.sponsorCount + 1 }),
        },
      });
    });
  } catch (error) {
    if (error.code === 'CASE_BUSY') return busy(res);
    console.error('Sponsor case error:', error);
    res.status(500).json({ success: false, message: 'Failed to submit your sponsorship — please try again' });
  }
};

// ── Admin ──────────────────────────────────────────────────────────────────

/**
 * Admin: the table (saved or defaults) and the funding of every row, with its
 * active sponsorships.
 * GET /api/sponsor-cases
 */
exports.getAdmin = async (req, res) => {
  try {
    const [saved, pledges] = await Promise.all([
      loadTable(req.franchiseId),
      pledgesByRow(req.franchiseId, null, 'row sponsorNumber name status amount source createdAt'),
    ]);
    const table = saved || defaultTable();
    const funding = {};
    for (const row of table.rows || []) {
      const entry = pledges.get(String(row._id));
      funding[String(row._id)] = {
        ...fundingOf(targetOf(table, row), entry),
        sponsors: (entry?.sponsors || []).map((s) => ({
          _id: s._id, sponsorNumber: s.sponsorNumber, name: s.name, status: s.status, amount: s.amount, source: s.source, createdAt: s.createdAt,
        })),
      };
    }
    res.json({
      success: true,
      data: {
        table: { ...table, rows: (table.rows || []).map((r) => ({ _id: String(r._id), cells: cellsOf(r) })) },
        exists: !!saved,
        funding,
      },
    });
  } catch (error) {
    console.error('Get sponsor cases error:', error);
    res.status(500).json({ success: false, message: 'Failed to load the cases table' });
  }
};

/**
 * Admin: save the settings, columns and rows. Sponsored state is untouched
 * (it lives on the sponsorships); a removed row's sponsorship keeps its copy
 * of the case details.
 * PUT /api/sponsor-cases
 */
exports.save = async (req, res) => {
  try {
    const body = req.body || {};
    // Rows are read against the columns sent with them.
    if (body.rows !== undefined && body.columns === undefined) {
      return res.status(400).json({ success: false, message: 'Send the columns with the rows' });
    }
    const parsed = parseTable(body);
    if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });

    const franchise = req.franchiseId || null;
    let table = await SponsorCaseTable.findOne({ franchise });
    const created = !table;
    if (created) table = new SponsorCaseTable({ franchise, createdBy: userId(req) });
    Object.entries(parsed.values).forEach(([key, value]) => table.set(key, value));
    // The amount column must be one of the table's columns, else none.
    if (table.amountColumn && !table.columns.some((c) => c.key === table.amountColumn)) {
      table.amountColumn = '';
    }
    table.updatedBy = userId(req);
    await table.save();

    const data = table.toObject({ versionKey: false, flattenMaps: true });
    data.rows = (data.rows || []).map((r) => ({ _id: String(r._id), cells: r.cells || {} }));
    res.status(created ? 201 : 200).json({
      success: true,
      data,
      message: created ? 'Sponsor a Case table created' : 'Sponsor a Case table saved',
    });
  } catch (error) {
    console.error('Save sponsor cases error:', error);
    res.status(500).json({ success: false, message: 'Failed to save the cases table', error: error.message });
  }
};

/**
 * Admin: sponsorship submissions, newest first, with status counts.
 * GET /api/sponsor-cases/sponsorships?page=1&limit=20&status=new&q=
 */
/** The admin list's status filter and search, shared by the list and its exports. */
function sponsorshipFilter(req) {
  const scope = buildFranchiseReadFilter(req);
  const filter = { ...scope };
  const status = typeof req.query.status === 'string' && STATUSES.includes(req.query.status) ? req.query.status : '';
  if (status) filter.status = status;

  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    const or = [{ name: rx }, { mobile: rx }, { email: rx }, { city: rx }, { country: rx }, { note: rx }, { 'caseDetails.value': rx }];
    if (/^\d+$/.test(q)) or.push({ sponsorNumber: Number(q) });
    filter.$or = or;
  }
  return { scope, filter, status, q };
}

exports.listSponsorships = async (req, res) => {
  try {
    const { scope, filter } = sponsorshipFilter(req);

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), LIST_LIMIT_MAX);
    const total = await Sponsorship.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), pages);

    const [items, grouped] = await Promise.all([
      Sponsorship.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('handledBy', 'name')
        .lean(),
      Sponsorship.aggregate([{ $match: scope }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    grouped.forEach((g) => { if (g._id in counts) counts[g._id] = g.count; });
    counts.all = STATUSES.reduce((sum, s) => sum + counts[s], 0);

    res.json({ success: true, data: { items, counts, pagination: { page, limit, total, pages } } });
  } catch (error) {
    console.error('List sponsorships error:', error);
    res.status(500).json({ success: false, message: 'Failed to load sponsorships', error: error.message });
  }
};

/**
 * Admin: the list (same filter and search) as an Excel sheet or a PDF.
 * GET /api/sponsor-cases/sponsorships/export?format=xlsx|pdf&status=&q=
 */
const EXPORT_LIMIT = 10000;

exports.exportSponsorships = async (req, res) => {
  const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';
  try {
    const { filter, status, q } = sponsorshipFilter(req);
    const items = await Sponsorship.find(filter)
      .sort({ sponsorNumber: 1 })
      .limit(EXPORT_LIMIT)
      .populate('handledBy', 'name')
      .lean();

    const meta = {
      orgName: req.franchise?.displayName || req.franchise?.name || orgConfig.displayName || 'Sponsorships',
      filterLabel: status ? exporter.STATUS_LABELS[status] : 'All sponsorships',
      search: q,
    };
    const stamp = new Date().toISOString().slice(0, 10);
    const name = `sponsorships-${status || 'all'}-${stamp}.${format}`;
    const buffer = format === 'pdf' ? await exporter.buildPdf(items, meta) : await exporter.buildWorkbook(items, meta);

    res.setHeader('Content-Type', format === 'pdf'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  } catch (error) {
    console.error('Export sponsorships error:', error);
    res.status(500).json({ success: false, message: 'Failed to export sponsorships', error: error.message });
  }
};

/**
 * Admin: record money a sponsor paid for a case outside the gateway (cash,
 * cheque, bank transfer). It is saved as a paid sponsorship, so it counts
 * towards the case like any other and the website shows less left.
 * POST /api/sponsor-cases/sponsorships/offline
 */
exports.addOffline = async (req, res) => {
  try {
    const body = req.body || {};
    const parsed = parseOffline(body);
    if (parsed.error) return res.status(400).json({ success: false, message: parsed.error, field: parsed.field });

    const franchise = req.franchiseId || null;
    const table = await loadTable(franchise);
    const row = isId(body.rowId) && (table?.rows || []).find((r) => String(r._id) === body.rowId);
    if (!row) return res.status(404).json({ success: false, message: 'This case is no longer in the table — reload the page' });

    return await withCaseLock(String(row._id), async () => {
      const funding = fundingOf(targetOf(table, row), (await pledgesByRow(franchise, row._id)).get(String(row._id)));
      const problem = offlineProblem(funding, parsed.values.amount);
      if (problem) return res.status(409).json({ success: false, message: problem, field: 'amount' });

      const doc = await createNumbered(franchise, {
        ...parsed.values,
        source: 'offline',
        row: row._id,
        caseDetails: caseSnapshot(table, row),
        status: 'paid',
        handledBy: userId(req),
      });
      return res.status(201).json({ success: true, data: doc.toObject(), message: 'Offline payment added to the case' });
    });
  } catch (error) {
    if (error.code === 'CASE_BUSY') return busy(res);
    console.error('Add offline sponsorship error:', error);
    res.status(500).json({ success: false, message: 'Failed to add the offline payment', error: error.message });
  }
};

/**
 * Admin: correct an offline entry. A larger amount needs room on the case.
 * PUT /api/sponsor-cases/sponsorships/offline/:id
 */
exports.updateOffline = async (req, res) => {
  try {
    const { id } = req.params;
    const parsed = parseOffline(req.body || {});
    if (parsed.error) return res.status(400).json({ success: false, message: parsed.error, field: parsed.field });
    const scope = { _id: id, source: 'offline', ...buildFranchiseReadFilter(req) };
    const found = isId(id) && await Sponsorship.findOne(scope).select('row').lean();
    if (!found) return res.status(404).json({ success: false, message: 'Offline payment not found' });

    return await withCaseLock(String(found.row), async () => {
      const doc = await Sponsorship.findOne(scope); // as it is now that the lock is held
      if (!doc) return res.status(404).json({ success: false, message: 'Offline payment not found' });

      if (doc.active && parsed.values.amount > doc.amount) {
        const table = await loadTable(doc.franchise);
        const row = (table?.rows || []).find((r) => String(r._id) === String(doc.row));
        const target = row ? targetOf(table, row) : null;
        if (target != null) { // no amount, or no longer listed: nothing to go over
          const entry = (await pledgesByRow(doc.franchise, doc.row)).get(String(doc.row));
          const problem = offlineProblem(fundingOf(target, { ...entry, pledged: round2(entry.pledged - doc.amount) }), parsed.values.amount);
          if (problem) return res.status(409).json({ success: false, message: problem, field: 'amount' });
        }
      }
      doc.set(parsed.values);
      const by = userId(req);
      if (by) doc.handledBy = by;
      await doc.save();
      await doc.populate('handledBy', 'name');
      return res.json({ success: true, data: doc.toObject(), message: 'Offline payment updated' });
    });
  } catch (error) {
    if (error.code === 'CASE_BUSY') return busy(res);
    console.error('Update offline sponsorship error:', error);
    res.status(500).json({ success: false, message: 'Failed to update the offline payment', error: error.message });
  }
};

/**
 * Admin: move a sponsorship along (new → contacted → paid) or cancel it.
 * Cancelling frees its amount on the case; reopening a cancelled one fails if
 * the case no longer has room for it (other sponsors have taken its share).
 * PATCH /api/sponsor-cases/sponsorships/:id
 */
exports.updateSponsorship = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isId(id)) return res.status(404).json({ success: false, message: 'Sponsorship not found' });
    const status = req.body?.status;
    if (!STATUSES.includes(status)) return res.status(400).json({ success: false, message: 'Choose a valid status' });

    const doc = await Sponsorship.findOne({ _id: id, ...buildFranchiseReadFilter(req) });
    if (!doc) return res.status(404).json({ success: false, message: 'Sponsorship not found' });
    // An offline entry is money already received: it counts, or it is cancelled.
    if (doc.source === 'offline' && !['paid', 'cancelled'].includes(status)) {
      return res.status(400).json({ success: false, message: 'An offline payment can only be Payment received or Cancelled' });
    }
    const reopening = !doc.active && status !== 'cancelled';
    doc.status = status;
    doc.active = status !== 'cancelled';
    const by = userId(req);
    if (by) doc.handledBy = by;

    if (reopening) {
      // Its share counts again: check there is room, under the case lock.
      const problem = await withCaseLock(String(doc.row), async () => {
        const table = await loadTable(doc.franchise);
        const row = (table?.rows || []).find((r) => String(r._id) === String(doc.row));
        if (row) { // a case no longer listed takes nobody else's pledge
          const funding = fundingOf(targetOf(table, row), (await pledgesByRow(doc.franchise, doc.row)).get(String(doc.row)));
          if (funding.sponsored) return 'This case has been fully sponsored by others since — this sponsorship cannot be reopened';
          if (pledgeProblem(funding, doc.amount)) {
            return `Only ${inr(funding.remaining)} of this case is still open, less than this sponsorship's ${inr(doc.amount)} — it cannot be reopened`;
          }
        }
        await doc.save();
        return null;
      });
      if (problem) return res.status(409).json({ success: false, message: problem });
    } else {
      await doc.save();
    }
    await doc.populate('handledBy', 'name');
    res.json({ success: true, data: doc.toObject(), message: 'Sponsorship updated' });
  } catch (error) {
    if (error.code === 'CASE_BUSY') return busy(res);
    console.error('Update sponsorship error:', error);
    res.status(500).json({ success: false, message: 'Failed to update the sponsorship', error: error.message });
  }
};

/**
 * Admin: delete a sponsorship (spam, test). An active one frees its share of the case.
 * DELETE /api/sponsor-cases/sponsorships/:id
 */
exports.removeSponsorship = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isId(id)) return res.status(404).json({ success: false, message: 'Sponsorship not found' });
    const doc = await Sponsorship.findOneAndDelete({ _id: id, ...buildFranchiseReadFilter(req) });
    if (!doc) return res.status(404).json({ success: false, message: 'Sponsorship not found' });
    res.json({ success: true, message: 'Sponsorship deleted' });
  } catch (error) {
    console.error('Delete sponsorship error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete the sponsorship', error: error.message });
  }
};
