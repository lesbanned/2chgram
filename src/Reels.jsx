import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { catalog, thread, media, isVideo } from './api';
import { clean, useStored } from './ui';
import { filterOn, isPorn } from './nsfw';

const CSS = `
.reels{cursor:pointer;overscroll-behavior:contain;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.reels video{position:absolute;left:0;width:100%;height:100%;object-fit:contain;touch-action:pan-y}
.reels button{touch-action:manipulation}
.reels .overlay{z-index:1;pointer-events:none}
.reels .overlay button{pointer-events:auto;min-height:40px}
.reels .center{position:absolute;z-index:1;left:15%;right:15%;height:64px;margin-top:-32px;background:#000a;border:0;color:#fff}
.reels .mark{pointer-events:none;background:none;font-size:56px}
.reels .overlay .seek{pointer-events:auto;display:block;width:100%;height:36px;margin:0;padding:0;border:0;accent-color:#e8620c;touch-action:none}
.reels .save{position:absolute;z-index:1;right:12px;top:calc(env(safe-area-inset-top) + 12px);width:44px;height:44px;padding:0;display:grid;place-items:center;border:0;border-radius:50%;background:#0008;color:#fff}
.reels .save.ready{background:#e8620c}
.reels .save.loading svg{animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.reels .overlay{bottom:calc(env(safe-area-inset-bottom) + 62px)}
.reels .overlay b,.reels .overlay p{display:block;height:20px;line-height:20px;margin:0 0 4px;overflow:hidden}
.reels .overlay p{height:40px;margin-bottom:8px}
.reels .row-buttons{display:flex;gap:6px;height:40px}
.reels .row-buttons button{margin:0;white-space:nowrap;font-size:14px}
.reels .seek-box{height:36px}
.reels .filtering{position:fixed;inset:0;height:100vh;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:32px;text-align:center;background:#000;pointer-events:none}
.reels .filtering svg{color:#e8620c}
.reels .filtering .ring{stroke-dasharray:60 30;transform-origin:center;animation:spin 2.4s linear infinite}
.reels .filtering .scan{animation:scan 1.4s ease-in-out infinite alternate}
.reels .filtering p{margin:0;max-width:260px;animation:pulse 1.6s ease-in-out infinite}
@keyframes scan{from{transform:translateY(-10px)}to{transform:translateY(10px)}}
@keyframes pulse{50%{opacity:.45}}
.reels .row-buttons button{padding:6px 8px;font-size:13px;min-width:0}
.reels .row-buttons .heart{width:40px;flex:none;display:grid;place-items:center;padding:0}
`;

// память вкладки: после треда Reels открывается на том же месте
const stores = {};
const newStore = () => ({ items: [], queue: null, index: 0, busy: false, error: '', notify: () => {} });

const readWatched = () => {
  try { return JSON.parse(localStorage.getItem('watched')) || []; } catch { return []; }
};
const plain = (h) => new DOMParser().parseFromString(clean(h), 'text/html').body.textContent.slice(0, 140);
const canWebm = !!document.createElement('video').canPlayType('video/webm');
const playable = (f) => isVideo(f) && (canWebm || !/\.webm$/i.test(f.path));
const timeout = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('Долгий ответ')), 12000))]);

async function load(store, board) {
  if (store.busy) return;
  store.busy = true; store.error = ''; store.notify();
  try {
    store.queue ||= (await timeout(catalog(board))).sort((a, b) => b.timestamp - a.timestamp);
    const watched = new Set(readWatched());
    let count = 0;
    while (store.queue.length && count < 5) {
      const batch = store.queue.splice(0, 3);
      const res = await Promise.allSettled(batch.map(async (t) =>
        (await timeout(thread(board, t.num))).flatMap((p) => (p.files || []).filter(playable)
          .map((file) => ({ file, num: p.num, thread: t.num, text: p.comment })))));
      for (const v of res.flatMap((r) => r.value || [])) {
        if (watched.has(v.file.path)) continue;
        if (filterOn() && await isPorn(media(v.file.thumbnail))) continue;
        count++;
        store.items = store.items.concat(v);
        store.notify();
      }
    }
  } catch (e) { store.error = e.message; }
  store.busy = false; store.notify();
}

function SeekBar({ box }) {
  const [time, setTime] = useState(0), [length, setLength] = useState(0);
  const video = () => box.current?.querySelector('video[data-active="1"]');
  useEffect(() => {
    const timer = setInterval(() => {
      const v = video();
      if (!v) return;
      setTime(v.currentTime);
      setLength(Number.isFinite(v.duration) ? v.duration : 0);
    }, 200);
    return () => clearInterval(timer);
  }, []);
  const seek = (e) => {
    const v = video(), t = Number(e.target.value);
    if (v) v.currentTime = t;
    setTime(t);
  };
  return <input className="seek" type="range" min="0" max={length || 1} step="0.1" value={time} disabled={!length} onChange={seek} aria-label="Перемотка" />;
}

// iOS не даёт писать в галерею напрямую: скачиваем, затем открываем меню «Поделиться»
function SaveButton({ file }) {
  const [state, setState] = useState('idle');
  const ready = useRef(null);
  const save = async () => {
    if (ready.current) {
      try { await navigator.share({ files: [ready.current] }); setState('ready'); }
      catch (e) { if (e.name !== 'AbortError') setState('error'); }
      return;
    }
    setState('loading');
    try {
      const res = await fetch(media(file.path));
      if (!res.ok) throw new Error(res.status);
      const webm = /\.webm$/i.test(file.path);
      const data = new File([await res.blob()], file.path.split('/').pop(), { type: webm ? 'video/webm' : 'video/mp4' });
      if (!navigator.canShare?.({ files: [data] })) throw new Error('share');
      ready.current = data;
      setState('ready');
    } catch { setState('error'); }
  };
  const label = { idle: 'Скачать видео', loading: 'Скачиваю', ready: 'Сохранить в галерею', error: 'Не вышло, повторить' }[state];
  return <button className={`save ${state}`} onClick={save} disabled={state === 'loading'} aria-label={label}>
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      {state === 'loading' ? <path d="M12 3a9 9 0 1 1-9 9" />
        : state === 'error' ? <path d="M12 6v8M12 18v.1" />
        : <path d="M12 3v12M7 10l5 5 5-5M5 20h14" />}
    </svg>
  </button>;
}

function Player({ item, top, ahead, active, paused, sound, enabled, onBlocked, onStarted }) {
  const ref = useRef(null);
  const [problem, setProblem] = useState(false);
  const src = enabled ? media(item.file.path) : '';

  useEffect(() => {
    const v = ref.current;
    setProblem(false);
    if (src) { v.src = src; v.load(); }
    return () => { v.pause(); v.removeAttribute('src'); v.load(); };
  }, [src]);

  useEffect(() => {
    const v = ref.current;
    v.dataset.active = active ? '1' : '';
    v.muted = !sound;
    if (!active && v.currentTime) v.currentTime = 0; // при возврате начинаем заново
    if (!active) {
      v.pause();
      if (!ahead || !src) return;
      // iOS не грузит видео заранее сам: тихо запускаем следующие и ставим на паузу
      const stop = () => {
        const b = v.buffered;
        if (v.currentTime < 1 && !(b.length && b.end(0) >= 3)) return;
        v.removeEventListener('timeupdate', stop);
        v.pause(); v.currentTime = 0;
      };
      const timer = setTimeout(() => {
        v.muted = true;
        v.addEventListener('timeupdate', stop);
        v.play().catch(() => {});
      }, ahead === 1 ? 200 : 1200);
      return () => { clearTimeout(timer); v.removeEventListener('timeupdate', stop); };
    }
    if (paused || !src) { v.pause(); return; }
    delete v.dataset.user;
    start();
  }, [active, ahead, paused, sound, src]);

  // запуск: если iOS не разрешает звук без касания, играем без звука
  function start() {
    const v = ref.current;
    v.play().catch((e) => {
      if (e.name === 'NotAllowedError' && !v.muted) { v.muted = true; onBlocked(); v.play().catch(() => {}); }
    });
  }
  // активное видео не должно останавливаться само
  const resume = () => {
    const v = ref.current;
    if (v.dataset.active && !v.dataset.user && !document.hidden && v.getAttribute('src') && v.paused) start();
  };

  // зависшую загрузку один раз перезапускаем, потом предлагаем кнопку
  useEffect(() => {
    if (!active || paused || !src) return;
    let last = -1, stuck = 0, retried = false;
    const timer = setInterval(() => {
      const v = ref.current;
      resume();
      stuck = v.currentTime === last ? stuck + 1 : 0;
      last = v.currentTime;
      if (stuck === 0) setProblem(false);
      if (stuck < 6) return;
      stuck = 0;
      if (retried) return setProblem(true);
      retried = true; v.load(); v.play().catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [active, paused, src]);

  const retry = () => { setProblem(false); ref.current.load(); ref.current.play().catch(() => {}); };

  return <>
    <video ref={ref} style={{ top }} poster={media(item.file.thumbnail)} muted playsInline loop preload="auto"
      onPause={resume} onCanPlay={resume} onPlaying={() => active && onStarted()} onError={() => src && setProblem(true)} />
    {active && problem && <button className="center" style={{ top: `calc(${top} + 50%)` }} onClick={retry}>Не загружается. Повторить</button>}
  </>;
}

export default function Reels({ board, hidden, hide, open, wifiOnly }) {
  const store = (stores[board + filterOn()] ||= newStore());
  const [, render] = useState(0);
  const [index, setIndex] = useState(store.index);
  const [sound, setSound] = useState(true), [paused, setPaused] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const audible = sound && !blocked;
  const [approved, setApproved] = useState([]);
  const box = useRef(null);
  const [started, setStarted] = useState(() => store.items.length > 0);
  const [favVideos, setFavVideos] = useStored('favVideos', []);
  const isFav = (item) => favVideos.some((f) => f.file.path === item.file.path);
  const toggleFav = (item) => setFavVideos(isFav(item)
    ? favVideos.filter((f) => f.file.path !== item.file.path)
    : [{ board, num: item.num, thread: item.thread, text: item.text, file: { path: item.file.path, thumbnail: item.file.thumbnail } }, ...favVideos]);
  const net = navigator.connection?.type; // в iOS Safari тип сети недоступен
  const auto = !wifiOnly || net === 'wifi' || net === 'ethernet';
  const list = store.items.filter((i) => !hidden.includes(i.num));

  useLayoutEffect(() => {
    store.notify = () => render((n) => n + 1);
    const restore = () => { box.current.scrollTop = store.index * box.current.clientHeight; };
    restore();
    addEventListener('resize', restore);
    return () => { removeEventListener('resize', restore); store.notify = () => {}; };
  }, []);

  useEffect(() => {
    if (!store.error && (!store.queue || store.queue.length) && index >= list.length - 6) load(store, board);
  }, [index, list.length, store.busy]);

  useEffect(() => {
    store.index = index;
    setPaused(false);
  }, [index]);

  useEffect(() => {
    const path = list[index]?.file.path;
    const all = readWatched();
    if (!path || all.includes(path)) return;
    try { localStorage.setItem('watched', JSON.stringify([...all, path].slice(-3000))); } catch {}
  }, [index, list.length]);

  // пауза при сворачивании приложения
  useEffect(() => {
    const f = () => {
      const v = box.current?.querySelector('video[data-active="1"]');
      if (!v) return;
      if (document.hidden) v.pause(); else { setPaused(false); v.play().catch(() => {}); }
    };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);

  const tap = (e) => {
    if (e.target.closest('button,input')) return;
    const v = box.current.querySelector('video[data-active="1"]');
    if (!v) return;
    if (blocked && sound) return unlock(); // первое касание включает звук, а не паузу
    if (v.paused) { delete v.dataset.user; v.play().catch(() => {}); setPaused(false); }
    else { v.dataset.user = '1'; v.pause(); setPaused(true); }
  };
  // звук включаем сразу всем трём плеерам внутри касания, иначе iOS не разрешит
  const unlock = () => setAudio(true);
  const toggleSound = () => setAudio(!audible);
  const setAudio = (on) => {
    box.current.querySelectorAll('video').forEach((v) => {
      v.muted = !on;
      if (on && !v.dataset.active && v.src) v.play().then(() => { if (!v.dataset.active) v.pause(); }).catch(() => {});
    });
    setSound(on);
    setBlocked(false);
  };
  const onScroll = (e) => {
    const next = Math.round(e.target.scrollTop / e.target.clientHeight);
    if (next !== index) { setPaused(false); setIndex(next); }
  };

  const first = Math.max(0, index - 1); // четыре плеера: предыдущий, текущий и два следующих
  const near = [0, 1, 2, 3].map((n) => first + n).filter((i) => list[i]).sort((a, b) => (a % 4) - (b % 4));
  const current = list[index];
  const enabled = (item) => auto || approved.includes(item.file.path);
  const done = store.queue && !store.queue.length && !store.busy;

  // заставка, пока фильтр ищет и проверяет первое видео
  const filtering = filterOn() && !started && !done && !store.error && (!current || enabled(current));

  return <div className="reels" ref={box} onScroll={onScroll} onClick={tap}>
    <style>{CSS}</style>
    {filtering && <div className="filtering" role="status">
      <svg viewBox="0 0 80 80" width="96" height="96" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <circle className="ring" cx="40" cy="40" r="36" />
        <path d="M40 20l16 6v12c0 11-7 19-16 22-9-3-16-11-16-22V26z" />
        <path className="scan" d="M28 40h24" />
      </svg>
      <p>Идёт фильтрация NSFW контента, ожидайте</p>
    </div>}
    {list.map((item, i) => <section key={item.num + item.file.path}>
      {Math.abs(i - index) <= 1 && <SaveButton file={item.file} />}
      {Math.abs(i - index) <= 1 && <div className="overlay">
        <p>{plain(item.text)}</p><b>№{item.num}</b>
        <div className="row-buttons">
        <button onClick={toggleSound}>{audible ? 'Выключить звук' : 'Включить звук'}</button>
        <button onClick={() => open(item.thread)}>Открыть тред</button>
        <button onClick={() => hide(item.num)}>Скрыть</button>
        <button className="heart" onClick={() => toggleFav(item)} aria-label="В избранное" aria-pressed={isFav(item)}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill={isFav(item) ? '#ff3b5c' : 'none'} stroke={isFav(item) ? '#ff3b5c' : 'currentColor'} strokeWidth="2.2" strokeLinejoin="round">
            <path d="M12 20s-8-4.9-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6.1-8 11-8 11z" />
          </svg>
        </button>
        </div>
        <div className="seek-box">{i === index && <SeekBar box={box} />}</div>
      </div>}
    </section>)}
    <section className="status">
      {store.error ? <button onClick={() => load(store, board)}>{store.error}. Повторить</button> : done ? 'Новых видео больше нет' : 'Ищу видео…'}
    </section>
    {near.map((i) => <Player key={i % 4} item={list[i]} top={`${i * 100}%`} active={i === index} ahead={i > index && i <= index + 2 ? i - index : 0} paused={paused}
      sound={audible} enabled={enabled(list[i])} onBlocked={() => setBlocked(true)} onStarted={() => setStarted(true)} />)}
    {current && !enabled(current) && <button className="center" style={{ top: `${index * 100 + 50}%` }} onClick={() => setApproved([...approved, current.file.path])}>Загрузить видео</button>}
    {current && blocked && sound && <div className="center" style={{ top: `${index * 100 + 18}%`, height: 40, borderRadius: 20, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>Нажмите, чтобы включить звук</div>}
    {current && paused && <div className="center mark" style={{ top: `${index * 100 + 50}%`, textAlign: 'center' }}>▶</div>}
  </div>;
}
