// Event registration forms: shared by the admin pages and the public form.
// isFieldVisible mirrors api/src/utils/registrationForm.js — keep the two in
// step, or the server could require a question the visitor never saw.

import type { RegistrationField, RegistrationFormState, RegistrationPage, RegistrationStatus } from "@/lib/api";

/**
 * Types offered by the shared form builder that a registration form cannot use
 * (no uploads or tables: the form is filled anonymously). The server keeps its
 * own allow-list, FIELD_TYPES in api/src/utils/registrationForm.js.
 */
export const REGISTRATION_HIDDEN_TYPES = ["file", "row", "profile_photo", "auto_sum"];

const DISPLAY_TYPES = ["title", "html"];

export const isDisplayField = (field: RegistrationField) => DISPLAY_TYPES.includes(field.type);

export function fieldOptions(field: RegistrationField): string[] {
  // The builder's new choice fields start with { label, value } options
  const options = (field.options || [])
    .map((o: unknown) => String(o && typeof o === "object" ? (o as { label?: string }).label ?? "" : o).trim())
    .filter(Boolean);
  return field.type === "yesno" && options.length === 0 ? ["Yes", "No"] : options;
}

/** A checkbox with options is a list of tick boxes (array answer), like multiselect. */
export const isMultiField = (field: RegistrationField) =>
  field.type === "multiselect" || (field.type === "checkbox" && fieldOptions(field).length > 0);

function answerTexts(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim().toLowerCase());
  if (value === true) return ["true", "yes"];
  if (value === false) return ["false", "no"];
  return [value === undefined || value === null ? "" : String(value).trim().toLowerCase()];
}

export function isFieldVisible(
  field: RegistrationField,
  answers: Record<string, unknown>,
  byId: Map<number, RegistrationField>,
  depth = 0,
): boolean {
  if (field.enabled === false) return false;
  const c = field.conditionalLogic;
  if (!c || !c.field) return true;
  const dep = byId.get(Number(c.field));
  // A question that depends on a hidden one sees it as unanswered
  const depVisible = dep && depth < 10 ? isFieldVisible(dep, answers, byId, depth + 1) : false;
  const texts = depVisible ? answerTexts(answers[`field_${c.field}`]) : [""];
  const target = String(c.value ?? "").trim().toLowerCase();
  const filled = texts.some((t) => t !== "");
  let match: boolean;
  switch (c.operator) {
    case "equals": match = texts.includes(target); break;
    case "not_equals":
    case "notEquals": match = !texts.includes(target); break;
    case "contains": match = texts.some((t) => t.includes(target)); break;
    case "not_contains": match = !texts.some((t) => t.includes(target)); break;
    case "greater_than": match = filled && Number(texts[0]) > Number(target); break;
    case "less_than": match = filled && Number(texts[0]) < Number(target); break;
    case "is_empty": match = !filled; break;
    case "is_not_empty": match = filled; break;
    default: match = true;
  }
  return c.action === "hide" ? !match : match;
}

export const fieldsById = (pages: RegistrationPage[]) =>
  new Map(pages.flatMap((p) => p.fields || []).map((f) => [Number(f.id), f]));

/** An answer as text, for the admin list and detail. */
export function displayAnswer(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) return value.join(", ");
  if (value === true) return "Yes";
  if (value === false) return "No";
  return String(value);
}

export const STATUS_META: Record<RegistrationStatus, { label: string; className: string }> = {
  registered: { label: "Registered", className: "bg-blue-100 text-blue-800 border-blue-200" },
  confirmed: { label: "Confirmed", className: "bg-violet-100 text-violet-800 border-violet-200" },
  attended: { label: "Attended", className: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  cancelled: { label: "Cancelled", className: "bg-gray-100 text-gray-600 border-gray-200" },
};

export const STATE_META: Record<RegistrationFormState, { label: string; className: string }> = {
  open: { label: "Open", className: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  upcoming: { label: "Opens later", className: "bg-amber-100 text-amber-800 border-amber-200" },
  full: { label: "Full", className: "bg-rose-100 text-rose-800 border-rose-200" },
  closed: { label: "Closed", className: "bg-gray-100 text-gray-600 border-gray-200" },
};

/** Public address of an event's registration form. */
export const registerPath = (eventId: string) => `/events/${eventId}/register`;

export function formatWhen(value?: string | null, withTime = true): string {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime && { hour: "numeric", minute: "2-digit" }),
  });
}

/**
 * An event's dates: "19 Feb 2027, 10:00 am" for a one-day event, a range such
 * as "19 Feb, 10:00 am – 21 Feb 2027, 5:00 pm" when it runs over several days.
 */
export function formatEventDates(start?: string | null, end?: string | null): string {
  const s = start ? new Date(start) : null;
  if (!s || isNaN(s.getTime())) return "";
  const e = end ? new Date(end) : null;
  if (!e || isNaN(e.getTime()) || e.getTime() <= s.getTime()) return formatWhen(start);
  if (s.toDateString() === e.toDateString()) {
    return `${formatWhen(start)} – ${e.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
  }
  const from = s.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    ...(s.getFullYear() !== e.getFullYear() && { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  });
  return `${from} – ${formatWhen(end)}`;
}

/** ISO → the value a datetime-local input takes, in the admin's own time zone. */
export function toLocalInput(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** A datetime-local input's value → ISO, or null when empty. */
export const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Client-side check of the visible questions (the server checks again). Keyed 'field_<id>'. */
export function checkAnswers(pages: RegistrationPage[], answers: Record<string, unknown>): Record<string, string> {
  const byId = fieldsById(pages);
  const errors: Record<string, string> = {};
  for (const field of pages.flatMap((p) => p.fields || [])) {
    if (isDisplayField(field) || !isFieldVisible(field, answers, byId)) continue;
    const key = `field_${field.id}`;
    const value = answers[key];
    const blank = value === undefined || value === null || value === false
      || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && value.length === 0);
    if (blank) {
      if (field.required) errors[key] = field.type === "checkbox" && !isMultiField(field) ? `Please tick "${field.label}"` : `${field.label} is required`;
      continue;
    }
    const text = typeof value === "string" ? value.trim() : "";
    const v = field.validation || {};
    if (field.type === "email" && !EMAIL_RE.test(text)) errors[key] = `${field.label} must be a valid email address`;
    else if (field.type === "phone" && !/^\+?\d{10,15}$/.test(text.replace(/[\s\-().]/g, ""))) errors[key] = `${field.label} must be a valid phone number`;
    else if (field.type === "number") {
      const n = Number(text.replace(/,/g, ""));
      if (!Number.isFinite(n)) errors[key] = `${field.label} must be a number`;
      else if (v.min !== undefined && n < v.min) errors[key] = `${field.label} must be at least ${v.min}`;
      else if (v.max !== undefined && n > v.max) errors[key] = `${field.label} must be at most ${v.max}`;
    } else if (v.minLength && text && text.length < v.minLength) errors[key] = `${field.label} must be at least ${v.minLength} characters`;
  }
  return errors;
}
