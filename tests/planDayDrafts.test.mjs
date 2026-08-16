import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const buildPath = process.env.TRIPMATES_TEST_BUILD;

if (!buildPath) {
  throw new Error('TRIPMATES_TEST_BUILD is required');
}

const require = createRequire(import.meta.url);
const { buildPlanDayDrafts } = require(`${buildPath}/lib/helpers.js`);

const baseCity = {
  id: 'city-osaka',
  title: '大阪',
  destination: '大阪',
  dateRange: '关西 6 日',
  startDate: '2026-10-10',
  endDate: '2026-10-15',
  inviteCode: 'OSAKA6',
  members: ['强哥', '小美', '老王'],
  createdAt: '2026-07-10T00:00:00.000Z',
  updatedAt: '2026-07-10T00:00:00.000Z',
};

function makeGuide(note, index = 0) {
  const createdAt = `2026-07-10T00:00:0${index}.000Z`;

  return {
    id: `guide-${index}`,
    cityId: baseCity.id,
    kind: 'guide',
    title: '大阪五日攻略',
    note,
    tag: '景点',
    author: '强哥',
    meta: '手写',
    createdAt,
    updatedAt: createdAt,
    syncStatus: 'local',
  };
}

function printDrafts(label, drafts) {
  console.log(`\n[${label}] ${drafts.length} drafts`);
  for (const draft of drafts) {
    console.log(`${draft.date ?? '未排期'} | ${draft.tag} | ${draft.title}`);
  }
}

test('splits the persona Osaka guide at compact Day1-Day5 headings', () => {
  const guide = makeGuide([
    'Day1 到达大阪，心斋桥晚餐',
    'Day2 大阪城公园，梅田蓝天大厦',
    'Day3 环球影城一整天',
    'Day4 奈良公园喂鹿，东大寺',
    'Day5 黑门市场买手信，关西机场返程',
  ].join('\n'));

  const drafts = buildPlanDayDrafts(baseCity, [guide], baseCity.startDate);

  assert.equal(drafts.length, 5);
  assert.deepEqual(
    drafts.map((draft) => draft.date),
    ['2026-10-10', '2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14'],
  );
  assert.match(drafts[0].title, /到达大阪/);
  assert.match(drafts[4].title, /黑门市场/);
  assert.doesNotMatch(drafts[0].note, /大阪城公园/);
  assert.equal(drafts[0].tag, '交通');
  assert.equal(drafts[1].tag, '景点');
  printDrafts('Day1-Day5', drafts);
});

test('splits spaced Day 1 headings without leaking adjacent days', () => {
  const guide = makeGuide([
    'Day 1：西湖苏堤慢走',
    '晚上看音乐喷泉。',
    'Day 2 - 灵隐寺与法喜寺',
    '提前预约门票。',
    'Day 3 龙井村喝茶',
  ].join('\n'));

  const drafts = buildPlanDayDrafts(
    { ...baseCity, id: 'city-hangzhou', title: '杭州', endDate: '2026-10-12' },
    [guide],
    '2026-10-10',
  );

  assert.equal(drafts.length, 3);
  assert.match(drafts[1].title, /灵隐寺/);
  assert.match(drafts[1].note, /提前预约门票/);
  assert.doesNotMatch(drafts[1].note, /龙井村/);
  printDrafts('Day 1', drafts);
});

test('accepts Chinese 第1天 and abbreviated D1 headings across guides', () => {
  const first = makeGuide('第1天：外滩与南京路\n第 2 天 豫园吃小笼包', 0);
  const second = makeGuide('D1 武康路散步\nD 2：浦东机场返程', 1);

  const drafts = buildPlanDayDrafts(
    { ...baseCity, id: 'city-shanghai', title: '上海', endDate: '2026-10-13' },
    [second, first],
    '2026-10-10',
  );

  assert.equal(drafts.length, 4);
  assert.deepEqual(
    drafts.map((draft) => draft.date),
    ['2026-10-10', '2026-10-11', '2026-10-12', '2026-10-13'],
  );
  assert.match(drafts[0].title, /外滩/);
  assert.match(drafts[2].title, /武康路/);
  assert.equal(drafts[1].tag, '吃喝');
  assert.equal(drafts[3].tag, '交通');
  printDrafts('第1天 + D1', drafts);
});

test('evenly spreads an unstructured guide over the full trip date range', () => {
  const guide = makeGuide([
    '天守阁与大阪城公园',
    '中之岛河畔散步',
    '环球影城提前预约',
    '奈良公园和东大寺',
    '心斋桥与道顿堀晚餐',
    '黑门市场采买手信',
  ].join('，'));

  const drafts = buildPlanDayDrafts(baseCity, [guide], baseCity.startDate);

  assert.equal(drafts.length, 6);
  assert.deepEqual(
    drafts.map((draft) => draft.date),
    ['2026-10-10', '2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15'],
  );
  assert.match(drafts[0].note, /天守阁/);
  assert.match(drafts[5].note, /黑门市场/);
  printDrafts('无日标题兜底', drafts);
});
