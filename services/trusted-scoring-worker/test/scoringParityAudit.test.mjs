import test from "node:test";
import assert from "node:assert/strict";
import { scoreAttempt } from "../src/scoring.mjs";

/**
 * Compatibility oracle copied from the current legacy submitAttempt scoring
 * expressions in src/utils/apiClient.ts. This is intentionally an audit model,
 * not production code. Tests below pin known differences so they cannot be
 * mistaken for parity while the scoring contract is being decided.
 */
function legacyQuestionScore(question, answer) {
  const marks = Number(question.marks || 1);
  const penalty = Number(question.negativeMarks ?? ((question.marks || 1) / 3));
  const attempted = answer != null;
  const correct = attempted && answer === question.correctOption;
  const score = !attempted ? 0 : correct ? marks : -penalty;
  return {
    score: Math.max(0, Number(score.toFixed(2))),
    maxScore: marks,
    negativeMarksDeducted: attempted && !correct ? penalty : 0,
  };
}

test("AUDIT: missing question marks diverge when the trusted test default is not 1", () => {
  const question = { id: "q1", correctOption: "A" };
  const legacy = legacyQuestionScore(question, "A");
  const trusted = scoreAttempt({
    questions: [question],
    responses: { q1: "A" },
    defaultMarks: 2,
    defaultNegativeMarks: 0.5,
  });

  assert.deepEqual(
    { score: legacy.score, maxScore: legacy.maxScore },
    { score: 1, maxScore: 1 },
  );
  assert.deepEqual(
    { score: trusted.netScore, maxScore: trusted.maxScore },
    { score: 2, maxScore: 2 },
  );
  assert.notEqual(legacy.score, trusted.netScore);
});

test("AUDIT: missing negative marks diverge when the test default differs from one-third", () => {
  const question = { id: "q1", correctOption: "A", marks: 3 };
  const legacy = legacyQuestionScore(question, "B");
  const trusted = scoreAttempt({
    questions: [question],
    responses: { q1: "B" },
    defaultMarks: 3,
    defaultNegativeMarks: 0.5,
  });

  assert.equal(legacy.negativeMarksDeducted, 1);
  assert.equal(trusted.negDeduction, 0.5);
  assert.notEqual(legacy.negativeMarksDeducted, trusted.negDeduction);
});

test("AUDIT: explicit zero marks are treated as missing by legacy but preserved by trusted scorer", () => {
  const question = { id: "q1", correctOption: "A", marks: 0, negativeMarks: 0 };
  const legacy = legacyQuestionScore(question, "A");
  const trusted = scoreAttempt({
    questions: [question],
    responses: { q1: "A" },
    defaultMarks: 2,
    defaultNegativeMarks: 0.5,
  });

  assert.equal(legacy.score, 1);
  assert.equal(legacy.maxScore, 1);
  assert.equal(trusted.netScore, 0);
  assert.equal(trusted.maxScore, 0);
});

test("AUDIT: the scorer rejects formats without a defined single-option answer contract", () => {
  assert.throws(() => scoreAttempt({
    questions: [{ id: "essay1", questionType: "essay", correctOption: "A" }],
    responses: { essay1: "A" },
  }), /unsupported question type/);
});


/**
 * Compatibility oracle copied from src/app/examScoring.ts, the scoring path
 * used by the current App.tsx exam submit handler. It intentionally uses
 * test-level values for every question, unlike the Worker per-question policy.
 */
function legacyAppScore({ questions, responses, marksPerQuestion, negativeMarksPerQuestion }) {
  const correctCount = questions.filter(q => responses[q.id] != null && responses[q.id] === q.correctOption).length;
  const incorrectCount = questions.filter(q => responses[q.id] != null && responses[q.id] !== q.correctOption).length;
  const rawScore = correctCount * marksPerQuestion;
  const negDeduction = Number((incorrectCount * negativeMarksPerQuestion).toFixed(2));
  const netScore = Number(Math.max(0, rawScore - negDeduction).toFixed(2));
  return {
    netScore,
    maxScore: questions.length * marksPerQuestion,
    negDeduction,
  };
}

test("AUDIT: active App.tsx exam scoring diverges from trusted per-question scoring when question marks differ", () => {
  const questions = [
    { id: "q1", correctOption: "A", marks: 1, negativeMarks: 0.25 },
    { id: "q2", correctOption: "B", marks: 1, negativeMarks: 0.25 },
  ];
  const responses = { q1: "A", q2: "C" };
  const app = legacyAppScore({
    questions, responses, marksPerQuestion: 2, negativeMarksPerQuestion: 0.5,
  });
  const trusted = scoreAttempt({
    questions, responses, defaultMarks: 2, defaultNegativeMarks: 0.5,
  });

  assert.deepEqual(app, { netScore: 1.5, maxScore: 4, negDeduction: 0.5 });
  assert.deepEqual(
    { netScore: trusted.netScore, maxScore: trusted.maxScore, negDeduction: trusted.negDeduction },
    { netScore: 0.75, maxScore: 2, negDeduction: 0.25 },
  );
  assert.notDeepEqual(app, {
    netScore: trusted.netScore, maxScore: trusted.maxScore, negDeduction: trusted.negDeduction,
  });
});


test("AUDIT: App.tsx converts an explicit zero test-level marks value to the fallback 1", () => {
  // Mirrors the active submit handler expressions in src/App.tsx.
  const currentTest = { marksPerQuestion: 0, negativeMarksPerQuestion: 0 };
  const appMarks = currentTest.marksPerQuestion || 1;
  const appPenalty = currentTest.negativeMarksPerQuestion || 0;
  const questions = [{ id: "q1", correctOption: "A" }];
  const app = legacyAppScore({ questions, responses: { q1: "A" }, marksPerQuestion: appMarks, negativeMarksPerQuestion: appPenalty });
  const trusted = scoreAttempt({ questions, responses: { q1: "A" }, defaultMarks: 0, defaultNegativeMarks: 0 });
  assert.deepEqual(app, { netScore: 1, maxScore: 1, negDeduction: 0 });
  assert.deepEqual({ netScore: trusted.netScore, maxScore: trusted.maxScore, negDeduction: trusted.negDeduction },
    { netScore: 0, maxScore: 0, negDeduction: 0 });
});

test("AUDIT: App.tsx defaults omitted negative marks to zero while trusted definition defaults to one-third", () => {
  // The active App.tsx handler uses (negativeMarksPerQuestion || 0).
  // buildTrustedTestDefinition uses test-level marksPerQuestion / 3 when absent.
  const question = { id: "q1", correctOption: "A" };
  const app = legacyAppScore({ questions: [question], responses: { q1: "B" }, marksPerQuestion: 1, negativeMarksPerQuestion: 0 });
  const trusted = scoreAttempt({ questions: [question], responses: { q1: "B" }, defaultMarks: 1, defaultNegativeMarks: 1 / 3 });
  assert.equal(app.netScore, 0);
  assert.equal(app.negDeduction, 0);
  assert.equal(trusted.negDeduction, Number((1 / 3).toFixed(2)));
  assert.notEqual(app.negDeduction, trusted.negDeduction);
});


test("AUDIT: subject-level analytics exist but per-question overrides change subject maxima", () => {
  const questions = [
    { id: "history-1", subject: "History", correctOption: "A", marks: 1, negativeMarks: 0.25 },
    { id: "history-2", subject: "History", correctOption: "B", marks: 1, negativeMarks: 0.25 },
    { id: "science-1", subject: "Science", correctOption: "C", marks: 1, negativeMarks: 0.25 },
  ];
  const responses = { "history-1": "D", "history-2": "D", "science-1": "C" };
  const app = legacyAppScore({
    questions, responses, marksPerQuestion: 2, negativeMarksPerQuestion: 0.5,
  });
  const trusted = scoreAttempt({
    questions, responses, defaultMarks: 2, defaultNegativeMarks: 0.5,
  });
  const trustedSectorMap = new Map();
  for (const result of trusted.questionResults) {
    const current = trustedSectorMap.get(result.subject) || { total: 0, correct: 0, incorrect: 0, unattempted: 0, rawScore: 0, maxScore: 0 };
    current.total += 1;
    current.maxScore += result.marks;
    if (result.status === "correct") current.correct += 1;
    else if (result.status === "incorrect") current.incorrect += 1;
    else current.unattempted += 1;
    current.rawScore += result.score;
    trustedSectorMap.set(result.subject, current);
  }
  const trustedSectors = new Map([...trustedSectorMap].map(([subject, item]) => [
    subject, { score: Math.max(0, item.rawScore), maxScore: item.maxScore },
  ]));

  assert.equal(app.netScore, 1);
  assert.equal(trusted.netScore, 0.5);
  assert.deepEqual(trustedSectors.get("History"), { score: 0, maxScore: 2 });
  assert.deepEqual(trustedSectors.get("Science"), { score: 1, maxScore: 1 });
  // The Worker submission service exposes these per-subject aggregates in
  // sectorAnalysis; their maxima follow per-question marks, unlike App totals.
});

test("AUDIT: legacy maxScore preserves input precision while Worker rounds aggregate maxScore", () => {
  const questions = [
    { id: "q1", correctOption: "A", marks: 0.333 },
    { id: "q2", correctOption: "B", marks: 0.333 },
    { id: "q3", correctOption: "C", marks: 0.333 },
  ];
  const app = legacyAppScore({
    questions, responses: { q1: "A", q2: "B", q3: "C" },
    marksPerQuestion: 0.333, negativeMarksPerQuestion: 0,
  });
  const trusted = scoreAttempt({
    questions, responses: { q1: "A", q2: "B", q3: "C" },
    defaultMarks: 0.333, defaultNegativeMarks: 0,
  });

  assert.ok(Math.abs(app.maxScore - 0.999) < 1e-12);
  assert.equal(trusted.maxScore, 1);
  assert.notEqual(app.maxScore, trusted.maxScore);
});


test("AUDIT: submission service emits trusted subject analytics using question-level scoring", async () => {
  const { submitTrustedAttempt } = await import("../src/submitAttemptService.mjs");
  const testDefinition = {
    id: "analytics-test",
    title: "Analytics parity",
    category: "CGSSB",
    isPublished: true,
    questionCount: 3,
    durationMinutes: 30,
    marksPerQuestion: 2,
    negativeMarksPerQuestion: 0.5,
    sections: [{ id: "section-1", questionIds: ["history-1", "history-2", "science-1"] }],
  };
  const questions = [
    { id: "history-1", subject: "History", correctOption: "A", marks: 1, negativeMarks: 0.25 },
    { id: "history-2", subject: "History", correctOption: "B", marks: 1, negativeMarks: 0.25 },
    { id: "science-1", subject: "Science", correctOption: "C", marks: 1, negativeMarks: 0.25 },
  ];
  let savedAttempt;
  const repository = {
    async findAttemptByIdempotencyKey() { return null; },
    async loadPublishedTest() { return testDefinition; },
    async authorizeAttempt() { return true; },
    async loadStudentProfile(uid) { return { id: uid, name: "Synthetic student" }; },
    async loadCanonicalQuestions(ids) { return questions.filter(question => ids.includes(question.id)); },
    async commitAttemptAtomically({ attempt }) {
      savedAttempt = attempt;
      return { kind: "created", result: attempt };
    },
  };
  const result = await submitTrustedAttempt({
    uid: "student-analytics",
    submission: {
      testId: "analytics-test",
      clientAttemptId: "analytics-submission",
      timeTakenSeconds: 120,
      responses: { "history-1": "D", "history-2": "D", "science-1": "C" },
      questionStatuses: {},
    },
    repository,
    now: Date.parse("2026-12-06T00:00:00.000Z"),
  });

  assert.equal(result.ok, true);
  assert.equal(savedAttempt.score, 0.5);
  assert.deepEqual(savedAttempt.sectorAnalysis, [
    { subject: "History", total: 2, correct: 0, incorrect: 2, unattempted: 0, accuracy: 0, score: 0, maxScore: 2 },
    { subject: "Science", total: 1, correct: 1, incorrect: 0, unattempted: 0, accuracy: 100, score: 1, maxScore: 1 },
  ]);
});


test("AUDIT: Worker subject labels diverge from the App taxonomy normalization", () => {
  // src/app/examScoring.ts calls normalizeSubjectName(subject, question text).
  // The Worker currently preserves any non-empty raw subject and uses
  // "General" for a missing subject, so these examples intentionally pin
  // the mismatch without changing candidate-facing analytics or scoring.
  const questions = [
    { id: "cg-alias", subject: "Chhattisgarh Special Knowledge", correctOption: "A" },
    { id: "blank-subject", subject: "   ", correctOption: "B" },
  ];
  const result = scoreAttempt({
    questions,
    responses: { "cg-alias": "A", "blank-subject": "B" },
    defaultMarks: 1,
    defaultNegativeMarks: 0,
  });

  assert.deepEqual(
    result.questionResults.map(item => item.subject),
    ["Chhattisgarh Special Knowledge", "General"],
  );
  // Verified App normalizeSubjectName mappings for these exact inputs:
  // "Chhattisgarh Special Knowledge" -> "Chhattisgarh General Studies"
  // empty subject -> "Chhattisgarh General Studies"
  assert.notEqual(result.questionResults[0].subject, "Chhattisgarh General Studies");
  assert.notEqual(result.questionResults[1].subject, "Chhattisgarh General Studies");
});


test("AUDIT: persisted Worker subject analytics retain raw labels instead of App taxonomy", async () => {
  const { submitTrustedAttempt } = await import("../src/submitAttemptService.mjs");
  const testDefinition = {
    id: "subject-taxonomy-test",
    title: "Subject taxonomy parity",
    category: "CGSSB",
    isPublished: true,
    questionCount: 2,
    durationMinutes: 20,
    marksPerQuestion: 1,
    negativeMarksPerQuestion: 0,
    sections: [{ id: "section-1", questionIds: ["cg-alias", "blank-subject"] }],
  };
  const questions = [
    { id: "cg-alias", subject: "Chhattisgarh Special Knowledge", correctOption: "A" },
    { id: "blank-subject", subject: "   ", correctOption: "B" },
  ];
  let savedAttempt;
  const repository = {
    async findAttemptByIdempotencyKey() { return null; },
    async loadPublishedTest() { return testDefinition; },
    async authorizeAttempt() { return true; },
    async loadStudentProfile(uid) { return { id: uid, name: "Synthetic student" }; },
    async loadCanonicalQuestions(ids) { return questions.filter(question => ids.includes(question.id)); },
    async commitAttemptAtomically({ attempt }) {
      savedAttempt = attempt;
      return { kind: "created", result: attempt };
    },
  };
  const result = await submitTrustedAttempt({
    uid: "student-taxonomy",
    submission: {
      testId: "subject-taxonomy-test",
      clientAttemptId: "taxonomy-submission",
      timeTakenSeconds: 60,
      responses: { "cg-alias": "A", "blank-subject": "B" },
      questionStatuses: {},
    },
    repository,
    now: Date.parse("2026-12-06T00:00:00.000Z"),
  });

  assert.equal(result.ok, true);
  assert.deepEqual(savedAttempt.sectorAnalysis.map(item => item.subject), [
    "Chhattisgarh Special Knowledge",
    "General",
  ]);
  // Both labels normalize to "Chhattisgarh General Studies" in the active App.
  // Thus the Worker currently stores two sectors where App analytics combine one.
  assert.equal(savedAttempt.sectorAnalysis.length, 2);
});
