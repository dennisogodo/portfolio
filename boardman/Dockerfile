# Builds the server and the web app into one image. Build from this folder: docker build -t boardman .
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY server/package.json server/
COPY mobile/package.json mobile/
RUN npm ci
COPY . .
ENV CI=1
RUN npm run build -w server && npm run build:web -w mobile

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=4000 SERVE_WEB=true
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY server/package.json server/
COPY mobile/package.json mobile/
RUN npm ci --omit=dev -w server && npm cache clean --force
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/mobile/dist mobile/dist
COPY server/migrations server/migrations
COPY server/admin server/admin
USER node
WORKDIR /app/server
EXPOSE 4000
CMD ["node", "dist/index.js"]
