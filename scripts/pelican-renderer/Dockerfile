FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends chromium ffmpeg fonts-noto-cjk fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /renderer
RUN npm install --omit=dev --no-audit --no-fund --save-exact playwright-core@1.65.2
COPY capture.mjs .
ENV HOME=/tmp TMPDIR=/tmp
USER 1000:1000
ENTRYPOINT ["node", "/renderer/capture.mjs"]
