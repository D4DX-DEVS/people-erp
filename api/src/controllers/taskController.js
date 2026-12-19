const mongoose = require('mongoose');
const { Task, UserFranchise } = require('../models');
const { TASK_ASSIGNEE_ROLES, TASK_STATUSES, TASK_PRIORITIES } = require('../models/Task');
const ResponseHelper = require('../utils/responseHelper');
const notificationService = require('../services/notificationService');
const {
  buildFranchiseReadFilter,
  buildFranchiseMatchStage,
  getWriteFranchiseId
} = require('../utils/franchiseFilterHelper');

// ── Helpers ───────────────────────────────────────────────────────────────────

const isSuperAdmin = (req) =>
  req.user?.isSuperAdmin || req.userRole === 'super_admin' || req.user?.role === 'super_admin';

const effectiveRole = (req) => req.userRole || req.user?.role;

// Statuses an assignee may set; cancelling a task is left to the super admin
const ASSIGNEE_STATUSES = ['pending', 'in_progress', 'on_hold', 'completed'];
const CLOSED_STATUSES = ['completed', 'cancelled'];

// Coordinators are told apart by the projects/schemes they coordinate
const ROLE_ASSIGNMENT_FIELD = {
  project_coordinator: 'projects',
  scheme_coordinator: 'schemes'
};

const USER_FIELDS = 'name email phone';

const isAssignee = (task, userId) =>
  (task.assignees || []).some((a) => String(a.user?._id || a.user) === String(userId));

// Due dates are calendar days: a task is overdue once its end date is before today
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parseDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

// Validate the editable task fields. `partial` skips required checks for updates.
const validateTaskFields = (body, { partial = false } = {}) => {
  const errors = [];
  const out = {};

  if (body.title !== undefined || !partial) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) errors.push('Task name is required');
    else out.title = title;
  }
  if (body.description !== undefined) {
    out.description = typeof body.description === 'string' ? body.description.trim() : '';
  }
  if (body.startDate !== undefined || !partial) {
    const d = parseDate(body.startDate);
    if (!d) errors.push('A valid start date is required');
    else out.startDate = d;
  }
  if (body.expectedEndDate !== undefined || !partial) {
    const d = parseDate(body.expectedEndDate);
    if (!d) errors.push('A valid expected end date is required');
    else out.expectedEndDate = d;
  }
  if (body.priority !== undefined) {
    if (!TASK_PRIORITIES.includes(body.priority)) errors.push('Invalid priority');
    else out.priority = body.priority;
  }
  if (body.status !== undefined) {
    if (!TASK_STATUSES.includes(body.status)) errors.push('Invalid status');
    else out.status = body.status;
  }
  return { errors, values: out };
};

/**
 * Check requested assignees against active franchise memberships.
 * Each entry must be { user, role } where the user holds that role in the franchise.
 * Returns { errors, assignees } with duplicates (same user picked twice) collapsed.
 */
const resolveAssignees = async (rawAssignees, franchise) => {
  if (!Array.isArray(rawAssignees) || rawAssignees.length === 0) {
    return { errors: ['Select at least one user to assign the task to'], assignees: [] };
  }

  const errors = [];
  const wanted = [];
  const seen = new Set();
  for (const a of rawAssignees) {
    const userId = a && (a.user?._id || a.user);
    const role = a && a.role;
    if (!userId || !mongoose.Types.ObjectId.isValid(String(userId))) {
      errors.push('Invalid assignee');
      continue;
    }
    if (!TASK_ASSIGNEE_ROLES.includes(role)) {
      errors.push(`Invalid user type: ${role}`);
      continue;
    }
    const key = String(userId);
    if (seen.has(key)) continue; // same person picked under two user types: keep the first
    seen.add(key);
    wanted.push({ user: key, role });
  }
  if (errors.length) return { errors, assignees: [] };

  const query = {
    user: { $in: wanted.map((w) => w.user) },
    role: { $in: TASK_ASSIGNEE_ROLES },
    isActive: true
  };
  if (franchise) query.franchise = franchise;
  const memberships = await UserFranchise.find(query).select('user role').lean();
  const held = new Set(memberships.map((m) => `${m.user}:${m.role}`));

  const missing = wanted.filter((w) => !held.has(`${w.user}:${w.role}`));
  if (missing.length) {
    return { errors: [`${missing.length} selected user(s) do not hold the selected user type (or are inactive)`], assignees: [] };
  }
  return { errors: [], assignees: wanted };
};

const populateTask = (query) =>
  query
    .populate('assignees.user', USER_FIELDS)
    .populate('comments.author', 'name')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name');

// Load a task the caller may see (super admin: any in franchise; others: only if assigned)
const loadAccessibleTask = async (req, res, { lean = true } = {}) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    ResponseHelper.error(res, 'Task not found', 404);
    return null;
  }
  let query = Task.findOne({ _id: req.params.id, ...buildFranchiseReadFilter(req) });
  if (lean) query = query.lean();
  const task = await query;
  if (!task || (!isSuperAdmin(req) && !isAssignee(task, req.user._id))) {
    ResponseHelper.error(res, 'Task not found', 404);
    return null;
  }
  return task;
};

// Tell users they were given a task. Runs in the background: a notification
// failure must never fail the task save.
const notifyAssigned = (task, userIds, req) => {
  if (!userIds.length) return;
  notificationService
    .notifyTaskAssigned(task, userIds, { createdBy: req.user._id, franchise: task.franchise })
    .catch((err) => console.error('notifyTaskAssigned error:', err.message));
};

const sendTask = async (res, id, message, status = 200) => {
  const task = await populateTask(Task.findById(id)).lean();
  return ResponseHelper.success(res, { task }, message, status);
};

// ── Assignable users ──────────────────────────────────────────────────────────

/**
 * GET /api/tasks/assignable-users?role=project_coordinator&search=
 * Super admin: active users holding `role` in the current franchise.
 */
exports.getAssignableUsers = async (req, res) => {
  try {
    const { role, search } = req.query;
    if (!TASK_ASSIGNEE_ROLES.includes(role)) {
      return ResponseHelper.error(res, 'Invalid user type', 400);
    }

    const query = { role, isActive: true };
    const franchise = getWriteFranchiseId(req);
    if (franchise) query.franchise = franchise;

    let membershipQuery = UserFranchise.find(query)
      .select('user role adminScope')
      .populate('user', `${USER_FIELDS} isActive`)
      .populate('adminScope.district', 'name')
      .populate('adminScope.area', 'name')
      .populate('adminScope.unit', 'name');
    const assignmentField = ROLE_ASSIGNMENT_FIELD[role];
    if (assignmentField) membershipQuery = membershipQuery.populate(`adminScope.${assignmentField}`, 'name');
    const memberships = await membershipQuery.lean();

    const regex = search && search.trim() ? new RegExp(escapeRegex(search.trim()), 'i') : null;
    const seen = new Set();
    const users = [];
    for (const m of memberships) {
      if (!m.user || m.user.isActive === false) continue;
      const id = String(m.user._id);
      if (seen.has(id)) continue;
      seen.add(id);
      const scope = m.adminScope || {};
      const location = scope.unit?.name || scope.area?.name || scope.district?.name || null;
      const assignments = assignmentField
        ? (scope[assignmentField] || []).filter((x) => x && x.name).map((x) => x.name)
        : [];
      const entry = {
        _id: id,
        name: m.user.name,
        email: m.user.email,
        phone: m.user.phone,
        role: m.role,
        location,
        assignments
      };
      if (regex && ![entry.name, entry.email, entry.phone, location, ...assignments].some((v) => v && regex.test(v))) {
        continue;
      }
      users.push(entry);
    }
    users.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    return ResponseHelper.success(res, { users });
  } catch (error) {
    console.error('getAssignableUsers error:', error);
    return ResponseHelper.error(res, 'Failed to fetch users', 500);
  }
};

// ── Task CRUD ─────────────────────────────────────────────────────────────────

/**
 * GET /api/tasks
 * Super admin: every task in the franchise, filterable.
 * Other admins: only tasks assigned to them.
 * Also returns status counts (for the same visibility, ignoring the filters) and overdue count.
 */
exports.getTasks = async (req, res) => {
  try {
    const {
      status, priority, role, assignee, search, overdue, open,
      sortBy = 'createdAt', sortOrder = 'desc',
      page = 1, limit = 20
    } = req.query;

    const base = { ...buildFranchiseReadFilter(req) };
    if (!isSuperAdmin(req)) base['assignees.user'] = req.user._id;

    const filter = { ...base };
    if (status && TASK_STATUSES.includes(status)) filter.status = status;
    if (priority && TASK_PRIORITIES.includes(priority)) filter.priority = priority;
    if (isSuperAdmin(req)) {
      if (role && TASK_ASSIGNEE_ROLES.includes(role)) filter['assignees.role'] = role;
      if (assignee && mongoose.Types.ObjectId.isValid(assignee)) filter['assignees.user'] = assignee;
    }
    // open=true: everything still to do (not completed or cancelled)
    if (open === 'true' && !filter.status) filter.status = { $nin: CLOSED_STATUSES };
    if (overdue === 'true') {
      filter.expectedEndDate = { $lt: startOfToday() };
      filter.status = filter.status && !CLOSED_STATUSES.includes(filter.status)
        ? filter.status
        : { $nin: CLOSED_STATUSES };
    }
    if (search && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ title: regex }, { description: regex }];
    }

    const pageNum = Math.max(parseInt(page) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
    const allowedSort = ['createdAt', 'updatedAt', 'title', 'startDate', 'expectedEndDate', 'priority', 'status'];
    const sortField = allowedSort.includes(sortBy) ? sortBy : 'createdAt';
    const sortDir = sortOrder === 'asc' ? 1 : -1;

    const [tasks, total, statusCounts, overdueCount] = await Promise.all([
      Task.find(filter)
        .select('title description startDate expectedEndDate priority status completedAt assignees createdBy createdAt updatedAt comments.type comments.createdAt')
        .populate('assignees.user', USER_FIELDS)
        .populate('createdBy', 'name')
        .sort({ [sortField]: sortDir, _id: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      Task.countDocuments(filter),
      // aggregate() does not cast, so match on ObjectIds
      Task.aggregate([
        {
          $match: isSuperAdmin(req)
            ? buildFranchiseMatchStage(req)
            : { ...buildFranchiseMatchStage(req), 'assignees.user': new mongoose.Types.ObjectId(String(req.user._id)) }
        },
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      Task.countDocuments({ ...base, expectedEndDate: { $lt: startOfToday() }, status: { $nin: CLOSED_STATUSES } })
    ]);

    const rows = tasks.map((t) => {
      const comments = (t.comments || []).filter((c) => c.type !== 'status_change');
      const { comments: _omit, ...rest } = t;
      return {
        ...rest,
        commentCount: comments.length,
        lastCommentAt: comments.length ? comments[comments.length - 1].createdAt : null
      };
    });

    const summary = { total: 0, overdue: overdueCount };
    for (const s of TASK_STATUSES) summary[s] = 0;
    for (const c of statusCounts) {
      summary[c._id] = c.count;
      summary.total += c.count;
    }

    return ResponseHelper.success(res, {
      tasks: rows,
      summary,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      }
    });
  } catch (error) {
    console.error('getTasks error:', error);
    return ResponseHelper.error(res, 'Failed to fetch tasks', 500);
  }
};

/**
 * GET /api/tasks/:id — task with assignees and the full comment / status timeline
 */
exports.getTaskById = async (req, res) => {
  try {
    const task = await loadAccessibleTask(req, res);
    if (!task) return;
    return sendTask(res, task._id, 'Task fetched');
  } catch (error) {
    console.error('getTaskById error:', error);
    return ResponseHelper.error(res, 'Failed to fetch task', 500);
  }
};

/**
 * POST /api/tasks — super admin only
 */
exports.createTask = async (req, res) => {
  try {
    const { errors, values } = validateTaskFields(req.body);
    const franchise = getWriteFranchiseId(req);
    const assigneeResult = await resolveAssignees(req.body.assignees, franchise);
    errors.push(...assigneeResult.errors);
    if (values.startDate && values.expectedEndDate && values.expectedEndDate < values.startDate) {
      errors.push('Expected end date cannot be before the start date');
    }
    if (errors.length) return ResponseHelper.validationError(res, errors, errors[0]);

    const task = await Task.create({
      ...values,
      completedAt: values.status === 'completed' ? new Date() : undefined,
      assignees: assigneeResult.assignees,
      createdBy: req.user._id,
      franchise
    });

    notifyAssigned(task, task.assignees.map((a) => String(a.user)), req);
    return sendTask(res, task._id, 'Task created successfully', 201);
  } catch (error) {
    console.error('createTask error:', error);
    if (error.name === 'ValidationError') {
      const msgs = Object.values(error.errors).map((e) => e.message);
      return ResponseHelper.validationError(res, msgs, msgs[0]);
    }
    return ResponseHelper.error(res, 'Failed to create task', 500);
  }
};

/**
 * PUT /api/tasks/:id — super admin only. Edits details and assignees.
 * A status change made here is recorded on the timeline like any other.
 */
exports.updateTask = async (req, res) => {
  try {
    const task = await loadAccessibleTask(req, res, { lean: false });
    if (!task) return;

    const { errors, values } = validateTaskFields(req.body, { partial: true });
    let assignees;
    if (req.body.assignees !== undefined) {
      const result = await resolveAssignees(req.body.assignees, task.franchise);
      errors.push(...result.errors);
      assignees = result.assignees;
    }
    const start = values.startDate || task.startDate;
    const end = values.expectedEndDate || task.expectedEndDate;
    if (start && end && end < start) errors.push('Expected end date cannot be before the start date');
    if (errors.length) return ResponseHelper.validationError(res, errors, errors[0]);

    const prevStatus = task.status;
    const prevAssigneeIds = new Set(task.assignees.map((a) => String(a.user)));
    Object.assign(task, values);
    if (assignees) task.assignees = assignees;
    if (values.status && values.status !== prevStatus) {
      task.comments.push({
        type: 'status_change',
        fromStatus: prevStatus,
        toStatus: values.status,
        author: req.user._id,
        authorRole: effectiveRole(req)
      });
      task.completedAt = values.status === 'completed' ? new Date() : undefined;
    }
    task.updatedBy = req.user._id;
    await task.save();

    if (assignees) {
      notifyAssigned(task, assignees.map((a) => a.user).filter((id) => !prevAssigneeIds.has(id)), req);
    }
    return sendTask(res, task._id, 'Task updated successfully');
  } catch (error) {
    console.error('updateTask error:', error);
    if (error.name === 'ValidationError') {
      const msgs = Object.values(error.errors).map((e) => e.message);
      return ResponseHelper.validationError(res, msgs, msgs[0]);
    }
    return ResponseHelper.error(res, 'Failed to update task', 500);
  }
};

/**
 * DELETE /api/tasks/:id — super admin only
 */
exports.deleteTask = async (req, res) => {
  try {
    const task = await loadAccessibleTask(req, res);
    if (!task) return;
    await Task.deleteOne({ _id: task._id });
    return ResponseHelper.success(res, null, 'Task deleted successfully');
  } catch (error) {
    console.error('deleteTask error:', error);
    return ResponseHelper.error(res, 'Failed to delete task', 500);
  }
};

// ── Status & comments (super admin or an assignee) ────────────────────────────

/**
 * PATCH /api/tasks/:id/status  { status, comment? }
 * Records the change on the timeline, with the optional note as its text.
 */
exports.updateTaskStatus = async (req, res) => {
  try {
    const task = await loadAccessibleTask(req, res, { lean: false });
    if (!task) return;

    const { status } = req.body;
    const allowed = isSuperAdmin(req) ? TASK_STATUSES : ASSIGNEE_STATUSES;
    if (!allowed.includes(status)) {
      return ResponseHelper.error(res, 'Invalid status', 400);
    }
    if (!isSuperAdmin(req) && task.status === 'cancelled') {
      return ResponseHelper.error(res, 'This task has been cancelled', 400);
    }
    if (status === task.status) {
      return ResponseHelper.error(res, 'Task already has this status', 400);
    }

    const note = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';
    task.comments.push({
      type: 'status_change',
      fromStatus: task.status,
      toStatus: status,
      text: note || undefined,
      author: req.user._id,
      authorRole: effectiveRole(req)
    });
    task.status = status;
    task.completedAt = status === 'completed' ? new Date() : undefined;
    task.updatedBy = req.user._id;
    await task.save();

    return sendTask(res, task._id, 'Status updated');
  } catch (error) {
    console.error('updateTaskStatus error:', error);
    return ResponseHelper.error(res, 'Failed to update status', 500);
  }
};

/**
 * POST /api/tasks/:id/comments  { text }
 */
exports.addComment = async (req, res) => {
  try {
    const task = await loadAccessibleTask(req, res, { lean: false });
    if (!task) return;

    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!text) return ResponseHelper.error(res, 'Comment cannot be empty', 400);
    if (text.length > 5000) return ResponseHelper.error(res, 'Comment cannot exceed 5000 characters', 400);

    task.comments.push({
      type: 'comment',
      text,
      author: req.user._id,
      authorRole: effectiveRole(req)
    });
    await task.save();

    return sendTask(res, task._id, 'Comment added', 201);
  } catch (error) {
    console.error('addComment error:', error);
    return ResponseHelper.error(res, 'Failed to add comment', 500);
  }
};

/**
 * DELETE /api/tasks/:id/comments/:commentId — the comment's author or the super admin.
 * Status-change entries are part of the audit trail and cannot be deleted.
 */
exports.deleteComment = async (req, res) => {
  try {
    const task = await loadAccessibleTask(req, res, { lean: false });
    if (!task) return;

    const comment = task.comments.id(req.params.commentId);
    if (!comment || comment.type !== 'comment') {
      return ResponseHelper.error(res, 'Comment not found', 404);
    }
    if (!isSuperAdmin(req) && String(comment.author) !== String(req.user._id)) {
      return ResponseHelper.error(res, 'You can only delete your own comments', 403);
    }
    comment.deleteOne();
    await task.save();

    return sendTask(res, task._id, 'Comment deleted');
  } catch (error) {
    console.error('deleteComment error:', error);
    return ResponseHelper.error(res, 'Failed to delete comment', 500);
  }
};
