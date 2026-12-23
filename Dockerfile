FROM golang:1.26-alpine@sha256:4d2cf55d41880773be5cf6ad35fbdd53d3555d44e476a7892594482eac973bbe AS build
WORKDIR /src
COPY go.mod main.go main_test.go ./
COPY web/ ./web/
ENV CGO_ENABLED=0
RUN test -z "$(gofmt -l *.go)" && go test ./... && go test -count=1 ./... && go vet ./... && go build -trimpath -o /veritas .

FROM alpine:3.23@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2 AS assets
RUN apk add --no-cache ca-certificates curl tar coreutils
WORKDIR /app
COPY setup.sh container-setup.sh tools/audio-model.sh ./
COPY LICENSE NOTICE.md /app/
COPY LICENSES/Apache-2.0.txt /app/LICENSES/
ENTRYPOINT ["sh", "container-setup.sh"]

FROM scratch AS bundle
COPY LICENSE NOTICE.md /app/
COPY LICENSES/Apache-2.0.txt /app/LICENSES/
COPY --from=build /veritas /usr/local/bin/veritas
COPY --from=build /src/web/ /app/web/

FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS bench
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

FROM alpine:3.23@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2 AS app
COPY --from=bundle / /
WORKDIR /app
USER 65532:65532
EXPOSE 8787
ENTRYPOINT ["/usr/local/bin/veritas", "-container"]

FROM debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c AS whisper-build
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake curl ca-certificates
WORKDIR /src
RUN curl -fsSL --retry 3 https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v1.9.6 -o source.tar.gz \
    && echo "7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445  source.tar.gz" | sha256sum -c - \
    && tar -xzf source.tar.gz --strip-components=1 \
    && cmake -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DWHISPER_BUILD_TESTS=OFF \
    && cmake --build build --target whisper-cli -j2

FROM golang:1.26-alpine@sha256:4d2cf55d41880773be5cf6ad35fbdd53d3555d44e476a7892594482eac973bbe AS audio-adapter
WORKDIR /src
COPY go.mod ./
COPY cmd/audio/ ./cmd/audio/
RUN CGO_ENABLED=0 go test ./cmd/audio && CGO_ENABLED=0 go build -trimpath -o /adapter ./cmd/audio

FROM debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c AS audio
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
COPY --from=whisper-build /src/build/bin/whisper-cli /usr/local/bin/
COPY --from=whisper-build /src/LICENSE /app/LICENSES/whisper.cpp.txt
COPY LICENSE NOTICE.md /app/
COPY LICENSES/Apache-2.0.txt /app/LICENSES/
COPY --from=audio-adapter /adapter /usr/local/bin/veritas-audio
USER 65532:65532
ENTRYPOINT ["/usr/local/bin/veritas-audio"]

# Build a portable source kit. The manifest is independent of the context filter.
FROM debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c AS package
WORKDIR /src
COPY . .
RUN set -eu; mkdir /out; \
    while read -r path; do test -f "$path" && test ! -L "$path" || exit 1; done < release/files; \
    tar --verbatim-files-from --no-recursion --format=ustar --mtime=@0 --owner=0 --group=0 \
      --mode=0644 --transform='s,^,veritas/,' -cf /kit.tar -T release/files; \
    gzip -n -9 -c /kit.tar > /out/veritas-source.tar.gz; \
    cd /out && sha256sum veritas-source.tar.gz > SHA256SUMS

FROM scratch AS release
COPY --from=package /out/ /
