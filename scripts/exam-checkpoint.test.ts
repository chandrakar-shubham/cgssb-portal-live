import assert from 'node:assert/strict';
import type { MockTest } from '../src/types';
import { isExamCheckpointCompatible } from '../src/app/examCheckpoint';

const test = {
  id: 'test-checkpoint',
  questionCount: 3,
  sections: [
    { id: 'section-a', name: 'Section A', questionIds: ['q1', 'q2'] },
    { id: 'section-b', name: 'Section B', questionIds: ['q3'] },
  ],
} as MockTest;

const checkpoint = {
  testId: test.id,
  sessionId: 'session-1',
  questionCount: 3,
  questionIds: ['q1', 'q2', 'q3'],
  currentSectionIndex: 0,
  currentQuestionIndex: 1,
  secondsRemaining: 300,
  updatedAt: Date.now(),
};

assert.equal(isExamCheckpointCompatible(checkpoint, test), true);
assert.equal(isExamCheckpointCompatible({ ...checkpoint, questionIds: ['q1', 'q3', 'q2'] }, test), false);
assert.equal(isExamCheckpointCompatible({ ...checkpoint, questionCount: 2 }, test), false);
assert.equal(isExamCheckpointCompatible({ ...checkpoint, currentSectionIndex: 3 }, test), false);
assert.equal(isExamCheckpointCompatible({ ...checkpoint, currentQuestionIndex: 2 }, test), false);
assert.equal(isExamCheckpointCompatible({ ...checkpoint, secondsRemaining: 0 }, test), false);
assert.equal(isExamCheckpointCompatible({ ...checkpoint, updatedAt: Date.now() - 600_000, secondsRemaining: 30 }, test), false);

console.log('PASS exam checkpoint compatibility: exact question identity, section bounds, and expiry');
