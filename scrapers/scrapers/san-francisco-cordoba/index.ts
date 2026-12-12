import * as cheerio from "cheerio"
import { BrowserScraper } from "../browser-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// turnerofarmaciassanfrancisco.com.ar — app Angular del Colegio de
// Farmacéuticos de San Francisco (Córdoba). Un fetch() simple devuelve
// HTTP 403 (bloquea clientes sin navegador real) pero Playwright lo
// pasa sin problema — confirmado a mano el 12/12/2026. La página tiene
// una versión mobile y otra desktop con el mismo contenido duplicado
// (".farmacias-mobile" / otra sección "d-none d-md-block" o similar)
// — se usa solo ".farmacias-mobile" para no duplicar filas. Cada
// tarjeta ".card" trae nombre, horario, dirección y teléfono en 3
// ".card-text" en ese orden fijo. La fecha ("Sábado, DD/MM/YYYY") en
// ".fecha-mb" confirma la frescura.
const URL = "https://www.turnerofarmaciassanfrancisco.com.ar/"

export class SanFranciscoCordobaScraper extends BrowserScraper {
  readonly ciudad_slug = "san-francisco-cordoba"
  readonly scraper_key = "turnero_san_francisco"
  protected readonly url = URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    const fechaTexto = $(".farmacias-mobile .fecha-mb").first().text().trim()
    if (!this.confirmarFrescura(fechaTexto, fecha)) {
      logger.warn(`[${this.ciudad_slug}] La fecha "${fechaTexto}" no coincide con ${fecha}`)
      return { ciudad_slug: this.ciudad_slug, status: "no_data", rows: [], source_url: this.url }
    }

    $(".farmacias-mobile .card").each((_, el) => {
      const $el = $(el)
      const nombre = $el.find(".card-title").first().text().trim()
      const textos = $el
        .find(".card-text")
        .map((_, p) => $(p).text().trim())
        .get()
      const [horarioTexto, direccion, telefono] = textos
      if (!nombre || !direccion) return

      const horario = this.parsearHorario(horarioTexto, fecha)

      rows.push({
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombre,
        direccion,
        telefono: telefono || undefined,
        inicio_turno: horario.inicio,
        fin_turno: horario.fin,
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
    const match = texto.match(/(\d{2})\/(\d{2})\/(\d{4})/)
    if (!match) return false
    const [, dia, mes, anio] = match
    return `${anio}-${mes}-${dia}` === fecha
  }

  // "8:00hs. a 8:00hs." → 08:00 de hoy a 08:00 de mañana. Si viniera
  // un formato distinto, se usa 08:00→08:00 como default razonable
  // (es lo único visto en esta fuente hasta ahora).
  private parsearHorario(texto: string, fecha: string): { inicio?: string; fin?: string } {
    const match = texto?.match(/(\d{1,2}):(\d{2})\s*hs\.?\s*a\s*(\d{1,2}):(\d{2})\s*hs\.?/i)
    const horaInicio = match ? `${match[1].padStart(2, "0")}:${match[2]}` : "08:00"
    const horaFin = match ? `${match[3].padStart(2, "0")}:${match[4]}` : "08:00"
    return {
      inicio: parseARTimeToISO(fecha, horaInicio),
      fin: parseARTimeToISO(siguienteDia(fecha), horaFin),
    }
  }
}

export const sanFranciscoCordobaScraper = new SanFranciscoCordobaScraper()
