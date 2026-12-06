import type { MockTest, Question } from '../types';
import { migrateLegacyQuestion } from '../utils/taxonomyMigration';
import { fetchQuestionsByIdsFromFirestore, fetchQuestionsByProgramFromFirestore } from '../firebase/firestoreService';

export async function loadExamSessionQuestions(test: MockTest, fallbackQuestions: Question[], allowLocalFallback: boolean): Promise<Question[]> {
  const ids = Array.from(new Set((test.sections || []).flatMap(section =>
    Array.isArray(section.questionIds) ? section.questionIds.map(String) : []
  )));
  let result: Question[] = [];

  if (ids.length > 0) {
    result = (await fetchQuestionsByIdsFromFirestore(ids)).map(migrateLegacyQuestion);

    // Never silently start a shorter or different exam when one or more
    // explicitly assigned question IDs are missing from Firestore.
    const loadedIds = new Set(result.map(question => question.id));
    if (result.length !== ids.length || ids.some(id => !loadedIds.has(id))) {
      console.error('[ExamSession] Test question set is incomplete; refusing to start.', {
        testId: test.id,
        expectedQuestionCount: ids.length,
        loadedQuestionCount: result.length,
      });
      return [];
    }
  } else if (test.programId) {
    // Program-level selection is only a fallback for tests that do not
    // declare explicit question IDs at all.
    result = (await fetchQuestionsByProgramFromFirestore(test.programId)).map(migrateLegacyQuestion);
  }
  if (result.length === 0 && allowLocalFallback) {
    const { resolveQuestionsForTest } = await import('./examQuestionSet');
    result = resolveQuestionsForTest(test, fallbackQuestions);
  }
  return result;
}
