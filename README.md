# Двач PWA

## Локально (Node 22)
    npm install
    cp .env.example .env
    npm run worker:dev   # терминал 1
    npm run dev          # терминал 2

## Деплой
1. `npx wrangler login`, затем `npm run worker:deploy` — запомните URL воркера.
2. В GitHub: Settings → Secrets and variables → Actions.
   Secrets: `CLOUDFLARE_API_TOKEN` (права Workers и Pages: Edit), `CLOUDFLARE_ACCOUNT_ID`.
   Variables: `VITE_API_URL` = URL воркера.
3. Push в `main`.
4. На iPhone: открыть сайт в Safari → «Поделиться» → «На экран „Домой“».

## Ограничения
- Тип сети в iOS недоступен: с настройкой «только Wi-Fi» видео в Reels грузится по тапу.
- Service Worker кэширует только картинки; видео кэширует Cloudflare.
- WebM воспроизводится не на всех версиях iOS.
- Воркер открыт для всех, кто знает URL.
