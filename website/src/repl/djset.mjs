import { stack } from '@strudel/core';
import { setInterval, clearInterval } from 'worker-timers';

const KEY = 'strudel-dj-set';
const EVENT = 'strudel-dj-set';
const DEFAULTS = { names: [], cycles: 32, fade: 4 };
const start = (h) => (h.whole ?? h.part).begin;

let at = 0;
let fade = 0;
let prev = null;
let current = null;
let timer = null;
let editor = null;
let lookup = () => undefined;
let cueing = false;

const read = () => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) };
  } catch {
    return { ...DEFAULTS };
  }
};
export const set = { ...read(), playing: -1, from: 0 };

const emit = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ names: set.names, cycles: set.cycles, fade: set.fade }));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
};
export const onSetChange = (fn) => {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
};

const scaleGain = (pat, k) =>
  pat.withHap((h) => {
    const m = k(start(h));
    return m === 1 ? h : h.withValue((v) => (v && typeof v === 'object' ? { ...v, velocity: (v.velocity ?? 1) * m } : v));
  });

export function stitch(pat) {
  if (!at) return pat;
  const next = pat.late(at).filterHaps((h) => start(h) >= at);
  if (!prev) return next;
  const p = (t) => Math.min(Math.max((t - at) / fade, 0), 1);
  const out = prev.filterHaps((h) => start(h) < at + fade);
  if (!fade) return stack(out, next);
  return stack(
    scaleGain(out, (t) => Math.cos((p(t) * Math.PI) / 2)),
    scaleGain(next, (t) => Math.sin((p(t) * Math.PI) / 2)),
  );
}

export function editPattern(pat) {
  const out = stitch(pat);
  current = at ? pat.late(at) : pat;
  return out;
}

export function resetOffset() {
  at = 0;
  prev = null;
  current = null;
  stopSet();
}

export const update = (patch) => {
  Object.assign(set, patch);
  emit();
};

async function transition(code, when) {
  const sched = editor.repl.scheduler;
  editor.setCode(code);
  if (!sched.started) {
    at = 0;
    prev = null;
    return editor.evaluate();
  }
  prev = current;
  at = when;
  fade = Math.min(set.fade, set.cycles);
  let cps;
  const real = sched.setCps;
  sched.setCps = (c) => (cps = c);
  try {
    await editor.evaluate();
  } finally {
    sched.setCps = real;
  }
  if (cps === undefined) return;
  const apply = setInterval(() => {
    if (sched.started && sched.lastEnd < when) return;
    clearInterval(apply);
    if (sched.started) sched.setCps(cps);
  }, 10);
}

const nextBar = (sched) => (sched.started ? Math.ceil(sched.now() + 1) : 0);

async function cue(i, when) {
  const code = lookup(set.names[i]);
  if (code === undefined) return stopSet();
  update({ playing: i, from: when });
  await transition(code, when);
}

export function playOne(context, code) {
  stopSet();
  editor = context.editorRef.current;
  return transition(code, nextBar(editor.repl.scheduler));
}

export function playSet(context, find) {
  if (!set.names.length) return;
  editor = context.editorRef.current;
  lookup = find;
  stopSet();
  const sched = editor.repl.scheduler;
  timer = setInterval(() => {
    if (!sched.started || set.playing < 0 || cueing) return;
    if (sched.now() >= set.from + set.cycles - 1) skip();
  }, 50);
  cue(0, nextBar(sched));
}

export async function skip() {
  if (!timer || cueing) return;
  const sched = editor.repl.scheduler;
  if (sched.lastEnd < set.from + fade) return;
  const when = Math.min(set.from + set.cycles, Math.ceil(sched.now() + 1));
  cueing = true;
  try {
    await cue((set.playing + 1) % set.names.length, Math.max(when, Math.ceil(sched.now() + 0.5)));
  } finally {
    cueing = false;
  }
}

export function stopSet() {
  if (timer) clearInterval(timer);
  timer = null;
  if (set.playing !== -1) update({ playing: -1 });
}
