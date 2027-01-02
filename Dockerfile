FROM oven/bun:1.5.0-slim AS builder
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/server/package.json apps/server/
COPY packages/env/package.json packages/env/
COPY packages/config/package.json packages/config/
RUN bun install --frozen-lockfile
COPY . .
ARG SITE_URL=https://midway-138-2-87-111.sslip.io/
ENV SITE_URL=$SITE_URL VITE_FULLSTACK=1
RUN bun run check:server && bun run build && bun run site:verify && bun build apps/server/src/index.ts --target bun --outfile ./service.js

FROM oven/bun:1.5.0-slim
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/service.js ./
ENV NODE_ENV=production PORT=3000
USER bun
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s CMD ["bun","-e","fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["bun","service.js"]
