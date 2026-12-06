# Absolute Cinema

Современное одностраничное веб-приложение (SPA) онлайн-кинотеатра — агрегатор фильмов, сериалов и аниме в тёмной теме с поддержкой нескольких видео-балансеров, рейтингов **IMDb / Кинопоиск / TMDb**, личного кабинета, PWA и автоматического деплоя на **GitHub Pages**.

## Возможности

- **Главная страница (`/`)**: Hero-баннер с главным трендом недели, лента «Продолжить просмотр» с сохранённой серией и озвучкой, тематические карусели с инерционным свайпом (`scroll-snap`).
- **Каталог и умный поиск (`/catalog`, `/search`)**: живой поиск с debounce `350 мс` по русским и оригинальным названиям, фильтры по типу (Все / Фильмы / Сериалы / Аниме), мультивыбору жанров, году, минимальному рейтингу, сортировке и бесконечный скролл.
- **Страница просмотра (`/watch/:type/:id`)**: постер, метаданные, кликабельный список актёров, блок рейтингов **IMDb / КП / TMDb** с цветовой индикацией (зелёный `>= 7.0`, серый `5.0–6.9`, красный `< 5.0`), личная оценка `1–10`, статусы списков, избранное, YouTube-трейлер, франшиза и похожие тайтлы.
- **Модульный видеоплеер (`src/config/players.ts`)**: переключение между RU-балансерами, «Оригинал + Субтитры» и резервным плеером, запоминание последнего выбранного балансера, «Режим кинотеатра» и ручная фиксация сезона/серии/озвучки.
- **Профиль и синхронизация (`/profile`)**:
  - Облачная синхронизация через **Supabase** (Email + пароль / Magic Link).
  - Гостевой офлайн-режим в `localStorage` + **экспорт/импорт базы в `.json`**.
  - Настройки плеера по умолчанию и управление кэшем рейтингов.
- **UX и Mobile-First**: рандомайзер «Что посмотреть?», нижний таб-бар на экранах `< 768px` с учётом `env(safe-area-inset-bottom)`, `100dvh`, тач-контролы `>= 44px`, поддержка **PWA** (установка на экран «Домой» на iOS и Android).
- **Приложение для Samsung Smart TV (`/tv/`)**: отдельный интерфейс для управления пультом — боковое меню, фон и описание выбранного тайтла над рядами, экранная клавиатура поиска, выбор сезона/серии/озвучки и источника прямо в плеере. Устанавливается на ТВ (Tizen 5.5+) один раз, а обновления приходят вместе с сайтом. Инструкция — [docs/TV.md](./docs/TV.md).
- **Graceful degradation**: при отсутствии API-ключей в сборке приложение не падает, а запускается в демо-режиме со встроенной подборкой тайтлов.

## Технологический стек

- **React 18**, **TypeScript**, **Vite**
- **Tailwind CSS** (тёмная тема `#0B0D12` / `#141821`)
- **React Router** (`HashRouter` — работает на GitHub Pages без 404 при перезагрузке)
- **TanStack Query (React Query)** + **Zustand**
- **Supabase** (опционально) + клиентское кэширование рейтингов на 7 дней в `localStorage`

---

## Получение бесплатных API-ключей

### 1. TMDb API v3 (каталог, постеры, описания, трейлеры)
1. Зарегистрируйтесь на [themoviedb.org](https://www.themoviedb.org/signup).
2. Перейдите в **Настройки → API** (`https://www.themoviedb.org/settings/api`) и создайте ключ для разработчиков (тип *Developer*).
3. Скопируйте **API Key (v3 auth)** в переменную `VITE_TMDB_API_KEY`.

### 2. OMDb API (рейтинги IMDb)
1. Перейдите на [omdbapi.com/apikey.aspx](https://www.omdbapi.com/apikey.aspx).
2. Выберите бесплатный тариф **FREE! (1,000 daily limit)** и введите email.
3. Активируйте ключ по ссылке из письма и сохраните его в `VITE_OMDB_API_KEY`.

### 3. Kinopoisk Unofficial API (рейтинги КП и `kp_id` для RU-балансеров)
1. Зарегистрируйтесь на [kinopoiskapiunofficial.tech](https://kinopoiskapiunofficial.tech/).
2. В личном кабинете скопируйте `X-API-KEY` и укажите его в `VITE_KP_API_KEY`.
> Приложение кэширует рейтинги в `localStorage` на **7 дней**, чтобы беречь суточные лимиты бесплатных API.

### 4. Supabase (аккаунты, профили, сброс пароля и синхронизация со смартфоном)
1. Создайте бесплатный проект на [supabase.com](https://supabase.com/).
2. Откройте **SQL Editor → New query**, вставьте содержимое [`supabase/schema.sql`](./supabase/schema.sql) и нажмите **Run** (создаст таблицы `user_media_lists`, `profiles`, RLS-политики и триггер автосоздания профиля). Скрипт безопасно запускать повторно — после обновления `schema.sql` выполните его ещё раз, чтобы применить изменения триггеров и ограничений.
3. В **Project Settings → API** скопируйте `Project URL` (`VITE_SUPABASE_URL`) и `anon public` key (`VITE_SUPABASE_ANON_KEY`).
4. В **Authentication → URL Configuration** пропишите ваш URL GitHub Pages в поля **Site URL** и **Redirect URLs**:
   ```text
   https://<username>.github.io/<repo-name>/
   ```
   *(Это обязательно для корректной работы сброса пароля, Magic Link и входа через Google).*

#### Включение входа через Google (OAuth, бесплатно)
1. В Supabase откройте **Authentication → Providers → Google**, скопируйте оттуда **Callback URL** (вида `https://<project-ref>.supabase.co/auth/v1/callback`).
2. Откройте [Google Cloud Console](https://console.cloud.google.com/) → создайте проект → **APIs & Services → OAuth consent screen** (тип *External*, заполните название приложения и email).
3. Перейдите в **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - **Application type:** *Web application*
   - **Authorized JavaScript origins:** `https://<username>.github.io`
   - **Authorized redirect URIs:** вставьте **Callback URL** из шага 1.
4. Скопируйте выданные **Client ID** и **Client Secret** в Supabase (**Authentication → Providers → Google**) и включите тумблер **Enable Sign in with Google** → **Save**.

### 5. Защита от ботов — Cloudflare Turnstile (бесплатно)
1. Зайдите на [dash.cloudflare.com](https://dash.cloudflare.com/) (бесплатный аккаунт) → **Turnstile** → **Add widget**.
2. Укажите **Widget name:** `Absolute Cinema`, в **Hostnames** добавьте ваш домен `alibeks.github.io`, режим — **Managed** → **Create**.
3. Скопируйте выданные **Site Key** и **Secret Key**:
   - **Secret Key** вставьте в **Supabase → Authentication → Attack Protection → Enable Captcha protection → Cloudflare Turnstile → Secret key** → **Save**.
   - **Site Key** добавьте в **GitHub Secrets** под именем `VITE_TURNSTILE_SITE_KEY` и перезапустите workflow деплоя.
> Пока `VITE_TURNSTILE_SITE_KEY` не задан, формы входа продолжают работать в обычном режиме.

---

## Локальный запуск

```bash
npm install
cp .env.example .env
# Заполните нужные ключи в .env (или введите их позже в Профиле -> Настройки)
npm run dev
```

Тесты, проверка типов и сборка:

```bash
npm test
npm run typecheck
npm run build
```

Тесты используют Vitest + Testing Library (jsdom), а SQL-схема проверяется на встроенном PostgreSQL (PGlite) — отдельный сервер БД не нужен.

---

## Деплой на GitHub Pages

Репозиторий уже содержит готовый workflow [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) и относительный `base: './'` в `vite.config.ts`.

1. В настройках репозитория GitHub перейдите в **Settings → Pages** и выберите **Source: GitHub Actions**.
2. В **Settings → Secrets and variables → Actions → Repository secrets** добавьте нужные секреты:
   - `VITE_TMDB_API_KEY`
   - `VITE_OMDB_API_KEY`
   - `VITE_KP_API_KEY`
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_TURNSTILE_SITE_KEY` *(опционально, для антибот-защиты Cloudflare Turnstile)*
3. При каждом `push` в ветку `main` сайт автоматически соберётся и опубликуется по адресу `https://<username>.github.io/<repo-name>/`.

---

## Настройка видео-балансеров

Все embed-источники описаны в одном файле [`src/config/players.ts`](./src/config/players.ts). Вы можете свободно добавлять или менять шаблоны URL с подстановками `{kp_id}`, `{imdb_id}`, `{tmdb_id}`, `{type}`, `{season}`, `{episode}`.
