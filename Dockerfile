FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    CRAWLEE_STORAGE_DIR=/tmp/mycart-crawlee
COPY package.json package-lock.json ./
RUN npm install --omit=dev \
    && npx playwright install --with-deps chromium \
    && npm cache clean --force
COPY . .
CMD ["npm", "run", "scrape:once"]
