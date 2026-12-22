const mongoose = require('mongoose');
const Project = require('../models/Project');
const ProjectPage = require('../models/ProjectPage');
const Brochure = require('../models/Brochure');
const Testimonial = require('../models/Testimonial');
const Partner = require('../models/Partner');
const { deleteFromSpaces } = require('../utils/s3Upload');
const { buildFranchiseReadFilter } = require('../utils/franchiseFilterHelper');
const { searchPlaces, reversePlace } = require('../utils/geocoder');
const NewsEvent = require('../models/NewsEvent');
const {
  slugify, hydrateSections, collectImageKeys, resolveGalleryAlbums, PUBLIC_PROJECT_STATUSES, PUBLIC_PROJECT_SORT
} = require('../utils/siteContent');

const PROJECT_ADMIN_FIELDS = 'name code description category status startDate endDate displayOrder';
const OVERVIEW_BACKGROUNDS = ['default', 'muted', 'primary', 'tint', 'custom'];

/** Ensure the slug is unique within the franchise scope, appending -2, -3… if needed. */
async function uniqueSlug(base, scope, excludeId) {
  const slug = slugify(base) || 'project';
  let candidate = slug;
  let n = 2;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const clash = await ProjectPage.findOne({
      slug: candidate,
      ...scope,
      ...(excludeId ? { _id: { $ne: excludeId } } : {})
    }).select('_id').lean();
    if (!clash) return candidate;
    candidate = `${slug}-${n++}`;
  }
}

/** Only the toggles/colours we know about; everything else on `overview` is ignored. */
function sanitizeOverview(input, current) {
  const src = input && typeof input === 'object' ? input : {};
  const base = current || {};
  const bool = (key, fallback) => (src[key] !== undefined ? !!src[key] : (base[key] !== undefined ? base[key] : fallback));
  const str = (key) => (typeof src[key] === 'string' ? src[key].slice(0, 60) : (base[key] || ''));
  return {
    visible: bool('visible', true),
    showDates: bool('showDates', true),
    showProgress: bool('showProgress', true),
    showBeneficiaries: bool('showBeneficiaries', true),
    showBudget: bool('showBudget', false),
    showMilestones: bool('showMilestones', false),
    accentColor: str('accentColor'),
    background: OVERVIEW_BACKGROUNDS.includes(src.background) ? src.background : (base.background || 'muted'),
    backgroundColor: str('backgroundColor')
  };
}

/** Only partner ids from this franchise are kept; order is the admin's pick order. */
async function sanitizeAssociates(input, current, scope) {
  const src = input && typeof input === 'object' ? input : {};
  const base = current || {};
  let partners = base.partners || [];
  if (Array.isArray(src.partners)) {
    const ids = [...new Set(src.partners.map(p => String(p && p._id ? p._id : p)))]
      .filter(id => mongoose.Types.ObjectId.isValid(id));
    const found = ids.length ? await Partner.find({ _id: { $in: ids }, ...scope }).select('_id').lean() : [];
    const known = new Set(found.map(p => String(p._id)));
    partners = ids.filter(id => known.has(id));
  }
  return {
    visible: src.visible !== undefined ? !!src.visible : !!base.visible,
    title: typeof src.title === 'string' ? src.title.trim().slice(0, 120) : (base.title || ''),
    partners
  };
}

// Generous box around India (incl. Andaman & Nicobar and Lakshadweep); the map
// editor works out district/state itself, this only rejects nonsense.
const INDIA_BOUNDS = { minLat: 6, maxLat: 38, minLng: 68, maxLng: 98 };
const MAX_MAP_POINTS = 200;

const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Map settings + points; a point without a name or valid coordinates inside India is dropped. */
const cleanUrl = (value) => {
  const url = cleanText(value, 1000);
  return /^https?:\/\//i.test(url) ? url : '';
};
const cleanLink = (value) => {
  const link = cleanText(value, 500);
  return /^(https?:\/\/|\/)/i.test(link) ? link : '';
};
const cleanIds = (ids, max) => [...new Set((Array.isArray(ids) ? ids : [])
  .map(String)
  .filter(id => mongoose.Types.ObjectId.isValid(id)))].slice(0, max);

/** The optional public page of one map location (photos, albums, news). */
function sanitizeLocationPage(input) {
  const src = input && typeof input === 'object' ? input : {};
  return {
    enabled: !!src.enabled,
    slug: slugify(cleanText(src.slug, 140)),
    intro: cleanText(src.intro, 3000),
    coverImageUrl: cleanUrl(src.coverImageUrl),
    coverImageKey: cleanUrl(src.coverImageUrl) ? cleanText(src.coverImageKey, 300) : '',
    images: (Array.isArray(src.images) ? src.images : []).slice(0, 60)
      .map(img => ({
        imageUrl: cleanUrl(img && img.imageUrl),
        imageKey: cleanText(img && img.imageKey, 300),
        caption: cleanText(img && img.caption, 200)
      }))
      .filter(img => img.imageUrl),
    galleryAlbums: cleanIds(src.galleryAlbums, 12),
    news: cleanIds(src.news, 20),
    updates: (Array.isArray(src.updates) ? src.updates : []).slice(0, 30)
      .map((u) => {
        const date = u && u.date ? new Date(u.date) : null;
        const imageUrl = cleanUrl(u && u.imageUrl);
        return {
          title: cleanText(u && u.title, 200),
          date: date && !Number.isNaN(date.getTime()) ? date : undefined,
          body: cleanText(u && u.body, 5000),
          imageUrl,
          imageKey: imageUrl ? cleanText(u && u.imageKey, 300) : '',
          link: cleanLink(u && u.link)
        };
      })
      .filter(u => u.title)
  };
}

/** Give every enabled location page a slug that is unique on this project page. */
function assignLocationSlugs(points) {
  const used = new Set();
  points.forEach((p) => {
    if (!p.page || !p.page.enabled) return;
    const base = p.page.slug || slugify(p.name) || 'location';
    let candidate = base;
    let n = 2;
    while (used.has(candidate)) candidate = `${base}-${n++}`;
    used.add(candidate);
    p.page.slug = candidate;
  });
  return points;
}

function sanitizeLocationMap(input, current) {
  const src = input && typeof input === 'object' ? input : {};
  const base = current || {};
  let points = base.points || [];
  if (Array.isArray(src.points)) {
    // A client that does not send `page` keeps the page already saved for that point
    const savedPages = new Map((base.points || []).map(p => [String(p._id), p.page]));
    points = src.points.slice(0, MAX_MAP_POINTS).map((p) => {
      const lat = Number(p && p.lat);
      const lng = Number(p && p.lng);
      const name = cleanText(p && p.name, 120);
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      if (lat < INDIA_BOUNDS.minLat || lat > INDIA_BOUNDS.maxLat || lng < INDIA_BOUNDS.minLng || lng > INDIA_BOUNDS.maxLng) return null;
      return {
        ...(p._id && mongoose.Types.ObjectId.isValid(p._id) ? { _id: p._id } : {}),
        name,
        description: cleanText(p.description, 500),
        address: cleanText(p.address, 300),
        lat: Math.round(lat * 1e6) / 1e6,
        lng: Math.round(lng * 1e6) / 1e6,
        district: cleanText(p.district, 80),
        state: cleanText(p.state, 80),
        page: p.page !== undefined
          ? sanitizeLocationPage(p.page)
          : sanitizeLocationPage(savedPages.get(String(p._id)) || {})
      };
    }).filter(Boolean);
    assignLocationSlugs(points);
  }
  return {
    visible: src.visible !== undefined ? !!src.visible : !!base.visible,
    region: ['kerala', 'india'].includes(src.region) ? src.region : (base.region || 'kerala'),
    title: src.title !== undefined ? cleanText(src.title, 120) : (base.title || ''),
    subtitle: src.subtitle !== undefined ? cleanText(src.subtitle, 300) : (base.subtitle || ''),
    points
  };
}

/**
 * Content linked to a project from other modules: brochures and testimonials
 * marked "show on project pages" for it, and the associates the page picked.
 */
async function projectExtras(projectId, associates, scope) {
  const linked = { status: 'active', showOnProjectPages: true, projects: projectId, ...scope };
  const partnerIds = associates && associates.visible ? (associates.partners || []) : [];
  const [brochures, testimonials, partners] = await Promise.all([
    Brochure.find(linked).sort({ createdAt: -1 }).select('title description fileUrl fileName category coverImageUrl').lean(),
    Testimonial.find(linked).sort({ order: 1, createdAt: -1 }).select('name designation location comment photoUrl').lean(),
    partnerIds.length
      ? Partner.find({ _id: { $in: partnerIds }, status: 'active', ...scope }).select('name logoUrl link').lean()
      : []
  ]);
  const byId = new Map(partners.map(p => [String(p._id), p]));
  return {
    brochures,
    testimonials,
    associates: {
      title: (associates && associates.title) || '',
      items: partnerIds.map(id => byId.get(String(id))).filter(Boolean)
    }
  };
}

/** Fields of the Project record the public page may show, gated by the page's overview toggles. */
function publicProjectSelect(overview) {
  const fields = ['name', 'code', 'description', 'category', 'status', 'startDate', 'endDate',
    'progress.percentage', 'targetBeneficiaries.estimated', 'targetBeneficiaries.actual'];
  if (overview && overview.showBudget) fields.push('budget.total', 'budget.spent', 'budget.currency');
  if (overview && overview.showMilestones) fields.push('progress.milestones');
  return fields.join(' ');
}

/** Overview defaults used when a project has no ProjectPage record of its own. */
const DEFAULT_OVERVIEW = {
  visible: true,
  showDates: true,
  showProgress: true,
  showBeneficiaries: true,
  showBudget: false,
  showMilestones: false,
  accentColor: '',
  background: 'muted',
  backgroundColor: ''
};

/**
 * Published project page + the public slice of its project.
 *
 * Every public project resolves here, whether or not an admin has built a page:
 * when no published ProjectPage matches the slug we fall back to the project
 * whose name slugifies to it and return a default page shell, so the
 * "Learn More" links on the home page always land on a real detail page.
 *
 * GET /api/project-pages/public/:slug
 */
exports.getPublicBySlug = async (req, res) => {
  try {
    const scope = buildFranchiseReadFilter(req);
    const slug = String(req.params.slug || '');

    const page = await ProjectPage.findOne({ slug, status: 'published', ...scope })
      .select('-createdBy -updatedBy -__v')
      .lean();

    if (page) {
      const project = await Project.findOne({ _id: page.project, status: { $in: PUBLIC_PROJECT_STATUSES }, ...scope })
        .select(publicProjectSelect(page.overview))
        .lean();
      if (!project) return res.status(404).json({ success: false, message: 'Project page not found' });

      page.sections = await hydrateSections(page.sections, scope);
      const extras = await projectExtras(project._id, page.associates, scope);
      return res.json({ success: true, data: { page, project, extras } });
    }

    // No built page — render the project record itself. Matching on a slugified
    // name in JS rather than in the query because Project has no slug field;
    // the public set per franchise is small enough for this to be cheap.
    const candidates = await Project.find({ status: { $in: PUBLIC_PROJECT_STATUSES }, ...scope })
      .select(publicProjectSelect(DEFAULT_OVERVIEW))
      .lean();
    const project = candidates.find(p => slugify(p.name) === slug);
    if (!project) return res.status(404).json({ success: false, message: 'Project page not found' });

    return res.json({
      success: true,
      data: {
        page: { slug, status: 'published', overview: DEFAULT_OVERVIEW, sections: [], generated: true },
        project,
        extras: await projectExtras(project._id, null, scope)
      }
    });
  } catch (error) {
    console.error('Get public project page error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch project page', error: error.message });
  }
};

/**
 * Public page of one place on a project's map: its photos, Gallery albums,
 * linked News & Events posts and location updates.
 *
 * GET /api/project-pages/public/:slug/locations/:locationSlug
 */
exports.getPublicLocation = async (req, res) => {
  try {
    const scope = buildFranchiseReadFilter(req);
    const slug = String(req.params.slug || '');
    const locationSlug = String(req.params.locationSlug || '');

    const page = await ProjectPage.findOne({ slug, status: 'published', ...scope })
      .select('slug project overview.accentColor locationMap')
      .lean();
    const notFound = () => res.status(404).json({ success: false, message: 'Location page not found' });
    if (!page || !page.locationMap || !page.locationMap.visible) return notFound();

    const project = await Project.findOne({ _id: page.project, status: { $in: PUBLIC_PROJECT_STATUSES }, ...scope })
      .select('name category')
      .lean();
    if (!project) return notFound();

    const points = page.locationMap.points || [];
    const point = points.find(p => p.page && p.page.enabled && p.page.slug === locationSlug);
    if (!point) return notFound();

    const lp = point.page;
    const [albums, news] = await Promise.all([
      resolveGalleryAlbums(lp.galleryAlbums, scope),
      (lp.news || []).length
        ? NewsEvent.find({ _id: { $in: lp.news }, status: 'published', category: 'event', ...scope })
          .select('title description category imageUrl publishDate eventDate eventEndDate venue')
          .lean()
        : []
    ]);
    const newsById = new Map(news.map(n => [String(n._id), n]));

    res.json({
      success: true,
      data: {
        project: { _id: project._id, name: project.name, slug: page.slug },
        region: page.locationMap.region,
        accentColor: (page.overview && page.overview.accentColor) || '',
        location: {
          _id: point._id,
          name: point.name,
          description: point.description,
          address: point.address,
          lat: point.lat,
          lng: point.lng,
          district: point.district,
          state: point.state,
          intro: lp.intro,
          coverImageUrl: lp.coverImageUrl,
          images: (lp.images || []).map(({ imageUrl, caption }) => ({ imageUrl, caption })),
          updates: (lp.updates || [])
            .map(({ _id, title, date, body, imageUrl, link }) => ({ _id, title, date, body, imageUrl, link }))
            .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
        },
        albums,
        news: (lp.news || []).map(id => newsById.get(String(id))).filter(Boolean)
          .map(n => ({ ...n, description: String(n.description || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240) })),
        // The project's other places that have their own page, for "More locations"
        otherLocations: points
          .filter(p => p.page && p.page.enabled && p.page.slug && p.page.slug !== locationSlug)
          .map(p => ({ name: p.name, slug: p.page.slug, district: p.district, state: p.state, coverImageUrl: p.page.coverImageUrl || '' }))
      }
    });
  } catch (error) {
    console.error('Get public location page error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch location page', error: error.message });
  }
};

/**
 * Admin list: every project in scope with its page status (sections omitted).
 * GET /api/project-pages
 */
exports.getAll = async (req, res) => {
  try {
    const scope = buildFranchiseReadFilter(req);
    const [projects, pages] = await Promise.all([
      Project.find(scope).sort(PUBLIC_PROJECT_SORT).select(PROJECT_ADMIN_FIELDS).lean(),
      ProjectPage.find(scope).select('project slug status coverImageUrl updatedAt').lean()
    ]);
    const byProject = new Map(pages.map(pg => [String(pg.project), pg]));
    const rows = projects.map(project => ({
      project,
      page: byProject.get(String(project._id)) || null
    }));
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Get project pages error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch project pages', error: error.message });
  }
};

/**
 * Admin: set the order projects appear in on the public site (home rail,
 * projects hub, project feeds). Position 1 is shown first.
 * PUT /api/project-pages/order   body: { order: [projectId, ...] }
 *
 * The sent ids are re-sequenced among the positions they already hold; a
 * project that is not in the list keeps its place. So sending every project is
 * a full re-order, while a client that only sees some of them (or loaded the
 * list before a project was added) cannot shove the ones it doesn't know about
 * out of position. A position is written for every project in scope, which
 * keeps the ranking gapless and never leaves a project unplaced.
 */
exports.reorder = async (req, res) => {
  try {
    const scope = buildFranchiseReadFilter(req);
    const requested = Array.isArray(req.body.order) ? req.body.order.map(String) : [];

    const projects = await Project.find(scope).sort(PUBLIC_PROJECT_SORT).select('_id').lean();
    const current = projects.map(p => String(p._id));
    const inScope = new Set(current);
    const sequence = [...new Set(requested)].filter(id => inScope.has(id));
    const moving = new Set(sequence);

    // Walk the current order: every slot held by a moving project takes the next
    // id from the requested sequence; every other slot is left as it was.
    let next = 0;
    const ids = current.map(id => (moving.has(id) ? sequence[next++] : id));

    if (ids.length) {
      // timestamps: false — re-ranking is not an edit of the project itself.
      await Project.bulkWrite(
        ids.map((id, i) => ({ updateOne: { filter: { _id: id, ...scope }, update: { $set: { displayOrder: i + 1 } } } })),
        { timestamps: false }
      );
    }

    res.json({ success: true, data: ids, message: 'Project order saved' });
  } catch (error) {
    console.error('Reorder projects error:', error);
    res.status(500).json({ success: false, message: 'Failed to save project order', error: error.message });
  }
};

/**
 * Admin: one project + its page (null when not built yet).
 * GET /api/project-pages/:projectId
 */
exports.getByProject = async (req, res) => {
  try {
    const scope = buildFranchiseReadFilter(req);
    const project = await Project.findOne({ _id: req.params.projectId, ...scope }).select(PROJECT_ADMIN_FIELDS).lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const page = await ProjectPage.findOne({ project: project._id, ...scope }).lean();
    res.json({ success: true, data: { project, page } });
  } catch (error) {
    console.error('Get project page error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch project page', error: error.message });
  }
};

/**
 * Admin: create or update the page for a project.
 * PUT /api/project-pages/:projectId
 */
exports.upsert = async (req, res) => {
  try {
    const scope = buildFranchiseReadFilter(req);
    const project = await Project.findOne({ _id: req.params.projectId, ...scope }).select('_id name').lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });

    const { slug, status, summary, coverImageUrl, coverImageKey, hero, overview, associates, locationMap, sections, seo } = req.body;
    let page = await ProjectPage.findOne({ project: project._id, ...scope });
    const created = !page;

    if (created) {
      page = new ProjectPage({
        project: project._id,
        slug: await uniqueSlug(slug || project.name, scope),
        createdBy: req.user.id,
        franchise: req.franchiseId || null
      });
    } else if (slug !== undefined && slugify(slug) !== page.slug) {
      page.slug = await uniqueSlug(slug || project.name, scope, page._id);
    }

    if (status === 'draft' || status === 'published') page.status = status;
    if (summary !== undefined) page.summary = String(summary || '');
    if (coverImageUrl !== undefined) page.coverImageUrl = String(coverImageUrl || '');
    if (coverImageKey !== undefined) page.coverImageKey = String(coverImageKey || '');
    if (hero !== undefined) page.hero = hero || {};
    if (overview !== undefined) page.overview = sanitizeOverview(overview, page.overview);
    if (associates !== undefined) page.associates = await sanitizeAssociates(associates, page.associates, scope);
    if (locationMap !== undefined) page.locationMap = sanitizeLocationMap(locationMap, page.locationMap);
    if (sections !== undefined) page.sections = Array.isArray(sections) ? sections : [];
    if (seo !== undefined) page.seo = seo || {};
    page.updatedBy = req.user.id;
    await page.save();

    res.status(created ? 201 : 200).json({
      success: true,
      data: page,
      message: created ? 'Project page created successfully' : 'Project page updated successfully'
    });
  } catch (error) {
    console.error('Save project page error:', error);
    res.status(500).json({ success: false, message: 'Failed to save project page', error: error.message });
  }
};

/**
 * Admin: search places for the location map (OpenStreetMap Nominatim, India only).
 * GET /api/project-pages/geocode/search?q=...&region=kerala|india
 */
exports.geocodeSearch = async (req, res) => {
  try {
    const q = cleanText(req.query.q, 200);
    if (q.length < 2) return res.json({ success: true, data: [] });
    const region = req.query.region === 'kerala' ? 'kerala' : 'india';
    res.json({ success: true, data: await searchPlaces(q, region) });
  } catch (error) {
    console.error('Geocode search error:', error.message);
    res.status(502).json({ success: false, message: 'Place search is unavailable right now. Try again, or click the map to drop a pin.' });
  }
};

/**
 * Admin: name the place at a point the admin clicked on the map.
 * GET /api/project-pages/geocode/reverse?lat=..&lng=..
 */
exports.geocodeReverse = async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return res.status(400).json({ success: false, message: 'Invalid coordinates' });
    }
    res.json({ success: true, data: await reversePlace(lat, lng) });
  } catch (error) {
    console.error('Geocode reverse error:', error.message);
    res.status(502).json({ success: false, message: 'Could not look up this place' });
  }
};

/**
 * Admin: delete a project's page (the project itself is untouched).
 * DELETE /api/project-pages/:projectId
 */
exports.remove = async (req, res) => {
  try {
    const scope = buildFranchiseReadFilter(req);
    const page = await ProjectPage.findOneAndDelete({ project: req.params.projectId, ...scope });
    if (!page) return res.status(404).json({ success: false, message: 'Project page not found' });
    await Promise.all(collectImageKeys(page).map(k => deleteFromSpaces(k).catch(() => {})));
    res.json({ success: true, message: 'Project page deleted successfully' });
  } catch (error) {
    console.error('Delete project page error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete project page', error: error.message });
  }
};
