import type { Browser } from "playwright"
import type { ICityScraper, ScraperResult } from "../lib/types.js"
import { hoyArgentinaYYYYMMDD } from "../lib/fecha.js"
import { logger } from "../lib/logger.js"

// Para fuentes que arman el listado con JavaScript del lado del
// cliente (React/fetch a un JSON propio) — no alcanza con un fetch()
// simple como en BaseScraper, hace falta renderizar la página con un
// navegador real y leer el DOM resultante. Más pesado (Chromium en la
// imagen, más memoria/CPU por corrida) — usar BaseScraper siempre que
// la fuente lo permita, esto es la excepción, no la regla. El
// Dockerfile instala Chromium del sistema vía apk (Alpine) y
// PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH le dice a Playwright que no baje
// su propio binario (no es compatible con musl/Alpine).
export abstract class BrowserScraper implements ICityScraper {
  abstract readonly ciudad_slug: string
  abstract readonly scraper_key: string
  protected abstract readonly url: string

  protected abstract scrapeHtml(html: string, fecha: string): Promise<ScraperResult>

  async scrape(fechaAR?: string): Promise<ScraperResult> {
    const fecha = fechaAR ?? hoyArgentinaYYYYMMDD()
    const start = Date.now()

    logger.info(`[${this.ciudad_slug}] Iniciando render (navegador) → ${this.url}`)

    let html: string
    let browser: Browser | undefined
    try {
      const { chromium } = await import("playwright")
      browser = await chromium.launch({
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
        args: ["--no-sandbox", "--disable-dev-shm-usage"],
      })
      const page = await browser.newPage()
      await page.goto(this.url, { waitUntil: "networkidle", timeout: 30_000 })
      await page.waitForTimeout(1500) // margen para fetches propios del sitio después de "networkidle"
      html = await page.content()
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error))
      logger.error(`[${this.ciudad_slug}] Render fallido: ${err.message}`)
      return { ciudad_slug: this.ciudad_slug, status: "failed", rows: [], source_url: this.url, error: err }
    } finally {
      await browser?.close()
    }

    try {
      const result = await this.scrapeHtml(html, fecha)
      const elapsed = Date.now() - start
      logger.info(
        `[${this.ciudad_slug}] ${result.status.toUpperCase()} — ${result.rows.length} turnos en ${elapsed}ms`
      )
      return result
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error))
      logger.error(`[${this.ciudad_slug}] Parse fallido: ${err.message}`)
      return { ciudad_slug: this.ciudad_slug, status: "failed", rows: [], source_url: this.url, error: err }
    }
  }
}
