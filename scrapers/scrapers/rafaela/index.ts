import * as cheerio from "cheerio"
import { BaseScraper } from "../base-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// terminalrafaela.com — la Nueva Terminal de Rafaela publica como
// servicio a la comunidad una tabla de farmacias de turno del día,
// con fecha explícita en el título ("Farmacias de Turno DD/MM/YYYY").
// Estructura: .panel-heading con la fecha, .panel-body con filas .row
// (la primera es el encabezado) de 4 columnas: Nombre, Dirección,
// Teléfono, Horario. A diferencia de las otras fuentes, acá el
// horario viene explícito por farmacia ("de 8 a 8hrs" = 24 hs, "de 8
// a 24hrs" = solo diurno/nocturno hasta medianoche) — se parsea en vez
// de asumir un horario fijo para toda la ciudad. Confirmado a mano el
// 11/12/2026.
const URL = "https://www.terminalrafaela.com/web/FarmaciasDeTurno.aspx"

export class RafaelaScraper extends BaseScraper {
  readonly ciudad_slug = "rafaela"
  readonly scraper_key = "terminal_rafaela"
  protected readonly url = URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    const heading = $(".panel-heading")
      .filter((_, el) => /farmacias de turno/i.test($(el).text()))
      .first()

    const fechaPagina = this.extraerFecha(heading.text())
    if (fechaPagina !== fecha) {
      logger.warn(`[${this.ciudad_slug}] La página muestra ${fechaPagina ?? "sin fecha"}, se esperaba ${fecha}`)
      return { ciudad_slug: this.ciudad_slug, status: "no_data", rows: [], source_url: this.url }
    }

    const filas = heading.closest(".panel").find(".panel-body > .row")
    filas.each((indice, fila) => {
      if (indice === 0) return // fila de encabezado (Nombre/Dirección/Teléfono/Horario)

      const columnas = $(fila).find("> div")
      const nombre = $(columnas[0]).text().trim()
      const direccion = $(columnas[1]).text().trim()
      const telefono = $(columnas[2]).text().trim()
      const horarioTexto = $(columnas[3]).text().trim()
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

  private extraerFecha(textoHeading: string): string | null {
    const match = textoHeading.match(/(\d{2})\/(\d{2})\/(\d{4})/)
    if (!match) return null
    const [, dia, mes, anio] = match
    return `${anio}-${mes}-${dia}`
  }

  // "de 8 a 8hrs" → 08:00 de hoy a 08:00 de mañana (24 hs).
  // "de 8 a 24hrs" → 08:00 de hoy a 00:00 de mañana (hasta medianoche).
  // Si no matchea el formato esperado, se usa 08:00→08:00 por defecto.
  private parsearHorario(texto: string, fecha: string): { inicio?: string; fin?: string } {
    const match = texto.match(/de\s+(\d{1,2})\s+a\s+(\d{1,2})\s*hrs?/i)
    if (!match) {
      return {
        inicio: parseARTimeToISO(fecha, "08:00"),
        fin: parseARTimeToISO(siguienteDia(fecha), "08:00"),
      }
    }
    const horaInicio = match[1].padStart(2, "0")
    const horaFinNum = parseInt(match[2], 10)

    if (horaFinNum === 24) {
      return {
        inicio: parseARTimeToISO(fecha, `${horaInicio}:00`),
        fin: parseARTimeToISO(siguienteDia(fecha), "00:00"),
      }
    }
    return {
      inicio: parseARTimeToISO(fecha, `${horaInicio}:00`),
      fin: parseARTimeToISO(siguienteDia(fecha), `${match[2].padStart(2, "0")}:00`),
    }
  }
}

export const rafaelaScraper = new RafaelaScraper()
