import { MONTH_YEAR_FIELDS, formatDateISO, parseFlexibleDate } from "./dateFormat";
const EE_BG_KEYS = [
  "bg_tuberculosis",
  "bg_medical_condition",
  "bg_overstay_unauth_work",
  "bg_refused_visa_denied_entry",
  "bg_previously_applied_canada",
  "bg_criminal_offence",
  "bg_military_service",
  "bg_political_organization",
  "bg_ill_treatment"
];
const DEPENDENT_DOC_LABELS = [
  "imm 5604",
  "id of non-accompanying parent",
  "custody or court documents",
  "death certificate - other parent",
  "proof of dependency",
  "adoption papers"
];
const getAnswers = (sections) => {
  const answers = {};
  sections.forEach((section) => {
    section.fields.forEach((field) => {
      answers[field.id] = field.answer;
    });
  });
  return answers;
};
const isAnswerPresent = (value) => {
  if (value === null || value === void 0) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim() !== "";
  return true;
};
const isFieldVisible = (sectionId, field, answers) => {
  switch (field.id) {
    case "previous_marriages_repeater":
      if (sectionId === "pa_previous_marriages") return answers.pa_previously_married === true;
      if (sectionId === "sponsor_previous_marriages") return answers.sponsor_previously_married === true;
      return true;
    case "dependents_repeater":
      return answers.has_dependents === true;
    case "sponsored_others_repeater":
      return answers.has_sponsored_others === true;
    case "visa_rejection_country":
    case "visa_rejection_type":
    case "visa_rejection_date":
    case "visa_rejection_reason":
    case "visa_rejection_details":
      return answers.has_visa_rejections === true;
    case "bg_explanation":
      return EE_BG_KEYS.some((key) => answers[key] === true);
    default:
      return true;
  }
};
const isFieldRequired = (sectionId, field, answers) => {
  switch (field.id) {
    case "previous_marriages_repeater":
      if (sectionId === "pa_previous_marriages") return answers.pa_previously_married === true;
      if (sectionId === "sponsor_previous_marriages") return answers.sponsor_previously_married === true;
      return false;
    case "dependents_repeater":
      return answers.has_dependents === true;
    case "sponsored_others_repeater":
      return answers.has_sponsored_others === true;
    case "visa_rejection_country":
    case "visa_rejection_type":
    case "visa_rejection_date":
    case "visa_rejection_reason":
    case "visa_rejection_details":
      return answers.has_visa_rejections === true;
    case "bg_explanation":
      return EE_BG_KEYS.some((key) => answers[key] === true);
    default:
      return false;
  }
};
const isSubFieldRequired = (sectionId, fieldId, answers) => isFieldRequired(sectionId, { id: fieldId }, answers);
const isDocumentVisible = (doc, answers) => {
  const label = (typeof doc === "string" ? doc : doc.label || "").toLowerCase();
  if (label.includes("divorce certificate") || label.includes("death certificate - previous spouse")) {
    return answers.pa_previously_married === true || answers.sponsor_previously_married === true;
  }
  if (DEPENDENT_DOC_LABELS.some((needle) => label.includes(needle))) {
    return answers.has_dependents === true || answers.has_sponsored_others === true;
  }
  return true;
};
const dayNumber = (parts, endOfRange = false) => {
  const day = parts.day ?? (endOfRange ? new Date(parts.year, parts.month, 0).getDate() : 1);
  return Math.floor(Date.UTC(parts.year, parts.month - 1, day) / 864e5);
};
const CONTINUOUS_REPEATER_RANGES = {
  personal_history_10_years_repeater: { from: "hist_from", to: "hist_to" },
  address_history_repeater: { from: "addr_from", to: "addr_to" },
  sponsor_employment_repeater: { from: "hist_from", to: "hist_to" },
  pa_education_repeater: { from: "edu_from", to: "edu_to" },
  travel_history_repeater: { from: "travel_from", to: "travel_to" },
  previous_marriages_repeater: { from: "prev_marriage_date", to: "prev_marriage_end" }
};
const EXTRA_ORDER_RULES = {
  previous_marriages_repeater: [
    { earlier: "prev_spouse_dob", later: "prev_marriage_date", message: "Marriage date cannot be before previous spouse date of birth." }
  ]
};
const collectChronologyIssues = (sections) => {
  const issues = [];
  const answers = getAnswers(sections);
  sections.filter((s) => s.is_active).forEach((section) => {
    section.fields.forEach((field) => {
      if (field.type !== "repeater" || !isFieldVisible(section.id, field, answers)) return;
      const items = Array.isArray(field.answer) ? field.answer : [];
      if (items.length === 0) return;
      const range = CONTINUOUS_REPEATER_RANGES[field.id];
      if (range) {
        const intervals = [];
        items.forEach((item, index) => {
          const from = parseFlexibleDate(item?.[range.from]);
          const to = parseFlexibleDate(item?.[range.to]);
          if (!from || !to) return;
          const start = dayNumber(from, false);
          const end = dayNumber(to, true);
          if (start > end) {
            issues.push({
              sectionId: section.id,
              fieldId: field.id,
              label: `${field.label} #${index + 1}`,
              message: "From date must be before To date.",
              inline: true
            });
          } else {
            intervals.push({ start, end, fromStr: formatDateISO(from), toStr: formatDateISO(to) });
          }
        });
        if (field.id !== "previous_marriages_repeater" && intervals.length > 1) {
          intervals.sort((a, b) => a.start - b.start);
          for (let i = 1; i < intervals.length; i++) {
            const prev = intervals[i - 1];
            const next = intervals[i];
            if (next.start <= prev.end) {
              issues.push({
                sectionId: section.id,
                fieldId: field.id,
                label: field.label,
                message: `Overlapping entries: ${prev.toStr} and ${next.fromStr}. Please remove any gaps or overlaps.`,
                inline: true
              });
            } else if (next.start > prev.end + 1) {
              issues.push({
                sectionId: section.id,
                fieldId: field.id,
                label: field.label,
                message: `Gap between ${prev.toStr} and ${next.fromStr}. Please remove any gaps or overlaps.`,
                inline: true
              });
            }
          }
        }
      }
      const extraRules = EXTRA_ORDER_RULES[field.id] || [];
      items.forEach((item, index) => {
        extraRules.forEach((rule) => {
          const earlier = parseFlexibleDate(item?.[rule.earlier]);
          const later = parseFlexibleDate(item?.[rule.later]);
          if (earlier && later && dayNumber(earlier, false) > dayNumber(later, true)) {
            issues.push({
              sectionId: section.id,
              fieldId: field.id,
              label: `${field.label} #${index + 1}`,
              message: rule.message,
              inline: true
            });
          }
        });
      });
    });
  });
  return issues;
};
const findFieldLabel = (sections, fieldId) => {
  for (const section of sections) {
    for (const field of section.fields) {
      if (field.id === fieldId) return field.label;
    }
  }
  return fieldId;
};
const collectCrossFieldIssues = (sections) => {
  const answers = getAnswers(sections);
  const issues = [];
  const checks = [
    { earlier: "sponsor_dob", later: "marriage_date", message: "Date of Marriage cannot be before Sponsor Date of Birth." },
    { earlier: "date_of_birth", later: "marriage_date", message: "Date of Marriage cannot be before Principal Applicant Date of Birth." },
    { earlier: "passport_issue_date", later: "passport_expiry_date", message: "Passport expiry date cannot be before issue date." },
    { earlier: "lang_test_date", later: "lang_test_result_date", message: "Test result date cannot be before test date." }
  ];
  const sectionIdFor = (fieldId) => {
    for (const section of sections) {
      if (section.fields.some((f) => f.id === fieldId)) return section.id;
    }
    return "";
  };
  checks.forEach(({ earlier, later, message }) => {
    const a = parseFlexibleDate(answers[earlier]);
    const b = parseFlexibleDate(answers[later]);
    if (a && b && dayNumber(a, false) > dayNumber(b, true)) {
      issues.push({
        sectionId: sectionIdFor(later),
        fieldId: later,
        label: findFieldLabel(sections, later),
        message
      });
    }
  });
  return issues;
};
const normalizeDateAnswers = (sections) => sections.map((section) => ({
  ...section,
  fields: section.fields.map((field) => {
    if (field.type === "repeater" && Array.isArray(field.answer)) {
      return {
        ...field,
        answer: field.answer.map((item) => {
          const next = { ...item };
          (field.subFields || []).forEach((subField) => {
            if (MONTH_YEAR_FIELDS.has(subField.id) || subField.type === "date") {
              const parsed = parseFlexibleDate(next[subField.id]);
              if (parsed) next[subField.id] = formatDateISO(parsed);
            }
          });
          return next;
        })
      };
    }
    if (MONTH_YEAR_FIELDS.has(field.id) || field.type === "date") {
      const parsed = parseFlexibleDate(field.answer);
      if (parsed) return { ...field, answer: formatDateISO(parsed) };
    }
    return field;
  })
}));
export {
  collectChronologyIssues,
  collectCrossFieldIssues,
  getAnswers,
  isAnswerPresent,
  isDocumentVisible,
  isFieldRequired,
  isFieldVisible,
  isSubFieldRequired,
  normalizeDateAnswers
};
