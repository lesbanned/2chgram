// NSFW-фильтр: превью проверяются на телефоне, никуда не отправляются
export const filterOn = () => localStorage.getItem('nsfw') !== 'false';

let model;
const loadModel = () => model ||= (async () => {
  const tf = await import('@tensorflow/tfjs');
  const nsfwjs = await import('nsfwjs');
  tf.enableProdMode();
  return nsfwjs.load();
})().catch((e) => { model = null; throw e; });

const picture = (url) => new Promise((ok, no) => {
  const img = new Image();
  const timer = setTimeout(() => no(new Error('timeout')), 12000);
  img.crossOrigin = 'anonymous';
  img.onload = () => { clearTimeout(timer); ok(img); };
  img.onerror = () => { clearTimeout(timer); no(new Error('image')); };
  img.src = url;
});

const cache = new Map();
let queue = Promise.resolve(); // по одной картинке, чтобы не расходовать память iOS
export function isPorn(url) {
  if (!cache.has(url)) {
    const job = queue.then(async () => {
      const m = await loadModel();
      const result = await m.classify(await picture(url));
      return result.filter((r) => r.className === 'Porn' || r.className === 'Hentai')
        .reduce((sum, r) => sum + r.probability, 0) > 0.6;
    });
    queue = job.catch(() => {});
    // не удалось проверить: скрываем, но в следующий раз пробуем снова
    cache.set(url, job.catch(() => { cache.delete(url); return true; }));
  }
  return cache.get(url);
}
