import { useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { media, isVideo } from './api';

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

export function Files({ files }) {
  const [open, setOpen] = useState(null);
  const list = files || []; // у постов без вложений 2ch присылает null
  return <div className={`grid n${Math.min(list.length, 3)}`}>
    {list.map((f) => open === f.path
      ? isVideo(f)
        ? <video key={f.path} src={media(f.path)} controls autoPlay muted playsInline loop />
        : <img key={f.path} src={media(f.path)} crossOrigin="anonymous" alt="" onClick={() => setOpen(null)} />
      : <button key={f.path} className="thumb" onClick={() => setOpen(f.path)} aria-label="Открыть вложение">
          <img src={media(f.thumbnail)} crossOrigin="anonymous" loading="lazy" alt="" />
          {isVideo(f) && <span>▶</span>}
        </button>)}
  </div>;
}
