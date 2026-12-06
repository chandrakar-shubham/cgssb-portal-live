import { Question, TestAttempt, SectorAnalysis } from '../types';
import { autoClassifyChapter } from './pypEngine';
import { normalizeSubjectName } from '../../shared/subjectTaxonomy.mjs';

export { normalizeSubjectName } from '../../shared/subjectTaxonomy.mjs';

/**
 * Migrates a legacy question to the clean, non-conjoined taxonomy
 */
export function migrateLegacyQuestion(q: Question): Question {
  const combinedText = `${q.questionHindi || ''} ${q.questionText || ''} ${q.topic || ''} ${q.subtopic || ''} ${q.chapterName || ''}`;

  // If question subject is still combined or legacy, re-classify
  const currentSubj = q.subject || '';
  const isCombined =
    currentSubj.includes('&') ||
    currentSubj.includes('Special Knowledge') ||
    currentSubj.includes('Central') ||
    currentSubj === 'General Mental Ability';

  if (isCombined) {
    const classification = autoClassifyChapter(combinedText, currentSubj, q.topic || 'General Topic');
    return {
      ...q,
      subject: classification.subject,
      topic: q.topic || classification.topic,
      chapterName: q.chapterName || classification.chapterName,
      subtopic: q.subtopic || classification.subtopic,
    };
  }

  return {
    ...q,
    subject: normalizeSubjectName(currentSubj, combinedText),
  };
}

/**
 * Migrates or reconstructs SectorAnalysis for a TestAttempt so that
 * no combined legacy subjects exist and all sectors match the current question bank.
 */
export function migrateLegacyAttempt(attempt: TestAttempt, allQuestions: Question[] = []): TestAttempt {
  // If we have access to the question bank, recalculate sector analysis directly
  const questionMap = new Map<string, Question>();
  allQuestions.forEach(q => questionMap.set(q.id, q));

  // Check if any existing sector has conjoined subject with '&'
  const hasLegacySectors = attempt.sectorAnalysis?.some(s =>
    s.subject.includes('&') ||
    s.subject.includes('Special Knowledge') ||
    s.subject === 'General Mental Ability'
  );

  if ((!attempt.sectorAnalysis || attempt.sectorAnalysis.length === 0 || hasLegacySectors) && attempt.responses) {
    const attemptedQIds = Object.keys(attempt.responses);
    const relevantQs = attemptedQIds
      .map(id => questionMap.get(id))
      .filter((q): q is Question => q != null);

    if (relevantQs.length > 0) {
      const subjectMap: Record<string, { total: number; correct: number; incorrect: number; unattempted: number; marksPerQ: number; negMarksPerQ: number }> = {};

      relevantQs.forEach(q => {
        const cleanSubject = normalizeSubjectName(q.subject, `${q.questionHindi || ''} ${q.questionText || ''}`);
        if (!subjectMap[cleanSubject]) {
          subjectMap[cleanSubject] = {
            total: 0,
            correct: 0,
            incorrect: 0,
            unattempted: 0,
            marksPerQ: q.marks || 1.0,
            negMarksPerQ: q.negativeMarks || 0.333,
          };
        }
        subjectMap[cleanSubject].total += 1;

        const candidateAnswer = attempt.responses[q.id];
        if (candidateAnswer == null) {
          subjectMap[cleanSubject].unattempted += 1;
        } else if (candidateAnswer === q.correctOption) {
          subjectMap[cleanSubject].correct += 1;
        } else {
          subjectMap[cleanSubject].incorrect += 1;
        }
      });

      const recalculatedSectors: SectorAnalysis[] = Object.entries(subjectMap).map(([subj, data]) => {
        const maxScore = Number((data.total * data.marksPerQ).toFixed(2));
        const rawScore = data.correct * data.marksPerQ;
        const deductions = data.incorrect * data.negMarksPerQ;
        const netScore = Number(Math.max(0, rawScore - deductions).toFixed(2));
        const attempted = data.correct + data.incorrect;
        const accuracy = attempted > 0 ? Math.round((data.correct / attempted) * 100) : 0;

        return {
          subject: subj,
          total: data.total,
          correct: data.correct,
          incorrect: data.incorrect,
          unattempted: data.unattempted,
          accuracy,
          score: netScore,
          maxScore,
        };
      });

      return {
        ...attempt,
        sectorAnalysis: recalculatedSectors,
      };
    }
  }

  // Fallback: If questions are not available, map sector names cleanly
  if (attempt.sectorAnalysis && attempt.sectorAnalysis.length > 0) {
    const updatedSectors = attempt.sectorAnalysis.map(sec => ({
      ...sec,
      subject: normalizeSubjectName(sec.subject),
    }));

    return {
      ...attempt,
      sectorAnalysis: updatedSectors,
    };
  }

  return attempt;
}

/**
 * Runs localStorage migration safely on app boot
 */
export function runTaxonomyMigration(defaultQuestions: Question[], defaultAttempts: TestAttempt[]) {
  try {
    // 1. Migrate Questions
    const rawQuestions = localStorage.getItem('cgssb_questions');
    if (rawQuestions) {
      try {
        const parsed: Question[] = JSON.parse(rawQuestions);
        if (Array.isArray(parsed)) {
          const migrated = parsed.map(migrateLegacyQuestion);
          localStorage.setItem('cgssb_questions', JSON.stringify(migrated));
        }
      } catch (e) {
        console.warn('Could not parse stored questions for migration:', e);
      }
    }

    // 2. Migrate Attempts
    const rawAttempts = localStorage.getItem('cgssb_attempts');
    if (rawAttempts) {
      try {
        const parsed: TestAttempt[] = JSON.parse(rawAttempts);
        if (Array.isArray(parsed)) {
          const migrated = parsed.map(a => migrateLegacyAttempt(a, defaultQuestions));
          localStorage.setItem('cgssb_attempts', JSON.stringify(migrated));
        }
      } catch (e) {
        console.warn('Could not parse stored attempts for migration:', e);
      }
    }
  } catch (err) {
    console.warn('Taxonomy migration encountered harmless storage issue:', err);
  }
}
