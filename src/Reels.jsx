import { useEffect, useRef, useState } from 'react';
import { catalog, thread, media, isVideo } from './api';
import { clean } from './ui';

const plain = (h) => { const d = document.createElement('div'); d.innerHTML = clean(h); return d.textContent.slice(0, 140); };

function Video({ item, active, sound, wifiOnly }) {
  const ref = useRef(null);
  const net = navigator.connection?.type; // в iOS Safari тип сети недоступен
  const [allowed, setAllowed] = useState(!wifiOnly || net === 'wifi' || net === 'ethernet');
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = !sound;
    if (active) v.play().catch(() => {}); else v.pause();
  }, [active, sound, allowed]);
  const poster = media(item.file.thumbnail);
  if (!allowed) return <button className="load" style={{ backgroundImage: `url("${poster}")` }} onClick={() => setAllowed(true)}>Загрузить видео</button>;
  return <video ref={ref} src={media(item.file.path)} poster={poster} muted autoPlay={active} playsInline loop preload="metadata" />;
}

export default function Reels({ board, hidden, hide, open, wifiOnly }) {
  const [items, setItems] = useState([]), [index, setIndex] = useState(0);
  const [sound, setSound] = useState(false), [status, setStatus] = useState('Ищу видео…');
  const queue = useRef(null), busy = useRef(false), alive = useRef(true);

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
      }
      if (alive.current) { setItems((x) => x.concat(found)); setStatus(queue.current.length ? 'Ищу видео…' : 'Видео больше нет'); }
    } catch (e) { setStatus(e.message + '. Откройте вкладку заново.'); }
    busy.current = false;
  }
  useEffect(() => { alive.current = true; more(); return () => { alive.current = false; }; }, []);
  const list = items.filter((i) => !hidden.includes(i.num));
  useEffect(() => { if (items.length && index >= list.length - 3) more(); }, [index, list.length]);

  return <div className="reels" onScroll={(e) => setIndex(Math.round(e.target.scrollTop / e.target.clientHeight))}>
    {list.map((item, i) => <section key={item.file.path}>
      {Math.abs(i - index) <= 1 && <Video item={item} active={i === index} sound={sound} wifiOnly={wifiOnly} />}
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
