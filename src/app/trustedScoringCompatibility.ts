import type { MockTest } from '../types';
import type { StudentQuestion } from '../utils/studentQuestionProjection';

/**
 * Keep the browser preflight aligned with the Worker’s explicit single-answer
 * aliases. Structured question families remain blocked until their grading
 * semantics are approved and implemented server-side.
 */
const TRUSTED_SINGLE_ANSWER_TYPES = new Set([
  '', 'single', 'single-choice', 'mcq', 'multiple-choice',
  'matching', 'assertion_reason', 'multi_statement',
]);
export function assertTrustedScoringQuestionCompatibility(
  test: Pick<MockTest, 'questionCount' | 'sections'>,
  questions: readonly StudentQuestion[],
): void {
  const ids = (test.sections || []).flatMap(section => section.questionIds || []);
  if (!Number.isInteger(test.questionCount) || ids.length !== test.questionCount ||
      questions.length !== ids.length || new Set(ids).size !== ids.length) {
    throw new Error('Trusted scoring requires an exact, unique question set.');
  }
  const byId = new Map(questions.map(question => [question.id, question]));
  if (byId.size !== ids.length || ids.some(id => !byId.has(id))) {
    throw new Error('Trusted scoring question projections do not match the published test.');
  }
  for (const id of ids) {
    const question = byId.get(id)!;
    const type = String(question.questionType || question.type || 'mcq').trim().toLowerCase();
    if (!TRUSTED_SINGLE_ANSWER_TYPES.has(type)) {
      throw new Error('This test contains question types not yet supported by trusted scoring.');
    }
    if (!Array.isArray(question.options) || question.options.length < 2 || question.options.length > 4) {
      throw new Error('Trusted scoring supports MCQs with two to four A-D options only.');
    }
    const labels = question.options.map(option => String(option.label || option.id || '').trim().toUpperCase());
    if (new Set(labels).size !== labels.length ||
        labels.some(label => !['A', 'B', 'C', 'D'].includes(label))) {
      throw new Error('Trusted scoring question options must have unique A-D labels.');
    }
  }
}
