FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN npm install --global pnpm@12.29.0
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && pnpm prune --prod

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY migrations ./migrations
COPY scripts/migrate.js scripts/admin.js scripts/seal.js ./scripts/
USER 65532:65532
EXPOSE 3000
CMD ["node", "build"]
