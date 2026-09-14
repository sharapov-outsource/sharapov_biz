# Образ сайта: внутри nginx и статика, собранная тут же.
#
# Сборка идёт ВНУТРИ образа, а не копируется готовой из CI: так образ воспроизводится
# из одних исходников и не зависит от того, что лежало на машине сборщика.
# Готовый образ — около 60 МБ, из них полтора мегабайта сайт.

FROM node:24-alpine AS builder
WORKDIR /app

# сначала манифесты — слой с зависимостями переиспользуется, пока они не менялись
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# vite build плюс пререндер обеих языковых версий (scripts/prerender.mjs)
RUN npm run build

FROM nginx:1.31-alpine AS runner

# конфиг отдаёт статику, кеширует хешированные файлы и держит /healthz для деплоя
COPY deploy/container-nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
