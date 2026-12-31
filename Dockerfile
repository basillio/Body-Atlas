FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production ATLAS_CONTAINER=1 DATA_DIR=/data/atlas
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server.js ./
COPY backend ./backend
COPY --from=build /app/dist ./dist
# The mount is attached at runtime. Only the storage initializer runs as root.
# It switches to node (1000:1000) before opening SQLite or starting HTTP.
USER 0:0
EXPOSE 3000
CMD ["node","backend/entrypoint.js"]
