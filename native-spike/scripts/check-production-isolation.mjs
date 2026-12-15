import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const base='e4e6a0c2c9f0358835a6fba979009889515a628c';
const changed=execFileSync('git',['diff','--name-only','--no-renames',base,'HEAD'],{encoding:'utf8'}).trim().split('\n').filter(Boolean);
const allowed=p=>p.startsWith('native-spike/')||p==='.github/workflows/native-spike.yml'||/^docs\/spec\/standalone-[a-z-]+-2026-12-16\.md$/.test(p);
assert.ok(changed.every(allowed),'Production boundary changed: '+changed.filter(p=>!allowed(p)).join(', '));
console.log('Production source, backend, root dependencies, AIT config and deployment workflows are unchanged against pinned baseline.');
