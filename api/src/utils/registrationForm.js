/**
 * Event registration forms: allowed field types, conditional visibility,
 * validation of a public submission and the form's open/closed state.
 *
 * The browser renderer mirrors isFieldVisible in erp/src/lib/registrationForm.ts:
 * keep the two in step, or a field the visitor never saw could be required here.
 */

// No uploads, tables or scheme-only types: the form is filled anonymously.
const FIELD_TYPES = [
  'text', 'textarea', 'number', 'email', 'phone', 'date', 'time', 'url',
  'checkbox', 'select', 'dropdown', 'radio', 'multiselect', 'yesno',
  'title', 'html'
];
const DISPLAY_TYPES = ['title', 'html'];
const SINGLE_CHOICE_TYPES = ['select', 'dropdown', 'radio', 'yesno'];
const OPERATORS = ['equals', 'not_equals', 'notEquals', 'contains', 'not_contains', 'greater_than', 'less_than', 'is_empty', 'is_not_empty'];

const MAX_PAGES = 20;
const MAX_FIELDS = 150;
const MAX_OPTIONS = 100;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const URL_RE = /^https?:\/\/\S+$/i;

const isBlank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
const optionsOf = (field) => {
  const opts = (field.options || []).map(o => String(o).trim()).filter(Boolean);
  return field.type === 'yesno' && opts.length === 0 ? ['Yes', 'No'] : opts;
};

/** Mobile numbers: digits with an optional leading +, 10–15 digits after removing spaces and dashes. */
function normalizePhone(raw) {
  const text = String(raw ?? '').replace(/[\s\-().]/g, '');
  if (!/^\+?\d{10,15}$/.test(text)) return null;
  // Indian mobiles are kept as their 10 digits, so "+91 98470 12345",
  // "919847012345" and "09847012345" are one person to the duplicate check.
  const indian = text.match(/^(?:\+?91|0)([6-9]\d{9})$/);
  return indian ? indian[1] : text;
}

/** Keep only what the public form can render; ids stay as the builder set them. */
function sanitizePages(rawPages) {
  const pages = Array.isArray(rawPages) ? rawPages.slice(0, MAX_PAGES) : [];
  const seen = new Set();
  let total = 0;
  const out = pages.map((page, pi) => ({
    id: Number(page?.id) || pi + 1,
    title: String(page?.title || `Page ${pi + 1}`).trim().slice(0, 200),
    description: String(page?.description || '').slice(0, 1000),
    fields: (Array.isArray(page?.fields) ? page.fields : [])
      .filter((f) => {
        const id = Number(f?.id);
        if (!FIELD_TYPES.includes(f?.type) || !Number.isFinite(id) || seen.has(id) || total >= MAX_FIELDS) return false;
        seen.add(id);
        total += 1;
        return true;
      })
      .map((f) => {
        const field = {
          id: Number(f.id),
          label: String(f.label || 'Question').trim().slice(0, 300) || 'Question',
          type: f.type,
          required: DISPLAY_TYPES.includes(f.type) ? false : !!f.required,
          enabled: f.enabled !== false,
          placeholder: String(f.placeholder || '').slice(0, 300),
          helpText: String(f.helpText || '').slice(0, 1000),
          options: (Array.isArray(f.options) ? f.options : [])
            .map(o => String(typeof o === 'object' && o ? (o.label ?? o.value ?? '') : o).trim().slice(0, 200))
            .filter(Boolean)
            .slice(0, MAX_OPTIONS)
        };
        const v = f.validation && typeof f.validation === 'object' ? f.validation : {};
        const validation = {};
        for (const k of ['min', 'max', 'minLength', 'maxLength']) {
          if (v[k] !== undefined && v[k] !== null && v[k] !== '' && Number.isFinite(Number(v[k]))) validation[k] = Number(v[k]);
        }
        if (Object.keys(validation).length) field.validation = validation;
        const c = f.conditionalLogic;
        if (c && Number(c.field) && OPERATORS.includes(c.operator)) {
          field.conditionalLogic = {
            field: Number(c.field),
            operator: c.operator,
            value: String(c.value ?? '').slice(0, 200),
            action: c.action === 'hide' ? 'hide' : 'show'
          };
        }
        return field;
      })
  }));
  // A condition on a field that no longer exists would hide its field forever
  for (const page of out) {
    for (const field of page.fields) {
      if (field.conditionalLogic && (!seen.has(field.conditionalLogic.field) || field.conditionalLogic.field === field.id)) {
        delete field.conditionalLogic;
      }
    }
  }
  return out;
}

const allFields = (form) => (form?.pages || []).flatMap(p => p.fields || []);

/** Questions that take an answer (enabled, not headings), in form order. */
function answerFields(form) {
  return allFields(form).filter(f => f.enabled !== false && !DISPLAY_TYPES.includes(f.type));
}

function answerTexts(value) {
  if (Array.isArray(value)) return value.map(v => String(v).trim().toLowerCase());
  if (value === true) return ['true', 'yes'];
  if (value === false) return ['false', 'no'];
  return [value === undefined || value === null ? '' : String(value).trim().toLowerCase()];
}

/** Is this field shown, given the answers so far? Hidden fields are neither required nor saved. */
function isFieldVisible(field, answers, byId, depth = 0) {
  if (field.enabled === false) return false;
  const c = field.conditionalLogic;
  if (!c || !c.field) return true;
  const dep = byId.get(Number(c.field));
  // A question that depends on a hidden one sees it as unanswered
  const depVisible = dep && depth < 10 ? isFieldVisible(dep, answers, byId, depth + 1) : false;
  const texts = depVisible ? answerTexts(answers[`field_${c.field}`]) : [''];
  const target = String(c.value ?? '').trim().toLowerCase();
  const filled = texts.some(t => t !== '');
  let match;
  switch (c.operator) {
    case 'equals': match = texts.includes(target); break;
    case 'not_equals':
    case 'notEquals': match = !texts.includes(target); break;
    case 'contains': match = texts.some(t => t.includes(target)); break;
    case 'not_contains': match = !texts.some(t => t.includes(target)); break;
    case 'greater_than': match = filled && Number(texts[0]) > Number(target); break;
    case 'less_than': match = filled && Number(texts[0]) < Number(target); break;
    case 'is_empty': match = !filled; break;
    case 'is_not_empty': match = filled; break;
    default: match = true;
  }
  return c.action === 'hide' ? !match : match;
}

/** Checks one answer; returns [cleanValue, errorMessage]. */
function checkAnswer(field, raw) {
  const label = field.label;
  const v = field.validation || {};
  // A checkbox with options is a list of tick boxes (an array answer), like multiselect
  const multi = field.type === 'multiselect' || (field.type === 'checkbox' && optionsOf(field).length > 0);
  if (field.type === 'checkbox' && !multi) {
    const on = raw === true || raw === 'true' || raw === 'on' || raw === 'yes';
    if (field.required && !on) return [false, `Please tick "${label}"`];
    return [on, null];
  }
  if (isBlank(raw)) return [undefined, field.required ? `${label} is required` : null];

  if (multi) {
    const options = optionsOf(field);
    const list = (Array.isArray(raw) ? raw : [raw]).map(x => String(x).trim());
    const picked = options.filter(o => list.some(x => x.toLowerCase() === o.toLowerCase()));
    if (picked.length !== new Set(list.map(x => x.toLowerCase())).size) return [undefined, `${label}: choose from the given options`];
    return [picked, null];
  }
  if (typeof raw === 'object') return [undefined, `${label} is not valid`];
  const text = String(raw).trim();

  if (SINGLE_CHOICE_TYPES.includes(field.type)) {
    const option = optionsOf(field).find(o => o.toLowerCase() === text.toLowerCase());
    return option ? [option, null] : [undefined, `${label}: choose one of the given options`];
  }
  switch (field.type) {
    case 'number': {
      const n = Number(text.replace(/,/g, ''));
      if (!Number.isFinite(n)) return [undefined, `${label} must be a number`];
      if (v.min !== undefined && n < v.min) return [undefined, `${label} must be at least ${v.min}`];
      if (v.max !== undefined && n > v.max) return [undefined, `${label} must be at most ${v.max}`];
      return [n, null];
    }
    case 'email':
      return EMAIL_RE.test(text) ? [text.toLowerCase().slice(0, 200), null] : [undefined, `${label} must be a valid email address`];
    case 'phone': {
      const phone = normalizePhone(text);
      return phone ? [phone, null] : [undefined, `${label} must be a valid phone number`];
    }
    case 'date':
      return DATE_RE.test(text) && !isNaN(Date.parse(text)) ? [text, null] : [undefined, `${label} must be a valid date`];
    case 'time':
      return TIME_RE.test(text) ? [text, null] : [undefined, `${label} must be a valid time`];
    case 'url':
      return URL_RE.test(text) ? [text.slice(0, 500), null] : [undefined, `${label} must be a web address starting with http`];
    default: {
      const max = v.maxLength || (field.type === 'textarea' ? 3000 : 500);
      if (text.length > max) return [undefined, `${label} must be at most ${max} characters`];
      if (v.minLength && text.length < v.minLength) return [undefined, `${label} must be at least ${v.minLength} characters`];
      return [text, null];
    }
  }
}

/**
 * Validates a public submission against the form.
 * Returns { values: { name, phone, email }, answers, errors } — errors keyed
 * 'name' | 'phone' | 'email' | 'field_<id>'; empty when the submission is valid.
 */
function validateSubmission(form, body) {
  const errors = {};
  const name = String(body?.name ?? '').trim().replace(/\s+/g, ' ');
  if (name.length < 2) errors.name = 'Please enter your name';
  else if (name.length > 120) errors.name = 'Name is too long';

  const phone = normalizePhone(body?.phone);
  if (!phone) errors.phone = 'Please enter a valid mobile number';

  let email = '';
  if (form.collectEmail !== 'hidden') {
    const raw = String(body?.email ?? '').trim();
    if (raw) {
      if (!EMAIL_RE.test(raw) || raw.length > 200) errors.email = 'Please enter a valid email address';
      else email = raw.toLowerCase();
    } else if (form.collectEmail === 'required') {
      errors.email = 'Email is required';
    }
  }

  const submitted = body?.answers && typeof body.answers === 'object' && !Array.isArray(body.answers) ? body.answers : {};
  const fields = answerFields(form);
  const byId = new Map(allFields(form).map(f => [Number(f.id), f]));
  const answers = {};
  for (const field of fields) {
    const key = `field_${field.id}`;
    if (!isFieldVisible(field, submitted, byId)) continue;
    const [value, error] = checkAnswer(field, submitted[key]);
    if (error) errors[key] = error;
    else if (value !== undefined) answers[key] = value;
  }
  return { values: { name, phone: phone || '', email }, answers, errors };
}

/**
 * The form's questions for the admin list, advanced filters and export, in the
 * shape formDataFilter's rule builder expects: [{ id, key, label, type, kind, options, page }].
 */
function registrationQuestions(form) {
  const out = [];
  for (const page of form?.pages || []) {
    for (const field of page.fields || []) {
      if (field.enabled === false || DISPLAY_TYPES.includes(field.type)) continue;
      const options = optionsOf(field);
      let kind = 'text';
      if (SINGLE_CHOICE_TYPES.includes(field.type)) kind = 'choice';
      else if (field.type === 'multiselect' || (field.type === 'checkbox' && options.length)) kind = 'multi';
      else if (field.type === 'checkbox') kind = 'boolean';
      else if (field.type === 'number') kind = 'number';
      else if (field.type === 'date') kind = 'date';
      out.push({
        id: field.id,
        key: `field_${field.id}`,
        label: field.label,
        type: field.type,
        kind,
        options: kind === 'choice' || kind === 'multi' ? options : [],
        page: page.title || ''
      });
    }
  }
  return out;
}

/**
 * End of the event's last day, India time (the end date of a multi-day event,
 * else its start date); null when the event has no date.
 */
function eventOverAt(event) {
  const last = event && (event.eventEndDate || event.eventDate);
  if (!last) return null;
  const t = new Date(last).getTime();
  if (isNaN(t)) return null;
  const day = new Date(t + 330 * 60000).toISOString().slice(0, 10);
  return new Date(`${day}T23:59:59.999+05:30`);
}

/**
 * 'open' | 'upcoming' | 'closed' | 'full'. Without its own closing time a
 * form closes once the event is over; a closing time the admin set wins.
 */
function formState(form, now = new Date(), event = null) {
  if (!form || !form.enabled) return 'closed';
  if (form.opensAt && now < new Date(form.opensAt)) return 'upcoming';
  if (form.closesAt) {
    if (now > new Date(form.closesAt)) return 'closed';
  } else {
    const over = eventOverAt(event);
    if (over && now > over) return 'closed';
  }
  if (form.capacity > 0 && (form.seatsTaken || 0) >= form.capacity) return 'full';
  return 'open';
}

/** An answer as text for lists and exports. */
function displayAnswer(value) {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (value === true) return 'Yes';
  if (value === false) return 'No';
  return String(value);
}

module.exports = {
  FIELD_TYPES,
  SINGLE_CHOICE_TYPES,
  sanitizePages,
  answerFields,
  registrationQuestions,
  isFieldVisible,
  validateSubmission,
  normalizePhone,
  formState,
  eventOverAt,
  displayAnswer,
  optionsOf
};
