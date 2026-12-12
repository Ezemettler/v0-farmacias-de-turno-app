import * as cheerio from "cheerio"
import { BrowserScraper } from "../browser-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// bahi.ar — guía médica digital de Bahía Blanca. El listado de
// farmacias de turno se arma con JavaScript (fetch a un JSON propio +
// render en el DOM) — hace falta un navegador real (BrowserScraper),
// no alcanza con HTTP + cheerio como en el resto de los scrapers.
// Estructura ya renderizada: #contenedor-cards > article.card con
// data-tipo="TURNO" (hay otros tipos de tarjeta en la misma grilla),
// data-domicilio, data-localidad y data-fijo="tel:+54...". El texto
// "#leyenda-horario" dice "Hasta 8:30 de mañana ({día} {mes})" — el
// día que menciona es MAÑANA (el turno corre de hoy 8:30 a mañana
// 8:30), se usa para confirmar que la página no quedó en caché.
// Confirmado a mano el 11/12/2026. Fuente: "datos oficiales... del
// Colegio de Farmacéuticos de la Provincia de Buenos Aires - Filial
// Bahía Blanca" (texto propio de la página).
const URL = "https://www.bahi.ar/"
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]

export class BahiaBlancaScraper extends BrowserScraper {
  readonly ciudad_slug = "bahia-blanca"
  readonly scraper_key = "bahi_ar"
  protected readonly url = URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    const leyenda = $("#leyenda-horario").text().trim()
    if (!this.confirmarFrescura(leyenda, fecha)) {
      logger.warn(`[${this.ciudad_slug}] La leyenda "${leyenda}" no coincide con mañana de ${fecha} — no se confía en la página`)
      return { ciudad_slug: this.ciudad_slug, status: "no_data", rows: [], source_url: this.url }
    }

    $("#contenedor-cards article.card").each((_, el) => {
      const $el = $(el)
      if ($el.attr("data-tipo") !== "TURNO") return

      const nombre = $el.find("h3.card-name").first().text().trim()
      const domicilio = $el.attr("data-domicilio")?.trim()
      const localidad = $el.attr("data-localidad")?.trim()
      const telefono = $el.attr("data-fijo")?.replace("tel:", "").trim()
      if (!nombre || !domicilio) return

      rows.push({
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombre,
        direccion: localidad ? `${domicilio}, ${localidad}` : domicilio,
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

  private confirmarFrescura(leyenda: string, fecha: string): boolean {
    const match = leyenda.match(/\((\d{1,2})\s+([a-záéíóúñ]+)\)/i)
    if (!match) return false

    const [, diaStr, mesNombre] = match
    const mesIndice = MESES.indexOf(mesNombre.toLowerCase())
    if (mesIndice === -1) return false

    const manana = siguienteDia(fecha)
    const [, mesManana, diaManana] = manana.split("-")
    return parseInt(diaStr, 10) === parseInt(diaManana, 10) && mesIndice + 1 === parseInt(mesManana, 10)
  }
}

export const bahiaBlancaScraper = new BahiaBlancaScraper()
