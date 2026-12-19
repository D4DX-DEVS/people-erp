# Dynamic Form Configuration: Reference Guide

> **Purpose.** This is a blueprint for building a no-code "Configure Form" feature: admins design multi-page forms, end users fill them in, and the system stores, scores, filters, exports and prints the answers. Nothing about a form is hard-coded.
>
> It is taken from the **People ERP** project, where every *Scheme* (a welfare program) has its own configurable application form. It records how the feature works there, the exact data contracts, the core algorithms, and what we would do differently next time.
>
> **Source stack:** React 18 + TypeScript (Vite, shadcn/ui, Tailwind) on the frontend; Node.js/Express + Mongoose (MongoDB) on the backend. The concepts do not depend on that stack: the data model is plain JSON and the algorithms are pure functions.

---

## Table of contents

0. [How to use this document](#0-how-to-use-this-document)
1. [What the feature does](#1-what-the-feature-does)
2. [Architecture at a glance](#2-architecture-at-a-glance)
3. [Core concepts and invariants](#3-core-concepts-and-invariants)
4. [Data model](#4-data-model)
5. [API surface and server flows](#5-api-surface-and-server-flows)
6. [The builder (admin UI)](#6-the-builder-admin-ui)
7. [The renderer (end-user UI)](#7-the-renderer-end-user-ui)
8. [Validation](#8-validation)
9. [Conditional logic](#9-conditional-logic)
10. [Computed and pre-filled values](#10-computed-and-pre-filled-values)
11. [Scoring engine](#11-scoring-engine)
12. [Duplicate detection](#12-duplicate-detection)
13. [Consuming answers: view, edit, PDF](#13-consuming-answers-view-edit-pdf)
14. [Querying answers: filters and CSV export](#14-querying-answers-filters-and-csv-export)
15. [Multiple forms per owner, publishing, versioning](#15-multiple-forms-per-owner-publishing-versioning)
16. [Lessons learned: what to do better](#16-lessons-learned-what-to-do-better)
17. [Recommended design for a new implementation](#17-recommended-design-for-a-new-implementation)
18. [Phased build plan with acceptance checks](#18-phased-build-plan-with-acceptance-checks)
19. [Source file map (People ERP)](#19-source-file-map-people-erp)

---

## 0. How to use this document

- Hand this file to the developer or AI assistant working on the other project. Sections 3 and 4 are the **contract**. Sections 5 to 15 describe **behaviour**. Section 16 lists **known defects**, so they are not copied. Sections 17 and 18 are the **plan**.
- Rename the domain terms to suit your project:

  | People ERP term | Generic meaning | Your project |
  |---|---|---|
  | `Scheme` | The **owner** entity a form belongs to (program, event, service, job opening…) | |
  | `FormConfiguration` | The **form definition** (schema of the form) | |
  | `Application` | A **submission** (one filled form) | |
  | `Beneficiary` / applicant | The **respondent** who fills the form | |
  | `formData` | The **answers** map stored on a submission | |
  | Renewal form | A second **form kind** for the same owner | |
  | Franchise | Tenant (multi-tenancy) | |

- Code snippets come from the working implementation. They are trimmed but logically faithful. Where the implementation has a defect, the snippet is marked **⚠** and the fix appears in Section 16.

---

## 1. What the feature does

**Admin (form designer) can:**
- Create one multi-page form per owner. Pages are the steps of a wizard.
- Add, reorder, edit, disable and delete fields from about 14 offered types: text, long text, number, email, phone, date, checkbox, dropdown, multi-select, radio, file upload, profile photo, heading, table (rows/columns) and auto-sum. The schema also supports `yesno`, `time`, `datetime`, `url` and a few layout types (see 4.3).
- Configure each field: label, required, enabled, placeholder, help text, options, validation rules, conditional logic, **auto-fill from the user's profile**, **scoring rules**, and whether it can be used as a **listing filter**.
- Configure **tables** per column (text or number), with an optional totals row and totals column.
- Configure **auto-sum** fields, read-only totals of selected number fields across pages.
- Configure the form as a whole: title, description, **pre-form instructions**, enabled/published, a **scoring threshold** with optional auto-reject, and duplicate-detection fields.
- Preview the form at desktop and mobile widths, export the config as JSON, and duplicate a form to another owner.
- Keep a **second form kind** for the same owner (a renewal form).

**Respondent can:**
- Read the instructions gate, then fill the form page by page with per-page validation and a progress bar.
- Get fields pre-filled from their profile where the admin mapped them.
- Upload files, which go to object storage immediately so only the URL is kept.
- Save drafts manually or by autosave every 30 seconds, and resume them later.
- Download a blank PDF of the form and submit after accepting the terms.

**System (server) does:**
- Recompute derived values on every write. Client values are never trusted.
- Score the submission against the form's rules, store the result as a snapshot, and optionally auto-reject.
- Flag duplicate submissions (same phone, ID number and so on) without blocking.
- Re-score existing submissions when scoring rules change.

**Staff (reviewers) can:**
- View answers grouped by page, edit them, and download a filled PDF in a printed-form layout.
- Filter the submission list by answers, using quick dropdown filters and advanced rules, and export CSV with one column per question.

---

## 2. Architecture at a glance

```
┌──────────────── ADMIN ────────────────┐         ┌────────────── API / DATABASE ──────────────┐
│ FormBuilder page                       │  PUT    │ FormConfiguration                           │
│  ├─ FormCanvas  (page tabs, fields)    │ ──────▶ │   unique per (owner, kind, tenant)          │
│  ├─ FieldEditor (one card per field)   │ whole   │   pages[] → fields[]                        │
│  ├─ AddFieldPopover (type picker)      │ doc     │   scoringConfig, instructions, …            │
│  ├─ Scoring / Settings dialogs         │         │                                             │
│  └─ Preview (renders the form)         │         │ Submission (Application)                    │
└────────────────────────────────────────┘         │   formData: { "field_<id>": answer, … }     │
                                                    │   eligibilityScore  (snapshot)              │
┌──────────────── RESPONDENT ────────────┐  GET    │   duplicateInfo     (flag)                  │
│ Form renderer (wizard)                 │ ◀────── │   status: draft | pending | … | rejected    │
│  ├─ instructions gate                  │         └─────────────────────────────────────────────┘
│  ├─ profile auto-fill                  │  POST                        │ config + formData
│  ├─ per-page validation                │ ──────▶  server recomputes:  │
│  ├─ draft autosave (30 s)              │          auto-sums → score → │ duplicate flag
│  └─ submit                             │                              ▼
└────────────────────────────────────────┘   ┌──────────────┬───────────────────┬───────────────────────┐
                                             │ Read-only    │ PDF (filled and   │ Listing filters +     │
                                             │ view / edit  │ blank)            │ CSV export w/ answers │
                                             └──────────────┴───────────────────┴───────────────────────┘
```

**The governing principle:** the form configuration is the single source of truth for every consumer. Each consumer (renderer, validator, scorer, viewer, PDF, filters, export) does the same thing: walk `config.pages[].fields[]` and read `formData["field_" + field.id]`.

---

## 3. Core concepts and invariants

1. **A form is a JSON document.** There is one per `(owner, kind, tenant)`, enforced by a unique index.
2. **Structure: Form → `pages[]` → `fields[]`.** Both lists are ordered. Pages are wizard steps. Layout items (headings) are fields too, with no answer. Pages hold fields directly, with no sections; the helpers still read `page.sections[].fields` defensively.
3. **Field identity is a numeric `id`, unique across the whole form**, not just within its page. A pre-save hook enforces this.
4. **Answer key = `field_<id>`.** Labels are never keys, so an admin can rename a label freely without losing data.
5. **Answers are stored as one flat map** (`formData`) on the submission. The value shape depends on the field type (see 4.4).
6. **Derived values are never trusted from the client.** Auto-sums and scores are recomputed on the server. Table totals are never stored; they are computed when displayed.
7. **Pure logic is shared between client and server.** In People ERP it is mirrored by hand in `erp/src/lib/*.ts` and `api/src/utils/*.js`. A shared package is better (Section 17).
8. **Disabling a field (`enabled: false`) is a soft delete.** The field is hidden from the renderer, validation, the PDF and filters, but old answers are kept.

---

## 4. Data model

### 4.1 Form definition contract (TypeScript)

```ts
export type FieldType =
  // input
  | 'text' | 'textarea' | 'email' | 'phone' | 'url' | 'password'
  | 'number' | 'date' | 'datetime' | 'time'
  // choice
  | 'select' | 'dropdown' | 'radio' | 'checkbox' | 'multiselect' | 'yesno'
  // upload
  | 'file' | 'profile_photo'
  // structured / computed
  | 'row' | 'column'            // table/grid ("Row/Column" in the UI)
  | 'auto_sum'                  // read-only sum of number fields
  // layout (no answer)
  | 'title' | 'html' | 'group' | 'page';

export type ConditionOperator =
  | 'equals' | 'not_equals' | 'contains' | 'not_contains'
  | 'greater_than' | 'less_than' | 'is_empty' | 'is_not_empty';

export type ScoringCondition =
  | 'equals' | 'not_equals' | 'greater_than' | 'less_than' | 'between'
  | 'contains' | 'is_not_empty' | 'is_uploaded' | 'before' | 'after' | 'includes';

export interface FormConfiguration {
  _id: string;
  scheme: string;                       // OWNER id
  isRenewalForm: boolean;               // form KIND (main vs renewal)
  parentFormConfiguration?: string | null; // renewal form → main form
  franchise?: string | null;            // TENANT

  title: string;                        // required, ≤ 300
  description: string;                  // required by the API, ≤ 2000

  enabled: boolean;                     // the real "accepting submissions" switch
  isPublished: boolean;                 // ⚠ stored but not enforced (see §16)
  publishedAt?: Date;
  emailNotifications: boolean;
  allowDrafts: boolean;
  requiresReview: boolean;
  autoSubmit: boolean;

  pages: FormPage[];

  instructions: { id: number; text: string; order: number }[];   // pre-form bullet points

  scoringConfig: {
    enabled: boolean;
    minimumThreshold: number;           // percentage 0..100
    autoRejectBelowThreshold: boolean;
    showScoreToAdmin: boolean;
  };

  duplicateDetection: {
    fieldId: number;
    fieldType: 'phone' | 'aadhaar' | 'ration_card' | 'custom';
    fieldLabel: string;
    enabled: boolean;
  }[];

  theme?: { primaryColor: string; backgroundColor: string; fontFamily: string; customCSS?: string };
  submissionSettings?: { confirmationMessage: string; redirectUrl?: string; emailTemplate?: string; notificationEmails?: string[] };
  analytics?: { totalViews: number; totalSubmissions: number; completionRate: number; averageTimeToComplete: number };

  version: number;                      // incremented on every save
  createdBy: string; updatedBy?: string; lastModified: Date;
  createdAt: Date; updatedAt: Date;
}

export interface FormPage {
  id: number;                           // unique among pages
  title: string;                        // required; also the section heading in views/PDF
  description?: string;
  order?: number;
  fields: FormField[];
  conditionalLogic?: { field: number; operator: ConditionOperator; value: string }; // ⚠ unused
}

export interface FormField {
  id: number;                           // unique across the WHOLE form
  label: string;                        // ≤ 200
  type: FieldType;
  required: boolean;
  enabled: boolean;
  placeholder?: string;                 // ≤ 500 (html type: holds the HTML)
  helpText?: string;                    // ≤ 1000
  options?: string[];                   // choice types; each ≤ 200
  filterable?: boolean;                 // dropdown → quick filter on the admin listing

  validation?: {
    pattern?: string;                   // regex source
    minLength?: number; maxLength?: number;   // text/textarea
    min?: number; max?: number;               // number
    customMessage?: string;             // replaces every default error message
  };

  // ── table (row/column) ──
  columns?: number;                     // column count (schema default 12 is a leftover; UI uses 2)
  rows?: number;
  columnTitles?: string[];
  rowTitles?: string[];
  firstColumnHeader?: string;           // header above the row-label column
  columnTypes?: ('text' | 'number')[];  // per column
  autoTotals?: {
    row?:    { enabled?: boolean; label?: string };   // bottom row, sums each column (default label "SUM")
    column?: { enabled?: boolean; label?: string };   // right column, sums each row (default label "Total")
  };

  // ── auto-sum ──
  sumFields?: number[];                 // ids of `number` fields (any page)

  conditionalLogic?: {
    field: number;                      // id of the field this one depends on
    operator: ConditionOperator;
    value: string;
    action?: 'show' | 'hide' | 'require' | 'optional';  // default 'show'
  };

  autoFill?: { enabled: boolean; source: ProfileSource | '' | null };

  scoring?: {
    enabled: boolean;
    maxPoints: number;                  // cap for this field
    scoringRules: { condition: ScoringCondition; value: string; value2?: string; points: number }[];
  };
}

export type ProfileSource =
  | 'name' | 'phone' | 'email' | 'gender' | 'dateOfBirth' | 'age'
  | 'district' | 'area' | 'unit' | 'state' | 'street' | 'pincode' | 'fullAddress'
  | 'emergencyContactName' | 'emergencyContactPhone' | 'emergencyContactRelation';
```

### 4.2 Which field properties apply to which types

| Property | Applies to | Notes |
|---|---|---|
| `label` | all | For `title`, the label is the heading text. |
| `required` | input/choice/upload/table | Always forced to `false` for `auto_sum`. Ignored for layout. |
| `enabled` | all | `false` = hidden everywhere, answers kept. |
| `placeholder` | text-like, select | `html` type renders `placeholder` as raw HTML. |
| `helpText` | all | Shown under the input. On a `title`, shown as a subtitle. |
| `options` | select, dropdown, radio, multiselect, (checkbox) | Edited one per line. Blank lines are dropped at render time. |
| `filterable` | select (UI), select/dropdown (server) | Adds a quick filter on the admin listing. |
| `validation.minLength/maxLength` | text, textarea | |
| `validation.min/max` | number | |
| `validation.pattern` | any text-ish input | Regex is tested against the string value. |
| `columns…autoTotals` | row / column | Totals only when **every** column type is `number`. |
| `sumFields` | auto_sum | |
| `conditionalLogic` | all | See Section 9 for how much is actually enforced. |
| `autoFill` | types listed per source (10.3) | |
| `scoring` | all except `title, html, group, page, row, column, profile_photo` | |

### 4.3 Field type catalogue

"Picker" means the type appears in the current add-field popover (`AddFieldPopover`) or the field's type dropdown (`FieldEditor`). The other types are fully supported by the schema, renderer, scorer and PDF, but cannot currently be added from the UI. **Decide up front which types you support end to end** and offer exactly those.

| Type | In picker | Renders as | Stored answer | Client validation | Scoring conditions | Filter kind |
|---|---|---|---|---|---|---|
| `text` | ✅ Text | input | `string` | required, min/maxLength, pattern | is_not_empty, equals, contains | text |
| `textarea` | ✅ Long Text | textarea | `string` | same as text | is_not_empty, contains | text |
| `number` | ✅ Number | `<input type=number>` | numeric **string** (e.g. `"85.5"`) | isNaN, min/max | greater_than, less_than, between, equals (**rules add up**) | number |
| `email` | ✅ Email | `type=email` | `string` | `^[^\s@]+@[^\s@]+\.[^\s@]+$` | is_not_empty | text |
| `phone` | ✅ Phone | `type=tel` | `string` | `^[+]?[0-9]{10,15}$` (spaces stripped) | is_not_empty | text |
| `date` | ✅ Date | `type=date` | `"YYYY-MM-DD"` | required | before, after, between | date |
| `checkbox` | ✅ Checkbox | single checkbox | `boolean` | required means it must be ticked | equals true/false | boolean |
| `select` | ✅ Dropdown | select | option text | required | equals ("Option is") | choice |
| `multiselect` | type dropdown only | checkbox list | `string[]` | required means ≥ 1 | includes (**points add up**) | multi |
| `radio` | ✅ Radio | radio group | option text | required | equals | choice |
| `file` | ✅ File Upload | file input, uploads at once | URL `string` | required means value is an `http…` URL | is_uploaded | none |
| `profile_photo` | ✅ Profile Photo | passport box (35×45) top-right of the page | URL `string` (PNG/JPEG only) | required means URL | not scorable | none |
| `row` / `column` | ✅ Row/Column | grid table | `string[][]` + `field_<id>__rowMeta` | required means ≥ 1 non-empty cell; number columns must be numeric | not scorable | none |
| `auto_sum` | ✅ Auto Sum | read-only input | `number` (recomputed) | none | same as number | number |
| `title` | ✅ Title | `<h3>` + helpText | none | none | none | none |
| `dropdown` | ❌ (legacy alias of select) | select | option text | required | equals | choice |
| `yesno` | ❌ | select Yes/No | `"Yes"` / `"No"` | required | equals yes/no | choice |
| `datetime` | ❌ | `datetime-local` | `"YYYY-MM-DDTHH:mm"` | required | before, after, between | none |
| `time` | ❌ | `type=time` | `"HH:mm"` | required | is_not_empty | none |
| `url`, `password` | ❌ | input | `string` | pattern | is_not_empty | text (url) |
| `html` | ❌ (commented out) | raw HTML from `placeholder` | none | none | none | none |
| `group`, `page` | ❌ (commented out) | nothing | none | none | none | none |

### 4.4 Answer storage (`formData`) shapes

Every answer lives under `field_<id>`. Here is an example for the config in 4.6:

```json
{
  "field_2": "Asha K",
  "field_3": "+919876543210",
  "field_4": "2005-06-15",
  "field_5": "Female",
  "field_6": "https://cdn.example.com/forms/beneficiary/6/1730000000000-photo.jpg",
  "field_7": "88.4",
  "field_8": "9000",
  "field_9": "4500",
  "field_10": 13500,
  "field_11": "Rented",
  "field_12": [["4000"], ["3500"], ["1200"], ["800"]],
  "field_12__rowMeta": [
    { "sourceRow": 0, "duplicateIndex": 0 },
    { "sourceRow": 1, "duplicateIndex": 0 },
    { "sourceRow": 2, "duplicateIndex": 0 },
    { "sourceRow": 2, "duplicateIndex": 1 }
  ],
  "field_13": "https://cdn.example.com/forms/beneficiary/13/1730000000001-income.pdf"
}
```

Things to know about these shapes:
- **Numbers are stored as strings**, because HTML inputs produce strings. Anything that compares numbers (scoring, filters) must parse them and tolerate commas (`"25,000"`).
- **Choice answers store the option's display text.** There is no stable option value, so renaming an option orphans old answers (Section 16).
- **Option case varies** in older data (`"male"` vs `"Male"`). Option comparisons in filters are case-insensitive.
- **Table answers** are a 2-D array, `rows × columns`, of cell strings. Respondents can add extra copies of a row, and a sibling key `field_<id>__rowMeta` records which configured row each data row comes from (`sourceRow`) and its copy number (`duplicateIndex`, 0 for the original). Labels render as `"Education (1)"`. Every consumer must skip keys ending in `__rowMeta`.
- **Auto-sum** values are numbers written by the server.
- **Files** used to be stored as inline base64 `{ dataUrl, fileName }`. That made documents up to 1.5 MB each and list queries slow. Now the file uploads to object storage first and **only the URL** is stored. Consumers still handle both shapes.

### 4.5 Submission document (fields relevant to forms)

```ts
interface Submission /* Application */ {
  _id: string;
  scheme: string;                    // owner
  beneficiary: string;               // respondent
  applicationNumber: string;
  status: 'draft' | 'pending' | /* workflow statuses… */ 'rejected' | 'cancelled';

  formData: Record<string, unknown>; // Mongoose `Mixed`, the answers map (4.4)
  submittedAt?: Date;

  // A draft is the same document with status 'draft' (one per respondent + owner).
  draftMetadata: { lastSavedAt?: Date; currentPage: number; completedPages: number[]; autoSaved: boolean };

  // Snapshot written at submit time and on re-score; NOT computed on read
  eligibilityScore: {
    totalPoints: number; maxPoints: number; percentage: number;   // 2 decimals
    meetsThreshold: boolean; threshold: number;
    fieldScores: { fieldId: number; fieldLabel: string; earnedPoints: number; maxPoints: number;
                   appliedRule: string; answerValue: unknown }[];
    autoRejected: boolean; calculatedAt: Date;
  };

  // Written after save by a background check; never blocks or rejects
  duplicateInfo: {
    isDuplicate: boolean;
    matchedFields: { fieldType: string; fieldLabel: string; fieldId: number; matchedApplicationIds: string[] }[];
    checkedAt?: Date;
  };
}
```

> **Performance rule:** `formData` is large. List endpoints must always exclude it (`.select('-formData')`) and fetch it only on the detail view. Exports should select only the `formData.field_*` paths they need.

### 4.6 Complete example configuration

```json
{
  "title": "Higher Education Scholarship Application Form",
  "description": "Application form for the Higher Education Scholarship.",
  "enabled": true,
  "emailNotifications": true,
  "instructions": [
    { "id": 1, "text": "Keep your Plus Two mark list and income certificate ready.", "order": 0 },
    { "id": 2, "text": "Upload a recent passport-size photo (JPG or PNG).", "order": 1 }
  ],
  "scoringConfig": { "enabled": true, "minimumThreshold": 30, "autoRejectBelowThreshold": false, "showScoreToAdmin": true },
  "pages": [
    {
      "id": 1, "title": "Personal Details",
      "fields": [
        { "id": 1, "type": "title", "label": "Applicant", "required": false, "enabled": true },
        { "id": 2, "type": "text", "label": "Full Name", "required": true, "enabled": true,
          "validation": { "minLength": 2, "maxLength": 100 },
          "autoFill": { "enabled": true, "source": "name" } },
        { "id": 3, "type": "phone", "label": "Mobile Number", "required": true, "enabled": true,
          "autoFill": { "enabled": true, "source": "phone" } },
        { "id": 4, "type": "date", "label": "Date of Birth", "required": true, "enabled": true,
          "autoFill": { "enabled": true, "source": "dateOfBirth" } },
        { "id": 5, "type": "select", "label": "Gender", "required": true, "enabled": true,
          "options": ["Male", "Female"], "filterable": true,
          "autoFill": { "enabled": true, "source": "gender" } },
        { "id": 6, "type": "profile_photo", "label": "Profile Photo", "required": true, "enabled": true }
      ]
    },
    {
      "id": 2, "title": "Academic & Family",
      "fields": [
        { "id": 7, "type": "number", "label": "Plus Two Percentage", "required": true, "enabled": true,
          "validation": { "min": 0, "max": 100 },
          "scoring": { "enabled": true, "maxPoints": 10, "scoringRules": [
            { "condition": "between", "value": "90", "value2": "100",   "points": 10 },
            { "condition": "between", "value": "75", "value2": "89.99", "points": 6 },
            { "condition": "between", "value": "60", "value2": "74.99", "points": 3 }
          ] } },
        { "id": 8, "type": "number", "label": "Father's Monthly Income", "required": false, "enabled": true },
        { "id": 9, "type": "number", "label": "Mother's Monthly Income", "required": false, "enabled": true },
        { "id": 10, "type": "auto_sum", "label": "Total Family Income", "required": false, "enabled": true,
          "sumFields": [8, 9],
          "scoring": { "enabled": true, "maxPoints": 10, "scoringRules": [
            { "condition": "less_than", "value": "10000", "points": 10 },
            { "condition": "between", "value": "10000", "value2": "24999.99", "points": 5 }
          ] } },
        { "id": 11, "type": "radio", "label": "Housing", "required": true, "enabled": true,
          "options": ["Own house", "Rented", "No house"],
          "scoring": { "enabled": true, "maxPoints": 5, "scoringRules": [
            { "condition": "equals", "value": "No house", "points": 5 },
            { "condition": "equals", "value": "Rented",   "points": 3 }
          ] } },
        { "id": 12, "type": "row", "label": "Monthly Expenses", "required": false, "enabled": true,
          "columns": 1, "columnTitles": ["Amount (₹)"], "columnTypes": ["number"],
          "rows": 3, "rowTitles": ["Food", "Rent", "Education"], "firstColumnHeader": "Item",
          "autoTotals": { "row": { "enabled": true, "label": "Total" } } },
        { "id": 13, "type": "file", "label": "Income Certificate", "required": true, "enabled": true,
          "scoring": { "enabled": true, "maxPoints": 2, "scoringRules": [
            { "condition": "is_uploaded", "value": "", "points": 2 }
          ] } }
      ]
    }
  ]
}
```

### 4.7 Persistence notes (Mongoose)

- `fieldSchema` and `pageSchema` are sub-schemas with `{ _id: false }`; ids are the app's own numeric ids.
- Enums cover field `type`, condition `operator`/`action`, scoring `condition`, `columnTypes` and the `autoFill.source` list. The source list is shared with the frontend through a constants file.
- Indexes: **unique `(scheme, isRenewalForm, franchise)`**, plus `enabled`, `isPublished`, `createdBy`, `lastModified`.
- A **pre-save hook** (`validateFormStructure`) checks:
  - at least one page;
  - each page has a title and at least one field;
  - each field has a label and a type;
  - `select`/`radio`/`checkbox` have at least one option;
  - **page ids are unique** and **field ids are unique across all pages**.

  It rejects with `"Form validation failed: …"`, which the controller maps to HTTP 400.
- A **post-save hook** marks the owner: `Scheme.hasFormConfiguration = true` and `formConfigurationUpdated` (or `renewalSettings.renewalFormConfigured` for the renewal kind). The owner list can then show "form configured" without a join.
- Virtuals: `totalFields`, `requiredFields`, `totalMaxPoints` (the sum of `maxPoints` of scored fields) and `formUrl`.
- ⚠ **Mongoose silently strips unknown keys.** Every new field-level property, such as `columnTypes` or `sumFields`, must be added to the schema, and to every other schema that mirrors it. Otherwise the property disappears on save with no error, and a running server needs a restart before it accepts the new keys.

---

## 5. API surface and server flows

### 5.1 Endpoints (People ERP)

| Method | Path | Allowed roles | Purpose |
|---|---|---|---|
| GET | `/api/schemes/:id/form-config` | anyone who can access the owner (plus a fallback: regional admins with any submission in their scope) | Returns `{ formConfiguration, hasConfiguration }`; `formConfiguration` is `null` when none exists. Read access is wide because every reviewer needs the config to display answers. |
| PUT | `/api/schemes/:id/form-config` | super_admin, state_admin, district_admin, project_coordinator | **Upsert the whole document** (main kind). |
| PATCH | `/api/schemes/:schemeId/form-config/publish` | same | Body `{ isPublished }`. |
| GET | `/api/schemes/:schemeId/form-config/analytics` | + scheme_coordinator | Counters and virtuals. |
| POST | `/api/schemes/:schemeId/form-config/duplicate` | same as PUT | Body `{ targetSchemeId }`. Copies the form to an owner that has none; resets version, publish state and analytics. |
| GET / PUT / DELETE | `/api/schemes/:schemeId/renewal-form-config` | as above | Renewal kind. Renewal must be enabled on the owner first. |
| GET | `/api/schemes/:id/form-pdf/blank` | admins | Blank printable form. |
| GET | respondent: scheme details | respondent | Returns `formConfig: { title, description, pages, instructions, confirmationMessage }` when the config exists, is `enabled` and has pages. Otherwise 400 "Application form is not available". |
| POST | `/api/upload/single` (multipart, `folder=forms/beneficiary/<fieldId>`) | authenticated | Uploads one file, returns `{ url, fileName, originalName, mimetype, size }`. |
| POST / PUT / GET / DELETE | respondent: drafts (save, update, get-for-scheme, delete) | respondent | The draft is the submission with `status: 'draft'`. |
| POST | respondent: submit / submit-renewal | respondent | See 5.3. |
| GET | `/api/applications/filter-fields?scheme=` | staff | `{ fields, questions }` for listing filters (Section 14). |

### 5.2 Save flow (PUT form-config)

The builder sends the **entire** form in one request:

```ts
// payload the builder sends
{ title, description, enabled, emailNotifications, pages, scoringConfig, instructions }
```

The server then does the following:

```js
async function updateFormConfiguration(req, res) {
  const scheme = await Scheme.findOne({ _id: schemeId, franchise: req.franchiseId });
  if (!scheme) return 404;
  if (!scheme.canUserAccess(req.user)) return 403;
  if (!body.title || !body.description) return 400;
  if (!Array.isArray(body.pages) || body.pages.length === 0) return 400;

  let config = await FormConfiguration.findOne({ scheme: schemeId, isRenewalForm: { $ne: true } });
  const previousSignature = scoringSignature(config);

  if (config) Object.assign(config, { ...body, scheme: schemeId, updatedBy: user, version: config.version + 1 });
  else config = new FormConfiguration({ ...body, scheme: schemeId, franchise: req.franchiseId,
                                        createdBy: user, updatedBy: user, version: 1 });
  await config.save();                         // pre-save structural validation → 400 on failure

  // Scores are snapshots, so re-score existing submissions when scoring rules changed
  let rescoredApplications = null;
  if (scoringSignature(config) !== previousSignature && config.enabled && config.scoringConfig?.enabled) {
    try { rescoredApplications = await rescoreApplicationsForScheme(scheme, config); }
    catch (e) { /* log only: the form itself saved fine */ }
  }
  return ok({ formConfiguration: config, rescoredApplications });  // UI toasts "N re-scored"
}
```

See 11.5 for `scoringSignature` and the batched re-score.

### 5.3 Submit flow (server), in order

1. Check that `schemeId` and `formData` are present and that the owner exists, belongs to the tenant and is `active`.
2. **`formData = applyAutoSums(formData, config)`**, so a tampered total never sticks.
3. Run domain checks (People ERP requires a completed profile location).
4. If a draft exists, **convert it** (set `formData`, status and `submittedAt`). Otherwise create a new submission.
5. If `scoringConfig.enabled`, set `eligibilityScore = calculateApplicationScore(formData, config)`. If `autoRejected`, set `status = 'rejected'` and a `reviewComments` reason. A scoring error is logged and **does not block** submission.
6. Save. On a duplicate-key error on the submission number, regenerate it and retry once.
7. **Fire-and-forget duplicate check** (Section 12).
8. Notify staff (fire-and-forget) and respond with the submission number and score summary.

> ⚠ The server **does not re-validate answers** against the config (required, patterns, types, options). Only the client validates. Add server-side validation in your implementation (Section 16).

Renewal submit follows the same steps but uses the renewal config, falling back to the main config when no renewal form exists.

---

## 6. The builder (admin UI)

### 6.1 Component tree

```
FormBuilder (page; route /form-builder?schemeId=…&schemeName=…[&renewal=true])
├─ Header: Back · title · "Last saved hh:mm • Unsaved" · Preview · Renewal/Main switch ·
│          Instructions (n) · Scoring · Save · ⋮ (Settings, Embed code, Export JSON, Publish)
├─ Empty state: "No Pages Yet" → [Add First Page]
├─ FormCanvas                     (pages + fields editing surface; reusable)
│  ├─ Tabs: one per page (drag a tab to reorder pages) · [Add Page]
│  └─ per page: editable page title · delete page (not the last one)
│     ├─ FieldEditor × N          (one compact card per field)
│     └─ AddFieldPopover          (after every field → insert at that position)
├─ Dialog: Scoring Configuration  (master switch, threshold %, auto-reject, show-to-admin,
│                                  scored-fields table: field · type · page · max · #rules · weight %)
├─ Dialog: Form Settings          (title, description, enabled, email notifications)
├─ Dialog: Preview                (Desktop / Mobile tabs → FormPreview renders the form)
├─ Dialog: Embed code             (iframe / link snippets)
└─ InstructionsModal              (ordered bullet list editor)
```

`FormCanvas` is **reused by a second module** (admin monthly reports, `AdminReportFormBuilder`). The prop `hideSchemeOnlyTypes` hides `profile_photo` and `auto_sum`, which that module's schema does not support. Design your canvas to be reusable from the start.

### 6.2 State model

- The **whole form lives in one React state**: `pages` plus top-level fields (`title`, `description`, `scoringConfig`, `instructions`…).
- Every edit replaces the state immutably and sets `hasUnsavedChanges = true`. Nothing persists until **Save**, which PUTs the whole document.
- `FieldEditor` is controlled: `onUpdate(updatedField)` → `FormCanvas.updateField(pageId, field)` → `onUpdatePages(newPages)`.
- On load: GET the config. If it exists, hydrate state. If not, start with **no pages** and the title "<Owner> Application Form". (A `getDefaultConfiguration` template exists in the model but the UI starts empty.)
- Publish is disabled while there are unsaved changes.

### 6.3 Ids and defaults on add

```ts
// new field id: max over ALL pages + 1   (⚠ ids can be reused after a delete, see §16)
const id = Math.max(...pages.flatMap(p => p.fields.map(f => f.id)), 0) + 1;

const newField = {
  id, label: `New ${type} Field`, type, required: false, enabled: true,
  ...(type === 'profile_photo' ? { label: 'Profile Photo' } : {}),
  ...(type === 'auto_sum' ? { label: 'Total', sumFields: [] } : {}),
  ...(['select','radio','checkbox','dropdown','multiselect'].includes(type)
        ? { options: ['Option 1', 'Option 2'] } : {}),   // ⚠ real code seeds {label,value} objects
  ...(type === 'row' ? { columns: 2, columnTitles: ['', ''], rows: 3, rowTitles: ['', '', ''] } : {}),
};
// inserted after `afterFieldId` (popover under a field) or appended (empty page)

// new page id: max page id + 1; title `Page ${pages.length + 1}`
```

### 6.4 FieldEditor card

**Header row (always visible):** label input · type dropdown · *Auto-fill badge* (when mapped) · **Req** switch (hidden for auto_sum) · ↑ ↓ move · ⚙ advanced · 🗑 delete.

**Type-change side effects** (in `onValueChange` of the type dropdown):
- Drop `autoFill` if the new type cannot hold that profile value.
- Force `required = false` for `auto_sum`.

**Auto-sum panel** (type `auto_sum`): a checklist of every enabled `number` field on any page, grouped by page title, with "N of M selected". It previews the formula ("Total = Father's income + Mother's income") and warns "Select at least one number field" when the list is empty. Toggling a source rebuilds `sumFields` from the *current* number fields, so stale ids drop out.

**Advanced (⚙) panel:**
- Placeholder (not for auto_sum).
- Options textarea, one per line (select / multiselect / radio / checkbox).
- "Use as application filter" switch (select only) → `filterable`.
- **Table configuration** (row): column and row counts (resizing preserves existing titles and types); an **editable mini-table** where you click headers and row labels to rename them; a Text/Number dropdown under each column header; and an **Auto-totals** box. The totals options appear only when every column is Number, otherwise a hint is shown; saved totals stay stored but inactive.
- Buttons that open sub-panels:
  - **Conditional Logic:** field picker (every other field) · operator · value. ⚠ It offers only Equals and "notEquals"; see Section 9.
  - **Scoring** (scorable types): enable · max points · rules editor (11.3). The button shows "(N pts)" when enabled.
  - **Auto Fetch from Profile** (types with compatible sources): enable · grouped source dropdown · explanation text.

**Delete cascade:** deleting a field removes its id from every `sumFields`. Also clear `conditionalLogic.field` references and `duplicateDetection` entries, which People ERP does not do.

### 6.5 Scoring overview dialog

This dialog holds the form-level scoring settings plus a read-only table of every scored field: max points, rule count and weight (`maxPoints / totalMaxPoints`, shown as a bar). It lets the admin check the balance of the scoring at a glance.

### 6.6 Preview

`FormPreview` renders title, description, instructions and pages. ⚠ It is a **separate** renderer from the live form, so features have to be added in both places. In your implementation, the preview should mount the **same renderer component** in a read-only "preview" mode (Section 17).

---

## 7. The renderer (end-user UI)

### 7.1 Load sequence

1. Fetch owner details including `formConfig`. If the form is not available, show an error and go back.
2. If the respondent has already applied (the server sets `hasApplied` for a non-draft submission), redirect.
3. **Restore the draft** if one exists: `formData`, the current page and last-saved time, with a toast.
4. **Profile auto-fill:** `buildProfileAutoFillUpdates(pages, profileUser, currentData)` writes mapped values only into **empty** keys, so it never overwrites the draft or the user's own input (10.3).
5. Renewal mode (`?renew=<parentId>`): load the renewal config, **prefill from the parent submission's `formData`** (this only lines up where field ids match), then apply profile auto-fill.

### 7.2 Screens

- **Instructions gate:** when `instructions.length > 0`, show the numbered list sorted by `order`, with "I Understand — Continue to Form" and "Download Blank Form (PDF)".
- **Wizard:** a header with progress `(currentPage + 1) / pages.length`. The card title is the page title and its description is the page description. `profile_photo` fields render in the card header (top right); other fields render in order in the body.
- **Navigation:** *Next* validates **only the current page** and blocks with a toast on errors. *Previous* is free. The last page shows a **terms checkbox** and *Submit* instead of *Next*.
- **Draft:** a "Save Draft" button, plus **autosave every 30 s** when the data changed since the last save (JSON string compare). A 404 on update (the draft was deleted) creates a new draft.

### 7.3 `renderField(field)`, one case per type

```tsx
const key = `field_${field.id}`;
if (!field.enabled) return null;
switch (field.type) {
  case 'text': case 'email': case 'phone': case 'number': case 'url':
    return <Input type={field.type === 'phone' ? 'tel' : field.type} … />;
  case 'textarea':            return <Textarea rows={3} … />;
  case 'select': case 'dropdown':
    return <Select>{options.filter(o => o !== '').map(o => <SelectItem value={o}>{o}</SelectItem>)}</Select>;
  case 'yesno':               return <Select>Yes / No</Select>;              // stores "Yes" | "No"
  case 'multiselect':         return <CheckboxList value={string[]} />;
  case 'radio':               return <RadioGroup />;
  case 'checkbox':            return <Checkbox checked={!!value} />;           // stores boolean
  case 'date': case 'datetime': return <Input type={datetime ? 'datetime-local' : 'date'} />;
  case 'time':                return <Input type="time" />;
  case 'file':                return <FileInput onChange={uploadNowThenStoreUrl} />;
  case 'row': case 'column':  return <TableField />;                         // 7.4
  case 'auto_sum':            return <Input readOnly value={computeAutoSum(field, config, formData)} />;
  case 'title':               return <h3>{field.label}</h3>;                 // + helpText
  case 'html':                return <div dangerouslySetInnerHTML={{ __html: field.placeholder || field.label }} />;
  case 'group': case 'page':  return null;
  default:                    return <Input type="text" />;                  // unknown types degrade to text
}
```

Every input shows a label with a red `*` when required, then help text, then the error text. Changing a value clears that field's error.

**File upload:** on change, upload to `/upload/single` with `folder=forms/beneficiary/<fieldId>`, show "Uploading…", store the returned URL, and show a link to the file. `profile_photo` accepts only `image/jpeg,image/png`, because the PDF can embed only those formats.

### 7.4 Table (row/column) field

- Data: `tableData: string[][]` sized to the row-meta length, with `colCount = field.columns || 2`.
- **Row duplication:** every row has a "duplicate" button that inserts an empty row after it, with meta `{ sourceRow, duplicateIndex: max + 1 }`. Duplicated rows can be deleted; original rows cannot. Both `field_<id>` and `field_<id>__rowMeta` are updated.
- Row label = `rowTitles[sourceRow] || "Row n"`, with `" (k)"` appended for copies. The label column is shown when any row has a title **or** a totals row is active.
- Number columns use `type=number` and are validated as numeric.
- **Totals** come from `computeTableTotals` on every render (10.2) and are never stored: a bottom row of column sums, a right column of row sums, and the grand total in the corner cell.
- Mobile layout: each row becomes a card.

### 7.5 Submit

```ts
if (!validateCurrentSection() || !agreedToTerms) return;
await submit({ schemeId, formData: applyAutoSums(formData, config), documents: [] });
// success screen with the submission number; stop the autosave timer
```

---

## 8. Validation

### 8.1 Client-side rules (current implementation)

`validateField(field, value)` runs for every **enabled** field on the current page:

| Type | Rule |
|---|---|
| `title`, `html`, `group`, `page`, `auto_sum` | skipped |
| `checkbox` | required → must be truthy |
| `file`, `profile_photo` | required → value must be a string starting with `http` (upload finished) |
| `row` / `column` | required → at least one non-empty cell; every **number** column cell must be empty or numeric (commas allowed) → "`<column>` accepts numbers only" |
| everything else | required → non-empty after `toString().trim()` (an empty array counts as empty); optional and empty → valid |
| `email` | `^[^\s@]+@[^\s@]+\.[^\s@]+$` |
| `phone` | `^[+]?[0-9]{10,15}$` after removing spaces |
| `number` | `isNaN` → invalid; `< validation.min`; `> validation.max` |
| `text`, `textarea` | `minLength`, `maxLength` |
| any | `validation.pattern` → `new RegExp(pattern).test(value)` |

`validation.customMessage`, when set, **replaces** every non-required error message for that field.

> ⚠ Bug to avoid: the code checks `if (field.validation?.min && value < min)`, which skips the check when `min` is `0`. Use `min !== undefined`.

### 8.2 Server-side rules

Only the form *definition* is validated (the pre-save hook, 4.7). Submitted *answers* are not. A new implementation should run the **same validator on the server** inside the submit and admin-edit endpoints, honour conditional visibility (hidden fields are not required, and their answers are stripped), and reject unknown option values.

---

## 9. Conditional logic

**Model:** `field.conditionalLogic = { field: <dependency id>, operator, value, action }`.

**Reference evaluator.** This is the most complete version in the codebase, from the admin-report fill page:

```ts
function isFieldVisible(field: FormField, formData: Record<string, any>): boolean {
  if (!field.conditionalLogic?.field) return true;
  const dep = String(formData[`field_${field.conditionalLogic.field}`] ?? '');
  const v = field.conditionalLogic.value ?? '';
  let match: boolean;
  switch (field.conditionalLogic.operator) {
    case 'equals':        match = dep === v; break;
    case 'not_equals':    match = dep !== v; break;
    case 'contains':      match = dep.includes(v); break;
    case 'not_contains':  match = !dep.includes(v); break;
    case 'greater_than':  match = Number(dep) > Number(v); break;
    case 'less_than':     match = Number(dep) < Number(v); break;
    case 'is_empty':      match = !dep; break;
    case 'is_not_empty':  match = !!dep; break;
    default:              match = true;
  }
  const action = field.conditionalLogic.action || 'show';
  return action === 'hide' ? !match : match;      // 'require' / 'optional' behave like 'show' here
}
// used for BOTH rendering and validation: hidden fields are skipped
```

**What is actually implemented in People ERP** ⚠ (do not copy the gaps):
- The schema supports 8 operators and 4 actions, plus page-level conditions.
- The builder offers only *Equals* and *Not Equals*, and saves the latter as **`notEquals`**, which the schema enum (`not_equals`) rejects.
- The scheme application renderer **does not evaluate** conditions; only the admin-report renderer does. The server never evaluates them, and page-level conditions are unused.

For your implementation:
- Put the evaluator in shared code.
- Use it in the renderer (visibility), the client validator, the **server validator**, the read-only view (optional: hide answers of now-hidden fields), and the PDF.
- Support `require` / `optional` by computing an "effective required" flag.
- Protect against cycles. The simple rule is that a field may depend only on fields that come **earlier** in the form.
- In the builder, choose the operator list from the dependency's type, and for choice dependencies offer a value dropdown instead of free text.

---

## 10. Computed and pre-filled values

### 10.1 Auto-sum field

- Config: `sumFields: number[]`, the ids of `number` fields on any page.
- Value: the sum of the source answers. Blank or invalid answers count as 0, commas are tolerated, and floating-point noise is tidied (`0.1 + 0.2 → 0.3`).
- **Recalculated** on render (client), on submit (client and server), on admin edit and create (server), inside scoring, and in the PDF. Display views also recompute, so old submissions show the total of a field that was added later.
- Scored like `number`.

```ts
const SUMMABLE_TYPES = ['number'];
const allFields = (cfg) => (cfg?.pages || []).flatMap(p => [...(p.fields || []), ...(p.sections || []).flatMap(s => s.fields || [])]);
const isSummable = (f) => SUMMABLE_TYPES.includes(f.type) && f.enabled !== false;

export function getSumSources(field, cfg) {
  const ids = new Set(field.sumFields || []);
  return allFields(cfg).filter(f => ids.has(f.id) && isSummable(f));   // stale ids are skipped
}
export function computeAutoSum(field, cfg, formData) {
  return tidy(getSumSources(field, cfg).reduce((s, f) => s + parseCellNumber(formData?.[`field_${f.id}`]), 0));
}
export function applyAutoSums(formData, cfg) {
  const sums = allFields(cfg).filter(f => f.type === 'auto_sum' && f.enabled !== false);
  if (!formData || typeof formData !== 'object' || sums.length === 0) return formData;
  const next = { ...formData };
  for (const f of sums) next[`field_${f.id}`] = computeAutoSum(f, cfg, formData);
  return next;
}
```

### 10.2 Table auto-totals

```ts
export const getColumnType = (field, c) => field.columnTypes?.[c] === 'number' ? 'number' : 'text';
export const isNumberTable = (field) =>
  Array.from({ length: field.columns || 2 }, (_, c) => getColumnType(field, c)).every(t => t === 'number');

/** Labels of the active totals, or null. Saved settings are ignored (not deleted) unless every column is a number. */
export function getActiveTotals(field) {
  if (!field?.autoTotals || !isNumberTable(field)) return null;
  const { row, column } = field.autoTotals;
  const rowLabel = row?.enabled ? (row.label?.trim() || 'SUM') : null;
  const columnLabel = column?.enabled ? (column.label?.trim() || 'Total') : null;
  return rowLabel === null && columnLabel === null ? null : { rowLabel, columnLabel };
}

export function parseCellNumber(v) {                 // blank / non-numeric → 0
  if (v === null || v === undefined) return 0;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}
export const tidy = (n) => parseFloat(n.toFixed(8));

export function computeTableTotals(table, configuredColumns, displayedColumns = configuredColumns) {
  const rowTotals = table.map(row =>
    tidy(Array.from({ length: configuredColumns }, (_, c) => parseCellNumber(row?.[c])).reduce((a, b) => a + b, 0)));
  const columnTotals = Array.from({ length: displayedColumns }, (_, c) =>
    c < configuredColumns ? tidy(table.reduce((s, row) => s + parseCellNumber(row?.[c]), 0)) : null);
  return { columnTotals, rowTotals, grandTotal: tidy(rowTotals.reduce((a, b) => a + b, 0)) };
}
```

People ERP renders table totals in about eight places: builder preview, form preview, respondent form (desktop and mobile), detail modal, data view, edit modal, admin-report fill and PDF. That is why a single shared table component matters.

### 10.3 Profile auto-fill

This is an **explicit mapping only.** An earlier version guessed from labels, and that produced wrong matches such as "Name of the Course" being filled with the applicant's name.

Source registry. Each source declares which field types it can fill:

```ts
const TEXTUAL = ['text', 'textarea'];
const CHOICE  = ['select', 'dropdown', 'radio'];
export const PROFILE_SOURCES = [
  { value: 'name',        label: 'Full Name',     group: 'Identity', fieldTypes: [...TEXTUAL] },
  { value: 'phone',       label: 'Phone Number',  group: 'Identity', fieldTypes: ['phone', 'number', ...TEXTUAL] },
  { value: 'email',       label: 'Email Address', group: 'Identity', fieldTypes: ['email', ...TEXTUAL] },
  { value: 'gender',      label: 'Gender',        group: 'Personal', fieldTypes: [...CHOICE, ...TEXTUAL] },
  { value: 'dateOfBirth', label: 'Date of Birth', group: 'Personal', fieldTypes: ['date', 'datetime', 'text'] },
  { value: 'age',         label: 'Age (calculated from Date of Birth)', group: 'Personal', fieldTypes: ['number', 'text'] },
  { value: 'district', … }, { value: 'area', … }, { value: 'unit', … }, { value: 'state', … },
  { value: 'street', … }, { value: 'pincode', … }, { value: 'fullAddress', … },
  { value: 'emergencyContactName', … }, { value: 'emergencyContactPhone', … }, { value: 'emergencyContactRelation', … },
];
export const supportsProfileAutoFill = (type) => PROFILE_SOURCES.some(s => s.fieldTypes.includes(type));
```

Resolution rules:
- `resolveProfileValue(source, user)` reads the profile. It formats dates as `YYYY-MM-DD`, computes `age` from the date of birth, prefers populated location names, and joins `fullAddress` from its parts.
- For **option fields**, the value is **snapped to the matching option** case-insensitively (the profile stores "male", the option is "Male"). If nothing matches, the raw value is used.
- `buildProfileAutoFillUpdates(pages, user, currentData)` fills **only empty keys**, so drafts and user edits win.
- The field stays **editable**. If the profile has no data, the field stays empty.
- The server validates `autoFill.source` against the same list, kept in a shared constants file.

> ⚠ The renderer still has one label heuristic: changing a field whose label looks like "Date of Birth" (English or Malayalam) writes the computed age into a field labelled "Age". Replace it with explicit configuration, for example a `computedFrom: { fieldId, fn: 'age' }` on the age field.

---

## 11. Scoring engine

### 11.1 Configuration

- **Form level** (`scoringConfig`): `enabled`, `minimumThreshold` as a percentage, `autoRejectBelowThreshold`, `showScoreToAdmin`.
- **Field level** (`field.scoring`): `enabled`, `maxPoints` (the cap), and `scoringRules[] { condition, value, value2?, points }`.
- A field counts only if scoring is enabled **and** `maxPoints > 0`. Non-scorable types: `title, html, page, group, row, column, profile_photo`.

### 11.2 Conditions offered per type (builder)

| Type | Conditions |
|---|---|
| number, auto_sum | greater_than, less_than, between, equals |
| text | is_not_empty, equals, contains |
| textarea | is_not_empty, contains |
| email, phone, url, time | is_not_empty |
| select, dropdown, radio | equals ("Option is"). The UI shows **one points input per option**. |
| yesno | equals. The UI shows **Yes / No** points inputs (rule values `yes` / `no`). |
| multiselect | includes. The UI shows **one points input per option**. |
| checkbox | equals. The UI shows **Checked / Unchecked** inputs (rule values `true` / `false`). |
| date, datetime | before, after, between |
| file | is_uploaded |

For number and date rules, the value inputs switch to `type=number` or `type=date`. `between` shows *From* and *To* inputs. `is_not_empty` and `is_uploaded` need no value.

### 11.3 Evaluation semantics

| Type | Semantics |
|---|---|
| **number, auto_sum** | **Every matching rule adds its points**, then the total is capped at `maxPoints`. `between` is **inclusive on both ends**. |
| select, dropdown, radio | First rule whose `value` equals the trimmed answer. |
| yesno | Answer is Yes if it is `yes`, `true` or `1`; the first matching yes/no rule wins. |
| multiselect | Sum of the points of every selected option that has a rule, capped. |
| checkbox | Answer is checked if it is `true`, `"true"`, `"on"`, `"1"` or `"yes"`; first matching rule wins. |
| text family | First match: `is_not_empty`, `equals` (exact), `contains` (case-insensitive). |
| date, datetime | First match: `before`, `after`, `between` (inclusive), `equals` (date part only). |
| time | `is_not_empty` or exact `equals`. |
| file | `is_uploaded` when the value is truthy. |
| empty answer (any type) | 0 points, unless an `equals ''` rule exists. |

```js
function calculateApplicationScore(formData, formConfig) {
  const empty = { totalPoints: 0, maxPoints: 0, percentage: 0, fieldScores: [], meetsThreshold: true,
                  threshold: 0, autoRejected: false, calculatedAt: new Date() };
  if (!formData || !formConfig?.pages) return empty;
  if (!formConfig.pages.some(p => p.fields?.some(f => f.scoring?.enabled && f.scoring?.maxPoints > 0))) return empty;

  formData = applyAutoSums(formData, formConfig);          // score totals on recomputed values
  let earned = 0, max = 0; const fieldScores = [];
  for (const page of formConfig.pages) for (const field of page.fields || []) {
    if (NON_SCORABLE_TYPES.includes(field.type) || !field.scoring?.enabled || !(field.scoring.maxPoints > 0)) continue;
    const value = formData[`field_${field.id}`];
    const { earnedPoints, appliedRule } = evaluateField(value, field);
    const capped = Math.min(earnedPoints, field.scoring.maxPoints);
    fieldScores.push({ fieldId: field.id, fieldLabel: field.label, earnedPoints: capped,
                       maxPoints: field.scoring.maxPoints, appliedRule, answerValue: value });
    earned += capped; max += field.scoring.maxPoints;
  }
  const percentage = max > 0 ? Math.round((earned / max) * 10000) / 100 : 0;
  const sc = formConfig.scoringConfig || {};
  const threshold = sc.enabled ? (sc.minimumThreshold || 0) : 0;
  const meetsThreshold = threshold === 0 || percentage >= threshold;
  const autoRejected = !!(sc.enabled && sc.autoRejectBelowThreshold && !meetsThreshold);
  return { totalPoints: earned, maxPoints: max, percentage, fieldScores, meetsThreshold, threshold,
           autoRejected, calculatedAt: new Date() };
}
```

`appliedRule` is a human-readable string such as `"75 - 89.99"`, `"Selected: Rented"`, `"No matching rule"` or `"No value provided"`. Reviewers see it beside each field's points.

### 11.4 Pitfalls with scoring bands

1. **Overlapping number bands double-count**, because number rules accumulate. With `between 85–90 → 7` and `between 90–94 → 9`, an answer of exactly 90 gets 16, capped at max. **Bands must never overlap.**
2. **Integer bands leave decimal gaps.** `between 85–89` and `between 90–94` give **0** for 89.5. Write upper bounds as `89.99`. Better, use half-open ranges (`>= a && < b`) in a new implementation, or validate in the builder that bands are contiguous and do not overlap.

### 11.5 Score is a snapshot, so re-score on rule change

```js
// Fingerprint of everything that affects scoring; cosmetic edits do not trigger a re-score
function scoringSignature(config) {
  if (!config) return null;
  return JSON.stringify({
    scoringConfig: config.scoringConfig || null,
    fields: (config.pages || []).flatMap(p => (p.fields || []).map(f => ({
      id: f.id, type: f.type, scoring: f.scoring || null,
      sumFields: f.type === 'auto_sum' && f.scoring?.enabled ? (f.sumFields || []) : undefined,
    }))),
  });
}

async function rescoreApplicationsForScheme(scheme, config) {
  const cursor = Application.find({ scheme: scheme._id, franchise: scheme.franchise, formData: { $exists: true, $ne: null } },
                                  { formData: 1 }).lean().cursor({ batchSize: 25 });
  let ops = [], count = 0;
  const flush = async () => { if (ops.length) { await Application.bulkWrite(ops); count += ops.length; ops = []; } };
  for (let app = await cursor.next(); app; app = await cursor.next()) {
    ops.push({ updateOne: { filter: { _id: app._id },
                            update: { $set: { eligibilityScore: calculateApplicationScore(app.formData, config) } } } });
    if (ops.length >= 50) await flush();
  }
  await flush();
  return count;
}
```

- A re-score **never changes status**. A rule correction is an admin action, not a new submission, so `autoRejected` is stored but not acted on. Only a fresh submit auto-rejects.
- It runs **inside the save request**. That is about 20 s for 181 heavy submissions in People ERP. For large volumes, move it to a background job and report progress.
- Renewal-form saves do not re-score.
- Single re-score endpoint: `POST /api/applications/:id/recalculate-score`.

---

## 12. Duplicate detection

- Config: `duplicateDetection[] = { fieldId, fieldType: phone|aadhaar|ration_card|custom, fieldLabel, enabled }`. ⚠ There is no builder UI for it in People ERP; it is set in data only.
- It runs **after** the submission is saved, fire-and-forget, so it never blocks or rejects. For each enabled check with a non-empty answer, it finds other submissions of the **same owner and tenant** where `formData.field_<id>` equals the trimmed answer. Matches go into `duplicateInfo.matchedFields[]` with the matching submission ids; otherwise `isDuplicate: false`.
- Reviewers see a "possible duplicate" flag at each review stage.
- Improvements:
  - normalise values before comparing (digits only for phone and ID numbers);
  - add a sparse index on the checked paths if volume grows;
  - optionally back-link the earlier submission too (currently only the new one is flagged).

---

## 13. Consuming answers: view, edit, PDF

### 13.1 Read-only view (`ApplicationFormDataView`, detail modal)

- First run `applyAutoSums(submitted, config)`, so totals are always current.
- Group the answers by **config page** (the page title is the section heading). For each enabled, non-layout field, look up `formData["field_" + id]`.
- Map a key back to a field by parsing the number out of `field_(\d+)`.
- Put **leftover keys** (answers whose field was deleted, or unknown keys) in an **"Other Details"** section with a humanised label (`field_12` → "Field 12"). Skip `_id`, `__v`, `id`, `*__rowMeta` and photo keys.
- Format values by type:
  - arrays → comma-joined (tables → a grid with totals);
  - booleans → Yes/No;
  - dates → "28 August 2026" (read date-only strings as calendar dates, not UTC instants);
  - file URLs → a link with the original filename (strip the `<timestamp>-` prefix);
  - the profile photo → a passport box at the top right.

### 13.2 Admin edit (`ApplicationEditModal`)

Staff edit the answers with the same field types. The server re-applies `applyAutoSums` on admin edit and admin create.

### 13.3 PDF (`applicationPdfService`, PDFKit)

- **Filled** and **blank** variants share one layout. Every download route (admin and respondent) uses the same service.
- Page 1 has a compact header band (logo, form title, submission summary) and the **profile photo box** at the top right. The title and first grid rows are narrowed beside the photo. The photo is fetched server-side with an 8 s timeout and a 4 MB cap, PNG/JPEG only.
- **One section per config page** (heading = page title):
  - Short values are paired two per row (`label | value | label | value`).
  - A long value or a textarea spans the full row.
  - Tables render as a matrix with totals. The blank form prints empty total boxes.
  - Files are collected into a "Documents" table.
- Field order within a page follows **submitted-data key order first**, then configured fields that have no value.
- Unclaimed keys go into **"Other Details"**, as in the on-screen view.
- The blank form marks required fields with `*` and gives textareas taller rows.
- Mixed-script support: text is split by script (Latin vs Malayalam) and drawn with the right font.

---

## 14. Querying answers: filters and CSV export

Filtering works only when **one owner is selected**, because field ids are per form. The endpoint `GET /applications/filter-fields?scheme=` returns `{ fields, questions }`.

### 14.1 Quick filters

Enabled `select`/`dropdown` fields with `filterable: true` and at least one option each become a combobox on the listing. The listing sends them as `formFilters={"field_5":"Female"}`. The server keeps only keys that are filterable for that owner and values that are one of the field's options, then adds `{ "formData.field_5": "Female" }`.

### 14.2 Advanced question rules

Every enabled answerable field is a "question", with no flag needed. The listing sends `formRules={"match":"all"|"any","rules":[{key,op,values?,value?,value2?}]}`, capped at 20 rules. **Each rule is validated against the owner's own questions**, so arbitrary `formData` paths cannot be queried, and invalid rules are silently dropped.

```js
const QUESTION_KINDS = { select:'choice', dropdown:'choice', radio:'choice', yesno:'choice',
  checkbox:'boolean', multiselect:'multi', number:'number', auto_sum:'number', date:'date',
  text:'text', textarea:'text', email:'text', phone:'text', url:'text' };

const OPS_BY_KIND = {
  choice:  ['in', 'nin', 'empty', 'not_empty'],
  multi:   ['in', 'nin', 'empty', 'not_empty'],
  boolean: ['checked', 'unchecked'],
  number:  ['eq', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'not_empty'],
  date:    ['on', 'before', 'after', 'between', 'empty', 'not_empty'],
  text:    ['contains', 'equals', 'empty', 'not_empty'],
};
const EMPTY_ANSWERS = [null, '', []];
const CHECKED_ANSWERS = [true, 'true', 'Yes', 'yes'];
```

How each kind is matched:
- **choice / multi**: values must be options of the field. Matching is a case- and space-insensitive anchored regex `^\s*<escaped>\s*$` (`$in` / `$nin`). An array answer (multiselect) matches when any element matches.
- **boolean**: `$in` / `$nin` against `CHECKED_ANSWERS`.
- **number**: answers are stored as numbers *or* strings like `"25,000"`, so the comparison uses `$expr` with `$convert` (to string, trim, remove commas, to double, `onError: null`). There is an explicit `!= null` guard, because null sorts below numbers. `between` normalises min and max.
- **date**: answers are `YYYY-MM-DD` strings, compared lexically. `before` also excludes `''`.
- **text**: `equals` is an anchored case-insensitive regex; `contains` is an escaped substring regex. Input is capped at 200 characters.
- Combination: one rule → the condition itself; several → `$and` or `$or` according to `match`.

### 14.3 CSV export

List and export share **one query builder**, so an export contains exactly the listed rows. With `includeAnswers=true`, the export adds one column per question (header = label, accessor = `formData.field_<id>`): booleans become Yes/No and multiselect values are joined. Only the needed `formData.field_*` paths are selected, which keeps base64 out of the export.

---

## 15. Multiple forms per owner, publishing, versioning

- **Form kinds:** a main form plus an optional **renewal form** (`isRenewalForm: true`, `parentFormConfiguration` → main), unique per `(owner, kind, tenant)`. The builder toggles between them with `&renewal=true`. The renewal form is used to re-apply in a later cycle, prefilled from the parent submission. Model this generally as `formKind: string`, so other kinds (feedback, report) can be added without schema changes.
- **Enabled vs published:** `enabled` is what the respondent API checks. `isPublished` / `publishedAt` exist and the builder has a Publish action, but the respondent endpoints **do not check** it.
- **Version:** an integer bumped on every save. Submissions **do not record** which version they were filled against, and the old version is not kept.
- **Duplicate to another owner:** a deep copy with `_id` reset, a new title and description, version 1, unpublished and zeroed analytics. It refuses if the target owner already has a form.
- **Export JSON:** downloads `{ title, description, scheme, enabled, emailNotifications, pages }`. There is no import in People ERP; consider adding one.
- **Reuse in another module:** admin monthly reports use a parallel `AdminReportFormConfig` model with a mirrored field schema, plus the same `FormCanvas` and `FieldEditor`. The mirrored schema caused drift; share one field sub-schema instead.
- **Multi-tenancy:** every config and submission carries a tenant (`franchise`) id. A plugin scopes queries, and every controller query filters on the tenant explicitly.
- **Permissions:**
  - the builder page needs `schemes.create`, `schemes.manage` or `schemes.update.assigned`;
  - write endpoints are limited to senior roles;
  - read is open to anyone who can see the owner's submissions.

---

## 16. Lessons learned: what to do better

These are real defects or friction points found in People ERP. Fix them by design in the new project.

| # | Problem in People ERP | Consequence | Do this instead |
|---|---|---|---|
| 1 | **Field ids are `max + 1`**, so deleting the last field and adding another **reuses its id**. | Old answers under `field_N` are shown under the new field's label, and references in sum, condition and duplicate configs point at the wrong field. | Keep a monotonic `nextFieldId` on the form document that never decreases, or use string ids (`nanoid`) for keys. |
| 2 | **Conditional logic is half-built.** The builder writes `notEquals` while the schema enum says `not_equals`; the main renderer ignores conditions; the server never evaluates them; page conditions are unused. | The feature looks configurable but does nothing, or the save fails. | One shared evaluator used by the renderer, client and server validation, the view and the PDF. Type-aware operators. Dependencies only on earlier fields. |
| 3 | **No server-side answer validation.** | A crafted request can skip required fields, send invalid options or break patterns. | Run the shared validator in submit and admin-edit. Strip answers of hidden fields and unknown keys. |
| 4 | **Options are plain display strings**, and new choice fields are seeded as `{label, value}` objects while the schema stores `string[]`. | Renaming an option orphans old answers, scoring rules and filters. The shapes are inconsistent. | `options: { value: string /* stable */, label: string }[]`. Store `value`, display `label`. Pick one shape everywhere. |
| 5 | **No version snapshot on submissions.** | Editing labels or options or deleting fields rewrites how old submissions display. Scoring a re-score against the new config is intended, but displaying old data against the new config is not. | Publishing creates an immutable `FormVersion` (or embeds a snapshot), and each submission stores `formVersionId`. Display and PDF use that version. |
| 6 | **About 7 renderers each have their own `switch(type)`**: respondent form, preview, admin-report fill, edit modal, detail modal, data view and PDF. | Every new type or feature (table totals, auto-sum, photo) had to be added in about 8 places, and some were missed. | A **field-type registry** (Section 17) with one renderer used in fill, preview, edit and read-only modes. |
| 7 | **Pure logic is mirrored by hand** between client `.ts` and server `.js` (autoSum, tableTotals, profile sources), and the **field schema is mirrored** across two models. | Drift and "keep in sync" comments. | A shared package (monorepo workspace) for types, validators and computations, and one field sub-schema module. |
| 8 | `isPublished` is not enforced, and the respondent form lookup does not filter by form kind. | Unpublished forms can be live, and the main or renewal form could be served by accident. | Gate the respondent API on `published && enabled`, and always filter by `formKind`. |
| 9 | **Whole-document PUT with no concurrency check** (the version increments but is not compared). | Two admins editing means the last one silently overwrites the other. | Send the `version` with the PUT and return **409** when it is stale. Or edit a draft config and publish it. |
| 10 | **Files stored as base64 inside answers** (older data). | Documents of 0.4 to 1.5 MB made lists and dashboards time out. | Upload first and store `{ url, name, mime, size }`. Exclude `formData` from every list query. |
| 11 | **Label heuristics** (the date of birth to age auto-calc by label text) and the earlier label-guessing auto-fill. | Wrong fields got filled. | Explicit configuration only (`autoFill.source`, `computedFrom`). |
| 12 | **Scoring bands are inclusive on both ends and number rules accumulate.** | Double-counting and dead zones. | Half-open ranges, plus builder validation that bands neither overlap nor leave gaps. |
| 13 | **`checkbox` means two things**: one boolean in the respondent form, a multi-option list in the admin-report form, and the builder lets you add options to it. | Ambiguous answers. | A `checkbox` type (single boolean) and a separate `checkbox_group` type (string array). |
| 14 | **Types in the enum but not usable end to end** (`html`, `group`, `page`, `url`, `password`, `time`, `datetime`, `yesno`, `dropdown`), and unused config (`theme`, most of `submissionSettings`, `analytics`, page conditions). Duplicate detection has no UI. | Dead code paths and confusion. | Ship only types and settings that work in every consumer. Add more through the registry. |
| 15 | `columns` defaults to `12`, a leftover from a grid-width meaning, while tables assume `2`. | Confusing defaults. | Name it after what it means (`tableColumns`) and set defaults per type in the registry. |
| 16 | `validation.min` / `max` checks use truthiness. | `min: 0` is ignored. | Use `!== undefined` checks. |
| 17 | The re-score runs synchronously in the save request. | Slow saves on large owners. | A background job with progress, triggered only when the scoring signature changes. |

---

## 17. Recommended design for a new implementation

### 17.1 Field-type registry (the key abstraction)

Define every type once, and have every consumer use the registry:

```ts
interface FieldTypeDefinition<TValue = unknown> {
  type: FieldType;
  label: string; icon: IconComponent; category: 'input' | 'choice' | 'upload' | 'structured' | 'computed' | 'layout';
  hasAnswer: boolean;                                   // false for layout
  defaults(): Partial<FormField>;                       // initial config when added
  editorPanels: ('placeholder' | 'options' | 'validation' | 'table' | 'sumSources' | 'conditional' | 'scoring' | 'autoFill' | 'filterable')[];
  Input: React.FC<FieldInputProps<TValue>>;             // fill + edit modes
  Display: React.FC<{ field: FormField; value: TValue }>; // read-only view
  emptyValue: TValue;
  isEmpty(value: TValue): boolean;
  validate(field: FormField, value: TValue): string | null;  // shared client/server
  normalize?(value: unknown): TValue;                  // e.g. "25,000" → 25000
  toText(field: FormField, value: TValue): string;     // CSV / PDF / search
  scoring?: { conditions: ScoringCondition[]; accumulate: boolean };
  filterKind?: 'choice' | 'multi' | 'boolean' | 'number' | 'date' | 'text';
  autoFillSources?: ProfileSource[];
  computed?: (field: FormField, form: FormDefinition, answers: Answers) => TValue; // auto_sum etc.
}
export const FIELD_TYPES: Record<FieldType, FieldTypeDefinition> = { … };
```

The builder palette, the editor panels, the renderer, the validator, the scorer, the filters, the export and the PDF all read from `FIELD_TYPES`. Adding a type means writing **one file**.

### 17.2 Suggested data-model changes

```ts
interface FormDefinition {
  id: string; ownerType: string; ownerId: string; formKind: 'main' | 'renewal' | string; tenantId?: string;
  title: string; description?: string;
  status: 'draft' | 'published' | 'archived';
  draftVersion: FormVersionContent;            // what the builder edits
  publishedVersionId?: string;                 // what respondents fill
  nextFieldId: number;                         // monotonic, never reused
  revision: number;                            // optimistic concurrency for builder saves
}
interface FormVersion { id: string; formId: string; number: number; content: FormVersionContent; publishedAt: Date; publishedBy: string }
interface FormVersionContent { pages: FormPage[]; instructions: Instruction[]; scoringConfig: ScoringConfig; duplicateDetection: DuplicateCheck[] }
interface Submission { id: string; formId: string; formVersionId: string; answers: Record<string, unknown>; computed: {...}; score?: ScoreSnapshot; status: string; … }
// options: { value, label }[]  ·  stable field keys  ·  files: { url, name, mime, size }
```

### 17.3 Server pipeline (submit and admin edit)

```
load published version → strip unknown keys → evaluate conditions (visible set)
→ drop answers of hidden fields → normalize values by type → validate each visible field (shared)
→ recompute computed fields (auto-sum) → score (if enabled) → persist (status, snapshot)
→ async: duplicate checks, notifications
```

### 17.4 Builder UX keepers (these worked well)

- A compact field card with the header always visible and advanced panels collapsed.
- An inline "Add field" popover **between** fields, not just at the end.
- Page tabs with drag-to-reorder. Move fields up and down with arrows; add drag-and-drop if you like.
- Option-based scoring generated per option (one points input per option, Yes/No or Checked/Unchecked).
- A scoring overview with weights. A re-score count toast after saving.
- A table editor where you click a header to rename it, with per-column types and a totals toggle that appears only when valid.
- Auto-sum source checklist grouped by page, with a live formula preview.
- Auto-fill source dropdown filtered by field type, grouped, with an explanation of the behaviour.
- Preview in desktop and mobile widths. A dirty indicator. Publish disabled while there are unsaved changes.

---

## 18. Phased build plan with acceptance checks

| Phase | Scope | Done when |
|---|---|---|
| **1. Contract** | Shared package: TypeScript types, `FIELD_TYPES` registry skeleton, structural validator (unique ids, labels, options), `nextFieldId`. DB model with unique `(owner, kind, tenant)`. | Unit tests: invalid definitions are rejected; ids are never reused after a delete. |
| **2. Builder MVP** | Page tabs (add, rename, delete, reorder), field cards (label, type, required, enabled, placeholder, help, options), insert between fields, move, delete, Save (PUT with `revision` → 409 on a stale save), load. | Build a 2-page form, reload, and get it back identical. A concurrent stale save returns 409. |
| **3. Renderer MVP** | Wizard, per-page validation (shared validator), file upload to storage (URL only), submit endpoint with **server validation**, success screen. | A required field missing on the server is rejected even when the client is bypassed (test it with curl). |
| **4. Drafts and instructions** | Draft = submission in `draft` status; manual save and autosave (30 s, only when changed); resume; instructions gate. | Kill the tab mid-form, reopen, and continue from the same page with the same answers. |
| **5. Versioning and publish** | Draft vs published versions; submissions store `formVersionId`; view and PDF read the submission's version. | Rename a label after a submission exists: the old submission still shows the old label. |
| **6. Conditional logic** | Shared evaluator; type-aware builder UI; server strips hidden answers; earlier-fields-only rule. | A hidden required field does not block submit, and its stale answer is removed on the server. |
| **7. Structured and computed** | Table field (column types, row duplication, totals), auto-sum (server recompute), profile auto-fill (explicit mapping, snap to options). | A tampered auto-sum in the request is overwritten on the server. Totals are never stored. |
| **8. Scoring** | Field rules plus form threshold; snapshot on submit; signature-based background re-score; band validation in the builder. | Changing a band re-scores existing submissions (status unchanged). A label-only edit does not trigger a re-score. |
| **9. Consumption** | Read-only view (by page, "Other Details" catch-all), admin edit (server recompute), PDF (filled and blank). | The view, edit form and PDF all render every supported type from the registry with no per-consumer switch. |
| **10. Querying** | Quick filters (`filterable`), advanced rules (validated against the form's questions), CSV with answer columns, list queries exclude answers. | A filter on a numeric string answer (`"25,000"`) works; exported rows equal the listed rows. |
| **11. Extras** | Duplicate detection (normalised values, builder UI), duplicate a form to another owner, JSON import/export, analytics. | Two submissions with the same phone (different formatting) are flagged. |

---

## 19. Source file map (People ERP)

Use these files to look up a detail in the original implementation.

| Concern | File |
|---|---|
| Form definition model, pre/post-save hooks, default template | `api/src/models/FormConfiguration.js` |
| Mirrored model for admin-report forms | `api/src/models/AdminReportFormConfig.js` |
| Form-config controller (get / upsert / re-score / publish / duplicate / renewal) | `api/src/controllers/formConfigurationController.js` |
| Routes (form-config GET/PUT under schemes; publish, analytics, duplicate, renewal) | `api/src/routes/schemeRoutes.js`, `api/src/routes/formConfigurationRoutes.js` |
| Respondent: scheme details with formConfig, drafts, submit, renewal | `api/src/controllers/beneficiaryApplicationController.js` |
| Admin create and edit of submissions | `api/src/controllers/applicationController.js` |
| Submission model (`formData`, `eligibilityScore`, `duplicateInfo`, `draftMetadata`) | `api/src/models/Application.js` |
| Scoring engine | `api/src/utils/scoringEngine.js` |
| Auto-sum (server / client) | `api/src/utils/autoSum.js` / `erp/src/lib/autoSum.ts` |
| Table totals (server / client) | `api/src/utils/tableTotals.js` / `erp/src/lib/tableTotals.ts` |
| Profile auto-fill sources (server / client) | `api/src/constants/profileAutoFill.js` / `erp/src/lib/profileAutoFill.ts` |
| Answer filters and export columns | `api/src/utils/formDataFilter.js`, `api/src/utils/applicationQueryFilter.js` |
| PDF (filled and blank) | `api/src/services/applicationPdfService.js` |
| Builder page | `erp/src/pages/FormBuilder.tsx` |
| Builder canvas / field card / type picker | `erp/src/components/formbuilder/FormCanvas.tsx`, `FieldEditor.tsx`, `AddFieldPopover.tsx` |
| Preview, instructions editor, photo box, file field | `erp/src/components/formbuilder/FormPreview.tsx`, `InstructionsModal.tsx`, `ProfilePhotoBox.tsx`, `FileUploadField.tsx` |
| Shared builder types and scoring conditions per type | `erp/src/types/formBuilder.ts` |
| Respondent renderer (wizard, validation, drafts, tables, submit) | `erp/src/pages/BeneficiaryApplication.tsx` |
| Admin-report renderer (has the full conditional evaluator) | `erp/src/pages/AdminReportFill.tsx` |
| Read-only answers view, detail modal, edit modal | `erp/src/components/ApplicationFormDataView.tsx`, `erp/src/components/modals/ApplicationDetailModal.tsx`, `erp/src/components/modals/ApplicationEditModal.tsx` |
| Listing question filters UI | `erp/src/components/filters/FormQuestionFilters.tsx` |
| Second builder reusing the canvas | `erp/src/pages/AdminReportFormBuilder.tsx` |
