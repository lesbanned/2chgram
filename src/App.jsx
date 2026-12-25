import { useEffect, useRef, useState } from 'react';
import { catalog, thread, media } from './api';
import { useStored, Windowed, Files, clean } from './ui';
import Reels from './Reels';

let freshStart = true;
try {
  freshStart = !sessionStorage.getItem('running');
  if (freshStart && location.hash) history.replaceState(null, '', location.pathname + location.search);
  sessionStorage.setItem('running', '1');
} catch {}

const useHash = () => {
  const [h, set] = useState(location.hash);
  useEffect(() => { const f = () => set(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return h.slice(2).split('/');
};
const go = (p) => { location.hash = '/' + p; };

const memo = new Map();
function useLoad(fn, dep) {
  const fresh = () => { const hit = memo.get(dep); return hit && Date.now() - hit.at < 180000 ? hit.data : undefined; };
  const [s, set] = useState(() => ({ data: fresh() }));
  const [n, retry] = useState(0);
  useEffect(() => {
    const cached = fresh();
    if (cached && !n) { set({ data: cached }); return; }
    let live = true; if (!n) set({});
    fn().then((data) => { memo.set(dep, { data, at: Date.now() }); if (live) set({ data }); }, (e) => live && set((old) => ({ ...old, error: e.message })));
    return () => { live = false; };
  }, [dep, n]);
  return { ...s, retry: () => retry(n + 1) };
}
const State = ({ error, retry }) => error
  ? <p className="status">{error} <button onClick={retry}>Повторить</button></p>
  : <p className="status">Загрузка…</p>;

// строка поста: имя, дата и номер, как на сайте
const PostLine = ({ p }) => <span style={{ fontSize: 13 }}>
  <span dangerouslySetInnerHTML={{ __html: clean(p.name || 'Аноним') }} /> {p.date || (p.timestamp ? new Date(p.timestamp * 1000).toLocaleString('ru-RU') : '')} <b>№ {p.num}</b>
</span>;

function Card({ t, board, favs, toggleFav }) {
  const [full, setFull] = useState(false);
  const fav = favs.some((f) => f.board === board && f.num === t.num);
  const link = `https://2ch.org/${board}/res/${t.num}.html`;
  return <article>
    <header><i className="avatar" style={{ background: `hsl(${(t.num * 137) % 360} 55% 50%)` }} />
      <div><PostLine p={t} /><br /><small>{t.posts_count} ответов</small></div></header>
    <Files files={t.files} />
    <div className={full ? 'text' : 'text cut'} dangerouslySetInnerHTML={{ __html: clean(t.comment) }} onClick={(e) => e.target.closest('a') && e.preventDefault()} />
    <footer>
      {t.comment?.length > 200 && <button onClick={() => setFull(!full)}>{full ? 'Свернуть' : 'Развернуть'}</button>}
      <button onClick={() => go(`t/${board}/${t.num}`)}>Открыть тред</button>
      <button onClick={() => toggleFav({ board, num: t.num, title: t.subject })}>{fav ? 'Убрать из избранного' : 'В избранное'}</button>
      <button onClick={() => navigator.clipboard?.writeText(link)}>Скопировать ссылку</button>
    </footer>
  </article>;
}

function Feed({ board, hidden, ...p }) {
  const { data, error, retry } = useLoad(() => catalog(board), board);
  const [limit, setLimit] = useState(20);
  // потянуть вниз от самого верха, чтобы обновить доску
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const refresh = useRef(retry);
  refresh.current = retry;
  useEffect(() => { setBusy(false); }, [data, error]);
  useEffect(() => {
    let start = null, distance = 0;
    const begin = (e) => {
      distance = 0;
      start = scrollY <= 0 && e.touches.length === 1 && !e.target.closest('.boards,.tabs,.modal') ? e.touches[0] : null;
    };
    const track = (e) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.clientX, dy = e.touches[0].clientY - start.clientY;
      distance = dy > Math.abs(dx) * 1.5 ? Math.min(dy / 2, 90) : 0;
      setPull(distance);
    };
    const end = (e) => {
      if (e.type === 'touchend' && distance >= 60) { setBusy(true); refresh.current(); }
      start = null; distance = 0; setPull(0);
    };
    const events = [['touchstart', begin], ['touchmove', track], ['touchend', end], ['touchcancel', end]];
    events.forEach(([name, f]) => addEventListener(name, f, { passive: true }));
    return () => events.forEach(([name, f]) => removeEventListener(name, f));
  }, []);
  useEffect(() => {
    const f = () => innerHeight + scrollY > document.body.scrollHeight - 1500 && setLimit((l) => l + 20);
    addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f);
  }, []);
  if (!data) return <State error={error} retry={retry} />;
  return <>
    {(pull > 0 || busy) && <div className={busy ? 'ptr busy' : 'ptr'} style={{ top: `calc(env(safe-area-inset-top) + ${busy ? 66 : pull}px)` }} role="status" aria-label="Обновление доски">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" style={busy ? null : { transform: `rotate(${pull * 4}deg)` }}><path d="M21 12a9 9 0 1 1-3-6.7M21 3v6h-6" /></svg>
    </div>}
    {error && <p className="status">Не удалось обновить: {error}</p>}
    {data.filter((t) => !hidden.includes(t.num)).slice(0, limit).map((t) =>
      <Windowed key={t.num}><Card t={t} board={board} {...p} /></Windowed>)}
  </>;
}

function Thread({ board, num, addHistory }) {
  const { data, error, retry } = useLoad(async () => {
    const posts = await thread(board, num);
    addHistory({ board, num: +num, title: posts[0]?.subject });
    return posts;
  }, board + num);
  const click = (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    const el = a.dataset.num && document.getElementById('p' + a.dataset.num);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
      el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 1500);
    } else if (a.dataset.thread) go(`t/${a.getAttribute('href').split('/')[1]}/${a.dataset.thread}`);
    else if (/^https?:/.test(a.href)) window.open(a.href, '_blank', 'noopener,noreferrer');
  };
  return <div onClick={click}>
    <button onClick={() => history.back()}>Назад</button>
    {!data ? <State error={error} retry={retry} /> : data.map((p) =>
      <Windowed key={p.num} id={'p' + p.num} className="post">
        <article className={/post-reply-link/.test(p.comment) ? 'reply' : ''}>
          <header><PostLine p={p} /></header>
          <Files files={p.files} />
          <div className="text" dangerouslySetInnerHTML={{ __html: clean(p.comment) }} />
        </article>
      </Windowed>)}
  </div>;
}

function SavedVideos() {
  const [videos, setVideos] = useStored('favVideos', []);
  const [path, setPath] = useState(null);
  const current = videos.find((v) => v.file.path === path);
  if (!videos.length) return <p className="status">Пока пусто. Нажмите на сердечко под видео.</p>;
  return <>
    {current && <article>
      <video key={path} src={media(path)} poster={media(current.file.thumbnail)} controls autoPlay playsInline loop style={{ width: '100%', maxHeight: '60vh' }} />
      <footer>
        <button onClick={() => go(`t/${current.board}/${current.thread}`)}>Открыть тред</button>
        <button onClick={() => { setVideos(videos.filter((v) => v.file.path !== path)); setPath(null); }}>Убрать из избранного</button>
      </footer>
    </article>}
    <div className="grid n3">{videos.map((v) =>
      <button key={v.file.path} className="thumb" onClick={() => { setPath(v.file.path); scrollTo(0, 0); }} aria-label={`Видео №${v.num}`}>
        <img src={media(v.file.thumbnail)} crossOrigin="anonymous" loading="lazy" alt="" /><span>▶</span>
      </button>)}</div>
  </>;
}

const THEME = `
:root{--gap:max(10px,calc(env(safe-area-inset-bottom) - 14px))}
body .tabs{left:12px;right:12px;bottom:var(--gap);max-width:560px;margin:auto;height:54px;padding:4px;color:#fff;border:1px solid #ffffff1f;border-radius:30px;background:#1c1a19;box-shadow:0 6px 20px #0006;touch-action:none;-webkit-user-select:none;user-select:none}
body .tabs button{flex:1;min-width:0;position:relative;z-index:1;padding:0;border:0;background:none;font-size:13px}
body .tabs .glass{position:absolute;top:4px;bottom:4px;left:4px;width:calc((100% - 8px)/4);border-radius:26px;background:#ffffff2b;transition:transform .25s ease;pointer-events:none}
body main{touch-action:pan-y pinch-zoom}
body .tabs.drag .glass{transition:none}
body:has(.reels) .tabs{color:#fff}
body .reels .overlay{bottom:calc(var(--gap) + 62px)}
body main{padding-bottom:calc(var(--gap) + 70px)}
body .boards{align-items:center;background:color-mix(in srgb,var(--bg) 72%,transparent);-webkit-backdrop-filter:blur(20px) saturate(180%);backdrop-filter:blur(20px) saturate(180%)}
body .boards button{border-radius:20px;padding:8px 12px;margin:8px 0}
body .boards [aria-pressed=true]{background:rgba(232,98,12,.14)}
body .logo{position:sticky;right:0;margin-left:auto;padding:6px 12px;border-radius:20px;background:var(--bg);font-size:21px;white-space:nowrap}
body main article{margin:10px 10px 0;border:1px solid var(--line);border-radius:20px;overflow:hidden;box-shadow:0 4px 16px #0000000f}
body footer button,body .settings button,body .row{border-radius:16px;background:rgba(127,127,127,.12);border-color:transparent}
body .settings select,body .settings input{border-radius:12px}
body .row{margin:0 10px 8px;width:calc(100% - 20px);padding:12px}
body .about{text-align:center;padding:16px;border:1px solid var(--line);border-radius:20px}
:root[data-theme=light]{color-scheme:light;--bg:#fff;--fg:#1b1b1f;--line:#ddd}
:root[data-theme=dark]{color-scheme:dark;--bg:#000;--fg:#eee;--line:#2a2a2e}
:root[data-theme=light] body .tabs{color:#1b1b1f;background:#f4f4f5;border-color:#0000001a;box-shadow:0 6px 20px #0002}
:root[data-theme=light] body .tabs .glass{background:#00000014}
body .theme{position:relative;display:flex;width:104px;height:44px;padding:4px;border-radius:22px;background:rgba(127,127,127,.18);border:0}
body .theme span{position:relative;z-index:1;flex:1;display:grid;place-items:center}
body .theme i{position:absolute;top:4px;left:4px;width:48px;height:36px;border-radius:18px;background:var(--bg);box-shadow:0 1px 6px #0005;transition:transform .25s ease}
body .theme[aria-checked=true] i{transform:translateX(48px)}
/* отступ под список досок нужен только там, где он есть */
body main{padding-top:calc(env(safe-area-inset-top) + 8px)}
body .boards + main{padding-top:calc(env(safe-area-inset-top) + 58px)}
body .modal{position:fixed;inset:0;z-index:20;display:grid;place-items:center;padding:24px;background:#0009}
body .modal > div{width:100%;max-width:340px;max-height:75vh;overflow:auto;padding:18px;border-radius:22px;background:var(--bg);color:var(--fg);border:1px solid var(--line)}
body .modal h2{margin:0 0 8px;padding:0}
body .modal ul{margin:0 0 14px;padding-left:18px;font-size:14px}
body .modal footer{justify-content:flex-end}
body .modal footer button{font-size:12px;padding:5px 12px}
/* верх без полосы и затемнения: только размытие, плавно сходящее на нет */
body::before{content:"";position:fixed;left:0;right:0;top:0;height:calc(env(safe-area-inset-top) + 8px);z-index:1;pointer-events:none;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(8px);-webkit-mask-image:linear-gradient(#000 50%,transparent);mask-image:linear-gradient(#000 50%,transparent)}
body .boards{background:none;border:0;-webkit-backdrop-filter:none;backdrop-filter:none}
body .boards button,body .logo{background:color-mix(in srgb,var(--bg) 75%,transparent)}
body .boards [aria-pressed=true]{background:color-mix(in srgb,var(--acc) 18%,var(--bg))}
/* плавные переходы: двигаем только transform и opacity */
body .page{animation:fade .22s ease-out}
body .page.next{animation:from-right .28s cubic-bezier(.2,.8,.2,1)}
body .page.prev{animation:from-left .28s cubic-bezier(.2,.8,.2,1)}
body main{overflow-x:clip}
body button:active{opacity:.6}
@keyframes fade{from{opacity:0}}
@keyframes from-right{from{transform:translate3d(28px,0,0);opacity:0}}
@keyframes from-left{from{transform:translate3d(-28px,0,0);opacity:0}}
@media (prefers-reduced-motion:reduce){body .page{animation:none!important}}
body{overscroll-behavior-y:contain}
body .ptr{position:fixed;left:50%;margin-left:-19px;z-index:3;width:38px;height:38px;display:grid;place-items:center;border-radius:50%;background:var(--bg);color:var(--acc);border:1px solid var(--line);box-shadow:0 4px 14px #0004;pointer-events:none}
body .ptr.busy svg{animation:turn .8s linear infinite}
@keyframes turn{to{transform:rotate(360deg)}}
/* шапка: уезжает вместе со страницей, активная доска подчёркнута */
body .boards{position:absolute;gap:4px;background:var(--bg);border-bottom:1px solid var(--line);padding-left:8px;padding-right:8px}
body .boards button,body .boards [aria-pressed=true],body .logo{background:none;border:0;border-radius:0}
body .boards button{position:relative;margin:0;padding:15px 10px;font-size:17px;color:var(--fg);opacity:.55}
body .boards [aria-pressed=true]{opacity:1;font-weight:700}
body .boards [aria-pressed=true]::after{content:"";position:absolute;left:10px;right:10px;bottom:0;height:3px;border-radius:3px 3px 0 0;background:var(--acc)}
body .logo{background:var(--bg)}
body .splash{position:fixed;left:0;right:0;top:0;height:100vh;z-index:40;display:grid;place-items:center;background:#1d1b3a;color:#fff;transition:opacity .3s}
body .splash.hide{opacity:0}
body .splash img{width:min(78vw,55vh,420px);aspect-ratio:1;object-fit:contain}
body .splash p{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 24px);margin:0;text-align:center;line-height:1.35;font-size:13px;opacity:.85}
body .splash p b{font-size:18px}
/* iOS в режиме приложения занижает высоту окна: считаем от полной высоты экрана */
@media (display-mode:standalone) and (orientation:portrait){
  html[data-translucent]{min-height:calc(100% + env(safe-area-inset-top))}
  :root[data-translucent] body .tabs{top:calc(100vh - 54px - var(--gap));bottom:auto;margin:0 auto}
  :root[data-translucent] body .reels{bottom:auto;height:100vh}
}
`;

const TABS = [['', 'Доска'], ['reels', 'webm'], ['saved', 'Избранное'], ['settings', 'Настройки']];

// переключатель разделов: тап, ведение по панели или свайп по экрану
// при новом обновлении поменяйте NEWS_VERSION, и окно покажется снова
const NEWS_VERSION = '2026-12-25';
const NEWS = [
  'Webm: звук включён по умолчанию, два следующих видео грузятся заранее.',
  'Перемотка, пауза по тапу и скачивание видео.',
  'Избранное: отдельно видео и треды.',
  'Свайпы между разделами и новая нижняя панель.',
  'Светлая тема с переключателем в настройках.',
  'Фильтр NSFW контента (18+).',
];

function WhatsNew() {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem('newsHidden') !== NEWS_VERSION; } catch { return true; }
  });
  if (!open) return null;
  const never = () => {
    try { localStorage.setItem('newsHidden', NEWS_VERSION); } catch {}
    setOpen(false);
  };
  return <div className="modal" role="dialog" aria-modal="true" aria-label="Whats new">
    <div>
      <h2>Whats new</h2>
      <ul>{NEWS.map((text) => <li key={text}>{text}</li>)}</ul>
      <footer>
        <button onClick={never}>Don’t show me again</button>
        <button onClick={() => setOpen(false)}>OK</button>
      </footer>
    </div>
  </div>;
}

// цвет строки состояния iOS берёт из theme-color
function paintStatusBar() {
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.append(meta); }
  meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}

// заставка при запуске: картинка берётся из значка приложения
function Splash() {
  const [stage, setStage] = useState(freshStart ? 'show' : 'gone');
  useEffect(() => {
    const fade = setTimeout(() => setStage((s) => (s === 'show' ? 'hide' : s)), 1500);
    const done = setTimeout(() => { freshStart = false; setStage('gone'); }, 1800);
    return () => { clearTimeout(fade); clearTimeout(done); };
  }, []);
  if (stage === 'gone') return null;
  const icon = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href')?.replace('192', '512');
  return <div className={`splash ${stage}`}>
    {icon && <img src={icon} alt="2ch.gram" />}
    <p>from<br /><b>qweqqumba</b></p>
  </div>;
}

// остаток суточного лимита Cloudflare
function Usage() {
  const [state, set] = useState({});
  useEffect(() => {
    let live = true;
    fetch(`${(import.meta.env.VITE_API_URL || '').replace(/\/$/, '')}/usage`)
      .then((r) => r.json())
      .then((d) => live && set(d), () => live && set({ error: 'net' }));
    return () => { live = false; };
  }, []);
  const left = state.limit - state.used;
  return <div className="about">
    Лимит Cloudflare на сегодня<br />
    {state.used === undefined
      ? <b>{state.error ? (state.error === 'no_token' ? 'нужен токен в прокси' : 'не удалось узнать') : 'загрузка…'}</b>
      : <><b>осталось ≈ {Math.max(left, 0).toLocaleString('ru-RU')}</b> из {state.limit.toLocaleString('ru-RU')}
        <progress value={Math.min(state.used, state.limit)} max={state.limit} style={{ width: '100%', accentColor: 'var(--acc)' }} />
        <small>сброс в 3:00 по Москве</small></>}
  </div>;
}

function ThemeSwitch() {
  const [saved, save] = useStored('theme', null);
  const dark = saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  // пока тему не выбрали, следуем за настройкой iPhone
  const toggle = () => {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    paintStatusBar();
    save(next);
  };
  const icon = (children) => <span><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg></span>;
  return <button className="theme" role="switch" aria-checked={dark} aria-label="Тёмная тема" onClick={toggle}>
    <i />
    {icon(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" /></>)}
    {icon(<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z" />)}
  </button>;
}

function Tabs({ view }) {
  const bar = useRef(null);
  const [drag, setDrag] = useState(null);
  const active = TABS.findIndex(([id]) => id === view);
  const move = (e) => {
    const box = bar.current.getBoundingClientRect();
    const width = (box.width - 8) / TABS.length;
    const x = Math.min(Math.max(e.clientX - box.left - 4 - width / 2, 0), width * (TABS.length - 1));
    setDrag(x / width);
    const [id] = TABS[Math.round(x / width)];
    if (location.hash.slice(2) !== id) location.replace('#/' + id);
  };
  const from = useRef(null);
  const stop = () => { from.current = null; setDrag(null); };

  // свайп влево и вправо по экрану, индикатор едет за пальцем
  useEffect(() => {
    if (active < 0) return; // внутри треда свайп не переключает разделы
    let start = null, axis = '';
    const clamp = (n) => Math.min(Math.max(n, 0), TABS.length - 1);
    const begin = (e) => {
      axis = '';
      start = e.touches.length === 1 && e.touches[0].clientY < innerHeight - 50 && !e.target.closest('input,select,video[controls],.boards,.tabs,.theme,.modal') ? e.touches[0] : null;
    };
    const track = (e) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.clientX, dy = e.touches[0].clientY - start.clientY;
      if (!axis && Math.hypot(dx, dy) > 10) axis = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'x' : 'y';
      if (axis === 'x') setDrag(clamp(active - dx / innerWidth));
    };
    const end = (e) => {
      if (start && axis === 'x' && e.type === 'touchend') {
        const dx = e.changedTouches[0].clientX - start.clientX;
        const next = clamp(active - Math.sign(dx));
        if (Math.abs(dx) > 60 && next !== active) location.replace('#/' + TABS[next][0]);
      }
      start = null;
      setDrag(null);
    };
    const events = [['touchstart', begin], ['touchmove', track], ['touchend', end], ['touchcancel', end]];
    events.forEach(([name, f]) => addEventListener(name, f, { passive: true }));
    return () => events.forEach(([name, f]) => removeEventListener(name, f));
  }, [active]);
  return <nav ref={bar} className={drag === null ? 'tabs' : 'tabs drag'}
    onPointerDown={(e) => { from.current = { x: e.clientX, y: e.clientY }; }}
    onPointerMove={(e) => {
      if (drag !== null) return move(e);
      if (!from.current || !e.buttons) return;
      const dx = Math.abs(e.clientX - from.current.x), dy = Math.abs(e.clientY - from.current.y);
      if (dx > 12 && dx > dy * 2) { e.currentTarget.setPointerCapture(e.pointerId); move(e); }
    }} onPointerUp={stop} onPointerCancel={stop}>
    {(active >= 0 || drag !== null) && <span className="glass" style={{ transform: `translateX(${(drag ?? active) * 100}%)` }} />}
    {TABS.map(([id, label]) => <button key={id} aria-pressed={view === id} onClick={() => go(id)}>{label}</button>)}
  </nav>;
}

export default function App() {
  const [boards, setBoards] = useStored('boards', ['b', 'vg', 'pr', 'mu']);
  const [settings, setSettings] = useStored('settings', { board: 'b', wifiOnly: false, cacheMB: 500 });
  const [board, setBoard] = useState(settings.board);
  const [favs, setFavs] = useStored('favs', []);
  const [seen, setSeen] = useStored('history', []);
  const [hidden, setHidden] = useStored('hidden', []);
  const [view, a, b] = useHash();
  const [name, setName] = useState('');
  const [savedTab, setSavedTab] = useState('videos');
  const [about, setAbout] = useState(false);
  useEffect(() => {
    try {
      const theme = JSON.parse(localStorage.getItem('theme'));
      if (theme) document.documentElement.dataset.theme = theme;
    } catch {}
    const bar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (bar?.content === 'black-translucent') document.documentElement.dataset.translucent = '1';
    paintStatusBar();
  }, []);
  const [nsfw, setNsfw] = useStored('nsfw', true);
  const set = (k, v) => setSettings({ ...settings, [k]: v });
  const same = (x, y) => x.board === y.board && x.num === y.num;
  const toggleFav = (t) => setFavs(favs.some((f) => same(f, t)) ? favs.filter((f) => !same(f, t)) : [t, ...favs]);

  useEffect(() => {
    navigator.storage?.estimate().then(({ usage }) => usage > settings.cacheMB * 1048576 && caches.delete('media'));
  }, [settings.cacheMB]);

  const links = (list) => list.length ? list.map((t) =>
    <button className="row" key={t.board + t.num} onClick={() => go(`t/${t.board}/${t.num}`)}>/{t.board}/ №{t.num} {t.title}</button>)
    : <p>Пока пусто</p>;
  const addBoard = () => {
    const n = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (n) { setBoards([...new Set([...boards, n])]); setBoard(n); setName(''); }
  };

  // направление анимации по порядку разделов; в тред заезжаем справа
  const order = view === 't' ? TABS.length : TABS.findIndex(([id]) => id === (view || ''));
  const last = useRef({ order, motion: '' });
  if (last.current.order !== order) last.current = { order, motion: order > last.current.order ? 'next' : 'prev' };
  // в webm только проявление: сдвиг сломал бы полноэкранное видео
  const motion = view === 'reels' ? '' : last.current.motion;
  useEffect(() => { if (view !== 'reels') scrollTo(0, 0); }, [view, a, b]);

  return <>
    <style>{THEME}</style>
    {!view && <nav className="boards">{boards.map((x) =>
      <button key={x} aria-pressed={x === board} onClick={() => setBoard(x)}>/{x}/</button>)}
      <span className="logo" aria-label="2ch.gram">𝟚𝕔𝕙.𝕘𝕣𝕒𝕞</span></nav>}
    <main>
      <div key={[view, a, b].join()} className={`page ${motion}`}>
      {!view && <Feed key={board} board={board} hidden={hidden} favs={favs} toggleFav={toggleFav} />}
      {view === 'reels' && <Reels key={board} board={board} hidden={hidden} wifiOnly={settings.wifiOnly}
        hide={(n) => setHidden([...hidden, n])} open={(n) => go(`t/${board}/${n}`)} />}
      {view === 't' && <Thread key={a + b} board={a} num={b}
        addHistory={(t) => setSeen((s) => [t, ...s.filter((x) => !same(x, t))].slice(0, 100))} />}
      {view === 'saved' && <>
        <div style={{ display: 'flex', gap: 8, padding: 12 }}>{[['videos', 'Видео'], ['threads', 'Треды']].map(([id, label]) =>
          <button key={id} style={{ flex: 1, borderColor: savedTab === id ? 'var(--acc)' : 'var(--line)', color: savedTab === id ? 'var(--acc)' : 'inherit' }}
            aria-pressed={savedTab === id} onClick={() => setSavedTab(id)}>{label}</button>)}</div>
        {savedTab === 'videos' ? <SavedVideos /> : <><h2>Избранное</h2>{links(favs)}<h2>История</h2>{links(seen)}</>}
      </>}
      {view === 'settings' && <div className="settings">
        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>Тема <ThemeSwitch /></label>
        <label>Доска по умолчанию
          <select value={settings.board} onChange={(e) => set('board', e.target.value)}>{boards.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Добавить доску <input value={name} onChange={(e) => setName(e.target.value)} placeholder="например, po" /></label>
        <button onClick={addBoard}>Добавить</button>
        <button onClick={() => { setBoards(boards.filter((x) => x !== board || x === 'b')); setBoard('b'); }}>Удалить текущую /{board}/</button>
        <label>Скрывать NSFW контент (18+) <input type="checkbox" checked={nsfw} onChange={(e) => setNsfw(e.target.checked)} /></label>
        <label>Видео только по Wi-Fi <input type="checkbox" checked={settings.wifiOnly} onChange={(e) => set('wifiOnly', e.target.checked)} /></label>
        <p>iOS не сообщает тип сети, поэтому на iPhone с этой настройкой видео в Reels загружается только по тапу.</p>
        <label>Лимит кэша, МБ <input type="number" min="50" value={settings.cacheMB} onChange={(e) => set('cacheMB', +e.target.value)} /></label>
        <button onClick={() => caches.delete('media')}>Очистить кэш медиа</button>
        <button onClick={() => setHidden([])}>Вернуть скрытое ({hidden.length})</button>
        <Usage />
        <button aria-expanded={about} onClick={() => setAbout(!about)}>About</button>
        {about && <div className="about">tg: <a href="https://t.me/qweqqumba" target="_blank" rel="noreferrer" style={{ color: 'var(--acc)' }}>@qweqqumba</a> x claudecode</div>}
      </div>}
      </div>
    </main>
    <Tabs view={view || ''} />
    <WhatsNew />
    <Splash />
  </>;
}
