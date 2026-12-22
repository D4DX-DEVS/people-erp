const WebsiteSettings = require('../models/WebsiteSettings');
const Banner = require('../models/Banner');
const NewsEvent = require('../models/NewsEvent');
const Brochure = require('../models/Brochure');
const Partner = require('../models/Partner');
const Project = require('../models/Project');
const Scheme = require('../models/Scheme');
const FAQ = require('../models/Faq');
const GalleryAlbum = require('../models/GalleryAlbum');
const Video = require('../models/Video');
const Blog = require('../models/Blog');
const MediaCoverage = require('../models/MediaCoverage');
const SitePage = require('../models/SitePage');
const Testimonial = require('../models/Testimonial');
const { buildFranchiseReadFilter } = require('../utils/franchiseFilterHelper');
const { attachProjectPages, attachSchemePages, PUBLIC_PROJECT_STATUSES, PUBLIC_PROJECT_SORT, PUBLIC_SCHEME_STATUSES } = require('../utils/siteContent');

/**
 * Aggregated public home payload — one call returns every section needed
 * to render the public landing page for the resolved franchise (by hostname).
 * GET /api/website/home
 */
exports.getHome = async (req, res) => {
  try {
    const scope = buildFranchiseReadFilter(req);

    const [
      settings,
      banners,
      projects,
      schemes,
      news,
      blogs,
      gallery,
      videos,
      partners,
      brochures,
      faqs,
      media,
      pages,
      testimonials
    ] = await Promise.all([
      WebsiteSettings.findOne({ ...scope }).select('-updatedBy -__v').lean(),
      Banner.find({ status: 'active', ...scope }).sort({ order: 1, createdAt: -1 }).select('-createdBy -updatedBy').lean(),
      Project.find({ status: { $in: ['active', 'approved', 'draft'] }, ...scope }).sort(PUBLIC_PROJECT_SORT)
        .select('name description category status').lean(),
      Scheme.find({ status: 'active', ...scope }).sort({ createdAt: -1 }).limit(8)
        .select('name title description category status imageUrl').lean(),
      NewsEvent.find({ status: 'published', category: 'event', ...scope }).sort({ publishDate: -1, createdAt: -1 }).limit(6)
        .select('title description category imageUrl publishDate eventDate eventEndDate venue featured').lean(),
      Blog.find({ status: 'published', ...scope }).sort({ publishDate: -1 }).limit(3)
        .select('title slug excerpt author coverImageUrl category publishDate').lean(),
      GalleryAlbum.find({ status: 'active', ...scope }).sort({ order: 1, createdAt: -1 }).limit(8)
        .select('title category coverImageUrl images').lean(),
      Video.find({ status: 'active', ...scope }).sort({ order: 1, createdAt: -1 }).limit(6)
        .select('title description videoUrl thumbnailUrl category featured').lean(),
      Partner.find({ status: 'active', ...scope }).sort({ order: 1, createdAt: -1 }).select('name logoUrl link').lean(),
      Brochure.find({ status: 'active', ...scope }).sort({ createdAt: -1 }).limit(8)
        .select('title description fileUrl fileName category coverImageUrl').lean(),
      FAQ.find({ status: 'active', ...scope }).sort({ order: 1, createdAt: -1 }).select('question answer category').lean(),
      MediaCoverage.find({ status: 'active', ...scope }).sort({ createdAt: -1 }).limit(8)
        .select('title source link imageUrl publishDate').lean(),
      SitePage.find({ status: 'published', ...scope }).sort({ navOrder: 1, homeOrder: 1, createdAt: 1 })
        .select('title slug navLabel navOrder showInNav showOnHome homeOrder summary hero.imageUrl hero.title').lean(),
      Testimonial.find({ status: 'active', showOnHome: true, ...scope }).sort({ order: 1, createdAt: -1 }).limit(24)
        .select('name designation location comment photoUrl').lean()
    ]);

    // Link project and scheme cards to their detail pages (slug + cover image)
    const [projectsWithPages, schemesWithPages] = await Promise.all([
      attachProjectPages(projects || [], scope),
      attachSchemePages(schemes || [], scope)
    ]);

    // Trim gallery image payload to cover thumbnails for the home grid
    const gallerySummary = (gallery || []).map(a => ({
      _id: a._id,
      title: a.title,
      category: a.category,
      coverImageUrl: a.coverImageUrl || (a.images && a.images[0] && a.images[0].imageUrl) || '',
      imageCount: (a.images || []).length,
      // A few frames from each album, so the home gallery band can lay out a
      // wall of photographs instead of one cover per album. Capped low on
      // purpose: this is a summary payload, not the album contents.
      images: (a.images || []).slice(0, 4).map(i => i.imageUrl).filter(Boolean)
    }));

    res.json({
      success: true,
      data: {
        settings: settings || {},
        banners: banners || [],
        projects: projectsWithPages,
        schemes: schemesWithPages,
        news: news || [],
        blogs: blogs || [],
        gallery: gallerySummary,
        videos: videos || [],
        partners: partners || [],
        brochures: brochures || [],
        faqs: faqs || [],
        media: media || [],
        pages: pages || [],
        testimonials: testimonials || []
      }
    });
  } catch (error) {
    console.error('Get public home error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch home content', error: error.message });
  }
};

/**
 * Public filterable projects hub.
 * GET /api/website/projects?category=&page=&limit=
 */
exports.getProjects = async (req, res) => {
  try {
    const scope = buildFranchiseReadFilter(req);
    const { category, status } = req.query;
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 12, 50);
    const skip = (page - 1) * limit;

    // Public status filter: ongoing / completed. Drafts are never exposed here.
    const statusIn = status === 'completed'
      ? ['completed']
      : status === 'ongoing'
        ? ['active', 'approved']
        : PUBLIC_PROJECT_STATUSES;
    const filter = { status: { $in: statusIn }, ...scope };
    // Whitelist category — query params can arrive as objects (qs bracket
    // notation), which must never reach the Mongo filter on a public route.
    const PROJECT_CATEGORIES = ['education', 'healthcare', 'housing', 'livelihood', 'emergency_relief', 'infrastructure', 'social_welfare', 'other'];
    if (typeof category === 'string' && PROJECT_CATEGORIES.includes(category)) filter.category = category;

    const [projects, total] = await Promise.all([
      Project.find(filter).sort(PUBLIC_PROJECT_SORT).skip(skip).limit(limit)
        .select('name description category status').lean(),
      Project.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: await attachProjectPages(projects, scope),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    console.error('Get public projects error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch projects', error: error.message });
  }
};

/**
 * Public, paginated scheme archive — the destination of "View all schemes".
 *
 * Deliberately open, unlike /public-schemes which lists what a signed-in
 * beneficiary may apply for: a visitor has to be able to browse the programmes
 * before deciding to register.
 * GET /api/website/schemes
 */
exports.getSchemes = async (req, res) => {
  try {
    const scope = buildFranchiseReadFilter(req);
    const { category } = req.query;
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 12, 50);
    const skip = (page - 1) * limit;

    const filter = { status: { $in: PUBLIC_SCHEME_STATUSES }, ...scope };
    // Whitelist category — query params can arrive as objects (qs bracket
    // notation), which must never reach the Mongo filter on a public route.
    const SCHEME_CATEGORIES = ['education', 'healthcare', 'housing', 'livelihood', 'emergency_relief', 'infrastructure', 'social_welfare', 'other'];
    if (typeof category === 'string' && SCHEME_CATEGORIES.includes(category)) filter.category = category;

    const [schemes, total] = await Promise.all([
      Scheme.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
        .select('name description category status imageUrl benefits.type benefits.amount applicationSettings.endDate').lean(),
      Scheme.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: await attachSchemePages(schemes, scope),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    console.error('Get public schemes error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch schemes', error: error.message });
  }
};
