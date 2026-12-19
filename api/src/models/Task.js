const mongoose = require('mongoose');
const franchisePlugin = require('../utils/franchisePlugin');
const { TARGET_ROLES } = require('./AdminReport');

// Tasks are created by the super admin and assigned to admins of any franchise
// role except super_admin (the creator) and beneficiary — same set as admin reports.
const TASK_ASSIGNEE_ROLES = TARGET_ROLES;
const TASK_STATUSES = ['pending', 'in_progress', 'on_hold', 'completed', 'cancelled'];
const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'];

const assigneeSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // The franchise role the user was picked under in the task form
  role: { type: String, enum: TASK_ASSIGNEE_ROLES, required: true }
}, { _id: false });

// One timeline entry: a user comment, or an automatic status-change record
const commentSchema = new mongoose.Schema({
  type: { type: String, enum: ['comment', 'status_change'], default: 'comment' },
  text: { type: String, trim: true, maxlength: [5000, 'Comment cannot exceed 5000 characters'] },
  fromStatus: { type: String, enum: TASK_STATUSES },
  toStatus: { type: String, enum: TASK_STATUSES },
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  authorRole: { type: String }
}, { timestamps: true });

const taskSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Task name is required'],
    trim: true,
    maxlength: [300, 'Task name cannot exceed 300 characters']
  },
  description: {
    type: String,
    trim: true,
    maxlength: [5000, 'Description cannot exceed 5000 characters']
  },
  startDate: { type: Date, required: [true, 'Start date is required'] },
  expectedEndDate: { type: Date, required: [true, 'Expected end date is required'] },
  priority: { type: String, enum: TASK_PRIORITIES, default: 'medium' },
  status: { type: String, enum: TASK_STATUSES, default: 'pending' },
  completedAt: { type: Date },
  assignees: {
    type: [assigneeSchema],
    validate: [(v) => Array.isArray(v) && v.length > 0, 'At least one assignee is required']
  },
  comments: [commentSchema],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

taskSchema.plugin(franchisePlugin);
taskSchema.index({ 'assignees.user': 1 });
taskSchema.index({ status: 1 });
taskSchema.index({ priority: 1 });
taskSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Task', taskSchema);
module.exports.TASK_ASSIGNEE_ROLES = TASK_ASSIGNEE_ROLES;
module.exports.TASK_STATUSES = TASK_STATUSES;
module.exports.TASK_PRIORITIES = TASK_PRIORITIES;
