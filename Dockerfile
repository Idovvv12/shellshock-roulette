# Mentor Roulette — single free-tier service: game server + built client
FROM node:20-alpine AS build

WORKDIR /app

# Manifests first for layer caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/engine/package.json packages/engine/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/

RUN npm ci

COPY packages/shared packages/shared
COPY packages/engine packages/engine
COPY packages/client packages/client

RUN npm run build -w @shellshock/client

FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/engine/package.json packages/engine/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/

RUN npm ci --omit=dev

# Server runs TypeScript directly via tsx (a server dependency)
COPY packages/shared packages/shared
COPY packages/engine packages/engine
COPY packages/server packages/server
COPY --from=build /app/packages/client/dist packages/client/dist

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["npm", "run", "start", "-w", "@shellshock/server"]
