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

/** row id → its active sponsorship (one at most, by the unique index). */
async function activeByRow(franchiseId, select = 'row') {
  const list = await Sponsorship.find({ franchise: franchiseId || null, active: true }).select(select).lean();
  return new Map(list.map((s) => [String(s.row), s]));
}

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

/** Validate a visitor's sponsorship form; returns { values } or { error, field }. */
function parseSponsor(body) {
  const name = cleanText(body.name, 120).replace(/\s+/g, ' ');
  if (name.length < 2) return { error: 'Enter your full name', field: 'name' };
  const mobile = cleanText(body.mobile, 30).replace(/[\s()-]/g, '');
  if (!MOBILE_PATTERN.test(mobile)) return { error: 'Enter a valid mobile number', field: 'mobile' };
  const email = cleanText(body.email, 160).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) return { error: 'Enter a valid email address', field: 'email' };
  const country = cleanText(body.country, 80);
  if (country.length < 2) return { error: 'Select your country', field: 'country' };
  const city = cleanText(body.city, 80);
  if (city.length < 2) return { error: 'Enter your city', field: 'city' };
  // Number(), not parseFloat(): "5,00,000" must be rejected, not read as 5.
  const raw = typeof body.amount === 'number' || typeof body.amount === 'string' ? Number(body.amount) : NaN;
  const amount = round2(raw);
  if (!Number.isFinite(raw) || amount < 1) return { error: 'Enter a sponsor amount of at least ₹1', field: 'amount' };
  if (amount > MAX_AMOUNT) return { error: 'That amount is too large — check the figure', field: 'amount' };
  return { values: { name, mobile, email, country, city, amount } };
}

// ── Public ─────────────────────────────────────────────────────────────────

/**
 * Public: the table with each row's sponsored state, or null when the section
 * is off. Sponsors' details never leave the API here.
 * GET /api/sponsor-cases/public
 */
exports.getPublic = async (req, res) => {
  try {
    const table = await loadTable(req.franchiseId);
    if (!table || !table.enabled) return res.json({ success: true, data: null });

    const taken = await activeByRow(req.franchiseId);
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
            sponsored: taken.has(String(row._id)),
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
 * Public: sponsor one case. The row turns "Sponsored" at once; the unique
 * index makes sure only one of two simultaneous visitors gets it.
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

    const alreadyTaken = () => res.status(409).json({
      success: false,
      code: 'ALREADY_SPONSORED',
      message: 'Someone has just sponsored this case. Please choose another one.',
    });
    // Checked before a number is taken, so a refused visitor does not leave a gap.
    if (await Sponsorship.exists({ franchise, row: row._id, active: true })) return alreadyTaken();

    const cells = cellsOf(row);
    const caseDetails = table.columns
      .map((c) => ({ label: c.label, value: cells[c.key] || '' }))
      .filter((c) => c.value);

    for (let attempt = 0; attempt < 5; attempt++) {
      const sponsorNumber = await takeNumber(franchise);
      try {
        const doc = await Sponsorship.create({
          ...parsed.values,
          sponsorNumber,
          row: row._id,
          caseDetails,
          status: 'new',
          active: true,
          ipAddress: String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64),
          franchise,
        });
        return res.status(201).json({
          success: true,
          message: 'Thank you for sponsoring this case',
          data: { sponsorNumber: doc.sponsorNumber, name: doc.name, amount: doc.amount, rowId: String(row._id) },
        });
      } catch (error) {
        if (error.code !== 11000) throw error;
        const pattern = error.keyPattern || {};
        if (pattern.row || /one_active_sponsor_per_case/.test(error.message)) return alreadyTaken();
        // A sponsorNumber clash (a counter reset behind saved numbers): take the next one.
      }
    }
    throw new Error('Could not assign a unique sponsor number');
  } catch (error) {
    console.error('Sponsor case error:', error);
    res.status(500).json({ success: false, message: 'Failed to submit your sponsorship — please try again' });
  }
};

// ── Admin ──────────────────────────────────────────────────────────────────

/**
 * Admin: the table (saved or defaults) and, per row, its active sponsorship.
 * GET /api/sponsor-cases
 */
exports.getAdmin = async (req, res) => {
  try {
    const [saved, taken] = await Promise.all([
      loadTable(req.franchiseId),
      activeByRow(req.franchiseId, 'row sponsorNumber name status amount createdAt'),
    ]);
    const table = saved || defaultTable();
    res.json({
      success: true,
      data: {
        table: { ...table, rows: (table.rows || []).map((r) => ({ _id: String(r._id), cells: cellsOf(r) })) },
        exists: !!saved,
        sponsored: Object.fromEntries([...taken].map(([rowId, s]) => [rowId, {
          _id: s._id, sponsorNumber: s.sponsorNumber, name: s.name, status: s.status, amount: s.amount, createdAt: s.createdAt,
        }])),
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
    const or = [{ name: rx }, { mobile: rx }, { email: rx }, { city: rx }, { country: rx }, { 'caseDetails.value': rx }];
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
 * Admin: move a sponsorship along (new → contacted → paid) or cancel it.
 * Cancelling opens the case for sponsoring again; reopening a cancelled one
 * fails if the case has been sponsored by someone else since.
 * PATCH /api/sponsor-cases/sponsorships/:id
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

exports.updateSponsorship = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isId(id)) return res.status(404).json({ success: false, message: 'Sponsorship not found' });
    const status = req.body?.status;
    if (!STATUSES.includes(status)) return res.status(400).json({ success: false, message: 'Choose a valid status' });

    const doc = await Sponsorship.findOne({ _id: id, ...buildFranchiseReadFilter(req) });
    if (!doc) return res.status(404).json({ success: false, message: 'Sponsorship not found' });
    doc.status = status;
    doc.active = status !== 'cancelled';
    const by = userId(req);
    if (by) doc.handledBy = by;
    try {
      await doc.save();
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({
          success: false,
          message: 'This case has been sponsored by someone else since — this sponsorship cannot be reopened',
        });
      }
      throw error;
    }
    await doc.populate('handledBy', 'name');
    res.json({ success: true, data: doc.toObject(), message: 'Sponsorship updated' });
  } catch (error) {
    console.error('Update sponsorship error:', error);
    res.status(500).json({ success: false, message: 'Failed to update the sponsorship', error: error.message });
  }
};

/**
 * Admin: delete a sponsorship (spam, test). An active one frees its case.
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
