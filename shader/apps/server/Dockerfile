# syntax=docker/dockerfile:1
# SHADER API. Сборка из корня репозитория:  docker build -f apps/server/Dockerfile -t shader-api .
FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --filter @shader/server --ignore-scripts=false
COPY apps/server apps/server
RUN pnpm --filter @shader/server build \
 && pnpm --filter @shader/server deploy --prod --legacy /out

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=4000 MEDIA_DIR=/data/media
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/apps/server/dist/src ./dist/src
COPY --from=build /repo/apps/server/migrations ./migrations
RUN mkdir -p /data/media && chown -R node:node /data
USER node
VOLUME /data
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Миграции применяются при старте
CMD ["node", "dist/src/main.js"]
