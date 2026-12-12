import * as cheerio from "cheerio"
import { BrowserScraper } from "../browser-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// guia3f.com.ar ("Guía3F — Donde vive Tres de Febrero") — la página
// /farmacias/caseros lista las farmacias de turno de Caseros y,
// además, las de otras localidades del mismo partido (Ciudadena, El
// Palomar, Loma Hermosa, etc.) bajo "Otras farmacias de turno en Tres
// de Febrero" — se filtra por localidad mirando el sufijo de la
// dirección ("... - Caseros"), mismo patrón que Berazategui/San
// Fernando. El sitio tiene un checkpoint anti-bot (Vercel Security
// Checkpoint) que bloquea un fetch() simple — hace falta un navegador
// real (BrowserScraper) para pasarlo, confirmado a mano el
// 12/12/2026. El texto "Turno vigente: {día} de {mes}" confirma la
// frescura; el horario (8:30 a 8:30 del día siguiente) está en el
// propio texto de la página.
const URL = "https://guia3f.com.ar/farmacias/caseros"
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]

export class CaserosScraper extends BrowserScraper {
  readonly ciudad_slug = "caseros"
  readonly scraper_key = "guia3f"
  protected readonly url = URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    const vigencia = $("p")
      .filter((_, el) => $(el).text().includes("Turno vigente"))
      .first()
      .text()
      .trim()
    if (!this.confirmarFrescura(vigencia, fecha)) {
      logger.warn(`[${this.ciudad_slug}] La vigencia "${vigencia}" no coincide con ${fecha}`)
      return { ciudad_slug: this.ciudad_slug, status: "no_data", rows: [], source_url: this.url }
    }

    $(".farmacia-card").each((_, el) => {
      const $el = $(el)
      const nombre = $el.find("h3").first().text().trim()
      const direccion = $el.find(".farmacia-dir").first().clone().find("svg").remove().end().text().trim()
      const telefono = $el.find(".farmacia-tel").first().clone().find("svg").remove().end().text().trim()

      if (!nombre || !direccion.toLowerCase().endsWith("- caseros")) return

      rows.push({
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombre,
        direccion,
        telefono: telefono || undefined,
        inicio_turno: parseARTimeToISO(fecha, "08:30"),
        fin_turno: parseARTimeToISO(siguienteDia(fecha), "08:30"),
      })
    })

    logger.info(`[${this.ciudad_slug}] ${rows.length} farmacias`)
    return {
      ciudad_slug: this.ciudad_slug,
      status: rows.length > 0 ? "success" : "no_data",
      rows,
      source_url: this.url,
    }
  }

  private confirmarFrescura(texto: string, fecha: string): boolean {
    const match = texto.match(/(\d{1,2})\s+de\s+([a-záéíóúñ]+)/i)
    if (!match) return false
    const [, diaStr, mesNombre] = match
    const mesIndice = MESES.indexOf(mesNombre.toLowerCase())
    if (mesIndice === -1) return false

    const [, mesHoy, diaHoy] = fecha.split("-")
    return parseInt(diaStr, 10) === parseInt(diaHoy, 10) && mesIndice + 1 === parseInt(mesHoy, 10)
  }
}

export const caserosScraper = new CaserosScraper()
