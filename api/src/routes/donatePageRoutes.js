const express = require('express');
const router = express.Router();
const donatePageController = require('../controllers/donatePageController');
const { authenticate, crossFranchiseResolver } = require('../middleware/auth');
const { hasAnyPermission } = require('../middleware/rbacMiddleware');

// Public (franchise from the tenant resolver)
router.get('/public', donatePageController.getPublic);
router.get('/public/donors', donatePageController.getPublicDonors);

// Protected (section images upload through POST /api/site-pages/upload-image)
router.use(authenticate);
router.use(crossFranchiseResolver);

router.get('/', hasAnyPermission(['website.read', 'website.write']), donatePageController.getAdmin);
router.put('/', hasAnyPermission(['website.write']), donatePageController.save);

// Money received outside the gateway, added to the progress bar's total
router.post('/contributions', hasAnyPermission(['website.write']), donatePageController.addContribution);
router.put('/contributions/:id', hasAnyPermission(['website.write']), donatePageController.updateContribution);
router.delete('/contributions/:id', hasAnyPermission(['website.write']), donatePageController.removeContribution);

module.exports = router;
