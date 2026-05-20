FROM node:24-alpine

WORKDIR /app

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json eslint.config.js ./
COPY apps ./apps
COPY packages ./packages

RUN pnpm install --frozen-lockfile

ARG PNPM_FILTER=@frontier-forge/api
ENV PNPM_FILTER=$PNPM_FILTER

EXPOSE 3000 4000

CMD ["sh", "-c", "pnpm --filter \"$PNPM_FILTER\" dev"]
