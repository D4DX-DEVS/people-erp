const express = require('express');
const router = express.Router();
const sponsorCaseController = require('../controllers/sponsorCaseController');
const { authenticate, crossFranchiseResolver } = require('../middleware/auth');
const { hasAnyPermission } = require('../middleware/rbacMiddleware');

// Public (franchise from the tenant resolver): the table on /donate and the sponsor form
router.get('/public', sponsorCaseController.getPublic);
router.get('/public/next-number', sponsorCaseController.getNextNumber);
router.post('/public/sponsor', sponsorCaseController.sponsor);

// Protected
router.use(authenticate);
router.use(crossFranchiseResolver);

router.get('/', hasAnyPermission(['website.read', 'website.write']), sponsorCaseController.getAdmin);
router.put('/', hasAnyPermission(['website.write']), sponsorCaseController.save);

router.get('/sponsorships', hasAnyPermission(['website.read', 'website.write']), sponsorCaseController.listSponsorships);
router.get('/sponsorships/export', hasAnyPermission(['website.read', 'website.write']), sponsorCaseController.exportSponsorships);
// Money a sponsor paid outside the gateway, recorded by the office
router.post('/sponsorships/offline', hasAnyPermission(['website.write']), sponsorCaseController.addOffline);
router.put('/sponsorships/offline/:id', hasAnyPermission(['website.write']), sponsorCaseController.updateOffline);
router.patch('/sponsorships/:id', hasAnyPermission(['website.write']), sponsorCaseController.updateSponsorship);
router.delete('/sponsorships/:id', hasAnyPermission(['website.delete']), sponsorCaseController.removeSponsorship);

module.exports = router;
