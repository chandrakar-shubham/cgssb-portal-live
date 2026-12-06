import type { MockTest } from '../types';

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
import {
  containsForbiddenStudentField,
  stableSerializeProjection,
  toStudentQuestion,
  type StudentQuestion,
} from '../utils/studentQuestionProjection';
import {
  getPublishedStudentExamQuestionIds,
  resolvePublishedStudentExamQuestions,
  StudentExamResolutionError,
} from './studentExamQuestionResolver';

export interface StudentQuestionDocument {
  /** Firestore document ID, not an ID copied from its payload. */
  id: string;
  data: Record<string, unknown>;
}

export type StudentQuestionDocumentReader = (
  questionIds: readonly string[],
) => Promise<readonly StudentQuestionDocument[]>;

/**
 * Fail-closed data path for the published student exam journey.
 * Reads only the explicit IDs assigned to the published test; it never
 * expands the set or falls back to canonical questions/local catalogues.
 */
export async function loadPublishedStudentExamQuestions(
  test: Pick<MockTest, 'id' | 'isPublished' | 'sections' | 'questionCount'>,
  readDocuments: StudentQuestionDocumentReader,
): Promise<StudentQuestion[]> {
  // Share the exact same manifest validation as the Firestore-backed loader.
  const orderedIds = getPublishedStudentExamQuestionIds(test);
  const assignedIds = new Set(orderedIds);

  // A reader failure propagates. Empty/missing data is never converted to a fallback.
  const documents = await readDocuments(orderedIds);
  if (!Array.isArray(documents)) {
    throw new StudentExamResolutionError('UNSAFE_STUDENT_QUESTION', 'Projection reader returned an invalid result.');
  }

  const seen = new Set<string>();
  const projected: StudentQuestion[] = [];
  for (const document of documents) {
    if (
      !document ||
      typeof document.id !== 'string' ||
      !ID_PATTERN.test(document.id) ||
      !document.data ||
      typeof document.data !== 'object' ||
      Array.isArray(document.data)
    ) {
      throw new StudentExamResolutionError('UNSAFE_STUDENT_QUESTION', 'Projection document identity or payload is invalid.');
    }
    if (seen.has(document.id)) {
      throw new StudentExamResolutionError('DUPLICATE_PROJECTED_QUESTION', 'Projection reader returned a duplicate document.');
    }
    seen.add(document.id);
    if (!assignedIds.has(document.id)) {
      throw new StudentExamResolutionError('UNEXPECTED_PROJECTED_QUESTION', 'Projection reader returned an unassigned document.');
    }
    if (
      Object.prototype.hasOwnProperty.call(document.data, 'id') &&
      document.data.id !== document.id
    ) {
      throw new StudentExamResolutionError('UNSAFE_STUDENT_QUESTION', 'Payload identity does not match its Firestore document ID.');
    }
    if (containsForbiddenStudentField(document.data)) {
      throw new StudentExamResolutionError('UNSAFE_STUDENT_QUESTION', 'Projection contains answer-key or internal fields.');
    }
    const source = { ...document.data, id: document.id };
    const safe = toStudentQuestion(source);
    // Schema drift must stop the exam load rather than be silently hidden.
    // This catches unknown top-level fields and nested option/statement fields
    // that are outside the reviewed student projection contract.
    if (stableSerializeProjection(safe) !== stableSerializeProjection(source)) {
      throw new StudentExamResolutionError('UNSAFE_STUDENT_QUESTION', 'Projection contains fields outside the approved student schema.');
    }
    projected.push(safe);
  }

  // Resolver enforces complete coverage and restores the exact published order.
  return resolvePublishedStudentExamQuestions(test, projected);
}
