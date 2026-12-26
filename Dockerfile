FROM docker.io/library/node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.ts LICENSE.md ./
COPY server/ server/
COPY game/ game/
RUN npm run build

FROM docker.io/library/node:24-alpine
WORKDIR /app
ENV HOST=0.0.0.0 PORT=8080
COPY --from=build /app/game/dist/ game/dist/
COPY --from=build /app/game/engine/ game/engine/
COPY --from=build /app/server/ server/
COPY --from=build /app/node_modules/ws/ node_modules/ws/
COPY package.json ./
USER node
EXPOSE 8080
CMD ["node", "server/start.ts"]
