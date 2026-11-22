import { useEffect, useState } from 'react';
import { Textbox } from './SettingsTab.jsx';
import builtIn from '../../my-beats.json';

const KEY = 'strudel-my-scripts';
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

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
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

export function saveScript(code) {
  const name = prompt('Name this script', lastName)?.trim();
  if (!name) return;
  const list = [...loadSaved().filter((s) => s.name !== name), { name, code: withoutVisual(code) }];
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch (e) {
    return alert('Could not save: ' + e.message);
  }
  lastName = name;
  window.dispatchEvent(new Event(KEY));
}

export function ScriptsTab({ context }) {
  const [search, setSearch] = useState('');
  const [active, setActive] = useState();
  const [saved, setSaved] = useState(loadSaved);
  useEffect(() => {
    const reload = () => {
      setSaved(loadSaved());
      setActive(lastName);
    };
    window.addEventListener(KEY, reload);
    return () => window.removeEventListener(KEY, reload);
  }, []);
  const store = (list) => {
    setSaved(list);
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch (e) {
      alert('Could not save: ' + e.message);
    }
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
                onClick={() => confirm(`Delete "${name}"?`) && store(saved.filter((s) => s.name !== name))}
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
