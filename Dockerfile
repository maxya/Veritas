FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod main.go main_test.go ./
COPY web/ ./web/
ENV CGO_ENABLED=0
RUN test -z "$(gofmt -l *.go)" && go test ./... && go test -count=1 ./... && go vet ./... && go build -trimpath -o /veritas .

FROM alpine:3.23 AS assets
RUN apk add --no-cache ca-certificates curl tar coreutils
WORKDIR /app
COPY setup.sh container-setup.sh ./
COPY LICENSE NOTICE.md /app/
COPY LICENSES/Apache-2.0.txt /app/LICENSES/
ENTRYPOINT ["sh", "container-setup.sh"]

FROM scratch AS bundle
COPY LICENSE NOTICE.md /app/
COPY LICENSES/Apache-2.0.txt /app/LICENSES/
COPY --from=build /veritas /usr/local/bin/veritas
COPY --from=build /src/web/ /app/web/

FROM node:24-bookworm-slim AS bench
RUN apt-get update && apt-get install -y --no-install-recommends chromium ffmpeg fonts-liberation \
    && rm -rf /var/lib/apt/lists/* && install -d -o node -g node -m 0700 /results
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY --from=bundle / /
COPY tools/ ./tools/
COPY speech.test.mjs ./
ENV CHROMIUM=/usr/bin/chromium VERITAS_SERVER=/usr/local/bin/veritas VERITAS_RESULTS=/results
USER node
RUN node --test speech.test.mjs && node --test tools/*.test.mjs
ENTRYPOINT ["node", "tools/bench.mjs"]

FROM alpine:3.23 AS app
COPY --from=bundle / /
WORKDIR /app
USER 65532:65532
EXPOSE 8787
ENTRYPOINT ["/usr/local/bin/veritas", "-container"]
