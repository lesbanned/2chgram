import { useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { media, isVideo } from './api';
import { filterOn, isPorn } from './nsfw';

export function useStored(key, initial) {
  const [v, set] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)) ?? initial; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} }, [key, v]);
  return [v, set];
}

// Виртуализация: содержимое вне экрана удаляется из DOM, высота сохраняется
export function Windowed({ children, id, className = '' }) {
  const ref = useRef(null), height = useRef(200);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting && ref.current.firstChild) height.current = ref.current.offsetHeight;
      setOn(e.isIntersecting);
    }, { rootMargin: '900px 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} id={id} className={className} style={on ? null : { height: height.current }}>{on && children}</div>;
}

export const clean = (html) => DOMPurify.sanitize(html || '', {
  ALLOWED_TAGS: ['br', 'a', 'span', 'strong', 'em', 'b', 'i', 'u', 's', 'sup', 'sub'],
  ALLOWED_ATTR: ['href', 'class', 'data-num', 'data-thread'],
});

// null пока идёт проверка, true если картинку нужно скрыть
function useHidden(url) {
  const [state, set] = useState(() => filterOn() ? null : false);
  useEffect(() => {
    let live = true;
    if (filterOn()) isPorn(url).then((v) => live && set(v));
    return () => { live = false; };
  }, [url]);
  return state;
}

function Thumb({ file, onOpen }) {
  const hidden = useHidden(media(file.thumbnail));
  if (hidden !== false) return <div className="thumb" style={{ display: 'grid', placeItems: 'center', fontSize: 12, opacity: 0.6 }}>{hidden ? 'Скрыто фильтром' : 'Проверяю…'}</div>;
  return <button className="thumb" onClick={onOpen} aria-label="Открыть вложение">
    <img src={media(file.thumbnail)} crossOrigin="anonymous" loading="lazy" alt="" />
    {isVideo(file) && <span>▶</span>}
  </button>;
}

export function Files({ files }) {
  const [open, setOpen] = useState(null);
  const list = files || []; // у постов без вложений 2ch присылает null
  return <div className={`grid n${Math.min(list.length, 3)}`}>
    {list.map((f) => open === f.path
      ? isVideo(f)
        ? <video key={f.path} src={media(f.path)} controls autoPlay muted playsInline loop />
        : <img key={f.path} src={media(f.path)} crossOrigin="anonymous" alt="" onClick={() => setOpen(null)} />
      : <Thumb key={f.path} file={f} onOpen={() => setOpen(f.path)} />)}
  </div>;
}
