const express = require('express');
const router = express.Router();
const controller = require('../controllers/eventRegistrationController');
const { authenticate, crossFranchiseResolver } = require('../middleware/auth');
const { hasAnyPermission } = require('../middleware/rbacMiddleware');

// Registration management sits with News & Events, so it uses the same permissions.
const canRead = hasAnyPermission(['website.read', 'news.read']);
const canWrite = hasAnyPermission(['website.write', 'news.write']);
const canDelete = hasAnyPermission(['website.delete', 'news.delete']);

// Public (franchise from the tenant resolver). Every path carries a /public
// segment so the blanket authenticate on the bare /api mount lets it through.
router.get('/public', controller.getPublicList);
router.get('/public/event/:eventId', controller.getPublicForm);
router.post('/public/event/:eventId/register', controller.register);

// Protected
router.use(authenticate);
router.use(crossFranchiseResolver);

router.get('/events', canRead, controller.listEvents);
router.get('/forms', canRead, controller.listForms);
router.post('/forms', canWrite, controller.createForm);
router.get('/forms/:id', canRead, controller.getForm);
router.put('/forms/:id', canWrite, controller.updateForm);
router.delete('/forms/:id', canDelete, controller.deleteForm);

router.get('/forms/:id/registrations', canRead, controller.listRegistrations);
router.get('/forms/:id/registrations/export', canRead, controller.exportRegistrations);
router.patch('/forms/:id/registrations/status', canWrite, controller.bulkStatus);
router.patch('/registrations/:id', canWrite, controller.updateRegistration);
router.delete('/registrations/:id', canDelete, controller.deleteRegistration);

module.exports = router;
