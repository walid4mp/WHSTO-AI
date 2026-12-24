# Build from the repository root. The three values are public and become part of the browser code:
# docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_SUPABASE_URL=… \
#   --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=… --build-arg NEXT_PUBLIC_API_URL=… -t whsto-web .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/core/package.json packages/core/
COPY packages/mascot/package.json packages/mascot/
RUN npm ci --workspace @whsto/web --workspace @whsto/core --workspace @whsto/mascot --include-workspace-root
COPY packages/core packages/core
COPY packages/mascot packages/mascot
COPY apps/web apps/web
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_API_URL
ENV STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w @whsto/web

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
