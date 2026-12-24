const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const ORIGIN = 'https://2ch.org';
export const media = (p) => `${API}/media/?u=${encodeURIComponent(new URL(p, ORIGIN).href)}`;
export const isVideo = (f) => /\.(webm|mp4)$/i.test(f.path);
async function get(path) {
  const r = await fetch(`${API}/api/${path}`);
  if (!r.ok) throw new Error(`Ошибка ${r.status}`);
  return r.json();
}
export const catalog = async (b) => (await get(`${b}/catalog.json`)).threads || [];
export const thread = async (b, n) => (await get(`${b}/res/${n}.json`)).threads?.[0]?.posts || [];
