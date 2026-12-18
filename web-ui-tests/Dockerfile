FROM mcr.microsoft.com/playwright:v1.66.0-noble

WORKDIR /tests

# Testwerkzeug und Browser-Image verwenden dieselbe Playwright-Version.
COPY package.json package-lock.json ./
RUN npm ci
COPY playwright.config.js ready.js ./
COPY tests/ ./tests/
CMD ["npm", "test"]
