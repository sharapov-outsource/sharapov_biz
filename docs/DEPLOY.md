# Деплой на VPS

Сайт выкладывается так же, как сайт академии: пуш в `master` собирает образ, кладёт его
в GitHub Container Registry и по SSH перезапускает контейнер на сервере. GitHub Pages больше
не используется.

```
пуш в master
   └─ build          npm ci → npm run build → проверка, что обе языковые версии пререндерились
   └─ build-and-push docker build → ghcr.io/sharapov-outsource/sharapov_biz:<sha> и :latest
   └─ deploy         ssh: docker pull → docker rm -f → docker run → /healthz → при провале откат
```

Внутри образа nginx со статикой. Контейнер публикуется на `127.0.0.1:3031`, наружу его отдаёт
nginx сервера — тот же, что стоит перед академией на 3030.

Почему образ, а не просто файлы на диске: деплой одинаковый у обоих сайтов (те же секреты,
та же команда, тот же откат), а версия сайта — это тег образа, к которому можно вернуться.

## Что нужно один раз

### 1. Секреты и переменные репозитория

Settings → Environments → **Prod** (создать, если нет), и в нём:

| имя | тип | что это |
|---|---|---|
| `DEPLOY_HOST` | переменная или секрет | адрес сервера |
| `DEPLOY_USER` | переменная или секрет | пользователь с доступом к docker |
| `DEPLOY_PORT` | переменная | порт SSH, если не 22 |
| `DEPLOY_SSH_KEY` | секрет | приватный ключ этого пользователя |
| `GHCR_USERNAME` | секрет | логин GitHub для `docker login ghcr.io` на сервере |
| `GHCR_TOKEN` | секрет | classic PAT с правом `read:packages` |

Значения те же, что у репозитория академии: сервер один.

Адрес сайта можно переопределить переменной репозитория `SITE_URL` (по умолчанию
`https://sharapov.biz`) — она нужна только последнему шагу деплоя, который проверяет, что сайт
открывается снаружи.

### 2. DNS

`A`-запись `sharapov.biz` (и `www`, если нужен) должна указывать на сервер, а не на GitHub
Pages. Пока DNS не переключён, деплой всё равно проходит: контейнер работает, а внешняя
проверка в конце выдаёт предупреждение, не ошибку.

### 3. nginx и сертификат

```bash
# конфиг из репозитория
sudo cp deploy/nginx/sharapov-biz.conf /etc/nginx/sites-available/
sudo ln -s ../sites-available/sharapov-biz.conf /etc/nginx/sites-enabled/

# сертификат: сначала оставьте в конфиге только блок 80, иначе nginx не стартует без файлов
sudo mkdir -p /var/www/letsencrypt
sudo certbot certonly --webroot -w /var/www/letsencrypt -d sharapov.biz -d www.sharapov.biz

# теперь верните блоки 443 и перечитайте конфиг
sudo nginx -t && sudo systemctl reload nginx
```

### 4. Выключить GitHub Pages

Settings → Pages → Source: **None**. Файл `public/CNAME` уже удалён — он нужен был только
Pages. Пока Pages включён, старая версия сайта продолжает висеть на домене и спорит с DNS.

## Первый деплой

Достаточно пуша в `master` (или Actions → Build and deploy → Run workflow). Дальше:

```bash
docker ps --filter name=sharapov-biz          # контейнер запущен
curl -fsS http://127.0.0.1:3031/healthz       # отвечает ok
curl -fsS https://sharapov.biz/healthz        # и снаружи, когда готовы nginx с сертификатом
```

## Повседневные команды

```bash
docker logs --tail 100 sharapov-biz           # логи nginx контейнера
docker restart sharapov-biz                   # перезапуск без выкладки

# откат на конкретную сборку: тег образа — это sha коммита
docker rm -f sharapov-biz
docker run -d --name sharapov-biz --restart unless-stopped -p 127.0.0.1:3031:80 \
  ghcr.io/sharapov-outsource/sharapov_biz:<sha>

docker image prune -f                         # подчистить старые образы
```

Откат делает и сам деплой: если новая версия не ответила на `/healthz` за сорок секунд,
контейнер поднимается обратно на прежнем образе, а прогон падает с логами.

## Если сайт не открывается

- `docker ps` пуст → смотрите шаг deploy в Actions: туда попадают логи контейнера.
- контейнер есть, снаружи 502 → nginx сервера смотрит не туда: проверьте порт 3031
  в `deploy/nginx/sharapov-biz.conf` и `sudo nginx -t`.
- открывается старая версия → браузер держит кеш html? html отдаётся с `no-cache`,
  но у Cloudflare или подобного прокси может быть свой; сбросьте кеш у него.
- порт 3031 занят другим сервисом → поменяйте его в трёх местах: `PORT` в
  `.github/workflows/deploy.yml`, `upstream` в конфиге nginx сервера и в командах выше.
