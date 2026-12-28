import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {resolve, dirname, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=file=>readFileSync(resolve(root,file),'utf8');
const skill='plugin/skills/pwa-quality/';
const manifests=['.codex-plugin','.claude-plugin'].map(dir=>JSON.parse(read('plugin/'+dir+'/plugin.json')));

test('Default reader and agent surfaces are in English',()=>{
  for(const path of ['README.md','plugin/README.md','.agents/plugins/marketplace.json',
    '.claude-plugin/marketplace.json','plugin/.codex-plugin/plugin.json','plugin/.claude-plugin/plugin.json',
    skill+'SKILL.md',skill+'agents/openai.yaml',skill+'assets/offline.html']){
    assert.doesNotMatch(read(path),/\p{Script=Cyrillic}|\bRussian\b/iu,path);
  }
  assert.match(read(skill+'agents/openai.yaml'),/default_prompt: ".+\$pwa-quality/);
  assert.match(read(skill+'SKILL.md'),/English by default/);
  assert.match(read(skill+'assets/calculator.html'),/<html lang="en">/);
  assert.match(read(skill+'assets/offline.html'),/<html lang="en">/);
  assert.match(read(skill+'assets/offline.ru.html'),/<html lang="ru">/);
});

test('Both packaged guides resolve locally and agree with the plugin version',()=>{
  const [codex,claude]=manifests;
  assert.equal(codex.version,claude.version);
  for(const path of ['plugin/README.md','plugin/README.ru.md']){
    const text=read(path);
    assert.equal(text.split('\n')[0],'# PWA Quality '+codex.version);
    assert.match(text,/node skills\/pwa-quality\/scripts\/assess.mjs skills\/pwa-quality\/assets\/example.json/);
    assert.match(text,/codex plugin add pwa-quality@istima-pwa/);
    const dir=dirname(resolve(root,path));
    for(const [,href] of text.matchAll(/\]\(([^)]+)\)/g)){
      if(href.startsWith('#')||href.startsWith('https://'))continue;
      const file=resolve(dir,href.split('#')[0]);
      assert(!relative(dir,file).startsWith('..'+sep),href);
      assert(statSync(file).isFile(),href);
    }
  }
  assert.match(read('plugin/README.ru.md'),/Установка/);
  assert.doesNotMatch(read('plugin/README.md'),/plugin\/skills\/|\.\/tests\//);
});
