import type { MockTest } from '../types';

export interface ExamCheckpointLike {
  testId?: string;
  sessionId?: string;
  questionCount?: number;
  questionIds?: unknown[];
  currentSectionIndex?: number;
  currentQuestionIndex?: number;
  secondsRemaining?: number;
  updatedAt?: number;
}

/**
 * Checks whether a local checkpoint still belongs to this exact test version.
 * Old checkpoints without question IDs remain compatible only when the test
 * itself has no explicit section question IDs to compare against.
 */
export function isExamCheckpointCompatible(
  checkpoint: ExamCheckpointLike | null | undefined,
  test: MockTest,
): boolean {
  if (!checkpoint || checkpoint.testId !== test.id) return false;
  if (!Number.isInteger(checkpoint.questionCount) || Number(checkpoint.questionCount) <= 0) return false;

  const expectedIds = (test.sections || []).flatMap(section =>
    Array.isArray(section.questionIds) ? section.questionIds.map(String) : [],
  );
  const savedIds = Array.isArray(checkpoint.questionIds)
    ? checkpoint.questionIds.map(String)
    : [];

  if (expectedIds.length > 0 && (
    Number(checkpoint.questionCount) !== expectedIds.length ||
    savedIds.length !== expectedIds.length ||
    savedIds.some((id, index) => id !== expectedIds[index])
  )) return false;
  if (expectedIds.length === 0 && Number(test.questionCount) > 0
    && Number(checkpoint.questionCount) !== Number(test.questionCount)) return false;

  const sectionIndex = Number(checkpoint.currentSectionIndex);
  const questionIndex = Number(checkpoint.currentQuestionIndex);
  if (!Number.isInteger(sectionIndex) || sectionIndex < 0) return false;
  if (!Number.isInteger(questionIndex) || questionIndex < 0) return false;
  if (test.sections?.length && sectionIndex >= test.sections.length) return false;

  const sectionQuestionCount = test.sections?.[sectionIndex]?.questionIds?.length
    || Number(checkpoint.questionCount);
  if (questionIndex >= sectionQuestionCount) return false;

  const remaining = Number(checkpoint.secondsRemaining);
  if (!Number.isFinite(remaining) || remaining <= 0) return false;
  const updatedAt = Number(checkpoint.updatedAt || 0);
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) return false;
  const elapsed = Math.max(0, Math.floor((Date.now() - updatedAt) / 1000));
  if (remaining - elapsed <= 0) return false;

  return true;
}
