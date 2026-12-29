# Locked dependencies from the checked-in Bun lockfile; Node remains the production runtime.
FROM oven/bun:1.5.0 AS bun
FROM node:22-bookworm-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_GA_MEASUREMENT_ID
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL}
ENV VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY}
ENV VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY}
ENV VITE_GA_MEASUREMENT_ID=${VITE_GA_MEASUREMENT_ID}
RUN NODE_OPTIONS="--max-old-space-size=2048" npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
RUN mkdir -p /app/state && chown node:node /app/state && chmod 700 /app/state
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/build ./build
COPY --from=build /app/supabase_schema.sql ./supabase_schema.sql
# Required downloadable integration assets; don't copy the source tree or secrets.
COPY --from=build /app/adapters ./adapters
COPY --from=build /app/bridge ./bridge
COPY --from=build /app/desktop-bridge-tauri ./desktop-bridge-tauri
ENV NODE_ENV=production PORT=3000 JOTTINGS_STATE_DIR=/app/state
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["node","-e","fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "build/server.cjs"]
