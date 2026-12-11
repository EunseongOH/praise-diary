import assert from 'node:assert/strict';
import test from 'node:test';
import { NOTE_STAGES, stackCount, notePositions, pileOrder, jarMarkup } from '../../src/graphics/rediscover-motion.mjs';
import { computePile, gap, jarInterior, ROLL_L, ROLL_R } from '../../src/dev/glassLab/pile.ts';

const stages: [number,number,number][] = [
  [0,0,0],[1,1,1],[2,2,2],[3,5,3],[6,9,5],
  [10,14,7],[15,24,9],[25,39,11],[40,59,13],[60,120,15],
];

test('visible notes are monotone, capped at fifteen, and not the count of selectable diaries', () => {
  assert.equal(NOTE_STAGES.length,9);
  for (const [start,end,count] of stages) {
    for (let diaries=start;diaries<=end;diaries++)
      assert.equal(stackCount(diaries),count,`diaries ${diaries}`);
  }
  for(const n of [-3,Number.NaN,Infinity])assert.equal(stackCount(n),0);
  assert.equal(stackCount(100000),15);
});

test('each density has unique notes and a matching paper in the SVG fallback', () => {
  for (const n of [0,1,2,3,5,7,9,11,13,15]) {
    const positions=notePositions(n), order=pileOrder(n);
    assert.equal(positions.length,n);
    assert.equal(order.length,n);
    assert.equal(new Set(order).size,n);
    for(const index of order)assert.ok(index>=0 && index<n);
    for(const [x,y] of positions) {
      assert.ok(x>=100&&x<=220,`note outside horizontal body: ${n} ${x}`);
      assert.ok(y>=180&&y<=300,`note outside vertical body: ${n} ${y}`);
    }
    const svg=jarMarkup(n,-1,'test-count-'+n);
    assert.equal((svg.match(/data-note-index=/g)||[]).length,n);
  }
});

test('higher-density 3D arrangements are finite, and preserve each selected-note identity', () => {
  for(const n of [7,9,11,13,15]){
    for(const removed of [-1,0,Math.floor(n/2),n-1]){
      const poses=computePile(n,3.5,removed);
      assert.equal(poses.length,n);
      assert.equal(poses.filter(Boolean).length,n-(removed===-1?0:1));
      const inner = jarInterior(3.5);
      for(const pos of poses.filter(Boolean)){
        assert.ok(pos!.center.every(Number.isFinite));
        assert.ok(pos!.axis.every(Number.isFinite));
        for (const u of [-ROLL_L / 2, 0, ROLL_L / 2]) {
          const x=pos!.center[0]+pos!.axis[0]*u;
          const y=pos!.center[1]+pos!.axis[1]*u;
          const z=pos!.center[2]+pos!.axis[2]*u;
          const rho=Math.hypot(x,z);
          assert.ok(y - ROLL_R >= inner.floor(rho) - 1.5,
            `roll below floor n=${n}, pick=${removed}`);
          assert.ok(rho + ROLL_R <= inner.wall(y) + 1,
            `roll outside bottle n=${n}, pick=${removed}`);
        }
      }
      // Roll-to-roll collisions would create distracting clipping in the glass.
      const rests=poses.filter((x): x is NonNullable<typeof x>=>x!==null);
      for(let i=0;i<rests.length;i++)for(let j=i+1;j<rests.length;j++)
        assert.ok(gap(rests[i]!,rests[j]!)>=2*ROLL_R-1.2,
          `roll overlap n=${n}, pick=${removed}, indexes=${i},${j}`);
    }
  }
});
