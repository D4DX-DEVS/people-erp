const mongoose = require('mongoose');
const EventRegistrationForm = require('../models/EventRegistrationForm');
const EventRegistration = require('../models/EventRegistration');
const NewsEvent = require('../models/NewsEvent');
const Counter = require('../models/Counter');
const ResponseHelper = require('../utils/responseHelper');
const { buildFranchiseReadFilter, buildFranchiseMatchStage } = require('../utils/franchiseFilterHelper');
const { convertToXlsx } = require('../utils/xlsxHelper');
const { buildRulesCondition } = require('../utils/formDataFilter');
const { sanitizePages, validateSubmission, formState, displayAnswer, registrationQuestions, normalizePhone } = require('../utils/registrationForm');

const STATUSES = EventRegistration.STATUSES;
const isId = (value) => typeof value === 'string' && mongoose.Types.ObjectId.isValid(value) && String(new mongoose.Types.ObjectId(value)) === value;
const userId = (req) => (req.user?.id && mongoose.Types.ObjectId.isValid(req.user.id) ? req.user.id : undefined);
const scopeOf = (doc) => ({ franchise: doc.franchise ?? null });
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const EVENT_FIELDS = 'title imageUrl publishDate eventDate eventEndDate venue status category franchise';
// Populating the event: its _id already comes from a franchise-scoped form
const EVENT_POPULATE = { path: 'event', select: EVENT_FIELDS, options: { bypassFranchise: true } };

// ── Shapes sent to the browser ─────────────────────────────────────────────

function seatsLeft(form) {
  return form.capacity > 0 ? Math.max(0, form.capacity - (form.seatsTaken || 0)) : null;
}

/** What the public website may see of a form (no counts beyond seats left, no admin fields). */
function publicForm(form, event) {
  return {
    _id: form._id,
    eventId: event._id,
    title: form.title || event.title,
    description: form.description || '',
    // Dates and venue are the event's own, set in Events
    eventDate: event.eventDate || null,
    eventEndDate: event.eventEndDate || null,
    venue: event.venue || '',
    opensAt: form.opensAt || null,
    closesAt: form.closesAt || null,
    state: formState(form, undefined, event),
    seatsLeft: seatsLeft(form),
    collectEmail: form.collectEmail,
    showOnEventPage: form.showOnEventPage !== false,
    pages: (form.pages || []).map(page => ({
      ...page,
      fields: (page.fields || []).filter(f => f.enabled !== false)
    })),
    event: { _id: event._id, title: event.title, imageUrl: event.imageUrl || '', publishDate: event.publishDate || null }
  };
}

// ── Registration numbers: 1, 2, 3… per form ────────────────────────────────

const counterKey = (formId) => `eventreg_${String(formId)}`;

async function takeNumber(formId) {
  const doc = await Counter.findOneAndUpdate({ _id: counterKey(formId) }, { $inc: { seq: 1 } }, { upsert: true, new: true })
    .setOptions({ bypassFranchise: true });
  return doc.seq;
}

/** After a clash (counter lost or reset), move the counter past the highest saved number. */
async function reseedNumber(form) {
  const last = await EventRegistration.findOne({ form: form._id, ...scopeOf(form) }).sort({ registrationNumber: -1 }).select('registrationNumber').lean();
  await Counter.updateOne({ _id: counterKey(form._id) }, { $max: { seq: last ? last.registrationNumber : 0 } }, { upsert: true })
    .setOptions({ bypassFranchise: true });
}

// ── Seats ──────────────────────────────────────────────────────────────────

/** Takes a seat atomically; false when the form is full. Unlimited forms always succeed. */
async function takeSeat(form) {
  const doc = await EventRegistrationForm.findOneAndUpdate(
    { _id: form._id, ...scopeOf(form), $or: [{ capacity: { $lte: 0 } }, { $expr: { $lt: ['$seatsTaken', '$capacity'] } }] },
    { $inc: { seatsTaken: 1 } },
    { new: true }
  );
  return !!doc;
}

async function adjustSeats(form, delta) {
  if (!delta) return;
  await EventRegistrationForm.updateOne({ _id: form._id, ...scopeOf(form) }, [
    { $set: { seatsTaken: { $max: [0, { $add: [{ $ifNull: ['$seatsTaken', 0] }, delta] }] } } }
  ]);
}

// ── Listing filters ────────────────────────────────────────────────────────

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const istDayStart = (day) => new Date(`${day}T00:00:00.000+05:30`);
const istDayEnd = (day) => new Date(`${day}T23:59:59.999+05:30`);

const SORTS = {
  createdAt: { createdAt: 1, _id: 1 },
  registrationNumber: { registrationNumber: 1 },
  name: { name: 1, registrationNumber: 1 },
  status: { status: 1, registrationNumber: 1 }
};

/** Mongo filter for a form's registrations from the list/export query string. */
function registrationFilter(form, query) {
  const filter = { form: form._id, ...scopeOf(form) };
  const and = [];

  const status = typeof query.status === 'string' ? query.status : '';
  if (status === 'active') filter.status = { $ne: 'cancelled' };
  else if (STATUSES.includes(status)) filter.status = status;

  if (query.source === 'website' || query.source === 'admin') filter.source = query.source;

  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : '';
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: 'i' };
    // A full number is searched the way it is stored (+91 98470… → 98470…)
    const phone = normalizePhone(q) || q.replace(/[\s-]/g, '');
    const or = [{ name: rx }, { email: rx }, { phone: { $regex: escapeRegex(phone) } }];
    if (/^\d{1,9}$/.test(q)) or.push({ registrationNumber: Number(q) });
    and.push({ $or: or });
  }

  const from = typeof query.from === 'string' && DAY.test(query.from) ? istDayStart(query.from) : null;
  const to = typeof query.to === 'string' && DAY.test(query.to) ? istDayEnd(query.to) : null;
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };

  const rules = buildRulesCondition(registrationQuestions(form), query.formRules, 'answers');
  if (rules) and.push(rules);

  if (and.length) filter.$and = and;
  return filter;
}

function sortOf(query) {
  const base = SORTS[query.sort] || SORTS.createdAt;
  const dir = query.order === 'asc' ? 1 : -1;
  return Object.fromEntries(Object.entries(base).map(([k]) => [k, dir]));
}

/** Registrations per status for each form (one aggregate for many forms). `franchiseMatch` holds ObjectIds (aggregate does not cast). */
async function countsByForm(formIds, franchiseMatch) {
  if (formIds.length === 0) return new Map();
  const startOfToday = istDayStart(new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10));
  const rows = await EventRegistration.aggregate([
    { $match: { ...franchiseMatch, form: { $in: formIds } } },
    {
      $group: {
        _id: '$form',
        total: { $sum: 1 },
        registered: { $sum: { $cond: [{ $eq: ['$status', 'registered'] }, 1, 0] } },
        confirmed: { $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] } },
        attended: { $sum: { $cond: [{ $eq: ['$status', 'attended'] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
        today: { $sum: { $cond: [{ $gte: ['$createdAt', startOfToday] }, 1, 0] } },
        last: { $max: '$createdAt' }
      }
    }
  ]);
  return new Map(rows.map(r => [String(r._id), r]));
}

const EMPTY_COUNTS = { total: 0, registered: 0, confirmed: 0, attended: 0, cancelled: 0, today: 0, last: null };
const withoutId = ({ _id, ...rest }) => rest;

function adminForm(form, counts) {
  return {
    ...form,
    eventDate: form.event?.eventDate || null,
    eventEndDate: form.event?.eventEndDate || null,
    venue: form.event?.venue || '',
    state: formState(form, undefined, form.event),
    seatsLeft: seatsLeft(form),
    counts: counts ? withoutId(counts) : EMPTY_COUNTS
  };
}

// ── Saving a form ──────────────────────────────────────────────────────────

const toDateOrNull = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? undefined : d;
};

/** The editable settings from a request body; { error } when something is invalid. */
function formUpdates(body) {
  const out = {};
  if ('enabled' in body) out.enabled = !!body.enabled;
  for (const [key, max] of [['title', 200], ['description', 3000], ['confirmationMessage', 2000]]) {
    if (key in body) out[key] = String(body[key] ?? '').trim().slice(0, max);
  }
  for (const key of ['opensAt', 'closesAt']) {
    if (!(key in body)) continue;
    const d = toDateOrNull(body[key]);
    if (d === undefined) return { error: `${key} is not a valid date` };
    out[key] = d;
  }
  if ('capacity' in body) {
    const n = Number(body.capacity || 0);
    if (!Number.isInteger(n) || n < 0 || n > 1000000) return { error: 'Capacity must be a whole number (0 = no limit)' };
    out.capacity = n;
  }
  if ('collectEmail' in body) {
    if (!['hidden', 'optional', 'required'].includes(body.collectEmail)) return { error: 'Invalid email setting' };
    out.collectEmail = body.collectEmail;
  }
  for (const key of ['allowDuplicatePhone', 'showOnEventPage', 'showOnHomePage']) {
    if (key in body) out[key] = !!body[key];
  }
  if ('pages' in body) out.pages = sanitizePages(body.pages);
  return { updates: out };
}

const DEFAULT_PAGES = [{ id: 1, title: 'Registration', description: '', fields: [] }];

class EventRegistrationController {
  // ── Public ───────────────────────────────────────────────────────────────

  /**
   * Forms for the home page: switched on, shown on the home page, not past
   * their closing time, for a published event. GET /api/event-registrations/public
   */
  async getPublicList(req, res) {
    try {
      const scope = buildFranchiseReadFilter(req);
      const now = new Date();
      const forms = await EventRegistrationForm.find({
        ...scope,
        enabled: true,
        showOnHomePage: true,
        $or: [{ closesAt: null }, { closesAt: { $gt: now } }]
      }).sort({ createdAt: -1 }).limit(24).lean();

      const events = await NewsEvent.find({ _id: { $in: forms.map(f => f.event) }, status: 'published', ...scope })
        .select(EVENT_FIELDS).lean();
      const byId = new Map(events.map(e => [String(e._id), e]));
      // Soonest event first; events without a date after them
      const when = (f) => byId.get(String(f.event)).eventDate?.getTime() ?? Infinity;
      const items = forms
        .filter(f => byId.has(String(f.event)))
        .sort((a, b) => when(a) - when(b))
        .map(f => {
          const { pages, ...summary } = publicForm(f, byId.get(String(f.event)));
          return summary;
        })
        // Over once the event has ended (when the form has no closing time of its own)
        .filter(f => f.state !== 'closed')
        .slice(0, 12);
      return ResponseHelper.success(res, { registrations: items });
    } catch (error) {
      console.error('Get public event registrations error:', error);
      return ResponseHelper.error(res, 'Failed to load event registrations', 500);
    }
  }

  /**
   * The registration form of a published event, or null when it has none
   * (or it is switched off). GET /api/event-registrations/public/event/:eventId
   */
  async getPublicForm(req, res) {
    try {
      const { eventId } = req.params;
      if (!isId(eventId)) return ResponseHelper.success(res, { registration: null });
      const scope = buildFranchiseReadFilter(req);
      const event = await NewsEvent.findOne({ _id: eventId, status: 'published', ...scope }).select(EVENT_FIELDS).lean();
      if (!event) return ResponseHelper.success(res, { registration: null });
      const form = await EventRegistrationForm.findOne({ event: event._id, enabled: true, ...scopeOf(event) }).lean();
      return ResponseHelper.success(res, { registration: form ? publicForm(form, event) : null });
    } catch (error) {
      console.error('Get public registration form error:', error);
      return ResponseHelper.error(res, 'Failed to load the registration form', 500);
    }
  }

  /** POST /api/event-registrations/public/event/:eventId/register */
  async register(req, res) {
    try {
      const body = req.body || {};
      // Honeypot: a field people never see, which form-filling bots do fill
      if (body.website) return res.status(400).json({ success: false, message: 'Your registration could not be accepted' });

      const { eventId } = req.params;
      if (!isId(eventId)) return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'This registration form is not available' });
      const scope = buildFranchiseReadFilter(req);
      const event = await NewsEvent.findOne({ _id: eventId, status: 'published', ...scope }).select(EVENT_FIELDS).lean();
      const form = event && await EventRegistrationForm.findOne({ event: event._id, ...scopeOf(event) }).lean();
      if (!form) return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'This registration form is not available' });

      const state = formState(form, undefined, event);
      if (state === 'closed') return res.status(409).json({ success: false, code: 'CLOSED', message: 'Registration for this event is closed' });
      if (state === 'upcoming') return res.status(409).json({ success: false, code: 'NOT_OPEN', message: 'Registration for this event has not opened yet' });
      if (state === 'full') return res.status(409).json({ success: false, code: 'FULL', message: 'Sorry, all seats for this event are taken' });

      const { values, answers, errors } = validateSubmission(form, body);
      if (Object.keys(errors).length) {
        return res.status(400).json({ success: false, code: 'INVALID', message: 'Please check the highlighted fields', errors });
      }

      if (!form.allowDuplicatePhone) {
        const existing = await EventRegistration.findOne({ form: form._id, phone: values.phone, status: { $ne: 'cancelled' }, ...scopeOf(form) })
          .select('registrationNumber').lean();
        if (existing) {
          return res.status(409).json({
            success: false,
            code: 'ALREADY_REGISTERED',
            message: `This mobile number is already registered for this event (registration No. ${existing.registrationNumber})`
          });
        }
      }

      if (!await takeSeat(form)) {
        return res.status(409).json({ success: false, code: 'FULL', message: 'Sorry, all seats for this event are taken' });
      }

      let doc = null;
      try {
        for (let attempt = 0; attempt < 3 && !doc; attempt++) {
          const registrationNumber = await takeNumber(form._id);
          try {
            doc = await EventRegistration.create({
              event: form.event,
              form: form._id,
              registrationNumber,
              ...values,
              answers,
              status: 'registered',
              source: 'website',
              ipAddress: String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64),
              franchise: form.franchise
            });
          } catch (error) {
            if (error.code !== 11000 || !('registrationNumber' in (error.keyPattern || {}))) throw error;
            await reseedNumber(form);
          }
        }
        if (!doc) throw new Error('Could not allocate a registration number');
      } catch (error) {
        await adjustSeats(form, -1); // give the seat back
        throw error;
      }

      return res.status(201).json({
        success: true,
        message: 'Registration successful',
        data: {
          registrationNumber: doc.registrationNumber,
          name: doc.name,
          eventTitle: form.title || event.title,
          confirmationMessage: form.confirmationMessage || ''
        }
      });
    } catch (error) {
      console.error('Event registration error:', error);
      return res.status(500).json({ success: false, message: 'Registration failed. Please try again.' });
    }
  }

  // ── Admin: forms ─────────────────────────────────────────────────────────

  /** GET /api/event-registrations/forms — every form with its counts */
  async listForms(req, res) {
    try {
      const scope = buildFranchiseReadFilter(req);
      const forms = await EventRegistrationForm.find(scope)
        .select('-pages')
        .populate(EVENT_POPULATE)
        .sort({ createdAt: -1 })
        .lean();
      const counts = await countsByForm(forms.map(f => f._id), buildFranchiseMatchStage(req));
      return ResponseHelper.success(res, { forms: forms.map(f => adminForm(f, counts.get(String(f._id)))) });
    } catch (error) {
      console.error('List registration forms error:', error);
      return ResponseHelper.error(res, 'Failed to load registration forms', 500);
    }
  }

  /** GET /api/event-registrations/events — events to attach a form to (hasForm marks those that have one) */
  async listEvents(req, res) {
    try {
      const scope = buildFranchiseReadFilter(req);
      const [events, forms] = await Promise.all([
        NewsEvent.find({ category: 'event', ...scope }).select(EVENT_FIELDS).sort({ publishDate: -1, createdAt: -1 }).limit(300).lean(),
        EventRegistrationForm.find(scope).select('event').lean()
      ]);
      const withForm = new Map(forms.map(f => [String(f.event), String(f._id)]));
      return ResponseHelper.success(res, {
        events: events.map(e => ({ ...e, formId: withForm.get(String(e._id)) || null }))
      });
    } catch (error) {
      console.error('List events for registration error:', error);
      return ResponseHelper.error(res, 'Failed to load events', 500);
    }
  }

  /** POST /api/event-registrations/forms { event, copyFrom? } */
  async createForm(req, res) {
    try {
      const { event: eventId, copyFrom } = req.body || {};
      if (!isId(eventId)) return ResponseHelper.error(res, 'Choose an event', 400);
      const scope = buildFranchiseReadFilter(req);
      const event = await NewsEvent.findOne({ _id: eventId, category: 'event', ...scope }).select(EVENT_FIELDS).lean();
      if (!event) return ResponseHelper.error(res, 'Event not found', 404);

      const existing = await EventRegistrationForm.findOne({ event: event._id, ...scopeOf(event) }).select('_id').lean();
      if (existing) {
        return res.status(409).json({ success: false, code: 'EXISTS', message: 'This event already has a registration form', data: { formId: existing._id } });
      }

      // Weekly events: start from an earlier event's questions and settings
      let base = null;
      if (copyFrom) {
        if (!isId(copyFrom)) return ResponseHelper.error(res, 'Invalid form to copy', 400);
        base = await EventRegistrationForm.findOne({ _id: copyFrom, ...scope }).lean();
        if (!base) return ResponseHelper.error(res, 'Form to copy not found', 404);
      }

      const form = await EventRegistrationForm.create({
        event: event._id,
        enabled: false,
        title: '',
        description: base?.description || '',
        capacity: base?.capacity || 0,
        collectEmail: base?.collectEmail || 'optional',
        allowDuplicatePhone: !!base?.allowDuplicatePhone,
        confirmationMessage: base?.confirmationMessage || '',
        showOnEventPage: base ? base.showOnEventPage !== false : true,
        showOnHomePage: !!base?.showOnHomePage,
        pages: base?.pages?.length ? sanitizePages(base.pages) : DEFAULT_PAGES,
        createdBy: userId(req),
        updatedBy: userId(req),
        franchise: event.franchise
      });
      return ResponseHelper.success(res, { form: adminForm({ ...form.toObject(), event }, null) }, 'Registration form created', 201);
    } catch (error) {
      if (error.code === 11000) return ResponseHelper.error(res, 'This event already has a registration form', 409);
      console.error('Create registration form error:', error);
      return ResponseHelper.error(res, 'Failed to create the registration form', 500);
    }
  }

  /** GET /api/event-registrations/forms/:id */
  async getForm(req, res) {
    try {
      if (!isId(req.params.id)) return ResponseHelper.notFound(res, 'Registration form not found');
      const scope = buildFranchiseReadFilter(req);
      const form = await EventRegistrationForm.findOne({ _id: req.params.id, ...scope }).populate(EVENT_POPULATE).lean();
      if (!form) return ResponseHelper.notFound(res, 'Registration form not found');
      const counts = await countsByForm([form._id], scopeOf(form));
      return ResponseHelper.success(res, {
        form: adminForm(form, counts.get(String(form._id))),
        questions: registrationQuestions(form)
      });
    } catch (error) {
      console.error('Get registration form error:', error);
      return ResponseHelper.error(res, 'Failed to load the registration form', 500);
    }
  }

  /** PUT /api/event-registrations/forms/:id — settings and/or questions */
  async updateForm(req, res) {
    try {
      if (!isId(req.params.id)) return ResponseHelper.notFound(res, 'Registration form not found');
      const { updates, error } = formUpdates(req.body || {});
      if (error) return ResponseHelper.error(res, error, 400);

      const scope = buildFranchiseReadFilter(req);
      const form = await EventRegistrationForm.findOne({ _id: req.params.id, ...scope });
      if (!form) return ResponseHelper.notFound(res, 'Registration form not found');

      const opensAt = 'opensAt' in updates ? updates.opensAt : form.opensAt;
      const closesAt = 'closesAt' in updates ? updates.closesAt : form.closesAt;
      if (opensAt && closesAt && opensAt >= closesAt) return ResponseHelper.error(res, 'Registration must close after it opens', 400);

      Object.assign(form, updates, { updatedBy: userId(req) });
      await form.save();
      await form.populate(EVENT_POPULATE);
      const counts = await countsByForm([form._id], scopeOf(form));
      const saved = form.toObject();
      return ResponseHelper.success(res, {
        form: adminForm(saved, counts.get(String(form._id))),
        questions: registrationQuestions(saved)
      }, 'Registration form saved');
    } catch (error) {
      if (error.name === 'ValidationError') return ResponseHelper.error(res, error.message, 400);
      console.error('Update registration form error:', error);
      return ResponseHelper.error(res, 'Failed to save the registration form', 500);
    }
  }

  /** DELETE /api/event-registrations/forms/:id — the form and all its registrations */
  async deleteForm(req, res) {
    try {
      if (!isId(req.params.id)) return ResponseHelper.notFound(res, 'Registration form not found');
      const form = await EventRegistrationForm.findOne({ _id: req.params.id, ...buildFranchiseReadFilter(req) });
      if (!form) return ResponseHelper.notFound(res, 'Registration form not found');
      const { deletedCount } = await EventRegistration.deleteMany({ form: form._id, ...scopeOf(form) });
      await form.deleteOne();
      await Counter.deleteOne({ _id: counterKey(form._id) }).setOptions({ bypassFranchise: true });
      return ResponseHelper.success(res, { deletedRegistrations: deletedCount }, 'Registration form deleted');
    } catch (error) {
      console.error('Delete registration form error:', error);
      return ResponseHelper.error(res, 'Failed to delete the registration form', 500);
    }
  }

  // ── Admin: registrations ─────────────────────────────────────────────────

  async loadForm(req, res) {
    if (!isId(req.params.id)) {
      ResponseHelper.notFound(res, 'Registration form not found');
      return null;
    }
    const form = await EventRegistrationForm.findOne({ _id: req.params.id, ...buildFranchiseReadFilter(req) }).lean();
    if (!form) ResponseHelper.notFound(res, 'Registration form not found');
    return form;
  }

  /** GET /api/event-registrations/forms/:id/registrations */
  async listRegistrations(req, res) {
    try {
      const form = await this.loadForm(req, res);
      if (!form) return;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
      const filter = registrationFilter(form, req.query);

      const [registrations, total, counts] = await Promise.all([
        EventRegistration.find(filter)
          .select('-ipAddress -__v')
          .populate('statusChangedBy', 'name')
          .sort(sortOf(req.query))
          .collation({ locale: 'en', strength: 2 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        EventRegistration.countDocuments(filter),
        countsByForm([form._id], scopeOf(form))
      ]);

      return ResponseHelper.success(res, {
        registrations,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        counts: withoutId(counts.get(String(form._id)) || { _id: null, ...EMPTY_COUNTS }),
        seatsLeft: seatsLeft(form)
      });
    } catch (error) {
      console.error('List event registrations error:', error);
      return ResponseHelper.error(res, 'Failed to load registrations', 500);
    }
  }

  /** GET /api/event-registrations/forms/:id/registrations/export — xlsx of the filtered list */
  async exportRegistrations(req, res) {
    try {
      const form = await this.loadForm(req, res);
      if (!form) return;
      const rows = await EventRegistration.find(registrationFilter(form, req.query))
        .select('-ipAddress -__v')
        .sort(sortOf(req.query))
        .collation({ locale: 'en', strength: 2 })
        .limit(20000)
        .lean();

      const questions = registrationQuestions(form);
      const columns = [
        { header: 'Reg. No.', accessor: 'registrationNumber', type: 'number' },
        { header: 'Name', accessor: 'name' },
        { header: 'Mobile', accessor: 'phone' },
        ...(form.collectEmail !== 'hidden' ? [{ header: 'Email', accessor: 'email' }] : []),
        { header: 'Status', accessor: 'status', transform: (v) => (v ? v[0].toUpperCase() + v.slice(1) : v) },
        { header: 'Registered on', accessor: 'createdAt', type: 'datetime' },
        ...questions.map(q => ({
          header: q.label,
          accessor: `answers.${q.key}`,
          ...(q.kind === 'number' && { type: 'number' }),
          ...(q.kind === 'date' && { type: 'date' }),
          ...(q.kind === 'boolean' && { transform: (v) => (v === undefined || v === null || v === '' ? v : displayAnswer(v === true || v === 'true')) })
        })),
        { header: 'Source', accessor: 'source', transform: (v) => (v === 'admin' ? 'Admin' : 'Website') },
        { header: 'Admin notes', accessor: 'adminNotes' }
      ];
      const buffer = await convertToXlsx(rows, columns, 'Registrations');
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="registrations_${new Date().toISOString().slice(0, 10)}.xlsx"`);
      res.setHeader('Content-Length', buffer.length);
      return res.send(buffer);
    } catch (error) {
      console.error('Export event registrations error:', error);
      return ResponseHelper.error(res, 'Failed to export registrations', 500);
    }
  }

  /** PATCH /api/event-registrations/forms/:id/registrations/status { ids, status } */
  async bulkStatus(req, res) {
    try {
      const form = await this.loadForm(req, res);
      if (!form) return;
      const { status } = req.body || {};
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(isId).slice(0, 1000) : [];
      if (!STATUSES.includes(status)) return ResponseHelper.error(res, 'Invalid status', 400);
      if (ids.length === 0) return ResponseHelper.error(res, 'Select at least one registration', 400);

      const filter = { _id: { $in: ids }, form: form._id, ...scopeOf(form), status: { $ne: status } };
      const before = await EventRegistration.find(filter).select('status').lean();
      if (before.length === 0) return ResponseHelper.success(res, { updated: 0 }, 'Nothing to change');
      await EventRegistration.updateMany(
        { _id: { $in: before.map(r => r._id) }, ...scopeOf(form) },
        { $set: { status, statusChangedAt: new Date(), statusChangedBy: userId(req) } }
      );
      // Seats follow cancellations: cancelling frees a seat, reinstating takes one
      const fromCancelled = before.filter(r => r.status === 'cancelled').length;
      await adjustSeats(form, status === 'cancelled' ? -before.length : fromCancelled);
      return ResponseHelper.success(res, { updated: before.length }, `${before.length} registration(s) updated`);
    } catch (error) {
      console.error('Bulk registration status error:', error);
      return ResponseHelper.error(res, 'Failed to update registrations', 500);
    }
  }

  /** PATCH /api/event-registrations/registrations/:id { status?, adminNotes? } */
  async updateRegistration(req, res) {
    try {
      if (!isId(req.params.id)) return ResponseHelper.notFound(res, 'Registration not found');
      const body = req.body || {};
      if ('status' in body && !STATUSES.includes(body.status)) return ResponseHelper.error(res, 'Invalid status', 400);
      const reg = await EventRegistration.findOne({ _id: req.params.id, ...buildFranchiseReadFilter(req) });
      if (!reg) return ResponseHelper.notFound(res, 'Registration not found');

      const previous = reg.status;
      if ('status' in body && body.status !== previous) {
        reg.status = body.status;
        reg.statusChangedAt = new Date();
        reg.statusChangedBy = userId(req);
      }
      if ('adminNotes' in body) reg.adminNotes = String(body.adminNotes ?? '').slice(0, 2000);
      await reg.save();

      if (previous !== reg.status && (previous === 'cancelled' || reg.status === 'cancelled')) {
        await adjustSeats({ _id: reg.form, franchise: reg.franchise }, reg.status === 'cancelled' ? -1 : 1);
      }
      await reg.populate('statusChangedBy', 'name');
      const out = reg.toObject();
      delete out.ipAddress;
      return ResponseHelper.success(res, { registration: out }, 'Registration updated');
    } catch (error) {
      console.error('Update registration error:', error);
      return ResponseHelper.error(res, 'Failed to update the registration', 500);
    }
  }

  /** DELETE /api/event-registrations/registrations/:id */
  async deleteRegistration(req, res) {
    try {
      if (!isId(req.params.id)) return ResponseHelper.notFound(res, 'Registration not found');
      const reg = await EventRegistration.findOneAndDelete({ _id: req.params.id, ...buildFranchiseReadFilter(req) });
      if (!reg) return ResponseHelper.notFound(res, 'Registration not found');
      if (reg.status !== 'cancelled') await adjustSeats({ _id: reg.form, franchise: reg.franchise }, -1);
      return ResponseHelper.success(res, null, 'Registration deleted');
    } catch (error) {
      console.error('Delete registration error:', error);
      return ResponseHelper.error(res, 'Failed to delete the registration', 500);
    }
  }
}

const controller = new EventRegistrationController();
// Express calls handlers unbound; keep `this` for the shared loadForm helper
for (const name of Object.getOwnPropertyNames(EventRegistrationController.prototype)) {
  if (name !== 'constructor') controller[name] = controller[name].bind(controller);
}
module.exports = controller;
