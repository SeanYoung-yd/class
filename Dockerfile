FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json tsconfig.node.json vite.config.ts ./
COPY src ./src
COPY public ./public
RUN npm run build:local && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates fonts-noto-cjk libarchive-tools libreoffice-writer \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o node -g node /course-data
WORKDIR /app
ENV NODE_ENV=production EDUCOURSE_HOST=0.0.0.0 EDUCOURSE_DATA_DIR=/course-data
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY scripts/local-server.mjs scripts/extract-legacy.mjs ./scripts/
USER node
EXPOSE 8095
CMD ["node", "scripts/local-server.mjs"]
