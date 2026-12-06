import type { MockTest } from '../types';
import type { StudentQuestion } from '../utils/studentQuestionProjection';

/**
 * Current Worker scorer supports only single-answer MCQs with A-D options.
 * Unsupported question families must be rejected before a submission is sent;
 * otherwise a student could finish an exam that the server cannot score.
 */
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
    const type = question.questionType || question.type || 'mcq';
    if (type !== 'mcq') {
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
