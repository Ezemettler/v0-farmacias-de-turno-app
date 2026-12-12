FROM node:22-alpine

# pnpm via corepack (incluido en Node.js 22)
RUN corepack enable && corepack prepare pnpm@9 --activate

# Chromium del sistema para los scrapers que necesitan renderizar JS
# (ver scrapers/browser-scraper.ts) — el binario que baja Playwright
# por su cuenta no es compatible con musl/Alpine, por eso se usa el de
# apk y se le indica la ruta con PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.
RUN apk add --no-cache chromium nss freetype freetype-dev harfbuzz ca-certificates ttf-freefont
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium-browser

WORKDIR /app

# Copiar manifiestos primero para aprovechar el cache de capas
COPY package.json pnpm-lock.yaml* ./

RUN pnpm install --prod=false --frozen-lockfile || pnpm install --prod=false --no-frozen-lockfile

# Copiar el resto del código
COPY . .

ENV SUPABASE_URL=""
ENV SUPABASE_SERVICE_ROLE_KEY=""

CMD ["pnpm", "scrape"]
