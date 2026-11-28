import { useEffect, useState } from 'react';
import { Textbox } from './SettingsTab.jsx';
import builtIn from '../../my-beats.json';

const VISUAL_KEY = 'strudel-my-scripts-visual';
const VISUAL = `all(x => x.pianoroll({ fold: 1, cycles: 4, fillActive: 1, active: '#f5c542', inactive: '#7c3aed', playheadColor: '#ff3b3b' }))\n\n`;
export const withVisual = (code) =>
  /\b_?(pianoroll|punchcard|scope|tscope|fscope|spectrum|spiral|pitchwheel)\(/.test(code) ? code : VISUAL + code;

const withoutVisual = (code) => code.replace(VISUAL, '');

const applyVisual = (code, on) => (on ? withVisual(code) : withoutVisual(code));

export function readVisualSetting() {
  try {
    return localStorage.getItem(VISUAL_KEY) !== '0';
  } catch {
    return true;
  }
}

const OLD_KEY = 'strudel-my-scripts';
const EVENT = 'strudel-scripts';
const SIGNED_OUT = 'Signed out. Reload the page and enter the passcode.';
let cache = null;

try {
  localStorage.removeItem('strudel-scripts-passcode');
} catch {}

async function api(method, body) {
  const res = await fetch('/api/scripts', {
    method,
    headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (res.status === 401) throw new Error(SIGNED_OUT);
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

function publish(list) {
  cache = list;
  window.dispatchEvent(new Event(EVENT));
}

function readLocal() {
  try {
    return JSON.parse(localStorage.getItem(OLD_KEY)) || [];
  } catch {
    return [];
  }
}

async function migrateLocal() {
  const local = readLocal().filter((l) => !cache?.some((s) => s.name === l.name));
  for (const { name, code } of local) {
    publish(await api('PUT', { name, code }));
  }
  localStorage.removeItem(OLD_KEY);
}

async function loadScripts() {
  publish(await api('GET'));
  await migrateLocal();
}

let lastName = '';

export function setVisual(context, on) {
  try {
    localStorage.setItem(VISUAL_KEY, on ? '1' : '0');
  } catch {}
  const editor = context.editorRef.current;
  const next = applyVisual(editor.code, on);
  if (next === editor.code) return;
  editor.setCode(next);
  if (context.started) context.handleEvaluate();
}

export async function saveScript(code) {
  const name = prompt('Name this script', lastName)?.trim();
  if (!name) return;
  try {
    const list = await api('PUT', { name, code: withoutVisual(code) });
    lastName = name;
    publish(list);
    await migrateLocal();
  } catch (e) {
    alert('Could not save: ' + e.message);
  }
}

export function ScriptsTab({ context }) {
  const [search, setSearch] = useState('');
  const [active, setActive] = useState();
  const [saved, setSaved] = useState(() => cache || readLocal());
  useEffect(() => {
    const reload = () => {
      setSaved(cache);
      setActive(lastName);
    };
    window.addEventListener(EVENT, reload);
    if (cache === null) loadScripts().catch((e) => console.warn('[scripts]', e.message));
    return () => window.removeEventListener(EVENT, reload);
  }, []);
  const remove = (name) => {
    if (cache === null) {
      const rest = readLocal().filter((s) => s.name !== name);
      localStorage.setItem(OLD_KEY, JSON.stringify(rest));
      return setSaved(rest);
    }
    return api('DELETE', { name })
      .then(publish)
      .catch((e) => alert('Could not delete: ' + e.message));
  };
  const scripts = [...builtIn.filter((b) => !saved.some((s) => s.name === b.name)), ...saved];
  const visible = scripts.filter(({ name }) => name.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="flex flex-col w-full h-full text-foreground">
      <Textbox placeholder="Search..." className="border-0" value={search} onChange={setSearch} />
      <div className="p-2 flex flex-col items-start border-t border-muted">
        {visible.map(({ name, code }) => (
          <div key={name} className="flex gap-3 items-baseline">
            <button
              className={`hover:opacity-50 text-left ${active === name ? 'underline' : ''}`}
              onClick={() => {
                setActive(name);
                lastName = name;
                context.editorRef.current.setCode(applyVisual(code, readVisualSetting()));
                if (context.started) context.handleEvaluate();
              }}
            >
              {name}
            </button>
            {saved.some((s) => s.name === name) && (
              <button
                className="hover:opacity-50 text-xs opacity-60"
                onClick={() => confirm(`Delete "${name}"?`) && remove(name)}
              >
                delete
              </button>
            )}
          </div>
        ))}
        {!visible.length && 'No scripts found'}
      </div>
    </div>
  );
}
