const mongoose = require('mongoose');
const franchisePlugin = require('../utils/franchisePlugin');
const { FIELD_TYPES } = require('../utils/registrationForm');

/**
 * Registration form of one event (a News & Events item with category "event"):
 * its settings and the questions built in the admin form builder. Name and
 * mobile number are always asked and are not part of `pages`.
 */

const conditionSchema = new mongoose.Schema({
  field: Number,
  operator: String,
  value: String,
  action: { type: String, enum: ['show', 'hide'], default: 'show' }
}, { _id: false });

const fieldSchema = new mongoose.Schema({
  id: { type: Number, required: true },
  label: { type: String, required: true, trim: true, maxlength: 300 },
  type: { type: String, required: true, enum: FIELD_TYPES },
  required: { type: Boolean, default: false },
  enabled: { type: Boolean, default: true },
  placeholder: { type: String, maxlength: 300 },
  helpText: { type: String, maxlength: 1000 },
  options: [{ type: String, maxlength: 200 }],
  validation: {
    min: Number,
    max: Number,
    minLength: Number,
    maxLength: Number
  },
  conditionalLogic: conditionSchema
}, { _id: false });

const pageSchema = new mongoose.Schema({
  id: { type: Number, required: true },
  title: { type: String, trim: true, maxlength: 200, default: 'Registration' },
  description: { type: String, maxlength: 1000 },
  fields: [fieldSchema]
}, { _id: false });

const eventRegistrationFormSchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'NewsEvent', required: true },

  // Accepting registrations at all (the master switch)
  enabled: { type: Boolean, default: false },

  // Shown above the form; empty title = the event's title
  title: { type: String, trim: true, maxlength: 200, default: '' },
  description: { type: String, maxlength: 3000, default: '' },

  // Optional window; outside it the form shows "not open yet" / "closed"
  opensAt: Date,
  closesAt: Date,

  // 0 = unlimited. seatsTaken counts registrations that are not cancelled and
  // is changed atomically, so two people cannot take the last seat.
  capacity: { type: Number, min: 0, default: 0 },
  seatsTaken: { type: Number, min: 0, default: 0 },

  collectEmail: { type: String, enum: ['hidden', 'optional', 'required'], default: 'optional' },
  allowDuplicatePhone: { type: Boolean, default: false },
  confirmationMessage: { type: String, maxlength: 2000, default: '' },

  // Where the "Register" link appears on the website (the direct link always works)
  showOnEventPage: { type: Boolean, default: true },
  showOnHomePage: { type: Boolean, default: false },

  pages: [pageSchema],

  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

eventRegistrationFormSchema.plugin(franchisePlugin);
eventRegistrationFormSchema.index({ event: 1, franchise: 1 }, { unique: true });

module.exports = mongoose.model('EventRegistrationForm', eventRegistrationFormSchema);
