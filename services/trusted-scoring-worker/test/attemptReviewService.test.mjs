import test from "node:test";
import assert from "node:assert/strict";
import { loadAuthorizedAttemptReview } from "../src/attemptReviewService.mjs";

const baseAttempt = {
  id: "attempt-1",
  userId: "student-1",
  userName: "Test Student",
  testId: "test-1",
  score: 8,
  correctCount: 4,
  responses: { q1: "A", q2: { answer: "B", internal: "must not leak" }, qRogue: "D", "../bad": "D" },
  questionStatuses: { q1: "answered", q2: { status: "correct" }, "../bad": "correct" },
  sectorAnalysis: [{ subject: "Maths", score: 2, total: 1, internal: "must not leak" }],
  scoreBreakdown: {
    rawScore: 10,
    questionResults: [{ questionId: "q1", subject: "Maths", status: "correct", marks: 2, negativeMarks: 0, score: 2, correctOption: "A", explanation: "Trusted explanation", explanationHindi: "विश्वसनीय व्याख्या", internal: "must not leak" }],
    internalScoringField: "must not leak",
  },
  internalRepositoryField: "must not leak",
};

function repository(overrides = {}) {
  return {
    async loadAttemptForReview() {
      return {
        attempt: baseAttempt,
        releasePolicy: { mode: "manual", isReleased: false },
        isAuthorizedAdmin: false,
        ...overrides,
      };
    },
  };
}

test("requires authenticated identity and a valid attempt ID", async () => {
  assert.equal((await loadAuthorizedAttemptReview({ uid: "", attemptId: "attempt-1", repository: repository() })).status, 401);
  assert.equal((await loadAuthorizedAttemptReview({ uid: "student-1", attemptId: "../attempt", repository: repository() })).status, 400);
});

test("returns 404 for another student's attempt", async () => {
  const result = await loadAuthorizedAttemptReview({
    uid: "student-2", attemptId: "attempt-1", repository: repository(),
  });
  assert.equal(result.status, 404);
  assert.equal(result.error, "ATTEMPT_NOT_FOUND");
  assert.equal(result.result, undefined);
});

test("hides per-question correctness until trusted release", async () => {
  const result = await loadAuthorizedAttemptReview({
    uid: "student-1", attemptId: "attempt-1", repository: repository(),
  });
  assert.equal(result.status, 200);
  assert.equal(result.canViewSolutions, false);
  assert.equal(result.result.score, 8);
  assert.equal("scoreBreakdown" in result.result, false);
  assert.equal("internalRepositoryField" in result.result, false);
  assert.deepEqual(result.result.responses, { q1: "A" });
  assert.deepEqual(result.result.questionStatuses, { q1: "answered" });
  assert.deepEqual(result.result.sectorAnalysis, [{ subject: "Maths", score: 2, total: 1 }]);
});

test("reveals per-question breakdown only after trusted manual release", async () => {
  const result = await loadAuthorizedAttemptReview({
    uid: "student-1",
    attemptId: "attempt-1",
    repository: repository({ releasePolicy: { mode: "manual", isReleased: true } }),
  });
  assert.equal(result.canViewSolutions, true);
  assert.equal(result.result.scoreBreakdown.questionResults[0].status, "correct");
  assert.equal(result.result.scoreBreakdown.questionResults[0].correctOption, "A");
  assert.equal(result.result.scoreBreakdown.questionResults[0].explanation, "Trusted explanation");
  assert.equal(result.result.scoreBreakdown.questionResults[0].explanationHindi, "विश्वसनीय व्याख्या");
  assert.equal("internal" in result.result.scoreBreakdown.questionResults[0], false);
  assert.equal("internalScoringField" in result.result.scoreBreakdown, false);
});

test("server-authorized admin may review another user's attempt", async () => {
  const result = await loadAuthorizedAttemptReview({
    uid: "admin-1",
    attemptId: "attempt-1",
    repository: repository({ isAuthorizedAdmin: true }),
  });
  assert.equal(result.status, 200);
  assert.equal(result.canViewSolutions, true);
  assert.equal(result.result.scoreBreakdown.rawScore, 10);
});

test("does not trust a client-supplied admin flag", async () => {
  const repo = repository();
  const result = await loadAuthorizedAttemptReview({
    uid: "student-2", attemptId: "attempt-1", repository: repo,
    isAuthorizedAdmin: true,
  });
  assert.equal(result.status, 404);
});

test("fails closed when review persistence is unavailable", async () => {
  const result = await loadAuthorizedAttemptReview({
    uid: "student-1", attemptId: "attempt-1", repository: {},
  });
  assert.equal(result.status, 503);
});

test("does not reveal solutions for malformed release policy", async () => {
  const result = await loadAuthorizedAttemptReview({
    uid: "student-1",
    attemptId: "attempt-1",
    repository: repository({ releasePolicy: { mode: "scheduled", releaseAt: "invalid" } }),
  });
  assert.equal(result.canViewSolutions, false);
  assert.equal("scoreBreakdown" in result.result, false);
});

test("rejects repository response whose attempt ID differs from requested ID", async () => {
  const result = await loadAuthorizedAttemptReview({
    uid: "student-1",
    attemptId: "attempt-other",
    repository: repository(),
  });
  assert.equal(result.status, 503);
  assert.equal(result.error, "ATTEMPT_REPOSITORY_SCOPE_VIOLATION");
});


test("preserves all canonical exam palette statuses in review receipts", async () => {
  const attempt = {
    ...baseAttempt,
    questionStatuses: {
      q1: "not_visited", q2: "unanswered", q3: "answered",
      q4: "marked_for_review", q5: "answered_and_marked",
      q6: "markedForReview", leaked: "answer_key_exposed",
    },
  };
  const result = await loadAuthorizedAttemptReview({
    uid: "student-1", attemptId: "attempt-1",
    repository: { async loadAttemptForReview() {
      return { attempt, releasePolicy: { mode: "manual", isReleased: false }, isAuthorizedAdmin: false };
    } },
  });
  assert.deepEqual(result.result.questionStatuses, {
    q1: "not_visited", q2: "unanswered", q3: "answered",
    q4: "marked_for_review", q5: "answered_and_marked",
  });
});


test("released review fails closed when breakdown contains an unassigned question ID", async () => {
  const attempt = {
    ...baseAttempt,
    questionStatuses: { q1: "answered", q2: "unanswered" },
    scoreBreakdown: {
      rawScore: 2,
      questionResults: [
        { questionId: "q1", subject: "Maths", status: "correct", marks: 2, negativeMarks: 0, score: 2, correctOption: "A" },
        { questionId: "rogueQuestion", subject: "Maths", status: "correct", marks: 2, negativeMarks: 0, score: 2, correctOption: "B" },
      ],
    },
  };
  const result = await loadAuthorizedAttemptReview({
    uid: "student-1", attemptId: "attempt-1",
    repository: { async loadAttemptForReview() {
      return { attempt, releasePolicy: { mode: "manual", isReleased: true }, isAuthorizedAdmin: false };
    } },
  });
  assert.equal(result.status, 503);
  assert.equal(result.error, "ATTEMPT_REVIEW_UNAVAILABLE");
  assert.equal(result.result, undefined);
});

test("released review fails closed when a question breakdown is missing", async () => {
  const attempt = {
    ...baseAttempt,
    questionStatuses: { q1: "answered", q2: "unanswered" },
    scoreBreakdown: {
      rawScore: 2,
      questionResults: [
        { questionId: "q1", subject: "Maths", status: "correct", marks: 2, negativeMarks: 0, score: 2, correctOption: "A" },
      ],
    },
  };
  const result = await loadAuthorizedAttemptReview({
    uid: "student-1", attemptId: "attempt-1",
    repository: { async loadAttemptForReview() {
      return { attempt, releasePolicy: { mode: "manual", isReleased: true }, isAuthorizedAdmin: false };
    } },
  });
  assert.equal(result.status, 503);
  assert.equal(result.error, "ATTEMPT_REVIEW_UNAVAILABLE");
});
