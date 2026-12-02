# Medeo терминал-боты: gcloud + git + node + jq + psql (Cloud Shell-дегі негізгі құралдар)
FROM gcr.io/google.com/cloudsdktool/google-cloud-cli:slim
# Node 22 + npm (Expo/EAS үшін ≥20 керек; Debian-ның nodejs 18-і және npm-сіз)
COPY --from=node:22-bookworm-slim /usr/local/bin/node /usr/local/bin/node
COPY --from=node:22-bookworm-slim /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -sf ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && ln -sf ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx
RUN apt-get update && apt-get install -y --no-install-recommends git curl jq postgresql-client openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* && mkdir -p /workspace
WORKDIR /app
COPY bot.mjs .
ENV NODE_ENV=production
CMD ["node", "bot.mjs"]
