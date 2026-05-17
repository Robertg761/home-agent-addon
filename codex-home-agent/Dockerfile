ARG BUILD_FROM
FROM ${BUILD_FROM}

RUN apk add --no-cache bash nodejs npm
RUN npm install -g @openai/codex@0.130.0

WORKDIR /app

COPY package*.json tsconfig.json ./
RUN npm ci

COPY src ./src
RUN npm run build && npm prune --omit=dev

COPY run.sh /run.sh
RUN chmod a+x /run.sh

CMD ["/run.sh"]
