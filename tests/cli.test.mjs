import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cli = fileURLToPath(new URL('../scripts/sourcecut.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

test('CLI exports an editable card, an original timestamp, and a finished-video timestamp', async (context) => {
  const directory = await mkdtemp(join(tmpdir(), 'sourcecut-cli-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const project = join(directory, 'story.json');
  const destination = join(directory, 'export');
  await writeFile(project, JSON.stringify({
    version: 1,
    title: 'Sample story',
    videoUrl: 'https://example.org/review.mp4',
    sources: [{
      id: 'interview',
      title: 'Original interview',
      publisher: 'Example',
      url: 'https://youtu.be/M7lc1UVf-VE?t=4',
      start: 12, end: 18, sourceStart: 66, sourceEnd: 71,
    }],
  }));

  assert.equal(run('validate', project).status, 0);
  const exported = run('export', project, destination, '--placement', 'top');
  assert.equal(exported.status, 0, exported.stderr);
  assert.deepEqual((await readdir(destination)).sort(), [
    'card-interview.svg', 'project.json', 'sources.html', 'youtube-description.txt',
  ]);
  const card = await readFile(join(destination, 'card-interview.svg'), 'utf8');
  const page = await readFile(join(destination, 'sources.html'), 'utf8');
  const description = await readFile(join(destination, 'youtube-description.txt'), 'utf8');
  assert.match(card, /x="1230" y="54"/);
  assert.match(card, /1:06–1:11/);
  assert.match(page, /review\.mp4#t=12/);
  assert.match(description, /0:12 Original interview/);
  assert.match(description, /t=66s/);
  assert.equal(run('export', project, destination).status, 1);
  assert.equal(await readFile(join(destination, 'card-interview.svg'), 'utf8'), card);
});
