import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readKclGitOverview } from '../../src/lib/kclReleaseGitOverview.ts';
const exec = promisify(execFile);
const git = (repo,...args)=>exec('git',['-C',repo,...args]);

test('overview reads local branch, dirty index and cached upstream only, preserves index bytes and HEAD',async()=>{
  const repo=await mkdtemp(join(tmpdir(),'kcl-release-overview-'));
  try {
    await git(repo,'init','-b','main');
    await git(repo,'config','user.name','KCL Fixture');await git(repo,'config','user.email','fixture@example.invalid');
    await writeFile(join(repo,'tracked.txt'),'base');await git(repo,'add','tracked.txt');await git(repo,'commit','-m','base');
    const head=(await git(repo,'rev-parse','HEAD')).stdout.trim();
    // Only a cached tracking ref; intentionally unreachable local remote, no network.
    await git(repo,'remote','add','origin',join(repo,'nonexistent-remote'));
    await git(repo,'update-ref','refs/remotes/origin/main',head);
    await git(repo,'branch','--set-upstream-to=origin/main','main');
    const clean=await readKclGitOverview(repo);
    assert.equal(clean.head,head);assert.equal(clean.branch,'main');assert.equal(clean.upstream,'origin/main');assert.equal(clean.ahead,0);assert.equal(clean.behind,0);assert.deepEqual(clean.blockers,[]);
    await writeFile(join(repo,'tracked.txt'),'changed');await git(repo,'add','tracked.txt');await writeFile(join(repo,'tracked.txt'),'unstaged too');await writeFile(join(repo,'untracked.txt'),'untracked');
    const indexBefore=await readFile(join(repo,'.git/index'));
    const dirty=await readKclGitOverview(repo);
    assert.equal(dirty.staged,1);assert.equal(dirty.unstaged,1);assert.equal(dirty.untracked,1);assert.ok(dirty.blockers.length>0);
    assert.deepEqual(await readFile(join(repo,'.git/index')),indexBefore);
    assert.equal((await git(repo,'rev-parse','HEAD')).stdout.trim(),head);
    assert.equal(await readFile(join(repo,'tracked.txt'),'utf8'),'unstaged too');
    assert.equal(await readFile(join(repo,'untracked.txt'),'utf8'),'untracked');
    await git(repo,'commit','-m','local commit');
    const outgoing=await readKclGitOverview(repo);assert.equal(outgoing.ahead,1);assert.ok(outgoing.blockers.some(x=>x.includes('commitok')));
    await git(repo,'branch','--unset-upstream');const unknown=await readKclGitOverview(repo);assert.equal(unknown.ahead,null);assert.equal(unknown.behind,null);assert.ok(unknown.blockers.some(x=>x.includes('upstream')));
    await git(repo,'checkout','--detach');const detached=await readKclGitOverview(repo);assert.equal(detached.branch,null);assert.ok(detached.blockers.some(x=>x.includes('ág')));
  } finally {await rm(repo,{recursive:true,force:true});}
});
