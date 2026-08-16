import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const buildPath = process.env.TRIPMATES_TEST_BUILD;

if (!buildPath) {
  throw new Error('TRIPMATES_TEST_BUILD is required');
}

const require = createRequire(import.meta.url);
let participantHelpers = {};

try {
  participantHelpers = require(`${buildPath}/lib/expenseParticipants.js`);
} catch (error) {
  if (error?.code !== 'MODULE_NOT_FOUND') {
    throw error;
  }
}

const { formatParticipantSummary, normalizeParticipants } = participantHelpers;
const { summarizeCityBudget } = require(`${buildPath}/lib/helpers.js`);

test('defaults an empty participant list to every trip member', () => {
  assert.equal(typeof normalizeParticipants, 'function');
  assert.deepEqual(normalizeParticipants([], ['强哥', '小美', '老王']), ['强哥', '小美', '老王']);
});

test('formats all members as 全员 and a subset as joined names', () => {
  assert.equal(typeof formatParticipantSummary, 'function');
  const members = ['强哥', '小美', '老王'];

  assert.equal(formatParticipantSummary(members, members), '全员');
  assert.equal(formatParticipantSummary(['强哥', '老王'], members), '强哥+老王');
});

test('settles each expense only among its participants', () => {
  const summary = summarizeCityBudget(
    [
      {
        id: 'expense-1',
        cityId: 'city-1',
        title: '双人晚饭',
        amount: 300,
        payer: '强哥',
        participants: ['强哥', '小美'],
        category: '吃喝',
        author: '强哥',
        createdAt: '2026-07-10T00:00:00.000Z',
        updatedAt: '2026-07-10T00:00:00.000Z',
      },
    ],
    ['强哥', '小美', '老王'],
  );

  const byName = Object.fromEntries(summary.people.map((person) => [person.name, person]));
  assert.equal(byName['强哥'].share, 150);
  assert.equal(byName['小美'].share, 150);
  assert.equal(byName['老王'].share, 0);
  assert.deepEqual(summary.transfers, [{ from: '小美', to: '强哥', amount: 150 }]);
});
