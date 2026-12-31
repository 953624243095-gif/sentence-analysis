import assert from 'node:assert/strict';
import test from 'node:test';
import { buildInitialTrainingExamples } from '../backend/ml/dataset.ts';
import { extractTextStatistics, preprocessText, SentenceMLEngine } from '../backend/ml/engine.ts';
import { hashPassword, RelationalStore, signJwt, verifyJwt, verifyPassword } from '../backend/store.ts';

test('preprocessing preserves negation and punctuation cues while dropping standard stopwords', () => {
  const tokens = preprocessText("I can't believe this is not working!");
  assert.ok(tokens.includes('cannot') || tokens.includes('not'), 'should retain negation');
  assert.ok(tokens.includes('__EXCL__'), 'should retain exclamation feature');
  assert.ok(!tokens.includes('the'), 'should exclude stopwords');
});

test('linguistic heuristic extraction computes counts, negation, and readability', () => {
  const stats = extractTextStatistics('I am never going back to that awful cafe! Really terrible.');
  assert.equal(stats.sentenceCount, 2);
  assert.equal(stats.exclamationCount, 1);
  assert.equal(stats.hasNegation, true);
  assert.ok(stats.negationTokens.includes('never'));
  assert.ok(stats.intensifierTokens.includes('really'));
  assert.ok(stats.wordCount >= 10);
});

test('ML engine trains on stratified split, computes valid metrics, and predicts unseen text', () => {
  const engine = new SentenceMLEngine();
  const examples = buildInitialTrainingExamples();
  assert.ok(examples.length >= 180, 'should contain rich baseline + 18 review-queue examples');
  assert.equal(
    examples.filter((e) => e.source === 'review_queue').length,
    18,
    'should include exactly 18 honestly labeled review-queue examples'
  );

  const model = engine.train(examples, 'Automated test training run');
  assert.ok(model.metrics.mood.testSize >= 20);
  assert.ok(model.metrics.mood.accuracy > 0.3, 'mood accuracy should far exceed random chance (16.7%)');
  assert.equal(model.metrics.mood.confusionMatrix.length, 6);

  const posPred = engine.predict('Thank you so much for your wonderful support, I feel grateful!');
  assert.equal(posPred.sentiment, 'Positive');
  assert.ok(posPred.moodConfidence > 0 && posPred.moodConfidence <= 1);
  assert.equal(posPred.moodProbabilities.length, 6);

  const angryPred = engine.predict('Stop ignoring my refund request, this outrageous billing error is infuriating!');
  assert.equal(angryPred.mood, 'Angry');
  assert.equal(angryPred.sentiment, 'Negative');

  const probSum = posPred.moodProbabilities.reduce((acc, p) => acc + p.probability, 0);
  assert.ok(Math.abs(probSum - 1) < 0.02, 'softmax probabilities should sum to ~1');
});

test('scrypt password hashing and JWT verification work securely', () => {
  const { hash, salt } = hashPassword('StrongPass!2026');
  assert.equal(verifyPassword('StrongPass!2026', hash, salt), true);
  assert.equal(verifyPassword('WrongPass!2026', hash, salt), false);

  const token = signJwt({ id: 'u1', email: 'test@example.com', role: 'user' }, 60);
  const payload = verifyJwt(token);
  assert.ok(payload);
  assert.equal(payload.sub, 'u1');
  assert.equal(payload.role, 'user');

  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifyJwt(tampered), null);
});

test('store strictly isolates analyses and share links per user', () => {
  const s = new RelationalStore();
  const suffix = `${Date.now()}`;
  const userA = s.createUser({
    name: 'Alice',
    email: `alice-${suffix}@example.com`,
    password: 'PasswordA123!',
  });
  const userB = s.createUser({
    name: 'Bob',
    email: `bob-${suffix}@example.com`,
    password: 'PasswordB123!',
  });

  const engine = new SentenceMLEngine();
  engine.initOrTrain(buildInitialTrainingExamples(), 'Load active model for isolation test');
  const pred = engine.predict('We had a wonderful afternoon reading together.');
  const recId = `test-rec-${suffix}`;
  s.insertAnalysis({
    ...pred,
    id: recId,
    userId: userA.id,
    text: 'We had a wonderful afternoon reading together.',
    mode: 'ml',
    isFavorite: false,
    isShared: false,
    shareToken: null,
    createdAt: new Date().toISOString(),
  });

  // User B must never see, favorite, or delete User A's record
  assert.equal(s.getAnalysisByIdForUser(recId, userB.id), null);
  assert.equal(s.toggleFavorite(recId, userB.id), null);
  assert.equal(s.deleteAnalysis(recId, userB.id), false);

  // Sharing works only when explicitly enabled, and stops immediately when revoked
  const shared = s.setShareState(recId, userA.id, true);
  assert.ok(shared && shared.shareToken);
  assert.ok(s.getSharedAnalysis(shared.shareToken!));
  s.setShareState(recId, userA.id, false);
  assert.equal(s.getSharedAnalysis(shared.shareToken!), null);

  // Clean up test users
  assert.equal(s.deleteUser(userA.id), true);
  assert.equal(s.deleteUser(userB.id), true);
});
