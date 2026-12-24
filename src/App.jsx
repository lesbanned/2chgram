import { useEffect, useState } from 'react';
import { catalog, thread, media } from './api';
import { useStored, Windowed, Files, clean } from './ui';
import Reels from './Reels';

const useHash = () => {
  const [h, set] = useState(location.hash);
  useEffect(() => { const f = () => set(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return h.slice(2).split('/');
};
const go = (p) => { location.hash = '/' + p; };

function useLoad(fn, dep) {
  const [s, set] = useState({});
  const [n, retry] = useState(0);
  useEffect(() => {
    let live = true; set({});
    fn().then((data) => live && set({ data }), (e) => live && set({ error: e.message }));
    return () => { live = false; };
  }, [dep, n]);
  return { ...s, retry: () => retry(n + 1) };
}
const State = ({ error, retry }) => error
  ? <p className="status">{error} <button onClick={retry}>Повторить</button></p>
  : <p className="status">Загрузка…</p>;

function Card({ t, board, favs, toggleFav }) {
  const [full, setFull] = useState(false);
  const fav = favs.some((f) => f.board === board && f.num === t.num);
  const link = `https://2ch.org/${board}/res/${t.num}.html`;
  return <article>
    <header><i className="avatar" style={{ background: `hsl(${(t.num * 137) % 360} 55% 50%)` }} />
      <b>№{t.num}</b><small>{t.posts_count} ответов</small></header>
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
  useEffect(() => {
    const f = () => innerHeight + scrollY > document.body.scrollHeight - 1500 && setLimit((l) => l + 20);
    addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f);
  }, []);
  if (!data) return <State error={error} retry={retry} />;
  return data.filter((t) => !hidden.includes(t.num)).slice(0, limit).map((t) =>
    <Windowed key={t.num}><Card t={t} board={board} {...p} /></Windowed>);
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
          <header><b>№{p.num}</b><small>{p.date}</small></header>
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

  return <>
    {!view && <nav className="boards">{boards.map((x) =>
      <button key={x} aria-pressed={x === board} onClick={() => setBoard(x)}>/{x}/</button>)}</nav>}
    <main>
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
        <label>Доска по умолчанию
          <select value={settings.board} onChange={(e) => set('board', e.target.value)}>{boards.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Добавить доску <input value={name} onChange={(e) => setName(e.target.value)} placeholder="например, po" /></label>
        <button onClick={addBoard}>Добавить</button>
        <button onClick={() => { setBoards(boards.filter((x) => x !== board || x === 'b')); setBoard('b'); }}>Удалить текущую /{board}/</button>
        <label>Скрывать порно <input type="checkbox" checked={nsfw} onChange={(e) => setNsfw(e.target.checked)} /></label>
        <label>Видео только по Wi-Fi <input type="checkbox" checked={settings.wifiOnly} onChange={(e) => set('wifiOnly', e.target.checked)} /></label>
        <p>iOS не сообщает тип сети, поэтому на iPhone с этой настройкой видео в Reels загружается только по тапу.</p>
        <label>Лимит кэша, МБ <input type="number" min="50" value={settings.cacheMB} onChange={(e) => set('cacheMB', +e.target.value)} /></label>
        <button onClick={() => caches.delete('media')}>Очистить кэш медиа</button>
        <button onClick={() => setHidden([])}>Вернуть скрытое ({hidden.length})</button>
      </div>}
    </main>
    <nav className="tabs">{[['', 'Доска'], ['reels', 'webm'], ['saved', 'Избранное'], ['settings', 'Настройки']].map(([id, label]) =>
      <button key={id} aria-pressed={(view || '') === id} onClick={() => go(id)}>{label}</button>)}</nav>
  </>;
}
