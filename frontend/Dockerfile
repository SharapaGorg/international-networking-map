FROM node:20-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# If npm ci fails due to missing Linux-native optional bindings (oxc/rollup/esbuild)
# in a lockfile generated on another OS, fall back to `npm install`.
RUN npm ci || npm install
COPY . .
RUN npm run build

FROM node:20-slim
WORKDIR /app
COPY --from=build /app/.output ./.output
EXPOSE 3000
ENV NITRO_HOST=0.0.0.0 NITRO_PORT=3000
CMD ["node", ".output/server/index.mjs"]
