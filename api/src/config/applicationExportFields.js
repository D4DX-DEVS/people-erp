/**
 * Application export field catalog.
 *
 * The admin picks which of these columns go into the Excel export
 * (GET /applications/export?format=xlsx&fields=key1,key2,...). Form answers of
 * the filtered scheme are offered too, keyed 'field_<id>' like formData.
 * Keys are validated here, so the query string can never reach arbitrary paths.
 */

const { getAnswerColumns } = require('../utils/formDataFilter');

const humanize = (value) => (value ? String(value).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : value);

const GROUPS = {
  application: 'Application',
  beneficiary: 'Beneficiary',
  location: 'Location',
  score: 'Eligibility score',
  review: 'Review & approval',
  interview: 'Interview'
};

// `default: true` = pre-selected the first time (matches the old CSV columns)
const APPLICATION_EXPORT_FIELDS = [
  { key: 'applicationNumber', group: 'application', header: 'Application Number', accessor: 'applicationNumber', default: true },
  { key: 'scheme', group: 'application', header: 'Scheme', accessor: 'scheme.name', default: true },
  { key: 'project', group: 'application', header: 'Project', accessor: 'project.name', default: true },
  { key: 'status', group: 'application', header: 'Status', accessor: 'status', transform: humanize, default: true },
  { key: 'currentStage', group: 'application', header: 'Current Stage', accessor: 'currentStage', default: true },
  { key: 'requestedAmount', group: 'application', header: 'Requested Amount', accessor: 'requestedAmount', type: 'currency', default: true },
  { key: 'approvedAmount', group: 'application', header: 'Approved Amount', accessor: 'approvedAmount', type: 'currency', default: true },
  { key: 'submittedAt', group: 'application', header: 'Submitted On', accessor: 'submittedAt', type: 'datetime' },
  { key: 'createdAt', group: 'application', header: 'Applied Date', accessor: 'createdAt', type: 'date', default: true },
  { key: 'updatedAt', group: 'application', header: 'Last Updated', accessor: 'updatedAt', type: 'date', default: true },
  { key: 'isRecurring', group: 'application', header: 'Is Recurring', accessor: 'isRecurring', type: 'boolean', default: true },
  { key: 'isRenewal', group: 'application', header: 'Is Renewal', accessor: 'isRenewal', type: 'boolean' },
  { key: 'renewalStatus', group: 'application', header: 'Renewal Status', accessor: 'renewalStatus', transform: humanize, default: true },
  { key: 'isDuplicate', group: 'application', header: 'Duplicate Flag', accessor: 'duplicateInfo.isDuplicate', type: 'boolean' },
  { key: 'holdReason', group: 'application', header: 'Hold Reason', accessor: 'hold.reason' },

  { key: 'beneficiaryName', group: 'beneficiary', header: 'Beneficiary Name', accessor: 'beneficiary.name', default: true },
  { key: 'beneficiaryPhone', group: 'beneficiary', header: 'Beneficiary Phone', accessor: 'beneficiary.phone', default: true },

  { key: 'state', group: 'location', header: 'State', accessor: 'state.name' },
  { key: 'district', group: 'location', header: 'District', accessor: 'district.name', default: true },
  { key: 'area', group: 'location', header: 'Area', accessor: 'area.name', default: true },
  { key: 'unit', group: 'location', header: 'Unit', accessor: 'unit.name', default: true },

  { key: 'scorePoints', group: 'score', header: 'Score Points', accessor: 'eligibilityScore.totalPoints', type: 'number' },
  { key: 'scoreMax', group: 'score', header: 'Max Points', accessor: 'eligibilityScore.maxPoints', type: 'number' },
  { key: 'scorePercentage', group: 'score', header: 'Score %', accessor: 'eligibilityScore.percentage', type: 'number' },
  { key: 'meetsThreshold', group: 'score', header: 'Meets Threshold', accessor: 'eligibilityScore.meetsThreshold', type: 'boolean' },

  { key: 'reviewedBy', group: 'review', header: 'Reviewed By', accessor: 'reviewedBy.name' },
  { key: 'reviewedAt', group: 'review', header: 'Reviewed On', accessor: 'reviewedAt', type: 'date' },
  { key: 'reviewComments', group: 'review', header: 'Review Comments', accessor: 'reviewComments' },
  { key: 'approvedBy', group: 'review', header: 'Approved By', accessor: 'approvedBy.name' },
  { key: 'approvedAt', group: 'review', header: 'Approved On', accessor: 'approvedAt', type: 'date' },
  { key: 'approvalComments', group: 'review', header: 'Approval Comments', accessor: 'approvalComments' },

  { key: 'interviewDate', group: 'interview', header: 'Interview Date', accessor: 'interview.scheduledDate', type: 'date' },
  { key: 'interviewTime', group: 'interview', header: 'Interview Time', accessor: 'interview.scheduledTime' },
  { key: 'interviewType', group: 'interview', header: 'Interview Type', accessor: 'interview.type', transform: humanize },
  { key: 'interviewResult', group: 'interview', header: 'Interview Result', accessor: 'interview.result', transform: humanize }
];

const FIELDS_BY_KEY = new Map(APPLICATION_EXPORT_FIELDS.map(f => [f.key, f]));

// Excel cell types for form answers (CSV keeps its own formatting)
const ANSWER_TYPES = { number: 'number', date: 'date' };

/**
 * Columns for a `fields=` list, in the order requested. Unknown keys are
 * dropped; form answers need a scheme (their keys only exist per form).
 */
async function resolveExportColumns(rawFields, schemeId, franchiseFilter) {
  const keys = [...new Set(String(rawFields).split(',').map(k => k.trim()).filter(Boolean))];
  const answers = schemeId && keys.some(k => k.startsWith('field_'))
    ? new Map((await getAnswerColumns(schemeId, franchiseFilter)).map(c => [c.key, c]))
    : new Map();

  return keys
    .map((key) => {
      if (answers.has(key)) {
        const col = answers.get(key);
        return ANSWER_TYPES[col.kind] ? { ...col, type: ANSWER_TYPES[col.kind] } : col;
      }
      return FIELDS_BY_KEY.get(key) || null;
    })
    .filter(Boolean);
}

/**
 * The field picker's catalog: standard groups, plus one group per form page
 * of the scheme's answers when a scheme is given.
 */
async function getApplicationExportFieldGroups(schemeId, franchiseFilter) {
  const groups = Object.entries(GROUPS).map(([id, label]) => ({
    id,
    label,
    fields: APPLICATION_EXPORT_FIELDS
      .filter(f => f.group === id)
      .map(f => ({ key: f.key, label: f.header, default: !!f.default }))
  }));

  const answerGroups = [];
  if (schemeId) {
    for (const col of await getAnswerColumns(schemeId, franchiseFilter)) {
      const label = col.page || 'Form answers';
      let group = answerGroups.find(g => g.label === label);
      if (!group) {
        group = { id: `answers_${answerGroups.length}`, label, fields: [] };
        answerGroups.push(group);
      }
      group.fields.push({ key: col.key, label: col.header || col.key, default: true });
    }
  }

  return { groups, answerGroups };
}

module.exports = { APPLICATION_EXPORT_FIELDS, resolveExportColumns, getApplicationExportFieldGroups };
