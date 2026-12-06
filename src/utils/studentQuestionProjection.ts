import type { Question, QuestionOption } from '../types';

/**
 * Student-facing question payload. Deliberately uses an allowlist so future
 * canonical/admin fields are not exposed by default.
 *
 * This is a projection helper only; callers must read the studentQuestions
 * collection before this can be considered a security boundary.
 */
export type StudentQuestion = Pick<
  Question,
  | 'id'
  | 'uniqueQuestionId'
  | 'authority'
  | 'subCategory'
  | 'postName'
  | 'examName'
  | 'year'
  | 'authorityId'
  | 'programId'
  | 'postId'
  | 'seriesId'
  | 'category'
  | 'subject'
  | 'topic'
  | 'subtopic'
  | 'difficulty'
  | 'marks'
  | 'negativeMarks'
  | 'questionType'
  | 'type'
  | 'subjectCategory'
  | 'questionLanguage'
  | 'question'
  | 'questionHindi'
  | 'questionText'
  | 'text'
  | 'questionEnglish'
  | 'textHindi'
  | 'statements'
  | 'columnA'
  | 'columnB'
  | 'assertion'
  | 'assertionHindi'
  | 'reason'
  | 'reasonHindi'
  | 'options'
  | 'imageUrl'
  | 'diagramSvg'
  | 'currentAffairTopicId'
  | 'exams'
  | 'subjects'
  | 'region'
  | 'sourceIds'
  | 'date'
  | 'monthYear'
  | 'idealTimeSeconds'
  | 'originType'
  | 'pypSource'
  | 'examSource'
  | 'pypAppearances'
  | 'repeatedInExams'
  | 'similarQuestionIds'
  | 'moduleId'
  | 'chapterId'
  | 'chapterName'
  | 'chapter'
  | 'createdAt'
  | 'updatedAt'
> & { options: QuestionOption[] };

const STRING_ARRAY_FIELDS = new Set(['exams', 'subjects', 'sourceIds', 'repeatedInExams', 'similarQuestionIds']);
const STRING_FIELDS = new Set([
  'id', 'uniqueQuestionId', 'authority', 'subCategory', 'postName', 'examName',
  'authorityId', 'programId', 'postId', 'seriesId', 'category', 'subject',
  'topic', 'subtopic', 'difficulty', 'questionType', 'type', 'subjectCategory', 'questionLanguage',
  'question', 'questionHindi', 'questionText', 'text', 'questionEnglish', 'textHindi',
  'assertion', 'assertionHindi', 'reason', 'reasonHindi', 'imageUrl', 'diagramSvg',
  'currentAffairTopicId', 'region', 'date', 'monthYear', 'originType', 'pypSource',
  'examSource', 'moduleId', 'chapterId', 'chapterName', 'chapter', 'createdAt', 'updatedAt',
]);
const NUMBER_FIELDS = new Set(['year', 'marks', 'negativeMarks', 'idealTimeSeconds']);

const STUDENT_QUESTION_FIELDS = [
  'id', 'uniqueQuestionId', 'authority', 'subCategory', 'postName', 'examName',
  'year', 'authorityId', 'programId', 'postId', 'seriesId', 'category',
  'subject', 'topic', 'subtopic', 'difficulty', 'marks', 'negativeMarks',
  'questionType', 'type', 'subjectCategory', 'questionLanguage', 'question',
  'questionHindi', 'questionText', 'text', 'questionEnglish', 'textHindi',
  'statements', 'columnA', 'columnB', 'assertion', 'assertionHindi', 'reason',
  'reasonHindi', 'options', 'imageUrl', 'diagramSvg', 'currentAffairTopicId',
  'exams', 'subjects', 'region', 'sourceIds', 'date', 'monthYear',
  'idealTimeSeconds', 'originType', 'pypSource', 'examSource', 'pypAppearances',
  'repeatedInExams', 'similarQuestionIds', 'moduleId', 'chapterId',
  'chapterName', 'chapter', 'createdAt', 'updatedAt',
] as const;

/** Remove answer keys, explanations, and unknown fields by explicit allowlist. */
export function toStudentQuestion(question: Question | Record<string, unknown>): StudentQuestion {
  const source = question as Record<string, unknown>;
  const projected: Record<string, unknown> = {};
  for (const field of STUDENT_QUESTION_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(source, field)) continue;

    const value = source[field];
    // These fields are structured arrays. A malformed object/string must not
    // bypass the nested allowlist via the scalar fallback below.
    const structuredArrayField = ['options', 'pypAppearances', 'statements', 'columnA', 'columnB'].includes(field);
    if (structuredArrayField && !Array.isArray(value)) continue;

    // Nested objects need their own allowlists: copying `options`, `statements`,
    // or matching columns wholesale could leak answer markers added by future
    // importers even when the top-level question fields are safe.
    if (field === 'options' && Array.isArray(value)) {
      projected[field] = value.map(option => {
        if (!option || typeof option !== 'object') return {};
        const item = option as Record<string, unknown>;
        const safe: Record<string, unknown> = {};
        for (const key of ['label', 'id', 'text', 'textHindi']) {
          if (typeof item[key] === 'string') safe[key] = item[key];
        }
        return safe;
      });
    } else if (field === 'pypAppearances' && Array.isArray(value)) {
      // PYQ provenance is display metadata, but imported records can contain
      // arbitrary extra properties. Keep only the documented public fields.
      projected[field] = value.map(appearance => {
        if (!appearance || typeof appearance !== 'object') return {};
        const item = appearance as Record<string, unknown>;
        const safe: Record<string, unknown> = {};
        for (const key of ['id', 'examName', 'shift']) {
          if (typeof item[key] === 'string') safe[key] = item[key];
        }
        if (typeof item.year === 'number' && Number.isFinite(item.year)) safe.year = item.year;
        return safe;
      });
    } else if (['statements', 'columnA', 'columnB'].includes(field) && Array.isArray(value)) {
      projected[field] = value.map(entry => {
        if (!entry || typeof entry !== 'object') return {};
        const item = entry as Record<string, unknown>;
        const safe: Record<string, unknown> = {};
        if (typeof item.id === 'string' || typeof item.id === 'number') safe.id = item.id;
        for (const key of ['text', 'textHindi']) {
          if (typeof item[key] === 'string') safe[key] = item[key];
        }
        return safe;
      });
    } else if (STRING_ARRAY_FIELDS.has(field)) {
      if (Array.isArray(value) && value.every(entry => typeof entry === 'string')) projected[field] = value;
    } else if (STRING_FIELDS.has(field)) {
      if (typeof value === 'string') projected[field] = value;
    } else if (NUMBER_FIELDS.has(field)) {
      if (typeof value === 'number' && Number.isFinite(value)) projected[field] = value;
    }
  }
  return projected as StudentQuestion;
}

export function toStudentQuestions(questions: Array<Question | Record<string, unknown>>): StudentQuestion[] {
  return questions.map(toStudentQuestion);
}


/** Stable comparison for Firestore values; object key order is not significant. */
export function stableSerializeProjection(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableSerializeProjection).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, nested]) => `${JSON.stringify(key)}:${stableSerializeProjection(nested)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

const FORBIDDEN_STUDENT_FIELDS = new Set([
  'correctoption', 'correctanswer', 'answer', 'answerkey', 'modelkey',
  'finalamendedkey', 'explanation', 'explanationhindi', 'solution',
  'solutionhindi', 'moderationnotes', 'internalnotes', 'iscorrect',
  'correct', 'isanswer', 'answerid', 'isrightanswer',
]);

/** Recursively detects answer-key and internal fields in nested projection payloads. */
export function containsForbiddenStudentField(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsForbiddenStudentField);
  if (value === null || typeof value !== 'object') return false;
  return Object.entries(value as Record<string, unknown>).some(([key, nested]) => {
    const normalizedKey = key.toLowerCase().replace(/[_-]/g, '');
    return FORBIDDEN_STUDENT_FIELDS.has(normalizedKey) || containsForbiddenStudentField(nested);
  });
}
