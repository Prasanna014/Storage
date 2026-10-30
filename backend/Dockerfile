FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci
COPY backend/nest-cli.json backend/tsconfig.json ./
COPY backend/src ./src
COPY backend/prisma ./prisma
RUN DATABASE_URL=postgresql://mynas:build-only@127.0.0.1:5432/mynas?schema=public npx prisma generate
RUN npm run build
RUN npm prune --omit=dev

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package*.json ./
COPY --from=build /app/prisma ./prisma
COPY frontend/web ./frontend/web
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]