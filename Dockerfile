# ==============================================================================
# Jottings Workspace & Code Runner Container Configuration (Render Ready)
# ==============================================================================

FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

# Step 1: Install GCC/G++ and Python 3 for in-app C/C++/Python execution
RUN apt-get update -o Acquire::Retries=3 -y && \
    apt-get install -y --no-install-recommends \
        gcc \
        g++ \
        libc6-dev \
        make \
        python3 \
        ca-certificates && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy dependency manifests first for Docker layer caching
COPY package*.json ./

RUN if [ -f package-lock.json ]; then \
      npm ci --no-audit --no-fund; \
    else \
      npm install --no-audit --no-fund; \
    fi

# Copy application sources
COPY . .

# Pass public Vite build vars at build time via Render environment/build args
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_SUPABASE_ANON_KEY
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL}
ENV VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY}
ENV VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY}

# Build Vite frontend and Express server bundle (dist/ & dist/server.cjs)
RUN NODE_OPTIONS="--max-old-space-size=2048" npm run build

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "dist/server.cjs"]
