import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Catalog} from '@a2ui/web_core/v0_9';
import {basicCatalog} from '@a2ui/web_core/v0_9/basic_catalog';
import {parseJsonLines, replayV09Actions, replayV09Recoverable} from '../src/replay.mjs';
import {createTrustedV09Processor} from '../src/replay-catalogs.mjs';

const id = 'https://example.invalid/custom/v0_9';
const makeCatalog = (catalogId = id) => new Catalog(
  catalogId, '0.9',
  [...basicCatalog.components.values(), {...basicCatalog.components.get('Text'), name: 'LabText'}],
  [...basicCatalog.functions.values()], basicCatalog.themeSchema,
);
const create = catalogId => ({version: 'v0.9', createSurface: {surfaceId: 'fixture', catalogId}});
const update = {version: 'v0.9', updateComponents: {surfaceId: 'fixture', components: [
  {id: 'root', component: 'Column', children: ['label', 'button']},
  {id: 'label', component: 'LabText', text: {path: '/selection'}},
  {id: 'button', component: 'Button', child: 'label', action: {event: {name: 'confirm', context: {selection: {path: '/selection'}}}}},
]}};
const data = selection => ({version: 'v0.9', updateDataModel: {surfaceId: 'fixture', path: '/', value: {selection}}});
const remove = {version: 'v0.9', deleteSurface: {surfaceId: 'fixture'}};
const tap = {tap: {surfaceId: 'fixture', componentId: 'button'}};

test('explicit custom catalog supports full scripted Button action and state replay', async () => {
  const options = {trustedCatalogs: [makeCatalog()]};
  const steps = [{message: create(id)}, {message: update}, {message: data('alpha')}, tap,
    {message: data('beta')}, tap, {message: remove}];
  await assert.rejects(replayV09Actions(steps), /Catalog not found/);
  const report = await replayV09Actions(steps, options);
  assert.deepEqual(report.registeredCatalogIds, [basicCatalog.id, id]);
  assert.deepEqual(report.snapshots[1].components, ['root', 'label', 'button']);
  assert.deepEqual(report.actions, [
    {name: 'confirm', surfaceId: 'fixture', sourceComponentId: 'button', context: {selection: 'alpha'}},
    {name: 'confirm', surfaceId: 'fixture', sourceComponentId: 'button', context: {selection: 'beta'}},
  ]);
  assert.equal(report.snapshots.at(-1).exists, false);
  const jsonl = steps.map(JSON.stringify).join('\n') + '\n';
  assert.deepEqual(await replayV09Actions(parseJsonLines(jsonl.match(/.{1,7}/gs)), options), report);
  await assert.rejects(replayV09Actions(steps), /Catalog not found/);
});

test('recovery distinguishes unregistered catalog failure from allowed custom lifecycle', () => {
  const options = {trustedCatalogs: [makeCatalog()]};
  const unknown = create('https://example.invalid/unknown');
  const denied = replayV09Recoverable([create(id)]);
  assert.equal(denied.rejectedCount, 1);
  assert.equal(denied.events[0].state.exists, false);
  const report = replayV09Recoverable([unknown, create(id), update, data('alpha'), remove], options);
  assert.deepEqual(report.registeredCatalogIds, [basicCatalog.id, id]);
  assert.equal(report.rejectedCount, 1);
  assert.equal(report.events[0].outcome, 'rejected');
  assert.equal(report.events[0].errorSource, 'sdk');
  assert.equal(report.events[0].mutationOnReject, false);
  assert.equal(report.events[1].state.exists, true);
  assert.deepEqual(report.events[2].state.components, ['root', 'label', 'button']);
  assert.deepEqual(report.events[3].state.data, {selection: 'alpha'});
  assert.equal(report.events.at(-1).state.exists, false);
  assert.equal(report.safeToContinue, true);
});

test('trusted catalog validation is shared and default report shapes stay unchanged', async () => {
  for (const trustedCatalogs of [{}, [{}], [basicCatalog], [makeCatalog(), makeCatalog()], [makeCatalog('__BASIC_CATALOG__')]]) {
    await assert.rejects(replayV09Actions([], {trustedCatalogs}));
    assert.throws(() => replayV09Recoverable([], {trustedCatalogs}));
  }
  assert.throws(() => createTrustedV09Processor({trustedCatalogs: [makeCatalog('__BASIC_CATALOG__')]}), /Reserved catalog ID/);
  const basic = create('__BASIC_CATALOG__');
  const action = await replayV09Actions([{message: basic}]);
  const recovery = replayV09Recoverable([basic]);
  assert.equal(action.snapshots[0].exists, true);
  assert.equal(recovery.events[0].state.exists, true);
  assert.equal(Object.hasOwn(action, 'registeredCatalogIds'), false);
  assert.equal(Object.hasOwn(recovery, 'registeredCatalogIds'), false);
  assert.deepEqual(await replayV09Actions([{message: basic}], {trustedCatalogs: []}), action);
  assert.deepEqual(replayV09Recoverable([basic], {trustedCatalogs: []}), recovery);
});
