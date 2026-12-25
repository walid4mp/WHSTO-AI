# Build from the repository root: docker build -f apps/api/Dockerfile -t whsto-api .
FROM node:22-alpine
WORKDIR /app
# Makes the videos.
RUN apk add --no-cache ffmpeg
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/core/package.json packages/core/
RUN npm ci --omit=dev --workspace @whsto/api --workspace @whsto/core && npm cache clean --force
COPY packages/core packages/core
COPY apps/api/assets apps/api/assets
COPY apps/api/src apps/api/src
# The character's recorded movements and sounds, for its videos.
COPY packages/mascot/src/states.ts packages/mascot/src/
COPY packages/mascot/assets/*.webp packages/mascot/assets/*.mp3 packages/mascot/assets/
USER node
EXPOSE 4000
# Node runs the TypeScript sources directly, so there is no build step.
CMD ["node", "apps/api/src/server.ts"]
