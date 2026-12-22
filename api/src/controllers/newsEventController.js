const NewsEvent = require('../models/NewsEvent');
const EventRegistrationForm = require('../models/EventRegistrationForm');
const { formState } = require('../utils/registrationForm');
const ResponseHelper = require('../utils/responseHelper');
const { uploadToSpaces, deleteFromSpaces, extractKeyFromUrl } = require('../utils/s3Upload');
const { buildFranchiseReadFilter, buildFranchiseMatchStage, getWriteFranchiseId } = require('../utils/franchiseFilterHelper');

/**
 * Event dates and venue from a form post. Only events keep them, so any other
 * category clears them. eventDate is the start; eventEndDate (optional) is
 * the end of a multi-day event. A field left out of the post keeps its saved
 * value (`current`); { error } when a date cannot be read or ends before it starts.
 */
function eventDetails(body, category, current = {}) {
  if (category !== 'event') return { eventDate: null, eventEndDate: null, venue: '' };
  const out = {};
  for (const [key, name] of [['eventDate', 'Start date'], ['eventEndDate', 'End date']]) {
    if (body[key] === undefined) continue;
    const d = body[key] ? new Date(body[key]) : null;
    if (d && isNaN(d.getTime())) return { error: `${name} is not a valid date` };
    out[key] = d;
  }
  const start = 'eventDate' in out ? out.eventDate : current.eventDate;
  const end = 'eventEndDate' in out ? out.eventEndDate : current.eventEndDate;
  if (end && !start) return { error: 'Set the start date as well as the end date' };
  if (start && end && end < start) return { error: 'The event must end after it starts' };
  if (body.venue !== undefined) out.venue = String(body.venue).trim();
  return out;
}

const startOfTodayIST = () => new Date(`${new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10)}T00:00:00.000+05:30`);

/**
 * Upcoming = not over yet (its last day is today or later) or not dated yet;
 * past = over. The last day is the end date of a multi-day event, else its start.
 */
function whenFilter(when) {
  const today = startOfTodayIST();
  if (when === 'upcoming') {
    return { $or: [{ eventDate: null }, { eventEndDate: { $gte: today } }, { eventEndDate: null, eventDate: { $gte: today } }] };
  }
  if (when === 'past') {
    return { $or: [{ eventEndDate: { $lt: today } }, { eventEndDate: null, eventDate: { $lt: today } }] };
  }
  return null;
}

/**
 * Registration state of each event that takes registrations on the website
 * (form switched on, shown on the event page, not closed), keyed by event id.
 */
async function registrationSummaries(events, scope) {
  if (events.length === 0) return new Map();
  const byId = new Map(events.map(e => [String(e._id), e]));
  const forms = await EventRegistrationForm.find({ ...scope, event: { $in: [...byId.keys()] }, enabled: true, showOnEventPage: { $ne: false } })
    .select('event enabled opensAt closesAt capacity seatsTaken')
    .lean();
  const out = new Map();
  for (const form of forms) {
    const state = formState(form, undefined, byId.get(String(form.event)));
    if (state === 'closed') continue;
    out.set(String(form.event), {
      state,
      seatsLeft: form.capacity > 0 ? Math.max(0, form.capacity - (form.seatsTaken || 0)) : null,
      opensAt: form.opensAt || null,
      closesAt: form.closesAt || null
    });
  }
  return out;
}

class NewsEventController {
  /**
   * Get all news/events
   * GET /api/news-events
   */
  async getAll(req, res) {
    try {
      const { page = 1, limit = 10, status, category, featured } = req.query;
      const skip = (page - 1) * limit;

      const query = {};
      if (status) query.status = status;
      if (category) query.category = category;
      if (featured !== undefined) query.featured = featured === 'true';

      Object.assign(query, buildFranchiseReadFilter(req));

      const newsEvents = await NewsEvent.find(query)
        .populate('createdBy', 'name')
        .populate('updatedBy', 'name')
        .sort({ publishDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit));

      const total = await NewsEvent.countDocuments(query);

      return ResponseHelper.success(res, {
        newsEvents,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit)
        }
      }, 'News/Events retrieved successfully');
    } catch (error) {
      console.error('❌ Get News/Events Error:', error);
      return ResponseHelper.error(res, error.message, 500);
    }
  }

  /**
   * Get public news/events (published only)
   * GET /api/news-events/public
   */
  async getPublic(req, res) {
    try {
      // Public route: whitelist query params before they reach the filter
      // (qs turns `?category[$ne]=x` into an operator object).
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
      const skip = (page - 1) * limit;
      const when = typeof req.query.when === 'string' ? req.query.when : '';
      const scope = buildFranchiseReadFilter(req);

      // The website shows events only (the module used to hold news too)
      const query = { status: 'published', category: 'event', ...scope };
      const dates = whenFilter(when);
      if (dates) Object.assign(query, dates);

      const fields = '-createdBy -updatedBy -__v';
      let newsEvents;
      let total;
      if (when === 'upcoming') {
        // Soonest first, with events that have no date yet after the dated ones
        // (a Mongo sort puts nulls first). There are only ever a handful.
        const all = await NewsEvent.find(query).select(fields).sort({ eventDate: 1, publishDate: -1 }).limit(500).lean();
        const ordered = [...all.filter(e => e.eventDate), ...all.filter(e => !e.eventDate)];
        total = ordered.length;
        newsEvents = ordered.slice(skip, skip + limit);
      } else {
        [newsEvents, total] = await Promise.all([
          NewsEvent.find(query)
            .select(fields)
            .sort(when === 'past' ? { eventDate: -1 } : { publishDate: -1 })
            .skip(skip)
            .limit(limit)
            .lean(),
          NewsEvent.countDocuments(query)
        ]);
      }

      const registrations = await registrationSummaries(newsEvents, scope);
      newsEvents = newsEvents.map(e => ({ ...e, registration: registrations.get(String(e._id)) || null }));

      return ResponseHelper.success(res, {
        newsEvents,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      }, 'News/Events retrieved successfully');
    } catch (error) {
      console.error('❌ Get Public News/Events Error:', error);
      return ResponseHelper.error(res, error.message, 500);
    }
  }

  /**
   * Get single news/event
   * GET /api/news-events/:id
   */
  async getById(req, res) {
    try {
      const { id } = req.params;
      
      // Anonymous visitors may only see published events
      const visibilityFilter = req.user ? {} : { status: 'published', category: 'event' };
      const newsEvent = await NewsEvent.findOne({ _id: id, ...visibilityFilter, ...buildFranchiseReadFilter(req) })
        .populate('createdBy', 'name')
        .populate('updatedBy', 'name');

      if (!newsEvent) {
        return ResponseHelper.error(res, 'News/Event not found', 404);
      }

      // Increment views
      newsEvent.views += 1;
      await newsEvent.save();

      return ResponseHelper.success(res, { newsEvent }, 'News/Event retrieved successfully');
    } catch (error) {
      console.error('❌ Get News/Event Error:', error);
      return ResponseHelper.error(res, error.message, 500);
    }
  }

  /**
   * Create news/event
   * POST /api/news-events
   */
  async create(req, res) {
    try {
      const { title, description, category, status, featured, publishDate } = req.body;
      const userId = req.user._id;

      // Check if file is uploaded
      if (!req.file) {
        return ResponseHelper.error(res, 'Image is required', 400);
      }

      // Events only: the module used to hold news, announcements and stories too
      const { error: eventError, ...eventFields } = eventDetails(req.body, category || 'event');
      if (eventError) return ResponseHelper.error(res, eventError, 400);

      // Upload image to Spaces
      const uploadResult = await uploadToSpaces(req.file, 'news-events', {
        optimizeImage: true,
        maxWidth: 1200,
        quality: 85
      });

      const newsEvent = await NewsEvent.create({
        title,
        description,
        category: category || 'event',
        status: status || 'published',
        featured: featured === 'true',
        publishDate: publishDate || Date.now(),
        ...eventFields,
        imageUrl: uploadResult.fileUrl,
        imageKey: uploadResult.key,
        createdBy: userId,
        franchise: req.franchiseId || null  // Multi-tenant
      });

      await newsEvent.populate('createdBy', 'name');

      return ResponseHelper.success(res, { newsEvent }, 'News/Event created successfully', 201);
    } catch (error) {
      console.error('❌ Create News/Event Error:', error);
      return ResponseHelper.error(res, error.message, 500);
    }
  }

  /**
   * Update news/event
   * PUT /api/news-events/:id
   */
  async update(req, res) {
    try {
      const { id } = req.params;
      const { title, description, category, status, featured, publishDate } = req.body;
      const userId = req.user._id;

      const newsEvent = await NewsEvent.findOne({ _id: id, franchise: req.franchiseId });
      if (!newsEvent) {
        return ResponseHelper.error(res, 'News/Event not found', 404);
      }

      const { error: eventError, ...eventFields } = eventDetails(req.body, category || newsEvent.category, newsEvent);
      if (eventError) return ResponseHelper.error(res, eventError, 400);

      // Update image if new file uploaded
      if (req.file) {
        // Delete old image
        if (newsEvent.imageKey) {
          await deleteFromSpaces(newsEvent.imageKey);
        }

        // Upload new image
        const uploadResult = await uploadToSpaces(req.file, 'news-events', {
          optimizeImage: true,
          maxWidth: 1200,
          quality: 85
        });

        newsEvent.imageUrl = uploadResult.fileUrl;
        newsEvent.imageKey = uploadResult.key;
      }

      // Update fields
      if (title) newsEvent.title = title;
      if (description) newsEvent.description = description;
      if (category) newsEvent.category = category;
      if (status) newsEvent.status = status;
      if (featured !== undefined) newsEvent.featured = featured === 'true';
      if (publishDate) newsEvent.publishDate = publishDate;
      Object.assign(newsEvent, eventFields);
      
      newsEvent.updatedBy = userId;
      await newsEvent.save();

      await newsEvent.populate([
        { path: 'createdBy', select: 'name' },
        { path: 'updatedBy', select: 'name' }
      ]);

      return ResponseHelper.success(res, { newsEvent }, 'News/Event updated successfully');
    } catch (error) {
      console.error('❌ Update News/Event Error:', error);
      return ResponseHelper.error(res, error.message, 500);
    }
  }

  /**
   * Delete news/event
   * DELETE /api/news-events/:id
   */
  async delete(req, res) {
    try {
      const { id } = req.params;

      const newsEvent = await NewsEvent.findOne({ _id: id, franchise: req.franchiseId });
      if (!newsEvent) {
        return ResponseHelper.error(res, 'News/Event not found', 404);
      }

      // Delete image from Spaces
      if (newsEvent.imageKey) {
        await deleteFromSpaces(newsEvent.imageKey);
      }

      await NewsEvent.findOneAndDelete({ _id: id, franchise: req.franchiseId });

      return ResponseHelper.success(res, null, 'News/Event deleted successfully');
    } catch (error) {
      console.error('❌ Delete News/Event Error:', error);
      return ResponseHelper.error(res, error.message, 500);
    }
  }
}

module.exports = new NewsEventController();
