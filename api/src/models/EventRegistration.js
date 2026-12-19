const mongoose = require('mongoose');
const franchisePlugin = require('../utils/franchisePlugin');

const STATUSES = ['registered', 'confirmed', 'attended', 'cancelled'];

/** One person's registration for an event (submitted on the public website or added by an admin). */
const eventRegistrationSchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'NewsEvent', required: true },
  form: { type: mongoose.Schema.Types.ObjectId, ref: 'EventRegistrationForm', required: true },

  // 1, 2, 3… per event
  registrationNumber: { type: Number, required: true },

  name: { type: String, required: true, trim: true, maxlength: 120 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  email: { type: String, trim: true, lowercase: true, maxlength: 200, default: '' },

  // Answers to the form's own questions, keyed 'field_<id>' like application formData
  answers: { type: mongoose.Schema.Types.Mixed, default: {} },

  status: { type: String, enum: STATUSES, default: 'registered' },
  statusChangedAt: Date,
  statusChangedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  adminNotes: { type: String, maxlength: 2000, default: '' },

  source: { type: String, enum: ['website', 'admin'], default: 'website' },
  ipAddress: { type: String, maxlength: 64 }
}, { timestamps: true, minimize: false });

eventRegistrationSchema.plugin(franchisePlugin);
eventRegistrationSchema.index({ event: 1, registrationNumber: 1 }, { unique: true });
eventRegistrationSchema.index({ event: 1, phone: 1 });
eventRegistrationSchema.index({ event: 1, status: 1, createdAt: -1 });

eventRegistrationSchema.statics.STATUSES = STATUSES;

module.exports = mongoose.model('EventRegistration', eventRegistrationSchema);
