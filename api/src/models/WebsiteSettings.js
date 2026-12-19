const mongoose = require('mongoose');
const franchisePlugin = require('../utils/franchisePlugin');
const orgConfig = require('../config/orgConfig');
const { heroTextStyle } = require('./heroTextStyle');

// Built-in inner pages whose hero text is editable under Website Settings → Page Heroes.
// Keep in sync with HERO_PAGES in erp/src/lib/heroText.ts.
const HERO_PAGE_KEYS = ['projects', 'schemes', 'news', 'blogs', 'gallery', 'videos', 'media', 'downloads', 'privacy'];

// Header navigation — one link (menu item, dropdown child or action button)
const NAV_LINK_KINDS = ['home', 'section', 'builtin', 'page', 'donate', 'custom'];
const navLinkFields = {
  label: { type: String, default: '', trim: true, maxlength: 60 },
  // Where the link goes. 'donate' resolves to the donation payment link at render time.
  kind: { type: String, enum: NAV_LINK_KINDS, default: 'custom' },
  target: { type: String, default: '', trim: true, maxlength: 500 },
  openInNewTab: { type: Boolean, default: false },
  visible: { type: Boolean, default: true },
  order: { type: Number, default: 0 }
};
const navLinkSchema = new mongoose.Schema(navLinkFields, { _id: true });
const navItemSchema = new mongoose.Schema({
  ...navLinkFields,
  type: { type: String, enum: ['link', 'dropdown'], default: 'link' },
  // Stable id for menus other screens manage, e.g. 'get-involved' (edited
  // from Website Pages). Survives renaming the label in the menu builder.
  key: { type: String, default: '', trim: true, maxlength: 40 },
  children: [navLinkSchema]
}, { _id: true });
const navButtonSchema = new mongoose.Schema({
  ...navLinkFields,
  style: { type: String, enum: ['primary', 'outline'], default: 'primary' },
  icon: { type: String, default: '', maxlength: 30 }
}, { _id: true });

// Home page sections that can be reordered / hidden from Website Settings.
// Keep in sync with HOME_SECTIONS in erp/src/types/siteHome.ts: a key missing here
// is dropped when the layout is saved, so that section snaps back to the end of
// the list on every reload and the admin's order never sticks.
const HOME_SECTION_KEYS = [
  'counters', 'about', 'projects', 'schemes', 'calculator', 'news', 'gallery',
  'videos', 'blogs', 'media', 'donation', 'faq', 'associates', 'testimonials', 'registrations'
];
// Heading overrides are all optional: '' means "use the built-in copy/colour".
// Colours are swatch names or hex (see erp/src/lib/siteColors.ts).
const homeLayoutItemSchema = new mongoose.Schema({
  key: { type: String, enum: HOME_SECTION_KEYS, required: true },
  visible: { type: Boolean, default: true },
  eyebrow: { type: String, default: '', maxlength: 80 },
  title: { type: String, default: '', maxlength: 160 },
  subtitle: { type: String, default: '', maxlength: 300 },
  eyebrowColor: { type: String, default: '', maxlength: 32 },
  titleColor: { type: String, default: '', maxlength: 32 },      // the title's leading words
  accentColor: { type: String, default: '', maxlength: 32 },     // the title's last, accented word
  subtitleColor: { type: String, default: '', maxlength: 32 },
  dividerColor: { type: String, default: '', maxlength: 32 }     // the short rule under the heading
}, { _id: false });

const websiteSettingsSchema = new mongoose.Schema({
  // Order + visibility of the home page sections (array order = display order).
  homeLayout: [homeLayoutItemSchema],

  // Header / navigation bar. `customized: false` = automatic menu (built-in links + published pages).
  navigation: {
    customized: { type: Boolean, default: false },
    menuAlignment: { type: String, enum: ['left', 'center', 'right'], default: 'center' },
    items: [navItemSchema],
    buttons: [navButtonSchema]
  },

  // About Us Section
  aboutUs: {
    title: {
      type: String,
      default: function() { return `About ${orgConfig.erpTitle}`; }
    },
    description: {
      type: String,
      default: ''
    },
    imageUrl: { type: String, default: '' },
    imageKey: { type: String, default: '' }
  },

  // Hero Section (overlay text on top of banner slider)
  hero: {
    // How the home page opens. 'illustrated' is the built-in artwork hero;
    // 'slider' turns the band into a photo slider driven by this franchise's
    // Banners (image + title + text + link, managed under Website → Banners).
    // Stored per franchise, so one franchise can run photos while another keeps
    // the illustration.
    style: { type: String, enum: ['illustrated', 'slider'], default: 'illustrated' },
    title: { type: String, default: '' },
    subtitle: { type: String, default: '' },
    // Font / size / weight / colour for each line, and a switch to remove it.
    titleStyle: { ...heroTextStyle },
    subtitleStyle: { ...heroTextStyle },
    ctaText: { type: String, default: '' },
    ctaLink: { type: String, default: '' },
    secondaryCtaText: { type: String, default: '' },
    secondaryCtaLink: { type: String, default: '' }
  },

  // Hero band of each built-in inner page (Videos, Gallery, …). Those pages have
  // no page-builder record, so their hero copy and formatting live here. Empty
  // title/subtitle = the page's built-in wording.
  pageHeroes: HERO_PAGE_KEYS.reduce((fields, key) => {
    fields[key] = {
      title: { type: String, default: '', maxlength: 200 },
      subtitle: { type: String, default: '', maxlength: 300 },
      titleStyle: { ...heroTextStyle },
      subtitleStyle: { ...heroTextStyle }
    };
    return fields;
  }, {}),

  // Site-wide colour palette (hex). Empty = the app's default theme.
  appearance: {
    primaryColor: { type: String, default: '' },
    gradientColor: { type: String, default: '' }
  },

  // Vision / Mission / Values
  vision: {
    title: { type: String, default: 'Our Vision' },
    description: { type: String, default: '' },
    icon: { type: String, default: '' },
    color: { type: String, default: '' }
  },
  mission: {
    title: { type: String, default: 'Our Mission' },
    description: { type: String, default: '' },
    icon: { type: String, default: '' },
    color: { type: String, default: '' }
  },
  values: [{
    title: { type: String, default: '' },
    description: { type: String, default: '' },
    icon: { type: String, default: 'heart' },
    // Accent for the card's icon, number, underline and the arrow to the next card
    // (swatch name or hex; '' = the site's orange). backgroundColor tints the card itself ('' = white).
    color: { type: String, default: '' },
    backgroundColor: { type: String, default: '', maxlength: 32 },
    order: { type: Number, default: 0 }
  }],

  // Donation / Giving info (account, UPI, payment button)
  donation: {
    enabled: { type: Boolean, default: false },
    heading: { type: String, default: '' },
    description: { type: String, default: '' },
    // The two columns of the home page's Volunteer + Donate band. Colours are
    // swatch names or hex; '' falls back to the built-in look.
    donateEyebrow: { type: String, default: '' },
    donateBackgroundColor: { type: String, default: '' },
    donateTextColor: { type: String, default: '' },
    volunteerEyebrow: { type: String, default: '' },
    volunteerTitle: { type: String, default: '' },
    volunteerDescription: { type: String, default: '' },
    volunteerBackgroundColor: { type: String, default: '' },
    volunteerTextColor: { type: String, default: '' },
    accountName: { type: String, default: '' },
    accountNumber: { type: String, default: '' },
    bankName: { type: String, default: '' },
    ifsc: { type: String, default: '' },
    upiId: { type: String, default: '' },
    paymentLink: { type: String, default: '' },
    qrImageUrl: { type: String, default: '' },
    qrImageKey: { type: String, default: '' },
    // Fundraising goal / campaign: the progress bar in the home page's donate
    // card and on the /donate page. Progress counts online (Easebuzz) donations
    // confirmed by the gateway between goalStartDate and the end of goalEndDate
    // (null = open on that side). See services/donationCampaignService.js.
    goalEnabled: { type: Boolean, default: false },
    goalAmount: { type: Number, default: 0, min: 0 },
    goalTitle: { type: String, default: '', trim: true, maxlength: 120 },
    goalStartDate: { type: Date, default: null },
    goalEndDate: { type: Date, default: null }
  },

  // Welcome popup shown when the site opens. Every field is optional.
  popup: {
    enabled: { type: Boolean, default: false },
    title: { type: String, default: '', maxlength: 200 },
    subtitle: { type: String, default: '', maxlength: 300 },
    description: { type: String, default: '', maxlength: 2000 },
    content: { type: String, default: '', maxlength: 20000 },
    backgroundColor: { type: String, default: '', maxlength: 32 },
    textColor: { type: String, default: '', maxlength: 32 },
    buttonText: { type: String, default: '', maxlength: 60 },
    buttonLink: { type: String, default: '', maxlength: 500 },
    buttonColor: { type: String, default: '', maxlength: 32 },
    buttonTextColor: { type: String, default: '', maxlength: 32 },
    imageUrl: { type: String, default: '' },
    imageKey: { type: String, default: '' }
  },

  // SEO metadata for the public site
  seo: {
    title: { type: String, default: '' },
    description: { type: String, default: '' },
    keywords: { type: [String], default: [] },
    ogImageUrl: { type: String, default: '' },
    ogImageKey: { type: String, default: '' }
  },

  // Footer
  footer: {
    description: { type: String, default: '' },
    copyrightText: { type: String, default: '' },
    links: [{
      label: { type: String, default: '' },
      url: { type: String, default: '' },
      order: { type: Number, default: 0 }
    }]
  },

  // Dynamic Stats Counters
  counts: [{
    title: {
      type: String,
      required: true
    },
    count: {
      type: Number,
      required: true,
      default: 0
    },
    icon: {
      type: String,
      default: 'users'
    },
    color: {
      type: String,
      default: ''
    },
    order: {
      type: Number,
      default: 0
    }
  }],

  // Contact Details
  contactDetails: {
    phone: {
      type: String,
      default: ''
    },
    email: {
      type: String,
      default: ''
    },
    address: {
      type: String,
      default: ''
    },
    whatsapp: {
      type: String,
      default: ''
    }
  },

  // Social Media Links
  socialMedia: {
    facebook: {
      type: String,
      default: ''
    },
    instagram: {
      type: String,
      default: ''
    },
    youtube: {
      type: String,
      default: ''
    },
    twitter: {
      type: String,
      default: ''
    },
    linkedin: {
      type: String,
      default: ''
    }
  },

  // Audit
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Documents saved before the section list was corrected still hold retired keys
// ('pages', 'brochures', 'partners', 'contact'). Drop them here so any save —
// including ones that never touch the layout — doesn't fail enum validation.
websiteSettingsSchema.pre('validate', function stripRetiredHomeSections(next) {
  if (Array.isArray(this.homeLayout)) {
    const kept = this.homeLayout.filter((item) => HOME_SECTION_KEYS.includes(item && item.key));
    if (kept.length !== this.homeLayout.length) this.homeLayout = kept;
  }
  next();
});

websiteSettingsSchema.plugin(franchisePlugin);

module.exports = mongoose.model('WebsiteSettings', websiteSettingsSchema);
module.exports.NAV_LINK_KINDS = NAV_LINK_KINDS;
module.exports.HOME_SECTION_KEYS = HOME_SECTION_KEYS;
module.exports.HERO_PAGE_KEYS = HERO_PAGE_KEYS;
