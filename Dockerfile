# syntax=docker/dockerfile:1
# Web app: standalone Bun executable (client + PDFium wasm embedded) on distroless.
FROM --platform=$BUILDPLATFORM oven/bun:1.4.5 AS build
ARG TARGETARCH
ARG VERSION=0.0.0-dev
WORKDIR /src
COPY package.json bun.lock ./
COPY packages/core/package.json packages/core/
COPY packages/ui/package.json packages/ui/
COPY apps/web/package.json apps/web/
COPY apps/desktop/package.json apps/desktop/
RUN bun install --frozen-lockfile --filter @pdf-proc/web
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
WORKDIR /src/apps/web
RUN bun run build \
 && arch=$([ "$TARGETARCH" = "amd64" ] && echo x64 || echo "$TARGETARCH") \
 && VERSION=$VERSION bun scripts/compile.ts "bun-linux-$arch" \
 && mv release/pdf-proc-web-* /pdf-proc-web

FROM gcr.io/distroless/cc-debian13:nonroot
COPY --from=build /pdf-proc-web /usr/local/bin/pdf-proc-web
COPY LICENSE THIRD_PARTY_NOTICES.md /usr/share/doc/pdf-proc/
ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
USER nonroot
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD ["/usr/local/bin/pdf-proc-web", "--healthcheck"]
ENTRYPOINT ["/usr/local/bin/pdf-proc-web"]
