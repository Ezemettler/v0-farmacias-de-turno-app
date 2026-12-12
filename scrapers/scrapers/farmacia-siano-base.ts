import * as cheerio from "cheerio"
import { BaseScraper } from "./base-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../lib/fecha.js"
import { logger } from "../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../lib/types.js"

// farmaciasiano.com.ar (una farmacia del Partido de la Costa) publica,
// como servicio a la comunidad, la farmacia de turno de cada localidad
// del partido según "el calendario oficial del Colegio de
// Farmacéuticos de La Costa" — una URL por localidad
// (/farmacia-de-turno/{slug}), con fecha de verificación explícita en
// el texto ("Verificado el {día} de {mes}"). Cubre Santa Teresita, San
// Clemente del Tuyú y San Bernardo (las 3 de la Costa Atlántica,
// prioridad por temporada — aprobado por Eze el 11/12/2026). Horario
// fijo 08:30→08:30 del día siguiente, confirmado en las 3 localidades.
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]

export abstract class FarmaciaSianoScraper extends BaseScraper {
  abstract readonly ciudad_slug: string
  readonly scraper_key = "farmacia_siano_costa"
  protected abstract readonly slugSiano: string // ej. "santa-teresita"

  protected get url(): string {
    return `https://www.farmaciasiano.com.ar/farmacia-de-turno/${this.slugSiano}`
  }

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    const fechaPagina = this.extraerFecha($("body").text(), fecha)
    if (!fechaPagina) {
      logger.warn(`[${this.ciudad_slug}] No se pudo confirmar la fecha de "Verificado el..." contra ${fecha}`)
      return { ciudad_slug: this.ciudad_slug, status: "no_data", rows: [], source_url: this.url }
    }

    const $articulo = $("article").first()
    const nombre = $articulo.find("h2").first().text().trim()
    const direccion = $articulo.find("p.mt-2").first().text().trim()
    const telefono = $articulo.find('a[href^="tel:"]').first().attr("href")?.replace("tel:", "")

    if (nombre && direccion) {
      rows.push({
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombre,
        direccion,
        telefono: telefono || undefined,
        inicio_turno: parseARTimeToISO(fecha, "08:30"),
        fin_turno: parseARTimeToISO(siguienteDia(fecha), "08:30"),
      })
    }

    logger.info(`[${this.ciudad_slug}] ${rows.length} farmacias`)
    return {
      ciudad_slug: this.ciudad_slug,
      status: rows.length > 0 ? "success" : "no_data",
      rows,
      source_url: this.url,
    }
  }

  // Confirma que el texto "Verificado el {día} de {mes}" coincide con
  // la fecha pedida, para no guardar un turno desactualizado si la
  // página no se refrescó.
  private extraerFecha(textoCompleto: string, fecha: string): boolean {
    const match = textoCompleto.match(/Verificado el\s*(\d{1,2})\s*de\s*([a-záéíóúñ]+)/i)
    if (!match) return false

    const [, diaStr, mesNombre] = match
    const mesIndice = MESES.indexOf(mesNombre.toLowerCase())
    if (mesIndice === -1) return false

    const [, mesHoy, diaHoy] = fecha.split("-")
    return parseInt(diaStr, 10) === parseInt(diaHoy, 10) && mesIndice + 1 === parseInt(mesHoy, 10)
  }
}
