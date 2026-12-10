import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Catalog} from '@a2ui/web_core/v0_9';
import {basicCatalog} from '@a2ui/web_core/v0_9/basic_catalog';
import {summarizeTrustedCatalogCapture} from '../src/trusted-catalog-capture.mjs';

const id = 'https://example.invalid/private-catalog';
const surfaceId = 'private-surface';
const catalog = () => new Catalog(id, '0.9',
  [...basicCatalog.components.values(), {...basicCatalog.components.get('Text'), name: 'PrivateText'}],
  [...basicCatalog.functions.values()], basicCatalog.themeSchema);
const create = catalogId => ({version:'v0.9', createSurface:{surfaceId,catalogId}});
const data = {version:'v0.9', updateDataModel:{surfaceId,path:'/',value:{secret:'private-value-\u00e9'}}};
const update = {version:'v0.9', updateComponents:{surfaceId,components:[
  {id:'private-component',component:'PrivateText',text:{path:'/secret'}},
]}};
const remove = {version:'v0.9', deleteSurface:{surfaceId}};
const encode = events => Buffer.from(events.map(event=>JSON.stringify(event)).join('\n')+'\n');

test('custom capture has structural evidence and full byte-trial equivalence', () => {
  const input = encode([create(id),data,update,remove]);
  const options = {trustedCatalogs:[catalog()]};
  const normal = summarizeTrustedCatalogCapture(input,options);
  const verified = summarizeTrustedCatalogCapture(input,{...options,verifyChunks:true});
  assert.deepEqual(verified,{...normal,chunksVerified:true});
  assert.equal(verified.appliedCount,4);
  assert.equal(verified.rejectedCount,0);
  assert.equal(verified.processedFrames,4);
  assert.equal(verified.steps[2].componentCount,1);
  assert.equal(verified.steps[3].surfacePresent,false);
  assert.equal(verified.safeToContinue,true);
  assert.doesNotMatch(JSON.stringify(verified),/private-|PrivateText|registeredCatalogIds|secret/);
});

test('unknown catalog is visible as rejected, then known catalog recovers', () => {
  const result = summarizeTrustedCatalogCapture(encode([create('https://example.invalid/unregistered-private'),create(id),data,remove]),{trustedCatalogs:[catalog()]});
  assert.equal(result.rejectedCount,1);
  assert.equal(result.appliedCount,3);
  assert.equal(result.steps[0].outcome,'rejected');
  assert.equal(result.steps[0].errorSource,'sdk');
  assert.equal(result.steps[0].surfacePresent,false);
  assert.equal(result.steps[1].surfacePresent,true);
  assert.doesNotMatch(JSON.stringify(result),/unregistered-private|private-surface/);
});

test('capture boundary rejects invalid inputs without private details', () => {
  const options={trustedCatalogs:[catalog()]};
  for (const raw of [Buffer.from('{}'),Buffer.from('\n'),Buffer.from([255,10]),
    Buffer.from('{"version":"v0.9","version":"v1.0","createSurface":{}}\n'),
    encode([{...create(id),version:'v1.0'}]),encode([{...create(id),deleteSurface:{surfaceId}}]),
    Buffer.concat([encode([create(id)]),Buffer.from('\n')]),
    encode(Array.from({length:201},()=>create(id))),Buffer.alloc(512*1024+1,10)]) {
    assert.throws(()=>summarizeTrustedCatalogCapture(raw,options),error=>!/private-|PrivateText/.test(error.message));
  }
  assert.throws(()=>summarizeTrustedCatalogCapture(encode([create(id)])));
  assert.throws(()=>summarizeTrustedCatalogCapture(encode([create(id)]),{trustedCatalogs:[]}));
});
