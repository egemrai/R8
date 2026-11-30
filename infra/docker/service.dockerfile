FROM node:22-bookworm-slim AS base

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*


FROM base AS dependencies

ARG SERVICE_DIR

COPY ${SERVICE_DIR}/package*.json ./

RUN npm ci


FROM dependencies AS build

ARG SERVICE_DIR

COPY ${SERVICE_DIR}/ ./

RUN if [ -f prisma/schema.prisma ]; then \
    DATABASE_URL=postgresql://build:build@localhost:5432/build \
    npx prisma generate; \
    fi

RUN npx tsc --project tsconfig.prod.json


FROM dependencies AS production-dependencies

RUN npm prune --omit=dev


FROM base AS app

ENV NODE_ENV=production

COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package*.json ./
COPY --from=build --chown=node:node /app/dist ./dist

USER node

CMD ["node", "dist/server.js"]


FROM build AS tooling

ENV NODE_ENV=production

USER node

CMD ["npx", "prisma", "migrate", "deploy"]