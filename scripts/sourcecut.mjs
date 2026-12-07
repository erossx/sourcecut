#!/usr/bin/env node
import { mkdir, open, readFile, rmdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  cardSvg,
  descriptionText,
  normalizeProject,
  sourcePageHtml,
} from '../docs/sourcecut.mjs';

const usage = `SourceCut
  node scripts/sourcecut.mjs validate PROJECT.json
  node scripts/sourcecut.mjs export PROJECT.json NEW_DIRECTORY [--placement top|bottom] [--language en|ko]
`;

async function readProject(file) {
  const input = await readFile(file, 'utf8');
  return normalizeProject(JSON.parse(input.replace(/^\uFEFF/u, '')));
}

async function exportProject(project, destination, cardOptions) {
  const artifacts = [
    ['project.json', `${JSON.stringify(project, null, 2)}\n`],
    ['youtube-description.txt', descriptionText(project)],
    ['sources.html', sourcePageHtml(project)],
    ...project.sources.map((source) => [`card-${source.id}.svg`, cardSvg(source, cardOptions)]),
  ];

  await mkdir(destination);
  const createdFiles = [];
  try {
    for (const [name, data] of artifacts) {
      const path = join(destination, name);
      const file = await open(path, 'wx');
      createdFiles.push(path);
      try {
        await file.writeFile(data, 'utf8');
      } finally {
        await file.close();
      }
    }
  } catch (error) {
    await Promise.allSettled(createdFiles.map((path) => unlink(path)));
    await rmdir(destination).catch(() => {});
    throw error;
  }
  console.log(`Exported ${artifacts.length} files to ${destination}`);
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      language: { type: 'string' },
      placement: { type: 'string' },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }

  const [command, projectFile, destination] = positionals;
  if (command === 'validate' && positionals.length === 2 && !values.language && !values.placement) {
    const project = await readProject(projectFile);
    console.log(`Valid SourceCut project: ${project.sources.length} sources`);
    return;
  }
  if (command === 'export' && positionals.length === 3) {
    const language = values.language ?? 'en';
    const placement = values.placement ?? 'bottom';
    if (!['en', 'ko'].includes(language) || !['top', 'bottom'].includes(placement)) {
      throw new Error('Use --language en|ko and --placement top|bottom.');
    }
    await exportProject(await readProject(projectFile), destination, { language, placement });
    return;
  }
  console.error(usage);
  process.exitCode = 2;
}

try {
  await main();
} catch (error) {
  console.error(`SourceCut: ${error.message}`);
  process.exitCode = 1;
}
