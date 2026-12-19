/**
 * Repair file URLs saved without a protocol by the old s3Upload helper.
 *
 * Files over 5 MB went through a multipart upload and Spaces returned a
 * path-style Location with no protocol ("blr1.digitaloceanspaces.com/<bucket>/<key>").
 * The browser resolved that relative to the site, so those files 404'd
 * (e.g. new brochures / annual reports). This rewrites every such string to
 * "https://<bucket>.<endpoint>/<key>".
 *
 * Usage (from api/):
 *   node src/scripts/repairSpacesUrls.js           # dry run: list what would change
 *   node src/scripts/repairSpacesUrls.js --apply   # write the fixes
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { normalizeSpacesUrl } = require('../utils/s3Upload');

const APPLY = process.argv.includes('--apply');

// Large log/transaction collections never hold website uploads.
const SKIP = new Set(['activity_logs', 'activitylogs', 'login_logs', 'loginlogs', 'error_logs', 'errorlogs', 'notifications', 'counters', 'sessions']);

// Walk a document; return { changed, value } with broken URLs repaired.
const repair = (value, path, hits) => {
  if (typeof value === 'string') {
    const fixed = normalizeSpacesUrl(value);
    if (fixed !== value) {
      hits.push({ path, from: value, to: fixed });
      return fixed;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, i) => repair(item, `${path}.${i}`, hits));
  }
  if (value && typeof value === 'object' && !(value instanceof Date) && !(value instanceof mongoose.Types.ObjectId) && value._bsontype === undefined) {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = repair(v, path ? `${path}.${k}` : k, hits);
    return out;
  }
  return value;
};

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const collections = (await db.listCollections().toArray()).map(c => c.name).filter(n => !SKIP.has(n));

  let docsFixed = 0;
  let urlsFixed = 0;
  for (const name of collections) {
    const col = db.collection(name);
    const cursor = col.find({});
    for await (const doc of cursor) {
      const hits = [];
      const set = {};
      for (const [key, val] of Object.entries(doc)) {
        if (key === '_id') continue;
        const before = hits.length;
        const fixed = repair(val, key, hits);
        if (hits.length > before) set[key] = fixed;
      }
      if (hits.length === 0) continue;
      docsFixed += 1;
      urlsFixed += hits.length;
      hits.forEach(h => console.log(`${name} ${doc._id} ${h.path}\n   ${h.from}\n → ${h.to}`));
      if (APPLY) await col.updateOne({ _id: doc._id }, { $set: set });
    }
  }

  console.log(`\n${APPLY ? 'Fixed' : 'Would fix'} ${urlsFixed} URL(s) in ${docsFixed} document(s).${APPLY ? '' : ' Re-run with --apply to write.'}`);
  await mongoose.disconnect();
})().catch(err => {
  console.error(err);
  process.exit(1);
});
