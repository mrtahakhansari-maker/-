import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('course links and pages are removed from both published copies',()=>{
  for(const directory of ['public','docs']){
    const html=fs.readFileSync(directory+'/index.html','utf8');
    assert.doesNotMatch(html,/#courses|#lesson|#course-detail|id="page-courses"/);
    assert.doesNotMatch(html,/gem-heading-icon/);
    assert.match(html,/href="#gem-check"/);
  }
});

test('the router displays available pages and redirects removed course routes',()=>{
  const script=fs.readFileSync('public/ui.js','utf8');
  const source=script.slice(script.indexOf('function route(){'),script.indexOf("$('#btn-logout').onclick"));
  const pages=['home','gem-check','support'].map(name=>({id:'page-'+name,active:false,classList:{toggle(_name,on){this.owner.active=on}}}));
  for(const page of pages)page.classList.owner=page;
  const elements={'#mobile-menu':{classList:{remove(){}}},'#hamburger':{setAttribute(){}}};
  const ctx=vm.createContext({location:{hash:'#home'},history:{replaceState(){}},PrestigeStore:{user:()=>null},accountUI(){},user:null,$:selector=>elements[selector],$$:selector=>selector==='.page'?pages:[],attempt:fn=>fn(),window:{scrollTo(){}},setTimeout(){},document:{querySelector(){return null}},localStorage:{getItem(){return null}},langKey:'language'});
  vm.runInContext(source+'\nroute()',ctx);assert.equal(pages[0].active,true);
  ctx.location.hash='#gem-check';vm.runInContext('route()',ctx);assert.equal(pages[1].active,true);
  ctx.location.hash='#courses';vm.runInContext('route()',ctx);assert.equal(pages[0].active,true);
});
