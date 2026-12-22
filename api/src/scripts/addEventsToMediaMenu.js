/**
 * Add "Events" to the Media menu of the public site
 * ================================================
 * News & Events became Events (Dec 2026) and got its own public page at
 * /events, reached from the header's Media dropdown. A franchise that never
 * customised its header picks the link up from the automatic menu in code;
 * one that did keeps its own list, so this script adds the link there.
 *
 * For every franchise with a customised header it finds the dropdown labelled
 * "Media" and puts an "Events" link (→ /events) first in it, unless the
 * dropdown already links to /events. Old /news links in that header are moved
 * to /events too (the old address still redirects, so this is only tidying).
 *
 * SAFE TO RUN MORE THAN ONCE. Run it after the code with the /events page is
 * deployed: before that, the link would lead to a missing page.
 *
 * Usage:
 *   node src/scripts/addEventsToMediaMenu.js --dry-run   # report only
 *   node src/scripts/addEventsToMediaMenu.js
 */

require('dotenv').config();
const mongoose = require('mongoose');

const DRY_RUN = process.argv.includes('--dry-run');
const EVENTS = '/events';
const isOldNews = (target) => target === '/news' || target === '/news/';

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const franchises = new Map((await db.collection('franchises').find({}, { projection: { name: 1 } }).toArray())
    .map(f => [String(f._id), f.name]));

  const all = await db.collection('websitesettings').find({ 'navigation.customized': true }, { projection: { franchise: 1, navigation: 1 } }).toArray();
  for (const doc of all) {
    const name = franchises.get(String(doc.franchise)) || String(doc.franchise);
    const items = doc.navigation.items || [];
    const changes = [];

    for (const item of items) {
      if (isOldNews(item.target)) { item.target = EVENTS; changes.push(`"${item.label}" target /news → /events`); }
      for (const child of item.children || []) {
        if (isOldNews(child.target)) { child.target = EVENTS; changes.push(`"${item.label} › ${child.label}" target /news → /events`); }
      }
    }

    const media = items.find(i => i.type === 'dropdown' && /^\s*media\s*$/i.test(i.label || ''));
    if (!media) {
      console.log(`• ${name}: no "Media" dropdown in its header, add the Events link in Website Settings → Navigation`);
    } else if ((media.children || []).some(c => c.target === EVENTS)) {
      console.log(`• ${name}: Media already links to Events`);
    } else {
      media.children = [
        { _id: new mongoose.Types.ObjectId(), label: 'Events', kind: 'builtin', target: EVENTS, openInNewTab: false, visible: true, order: 0 },
        ...(media.children || [])
      ];
      changes.push('added "Events" → /events at the top of Media');
    }

    if (changes.length === 0) continue;
    console.log(`• ${name}: ${changes.join('; ')}${DRY_RUN ? ' (dry run, not saved)' : ''}`);
    if (!DRY_RUN) {
      await db.collection('websitesettings').updateOne({ _id: doc._id }, { $set: { 'navigation.items': items } });
    }
  }
  if (all.length === 0) console.log('No franchise has a customised header; the automatic menu already lists Events.');
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (error) => {
    console.error('❌', error.message);
    await mongoose.disconnect();
    process.exit(1);
  });
