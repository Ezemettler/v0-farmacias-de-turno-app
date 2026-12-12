import * as cheerio from "cheerio"
import { BrowserScraper } from "../browser-scraper.js"
import { parseARTimeToISO } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// azul.turneromovil.com — "Turnero móvil Azul", con datos del Colegio
// de Farmacéuticos de la Provincia de Buenos Aires (Delegación Azul).
// Arma el listado con JavaScript — hace falta BrowserScraper.
// Estructura: #cards > article.pharmacy-card (h3 = nombre, .address p
// = dirección, a[href^="tel:"] = teléfono) y #dates con dos bloques
// "DESDE"/"HASTA", cada uno con un <strong> "{día} de {mes}" y un
// <b> anidado con la hora — de ahí sale tanto la validación de
// frescura como el horario real (no es siempre 08:30→08:30, el turno
// puede terminar a las 08:29). Confirmado a mano el 11/12/2026.
const URL = "https://azul.turneromovil.com/"
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]

export class AzulScraper extends BrowserScraper {
  readonly ciudad_slug = "azul"
  readonly scraper_key = "turnero_movil_azul"
  protected readonly url = URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    const fechaDesde = this.leerFechaHora($, 0)
    const fechaHasta = this.leerFechaHora($, 1)
    if (!fechaDesde || !fechaHasta || fechaDesde.fecha !== fecha) {
      logger.warn(`[${this.ciudad_slug}] No se pudo confirmar la vigencia contra ${fecha}`)
      return { ciudad_slug: this.ciudad_slug, status: "no_data", rows: [], source_url: this.url }
    }

    const inicio = parseARTimeToISO(fechaDesde.fecha, fechaDesde.hora)
    const fin = parseARTimeToISO(fechaHasta.fecha, fechaHasta.hora)
    if (!inicio || !fin) {
      return { ciudad_slug: this.ciudad_slug, status: "no_data", rows: [], source_url: this.url }
    }

    $("#cards article.pharmacy-card").each((_, el) => {
      const $el = $(el)
      const nombre = $el.find("h3").first().text().trim()
      const direccion = $el.find(".address p").first().text().trim()
      const telefono = $el.find('a[href^="tel:"]').first().attr("href")?.replace("tel:", "")
      if (!nombre || !direccion) return

      rows.push({
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombre,
        direccion,
        telefono: telefono || undefined,
        inicio_turno: inicio,
        fin_turno: fin,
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

  // El año no aparece en "{día} de {mes}" — se asume el año de la
  // fecha pedida, razonable porque el scraper siempre corre con la
  // fecha de hoy en Argentina.
  private leerFechaHora($: cheerio.CheerioAPI, indice: number): { fecha: string; hora: string } | null {
    const $bloque = $("#dates > div").eq(indice)
    const $strong = $bloque.find("strong").first()
    const hora = $strong.find("b").first().text().trim()
    const textoCompleto = $strong.text().trim()

    const match = textoCompleto.match(/^(\d{1,2})\s+de\s+([a-záéíóúñ]+)/i)
    if (!match || !hora) return null

    const [, diaStr, mesNombre] = match
    const mesIndice = MESES.indexOf(mesNombre.toLowerCase())
    if (mesIndice === -1) return null

    const anio = new Date().getFullYear()
    const fecha = `${anio}-${String(mesIndice + 1).padStart(2, "0")}-${diaStr.padStart(2, "0")}`
    return { fecha, hora }
  }
}

export const azulScraper = new AzulScraper()
