import { useEffect, useRef, useState } from 'react';
import { catalog, thread, media, isVideo } from './api';
import { clean } from './ui';

const plain = (h) => { const d = document.createElement('div'); d.innerHTML = clean(h); return d.textContent.slice(0, 140); };
const readWatched = () => {
  try { return JSON.parse(localStorage.getItem('watched')) || []; } catch { return []; }
};

function Video({ item, active, sound, wifiOnly }) {
  const ref = useRef(null);
  const net = navigator.connection?.type; // в iOS Safari тип сети недоступен
  const [allowed, setAllowed] = useState(!wifiOnly || net === 'wifi' || net === 'ethernet');
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // освобождаем память iOS, когда видео уходит с экрана
  useEffect(() => {
    const v = ref.current;
    return () => { if (v) { v.pause(); v.removeAttribute('src'); v.load(); } };
  }, [allowed]);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = !sound;
    if (active) v.play().catch(() => {}); else v.pause();
  }, [active, sound, allowed]);
  useEffect(() => {
    if (!active || ready || !allowed) return;
    const t = setTimeout(() => setProblem(true), 8000);
    return () => clearTimeout(t);
  }, [active, ready, allowed, attempt]);

  const retry = () => {
    setProblem(false); setAttempt(attempt + 1);
    ref.current.load(); ref.current.play().catch(() => {});
  };
  const poster = media(item.file.thumbnail);
  if (!allowed) return <button className="load" style={{ backgroundImage: `url("${poster}")` }} onClick={() => setAllowed(true)}>Загрузить видео</button>;
  return <>
    <video ref={ref} src={media(item.file.path)} poster={poster} muted autoPlay={active} playsInline loop preload="auto"
      onPlaying={() => { setReady(true); setProblem(false); }} onWaiting={() => setReady(false)} onError={() => setProblem(true)} />
    {active && problem && <button onClick={retry} style={{ position: 'absolute', top: '45%', left: '15%', right: '15%', background: '#000c' }}>Не загружается. Повторить</button>}
  </>;
}

export default function Reels({ board, hidden, hide, open, wifiOnly }) {
  const [items, setItems] = useState([]), [index, setIndex] = useState(0);
  const [sound, setSound] = useState(false), [status, setStatus] = useState('Ищу видео…');
  const queue = useRef(null), busy = useRef(false), alive = useRef(true);
  const [watched] = useState(() => new Set(readWatched()));

  async function more() {
    if (busy.current) return;
    busy.current = true;
    try {
      queue.current ||= (await catalog(board)).sort((a, b) => b.timestamp - a.timestamp);
      let found = [];
      while (alive.current && queue.current.length && found.length < 5) {
        const batch = queue.current.splice(0, 3);
        const res = await Promise.allSettled(batch.map(async (t) =>
          (await thread(board, t.num)).flatMap((p) => (p.files || []).filter(isVideo)
            .map((file) => ({ file, num: p.num, thread: t.num, text: p.comment })))));
        found = found.concat(res.flatMap((r) => r.value || []));
        found = found.filter((v) => !watched.has(v.file.path));
      }
      if (alive.current) { setItems((x) => x.concat(found)); setStatus(queue.current.length ? 'Ищу видео…' : 'Видео больше нет'); }
    } catch (e) { setStatus(e.message + '. Откройте вкладку заново.'); }
    busy.current = false;
  }
  useEffect(() => { alive.current = true; more(); return () => { alive.current = false; }; }, []);
  const list = items.filter((i) => !hidden.includes(i.num));
  useEffect(() => { if (items.length && index >= list.length - 3) more(); }, [index, list.length]);

  // запоминаем просмотренное, последние 3000 видео
  useEffect(() => {
    const path = list[index]?.file.path;
    if (!path) return;
    const all = readWatched();
    if (all.includes(path)) return;
    try { localStorage.setItem('watched', JSON.stringify([...all, path].slice(-3000))); } catch {}
  }, [index, list.length]);

  return <div className="reels" onScroll={(e) => setIndex(Math.round(e.target.scrollTop / e.target.clientHeight))}>
    {list.map((item, i) => <section key={item.num + item.file.path} style={Math.abs(i - index) <= 1 ? { background: `url("${media(item.file.thumbnail)}") center/contain no-repeat` } : null}>
      {(i === index || i === index + 1) && <Video item={item} active={i === index} sound={sound} wifiOnly={wifiOnly} />}
      <div className="overlay">
        <b>№{item.num}</b><p>{plain(item.text)}</p>
        <button onClick={() => setSound(!sound)}>{sound ? 'Выключить звук' : 'Включить звук'}</button>
        <button onClick={() => open(item.thread)}>Открыть тред</button>
        <button onClick={() => hide(item.num)}>Скрыть</button>
      </div>
    </section>)}
    <section className="status">{status}</section>
  </div>;
}
