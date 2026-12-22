const mongoose = require('mongoose');
const NewsEvent = require('../models/NewsEvent');
const Blog = require('../models/Blog');
const GalleryAlbum = require('../models/GalleryAlbum');
const Video = require('../models/Video');
const Project = require('../models/Project');
const ProjectPage = require('../models/ProjectPage');
const Brochure = require('../models/Brochure');
const Partner = require('../models/Partner');
const FAQ = require('../models/Faq');
const Testimonial = require('../models/Testimonial');

// Helpers shared by the public website controllers (site pages, project pages, home).

const slugify = (text) =>
  String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

/** Project statuses the public site is allowed to show. */
const PUBLIC_PROJECT_STATUSES = ['active', 'approved', 'completed'];
/**
 * Order projects appear in on the public site: the admin's arrangement first
 * (Project.displayOrder), then newest. `_id` makes the order total, so paging
 * through the hub never repeats or skips a project that ties on both.
 */
const PUBLIC_PROJECT_SORT = { displayOrder: 1, createdAt: -1, _id: 1 };
/** Scheme statuses the public site is allowed to show. */
const PUBLIC_SCHEME_STATUSES = ['active'];

/**
 * Decorate public project records with their detail page so cards can link to
 * /projects-hub/:slug.
 *
 * Every project gets a `pageSlug`, not only those an admin has built a page
 * for: the public route falls back to rendering the project record itself
 * (see projectPageController.getPublicBySlug), so "Learn More" always has
 * somewhere to go. A published page additionally overrides the card's cover
 * image and summary.
 */
async function attachProjectPages(projects, scope) {
  if (!projects || !projects.length) return projects || [];
  const pages = await ProjectPage.find({
    project: { $in: projects.map(p => p._id) },
    status: 'published',
    ...scope
  }).select('project slug coverImageUrl summary').lean();
  const byProject = new Map(pages.map(pg => [String(pg.project), pg]));
  return projects.map(p => {
    const pg = byProject.get(String(p._id));
    if (!pg) return { ...p, pageSlug: slugify(p.name) };
    return {
      ...p,
      pageSlug: pg.slug,
      coverImageUrl: pg.coverImageUrl || '',
      description: pg.summary || p.description
    };
  });
}

/** The scheme equivalent of attachProjectPages; links cards to /schemes/:slug. */
async function attachSchemePages(schemes, scope) {
  if (!schemes || !schemes.length) return schemes || [];
  const SchemePage = require('../models/SchemePage');
  const pages = await SchemePage.find({
    scheme: { $in: schemes.map(s => s._id) },
    status: 'published',
    ...scope
  }).select('scheme slug coverImageUrl summary').lean();
  const byScheme = new Map(pages.map(pg => [String(pg.scheme), pg]));
  return schemes.map(s => {
    const pg = byScheme.get(String(s._id));
    // A scheme's public label lives in `name`, with `title` as a legacy alias.
    if (!pg) return { ...s, pageSlug: slugify(s.name || s.title) };
    return {
      ...s,
      pageSlug: pg.slug,
      imageUrl: pg.coverImageUrl || s.imageUrl,
      description: pg.summary || s.description
    };
  });
}

/** Fetch live content for a 'content' section from the matching collection. */
async function resolveContentSource(source, limit, scope) {
  const lim = Math.min(Math.max(parseInt(limit) || 6, 1), 24);
  switch (source) {
    case 'news':
      // Events only (the module used to hold news too)
      return NewsEvent.find({ status: 'published', category: 'event', ...scope }).sort({ publishDate: -1, createdAt: -1 }).limit(lim)
        .select('title description category imageUrl publishDate eventDate eventEndDate venue').lean();
    case 'blogs':
      return Blog.find({ status: 'published', ...scope }).sort({ publishDate: -1 }).limit(lim)
        .select('title slug excerpt author coverImageUrl category publishDate').lean();
    case 'gallery': {
      const albums = await GalleryAlbum.find({ status: 'active', ...scope }).sort({ order: 1, createdAt: -1 }).limit(lim)
        .select('title category coverImageUrl images').lean();
      return albums.map(a => ({
        _id: a._id,
        title: a.title,
        category: a.category,
        coverImageUrl: a.coverImageUrl || (a.images && a.images[0] && a.images[0].imageUrl) || '',
        imageCount: (a.images || []).length
      }));
    }
    case 'videos':
      return Video.find({ status: 'active', ...scope }).sort({ order: 1, createdAt: -1 }).limit(lim)
        .select('title description videoUrl thumbnailUrl category').lean();
    case 'projects': {
      const projects = await Project.find({ status: { $in: PUBLIC_PROJECT_STATUSES }, ...scope }).sort(PUBLIC_PROJECT_SORT).limit(lim)
        .select('name description category status').lean();
      return attachProjectPages(projects, scope);
    }
    case 'brochures':
      return Brochure.find({ status: 'active', ...scope }).sort({ createdAt: -1 }).limit(lim)
        .select('title description fileUrl fileName category coverImageUrl').lean();
    case 'partners':
      return Partner.find({ status: 'active', ...scope }).sort({ order: 1, createdAt: -1 }).limit(lim)
        .select('name logoUrl link').lean();
    case 'faqs':
      return FAQ.find({ status: 'active', ...scope }).sort({ order: 1, createdAt: -1 }).limit(lim)
        .select('question answer category').lean();
    case 'testimonials':
      return Testimonial.find({ status: 'active', ...scope }).sort({ order: 1, createdAt: -1 }).limit(lim)
        .select('name designation location comment photoUrl').lean();
    default:
      return [];
  }
}

/**
 * Gallery albums picked on a 'gallery' section, in the order they were picked,
 * as cover tiles (cover + photo count) — visitors open the album page for the
 * photos. Inactive, deleted or other-franchise albums are skipped.
 */
async function resolveGalleryAlbums(ids, scope) {
  const valid = (ids || []).map(String).filter(id => mongoose.Types.ObjectId.isValid(id));
  if (!valid.length) return [];
  const albums = await GalleryAlbum.find({ _id: { $in: valid }, status: 'active', ...scope })
    .select('title coverImageUrl images.imageUrl')
    .lean();
  const byId = new Map(albums.map(a => [String(a._id), a]));
  return valid
    .map(id => byId.get(id))
    .filter(Boolean)
    .map(a => ({
      _id: a._id,
      title: a.title,
      coverImageUrl: a.coverImageUrl || (a.images && a.images[0] && a.images[0].imageUrl) || '',
      imageCount: (a.images || []).length
    }));
}

/**
 * Sort sections by `order`, fill `contentItems` on live-content sections and
 * `albums` on gallery sections that pull photos from Gallery albums.
 */
async function hydrateSections(sections, scope) {
  const sorted = (sections || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  await Promise.all([
    ...sorted
      .filter(s => s.type === 'content' && s.contentSource)
      .map(async s => {
        s.contentItems = await resolveContentSource(s.contentSource, s.contentLimit, scope);
      }),
    ...sorted
      .filter(s => s.type === 'gallery' && s.galleryAlbums && s.galleryAlbums.length)
      .map(async s => {
        s.albums = await resolveGalleryAlbums(s.galleryAlbums, scope);
      })
  ]);
  return sorted;
}

/**
 * Project links sent with a multipart form (brochures, testimonials): the
 * `showOnProjectPages` flag plus the chosen project ids. `projects` arrives as
 * a JSON array string (FormData can't carry arrays) or an array. Ids that are
 * malformed or name a project outside the caller's franchise are dropped.
 * Returns undefined for fields the request didn't send, so updates leave them.
 */
async function parseProjectLinks(body, scope) {
  const out = {};
  if (body.showOnProjectPages !== undefined) {
    out.showOnProjectPages = body.showOnProjectPages === true || body.showOnProjectPages === 'true';
  }
  if (body.projects !== undefined) {
    let ids = body.projects;
    if (typeof ids === 'string') {
      try { ids = JSON.parse(ids); } catch { ids = ids.split(','); }
    }
    ids = (Array.isArray(ids) ? ids : [])
      .map(String)
      .filter(id => mongoose.Types.ObjectId.isValid(id));
    const found = ids.length
      ? await Project.find({ _id: { $in: ids }, ...scope }).select('_id').lean()
      : [];
    out.projects = found.map(p => p._id);
  }
  return out;
}

/** Collect every stored file key on a page (hero, sections, items, gallery) for cleanup. */
function collectImageKeys(page) {
  const keys = [];
  if (page.hero && page.hero.imageKey) keys.push(page.hero.imageKey);
  if (page.coverImageKey) keys.push(page.coverImageKey);
  (page.sections || []).forEach(s => {
    if (s.imageKey) keys.push(s.imageKey);
    (s.images || []).forEach(img => img.imageKey && keys.push(img.imageKey));
    (s.items || []).forEach(it => it.imageKey && keys.push(it.imageKey));
  });
  // Project pages: photos uploaded for the per-location pages
  ((page.locationMap && page.locationMap.points) || []).forEach(p => {
    const lp = p.page || {};
    if (lp.coverImageKey) keys.push(lp.coverImageKey);
    (lp.images || []).forEach(img => img.imageKey && keys.push(img.imageKey));
    (lp.updates || []).forEach(u => u.imageKey && keys.push(u.imageKey));
  });
  return keys;
}

module.exports = {
  slugify,
  PUBLIC_PROJECT_STATUSES,
  PUBLIC_PROJECT_SORT,
  PUBLIC_SCHEME_STATUSES,
  attachProjectPages,
  attachSchemePages,
  resolveContentSource,
  hydrateSections,
  parseProjectLinks,
  collectImageKeys,
  resolveGalleryAlbums
};
