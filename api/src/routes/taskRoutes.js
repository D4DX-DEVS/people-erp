const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const ctrl = require('../controllers/taskController');
const { TASK_ASSIGNEE_ROLES } = require('../models/Task');

const SUPER = ['super_admin'];
// Super admin manages tasks; assignees see, comment on and update only their own
const ALL_ROLES = ['super_admin', ...TASK_ASSIGNEE_ROLES];

router.get('/assignable-users', authenticate, authorize(...SUPER), ctrl.getAssignableUsers);

router.get('/', authenticate, authorize(...ALL_ROLES), ctrl.getTasks);
router.post('/', authenticate, authorize(...SUPER), ctrl.createTask);
router.get('/:id', authenticate, authorize(...ALL_ROLES), ctrl.getTaskById);
router.put('/:id', authenticate, authorize(...SUPER), ctrl.updateTask);
router.delete('/:id', authenticate, authorize(...SUPER), ctrl.deleteTask);

router.patch('/:id/status', authenticate, authorize(...ALL_ROLES), ctrl.updateTaskStatus);
router.post('/:id/comments', authenticate, authorize(...ALL_ROLES), ctrl.addComment);
router.delete('/:id/comments/:commentId', authenticate, authorize(...ALL_ROLES), ctrl.deleteComment);

module.exports = router;
