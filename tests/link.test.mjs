import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveLinkRel,resolveLinkPreviewAddress} from '../dist/index.js';
test('new tab relation preserves explicit tokens while disallowing opener',()=>{
 assert.equal(resolveLinkRel('_BLANK','nofollow opener noreferrer'),'nofollow noreferrer noopener');
 assert.equal(resolveLinkRel('_blank','NoOpEnEr'),'NoOpEnEr');
 assert.equal(resolveLinkRel('_self','opener'),'opener');
 assert.equal(resolveLinkRel(undefined,undefined),undefined);
});
test('new-tab isolation survives an explicit mixed-case opener without existing isolation', () => {
 const relation = resolveLinkRel('_bLaNk', 'OpEnEr nofollow');
 const keywords = new Set((relation ?? '').split(/[\t\n\f\r ]+/).filter(Boolean).map(token => token.toLowerCase()));
 assert.ok(
  !keywords.has('opener') || keywords.has('noopener') || keywords.has('noreferrer'),
  'the resolved new-tab relation must not request an opener without isolation',
 );
});
test('preview resolves relative HTTP addresses but excludes nonnetwork protocols and invalid URLs',()=>{
 const base='https://example.test/guide/';
 assert.equal(resolveLinkPreviewAddress('../docs#top',base),'https://example.test/docs#top');
 assert.equal(resolveLinkPreviewAddress('//cdn.example.test/',base),'https://cdn.example.test/');
 for(const href of ['','   ','javascript:alert(1)','mailto:help@example.test','data:text/html,test','file:///tmp/test','http://['])assert.equal(resolveLinkPreviewAddress(href,base),'');
});
