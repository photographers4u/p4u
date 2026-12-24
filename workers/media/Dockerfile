# P4U media worker for Cloud Run.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
# exiftool-vendored runs the Perl ExifTool on Linux. The slim image has no
# fonts, so the SVG watermark text would render as empty boxes without
# DejaVu + fontconfig.
RUN apt-get update && apt-get install -y --no-install-recommends perl \
  fontconfig fonts-dejavu-core \
  && fc-cache -f && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
CMD ["node", "dist/server.js"]
