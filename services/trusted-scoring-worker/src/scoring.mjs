import { normalizeSubjectName } from "../../../shared/subjectTaxonomy.mjs";
const VALID_SINGLE_OPTIONS = new Set(["A", "B", "C", "D"]);
export const TRUSTED_SINGLE_KEY_QUESTION_TYPES = Object.freeze([
  "", "single", "single-choice", "mcq", "multiple-choice",
  "matching", "assertion_reason", "multi_statement",
]);

/**
 * Pure authoritative-scoring primitive. Inputs must come from trusted records.
 * Supports only the verified single-choice contract; unknown types fail closed.
 */
export function scoreAttempt({ questions, responses, defaultMarks = 1, defaultNegativeMarks = null, supportedQuestionTypes = TRUSTED_SINGLE_KEY_QUESTION_TYPES }) {
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > 500) {
    throw new TypeError("questions must contain 1..500 trusted questions");
  }
  if (!responses || typeof responses !== "object" || Array.isArray(responses)) {
    throw new TypeError("responses must be an object");
  }
  if (!Number.isFinite(defaultMarks) || defaultMarks < 0 || defaultMarks > 100) {
    throw new TypeError("invalid default marks");
  }
  if (defaultNegativeMarks !== null && (!Number.isFinite(defaultNegativeMarks) || defaultNegativeMarks < 0 || defaultNegativeMarks > 100)) {
    throw new TypeError("invalid default negative marks");
  }

  const questionIds = new Set();
  const allowedResponseIds = new Set(questions.map(question => question?.id));
  if (allowedResponseIds.has(undefined) || allowedResponseIds.has(null)) {
    throw new TypeError("trusted question is missing an ID");
  }
  if (allowedResponseIds.size !== questions.length) {
    throw new TypeError("trusted test contains duplicate question IDs");
  }

  const responseEntries = Object.entries(responses);
  if (responseEntries.length > questions.length) {
    throw new TypeError("too many response entries");
  }
  for (const [questionId, answer] of responseEntries) {
    if (!allowedResponseIds.has(questionId)) throw new TypeError("response contains a question outside the test");
    if (answer !== null && answer !== undefined && !VALID_SINGLE_OPTIONS.has(answer)) {
      throw new TypeError("unsupported answer representation");
    }
  }

  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;
  let rawScore = 0;
  let negDeduction = 0;
  let maxScore = 0;
  const questionResults = [];

  for (const question of questions) {
    if (questionIds.has(question.id)) throw new TypeError("duplicate question ID");
    questionIds.add(question.id);

    const type = String(question.questionType || question.type || "single").trim().toLowerCase();
    if (!Array.isArray(supportedQuestionTypes) || !supportedQuestionTypes.includes(type)) {
      throw new TypeError("unsupported question type requires an explicit scoring policy");
    }
    if (!VALID_SINGLE_OPTIONS.has(question.correctOption)) {
      throw new TypeError("trusted single-choice question has no valid correct option");
    }

    const marks = question.marks == null ? defaultMarks : Number(question.marks);
    const negativeMarks = question.negativeMarks == null
      ? (defaultNegativeMarks == null ? marks / 3 : defaultNegativeMarks)
      : Number(question.negativeMarks);
    if (!Number.isFinite(marks) || marks < 0 || marks > 100 ||
        !Number.isFinite(negativeMarks) || negativeMarks < 0 || negativeMarks > 100) {
      throw new TypeError("invalid trusted scoring values");
    }

    maxScore += marks;
    const answer = responses[question.id] ?? null;
    let status = "unattempted";
    let score = 0;
    let deduction = 0;
    if (answer == null) {
      unattemptedCount += 1;
    } else if (answer === question.correctOption) {
      correctCount += 1;
      rawScore += marks;
      score = marks;
      status = "correct";
    } else {
      incorrectCount += 1;
      negDeduction += negativeMarks;
      deduction = negativeMarks;
      score = -negativeMarks;
      status = "incorrect";
    }
    questionResults.push({
      questionId: question.id,
      subject: normalizeSubjectName(
        typeof question.subject === "string" ? question.subject : "",
        `${question.questionHindi || ""} ${question.questionText || ""} ${question.topic || ""} ${question.subtopic || ""} ${question.chapterName || ""}`,
      ),
      status,
      marks,
      negativeMarks: deduction,
      score,
      // Solution fields remain in the server-only score breakdown. The review
      // endpoint must enforce release policy before projecting them to a client.
      correctOption: question.correctOption,
      ...(typeof question.explanation === "string" ? { explanation: question.explanation.slice(0, 12000) } : {}),
      ...(typeof question.explanationHindi === "string" ? { explanationHindi: question.explanationHindi.slice(0, 12000) } : {}),
    });
  }

  const round2 = value => Number(value.toFixed(2));
  const netScore = round2(Math.max(0, rawScore - negDeduction));
  const attemptedCount = correctCount + incorrectCount;
  return {
    correctCount,
    incorrectCount,
    unattemptedCount,
    attemptedCount,
    rawScore: round2(rawScore),
    negDeduction: round2(negDeduction),
    netScore,
    maxScore: round2(maxScore),
    percentage: maxScore > 0 ? round2((netScore / maxScore) * 100) : 0,
    accuracy: attemptedCount > 0 ? round2((correctCount / attemptedCount) * 100) : 0,
    questionResults,
  };
}
