import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const helperPath = new URL('../src/lib/confirmDelete.ts', import.meta.url);
const appPath = new URL('../App.tsx', import.meta.url);

assert.equal(existsSync(helperPath), true, 'confirmDelete helper must exist');

const helper = readFileSync(helperPath, 'utf8');
const app = readFileSync(appPath, 'utf8');

assert.match(helper, /Platform\.OS === 'web'/, 'web must use its own confirmation branch');
assert.match(helper, /window\?\..*confirm|window\.confirm/, 'web branch must call window.confirm');
assert.match(helper, /Alert\.alert/, 'native branch must call Alert.alert');
assert.match(helper, /style:\s*'cancel'/, 'native confirmation must expose a cancel action');
assert.match(helper, /style:\s*'destructive'/, 'native delete action must be destructive');

assert.match(app, /from ['"]\.\/src\/lib\/confirmDelete['"]/, 'App must import the helper');
assert.doesNotMatch(
  app,
  /DeleteConfirmModal|pendingDeleteEntry/,
  'App must not bypass the shared helper through a second confirmation mechanism',
);
assert.match(
  app,
  /const deletePackingItem[\s\S]{0,2200}confirmDelete\(/,
  'packing deletion must ask for confirmation',
);
assert.match(
  app,
  /const deleteExpense[\s\S]{0,2400}confirmDelete\(/,
  'expense deletion must ask for confirmation',
);
assert.match(
  app,
  /const confirmDeleteEntry[\s\S]{0,1600}confirmDelete\(/,
  'entry deletion must ask for confirmation',
);
assert.match(
  app,
  /function handleDeleteCity[\s\S]{0,2600}confirmDelete\(/,
  'city deletion must ask for confirmation',
);

console.log('confirm-delete static contract: pass');
