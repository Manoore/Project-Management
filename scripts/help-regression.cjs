const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict');
const h={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/help-content.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:h});
assert.equal(h.helpGuideIds.size,h.helpGuides.length,'Guide identifiers must be unique');
for(const guide of h.helpGuides){for(const field of ['title','category','screen','summary','who','before','result','visibility'])assert.ok(guide[field]?.trim(),`${guide.id} needs ${field}`);assert.ok(guide.steps.length>=3);assert.ok(guide.tips.length>=1);for(const id of guide.related)assert.ok(h.helpGuideIds.has(id),`${guide.id} links to missing ${id}`);assert.ok(h.helpScreenNames.includes(guide.screen));}
for(const screen of h.helpScreenNames){assert.ok(h.helpGuides.some(g=>g.screen===screen),`Missing guidance for ${screen}`);assert.ok(h.helpGuideIds.has(h.helpForScreen(screen)));}
for(const role of ['viewer','member','manager','admin']){const path=h.onboardingGuides(role);assert.equal(new Set(path).size,path.length);for(const id of path)assert.ok(h.helpGuideIds.has(id));}
assert.ok(!h.onboardingGuides('viewer').includes('tasks'),'Viewer onboarding should not request editing');
assert.ok(h.onboardingGuides('admin').includes('roles'));assert.equal(h.helpForScreen('▦  Projects'),'project-views');
assert.ok(h.searchHelp('CSV').some(g=>g.id==='csv-import'));assert.ok(h.searchHelp('hours').some(g=>g.id==='time-logs'));assert.equal(h.searchHelp('not-a-real-feature-zz').length,0);assert.ok(h.searchHelp('','Reporting').every(g=>g.category==='Reporting'));
console.log(`PASS: ${h.helpGuides.length} complete guides, valid related links, every navigation section, role paths, contextual lookup and search`);
