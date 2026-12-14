import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeAudit,exception,summarizeAudits} from '../scripts/security-audit-core.mjs';
const lock={packages:{'node_modules/zod':{version:'3.25.76'}}};
const known={severity:'high',via:[{url:'https://github.com/advisories/'+exception.advisory}]};
const data=vulnerabilities=>({vulnerabilities});
test('known pinned Zod3 exposure is disclosed with transitive wrappers',()=>{
 const r=analyzeAudit(data({zod:known,'@a2ui/web_core':{severity:'high',via:['zod']}}),lock,new Date('2026-11-07'));
 assert.equal(r.ok,true);assert.equal(r.knownIssues.length,2);assert.deepEqual(r.acceptedException,[exception.advisory]);
});
test('unapproved new direct advisory and inherited advisory fail closed',()=>{
 const r=analyzeAudit(data({zod:known,vite:{severity:'high',via:[{url:'GHSA-new'}]}}),lock,new Date('2026-11-07'));
 assert.equal(r.ok,false);assert.equal(r.unapproved[0].name,'vite');
});
test('renewed exception is valid until but never at or after the exact UTC cutoff',()=>{
 assert.equal(exception.expires,'2026-12-21T00:00:00Z');
 const inherited=data({zod:known,'@a2ui/web_core':{severity:'high',via:['zod']}});
 assert.equal(analyzeAudit(inherited,lock,new Date('2026-12-08')).ok,true);
 assert.equal(analyzeAudit(inherited,lock,new Date('2026-12-14T00:00:00Z')).ok,true);
 assert.equal(analyzeAudit(inherited,lock,new Date('2026-12-20T23:59:59.999Z')).ok,true);
 for(const now of [new Date(exception.expires),new Date('2026-12-22'),new Date(NaN)]){
  const result=analyzeAudit(inherited,lock,now);
  assert.equal(result.ok,false);assert.equal(result.unapproved.length,2);
  assert.deepEqual(result.acceptedException,[]);
 }
});
test('unexpected Zod versions or multiple installations cannot pass',()=>{
 assert.equal(analyzeAudit(data({zod:known}),{packages:{'node_modules/zod':{version:'3.25.75'}}},new Date('2026-11-07')).ok,false);
 const duplicate={packages:{...lock.packages,'node_modules/sdk/node_modules/zod':{version:'3.25.76'}}};
 assert.equal(analyzeAudit(data({zod:known}),duplicate,new Date('2026-12-08')).ok,false);
});
test('renewal never accepts another advisory, deceptive URL, changed severity or mixed inherited finding',()=>{
 const now=new Date('2026-12-20');
 for(const zod of [
  {...known,via:[{url:'https://github.com/advisories/GHSA-other'}]},
  {...known,via:[{url:known.via[0].url+'-other'}]},
  {...known,via:[{url:'https://example.invalid/'+exception.advisory}]},
  {...known,via:[null]},
  {...known,severity:'critical'},
  {...known,via:[...known.via,{url:'https://github.com/advisories/GHSA-other'}]},
 ]) assert.equal(analyzeAudit(data({zod}),lock,now).ok,false);
 const result=analyzeAudit(data({zod:known,sdk:{severity:'high',via:['zod',{url:'https://github.com/advisories/GHSA-other'}]}}),lock,now);
 assert.equal(result.ok,false);assert.deepEqual(result.unapproved.map(item=>item.name),['sdk']);
});
test('clean audit is valid while malformed reports are rejected',()=>{
 assert.equal(analyzeAudit(data({}),{packages:{}},new Date('2026-11-07')).ok,true);
 assert.throws(()=>analyzeAudit({},lock),/Incomplete/);
});
test('a clean audit after expiry does not invent an unresolved Zod advisory',()=>{
 const now=new Date('2026-12-22');
 const clean=analyzeAudit(data({}),lock,now);
 const report=summarizeAudits([{name:'sdk',...clean},{name:'renderer',...clean}]);
 assert.equal(report.ok,true);assert.equal(report.unresolvedAdvisory,null);
 assert.deepEqual(clean.acceptedException,[]);
 assert.match(report.note,/not proof of a patched dependency/);
});
test('observed advisory remains disclosed even when expired; unrelated findings still fail closed',()=>{
 const now=new Date('2026-12-22');
 const clean=analyzeAudit(data({}),lock,now);
 const expired=analyzeAudit(data({zod:known}),lock,now);
 const mixed=summarizeAudits([{name:'sdk',...clean},{name:'renderer',...expired}]);
 assert.equal(mixed.ok,false);assert.equal(mixed.unresolvedAdvisory,exception.advisory);
 assert.deepEqual(expired.acceptedException,[]);
 const unrelated=analyzeAudit(data({zod:{...known,via:[{url:'https://github.com/advisories/GHSA-other'}]}}),lock,now);
 const other=summarizeAudits([{name:'sdk',...clean},{name:'renderer',...unrelated}]);
 assert.equal(other.ok,false);assert.equal(other.unresolvedAdvisory,null);
});
