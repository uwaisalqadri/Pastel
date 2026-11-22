#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import { join, relative, resolve, sep } from 'node:path';

const DIR = resolve(process.argv[2] || join(os.homedir(), 'Downloads'));
const PORT = Number(process.env.PORT || 5432);
const ORIGINS = ['https://strudel.uwaisalqadri.com', 'http://localhost:4321', 'http://localhost:3009'];
const AUDIO = /\.(wav|mp3|ogg|flac|m4a|aif|aiff)$/i;
const TYPES = { wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aif: 'audio/aiff', aiff: 'audio/aiff' };

async function walk(dir, depth = 0) {
  if (depth > 4) return [];
  const out = [];
  for (const d of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (d.name.startsWith('.')) continue;
    const p = join(dir, d.name);
    if (d.isDirectory()) out.push(...(await walk(p, depth + 1)));
    else if (AUDIO.test(d.name)) out.push(p);
  }
  return out;
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function soundName(rel, taken) {
  const parts = rel.split('/');
  const stem = slug(parts.at(-1).replace(/\.[^.]+$/, '')) || 'sample';
  if (!taken.has(stem)) return stem;
  const named = slug(parts.slice(0, -1).join('_') || 'downloads') + '_' + stem;
  let name = named;
  for (let i = 2; taken.has(name); i++) name = `${named}_${i}`;
  return name;
}

export function safePath(root, urlPath) {
  const p = resolve(root, '.' + decodeURIComponent(urlPath));
  return p === root || p.startsWith(root + sep) ? p : null;
}

async function banks() {
  const b = { _base: `http://localhost:${PORT}/` };
  for (const f of await walk(DIR)) {
    const rel = relative(DIR, f).split(sep).join('/');
    b[soundName(rel, new Set(Object.keys(b)))] = [rel.split('/').map(encodeURIComponent).join('/')];
  }
  return b;
}

if (process.argv.includes('--self-test')) {
  const assert = (await import('node:assert')).strict;
  assert.equal(soundName('samples/HOOK DRAFT 02.wav', new Set()), 'hook_draft_02');
  assert.equal(soundName('samples/VERSE 1.wav', new Set(['verse_1'])), 'samples_verse_1');
  assert.equal(soundName('VERSE 1.wav', new Set(['verse_1', 'downloads_verse_1'])), 'downloads_verse_1_2');
  assert.equal(safePath('/r', '/../etc/passwd'), null);
  assert.equal(safePath('/r', '/%2e%2e/etc/passwd'), null);
  assert.equal(safePath('/r', '/a%20b.wav'), '/r/a b.wav');
  console.log('ok');
  process.exit(0);
}

http
  .createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && !ORIGINS.includes(origin)) return res.writeHead(403).end();
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/' || path === '/strudel.json') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(await banks()));
    }
    const file = safePath(DIR, path);
    if (!file || !AUDIO.test(file) || !(await stat(file).catch(() => null))?.isFile()) return res.writeHead(404).end();
    res.setHeader('Content-Type', TYPES[file.split('.').pop().toLowerCase()]);
    createReadStream(file).pipe(res);
  })
  .listen(PORT, '127.0.0.1', () => {
    console.log(`Serving audio from ${DIR} on http://localhost:${PORT}`);
    console.log(`Open the Sounds tab > local in Strudel, or run samples('local:')`);
  });
