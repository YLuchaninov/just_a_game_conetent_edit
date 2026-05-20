FROM node:24-alpine@sha256:d1b3b4da11eefd5941e7f0b9cf17783fc99d9c6fc34884a665f40a06dbdfc94f

WORKDIR /app

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json eslint.config.js ./
COPY apps ./apps
COPY packages ./packages

RUN pnpm install --frozen-lockfile

ARG PNPM_FILTER=@frontier-forge/api
ARG PNPM_COMMAND=dev
ENV PNPM_FILTER=$PNPM_FILTER
ENV PNPM_COMMAND=$PNPM_COMMAND

RUN chown -R node:node /app /pnpm
USER node

EXPOSE 3000 4000

CMD ["sh", "-c", "pnpm --filter \"$PNPM_FILTER\" \"$PNPM_COMMAND\""]
