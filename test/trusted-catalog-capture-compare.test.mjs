import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Catalog} from '@a2ui/web_core/v0_9';
import {basicCatalog} from '@a2ui/web_core/v0_9/basic_catalog';
import {compareTrustedCatalogCapture} from '../src/trusted-catalog-capture.mjs';

const id = 'https://example.invalid/private-catalog';
const replacement = 'https://example.invalid/other-private-catalog';
const surfaceId = 'private-surface';
const catalog = (catalogId = id) => new Catalog(catalogId, '0.9',
  [...basicCatalog.components.values(), {...basicCatalog.components.get('Text'), name: 'PrivateText'}],
  [...basicCatalog.functions.values()], basicCatalog.themeSchema);
const create = (catalogId, target = surfaceId) => ({
  version:'v0.9', createSurface:{surfaceId:target,catalogId},
});
const data = {version:'v0.9', updateDataModel:{
  surfaceId,path:'/',value:{secret:'private-value-\u00e9'},
}};
const update = {version:'v0.9', updateComponents:{surfaceId,components:[
  {id:'private-component',component:'PrivateText',text:{path:'/secret'}},
]}};
const remove = {version:'v0.9', deleteSurface:{surfaceId}};
const encode = events => Buffer.from(events.map(event=>JSON.stringify(event)).join('\n')+'\n');
const compare = (raw, before, after, verifyChunks = false) =>
  compareTrustedCatalogCapture(raw, {beforeCatalogs:[before],afterCatalogs:[after],verifyChunks});

test('one capture compared with equivalent trusted catalogs reports only observed clean match', () => {
  const raw = encode([create(id),data,update,remove]);
  const original = Buffer.from(raw);
  const report = compare(raw,catalog(),catalog(),true);
  assert.equal(report.verdict,'observed-match-clean');
  assert.equal(report.inputFrames,4);
  assert.equal(report.chunksVerified,true);
  assert.equal(report.firstChangedIndex,null);
  assert.deepEqual(report.changedSteps,[]);
  assert.deepEqual(report.before,report.after);
  assert.equal(report.before.appliedCount,4);
  assert.equal(report.introducedRejections,0);
  assert.equal(report.resolvedRejections,0);
  assert.deepEqual(raw,original);
  assert.doesNotMatch(JSON.stringify(report),/private-|PrivateText|secret|registeredCatalogIds/);
});

test('removed registration identifies first divergence, new rejections and independent recovery', () => {
  const raw = encode([create(id),data,update,create('__BASIC_CATALOG__','control')]);
  const report = compare(raw,catalog(),catalog(replacement),true);
  assert.equal(report.verdict,'observed-drift');
  assert.equal(report.firstChangedIndex,0);
  assert.deepEqual(report.changedSteps.map(step=>step.index),[0,1,2]);
  assert.deepEqual(report.changedSteps[0],{
    index:0,operation:'createSurface',beforeOutcome:'applied',afterOutcome:'rejected',
    changes:['outcome','error-source','observed-state'],
  });
  assert.equal(report.introducedRejections,3);
  assert.equal(report.resolvedRejections,0);
  assert.equal(report.before.appliedCount,4);
  assert.equal(report.after.appliedCount,1);
  assert.equal(report.after.rejectedCount,3);
  assert.equal(report.after.safeToContinue,true);
  assert.doesNotMatch(JSON.stringify(report),/private-|PrivateText|secret|registeredCatalogIds|Catalog not found/);
  const restored = compare(raw,catalog(replacement),catalog());
  assert.equal(restored.verdict,'observed-drift');
  assert.equal(restored.introducedRejections,0);
  assert.equal(restored.resolvedRejections,3);
  assert.equal(restored.firstChangedIndex,0);
});

test('equally rejected capture is distinguished from a clean match', () => {
  const raw = encode([create('https://example.invalid/unknown'),create('__BASIC_CATALOG__','control')]);
  const report = compare(raw,catalog(),catalog());
  assert.equal(report.verdict,'observed-match-with-rejections');
  assert.equal(report.before.rejectedCount,1);
  assert.equal(report.after.rejectedCount,1);
  assert.equal(report.firstChangedIndex,null);
  assert.deepEqual(report.changedSteps,[]);
});

test('explicit trusted inputs and valid raw capture are required', () => {
  const raw = encode([create(id)]);
  for (const options of [{}, {beforeCatalogs:[catalog()],afterCatalogs:[]},
    {beforeCatalogs:[catalog()],afterCatalogs:[{}]},
    {beforeCatalogs:[catalog()],afterCatalogs:[catalog()],verifyChunks:'yes'}]) {
    assert.throws(()=>compareTrustedCatalogCapture(raw,options),
      error=>!/private-|PrivateText/.test(error.message));
  }
  for (const malformed of [Buffer.from('{}'),Buffer.from([255,10]),
    Buffer.concat([raw,Buffer.from('\n')]),Buffer.alloc(512*1024+1,10)]) {
    assert.throws(()=>compare(malformed,catalog(),catalog()),
      error=>!/private-|PrivateText/.test(error.message));
  }
});
