import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {stackCount,notePositions,pileOrder,jarMarkup} from '../../src/graphics/rediscover-motion.mjs';
import {pileFor,svgPile,registerPileTable,checkPile} from '../../src/dev/glassLab/pile.ts';

const T=3.5;
const table=JSON.parse(readFileSync('src/dev/glassLab/pile-nested-table.json','utf8')) as Record<string,number[]>;
registerPileTable(table);
const present=(arr:ReturnType<typeof pileFor>)=>arr.filter((x):x is NonNullable<typeof x>=>x!==null);

test('only the two-diary stage changes; all other visual-density bands remain intact',()=>{
  assert.deepEqual([0,1,2,3,4,5,6,9,10,15,25,40,60].map(stackCount),
    [0,1,2,3,3,3,5,5,7,9,11,13,15]);
  assert.equal(notePositions(2).length,2);
  assert.deepEqual([...pileOrder(2)].sort(),[0,1]);
  const markup=jarMarkup(2,-1,'two-jar');
  assert.equal((markup.match(/data-note-index=/g)??[]).length,2);
  assert.equal(jarMarkup(2,0,'two-draw').includes('data-moving-surface'),true);
  assert.equal(jarMarkup(2,1,'two-draw').includes('data-moving-surface'),true);
});

test('two notes have fully precomputed 3D poses and supported removal states',()=>{
 for(const without of [-1,0,1]){
   const key=`nested:2:${T}:${without}`;
   const data=table[key];
   assert.ok(Array.isArray(data),key);
   assert.equal(data!.length,6*(without===-1?2:1));
   const pile=pileFor('nested',2,T,without);
   assert.equal(pile.length,2);
   assert.equal(present(pile).length,without===-1?2:1);
   assert.deepEqual(checkPile(present(pile),T),[],key);
 }
 const rest=pileFor('nested',2,T);
 assert.ok(Math.abs(rest[0]!.center[0]-rest[1]!.center[0])>30,'two physically separate rolls');
 const svg=svgPile(2);
 assert.equal(svg.positions.length,2);
 assert.deepEqual([...svg.order].sort(),[0,1]);
 for(const i of [0,1]){
   const chosen=svgPile(2,i);
   assert.equal(chosen.positions.length,2);
   assert.ok(chosen.settle(1-i,900).every(Number.isFinite));
 }
});

test('both diary creation surfaces use the same cumulative count; reflections do not add a roll',()=>{
 const app=readFileSync('src/screens/App.tsx','utf8');
 const jar=readFileSync('src/components/JarArtwork.tsx','utf8');
 const shader=readFileSync('src/components/ShaderJarArtwork.tsx','utf8');
 assert.match(app,/<JarArtwork entryCount=\{total\}/);
 assert.match(app,/지금까지 \{total\}개의 칭찬이 쌓였어요/);
 assert.match(app,/onWrite=\{\(\) => \{[^\n]*startWrite\(undefined, homeDay\)/);
 assert.match(app,/lockedCta\}<\/Button>/);
 assert.match(app,/setEntryTotal\(count => count \+ 1\)/);
 assert.match(jar,/stackCount\(props.entryCount\)/);
 assert.match(shader,/stackCount\(entryCount\)/);
});
