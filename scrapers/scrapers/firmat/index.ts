import * as cheerio from "cheerio"
import { BaseScraper } from "../base-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// elcorreodigital.com.ar/farmacias/ (diario local) — widget de
// WordPress en la barra lateral con la farmacia de turno de hoy, con
// fecha "dd/mm" en el título ("Farmacia de turno: {Día} {dd/mm}
// {Nombre}") y dirección/teléfono en el cuerpo del widget ("{Dirección}
// • Tel. {Teléfono} El turno es desde... a las 8.00 hasta... a las
// 8.00 horas" — confirma el horario 08:00→08:00). La categoría de
// blog "/category/farmacia-de-turno/" del mismo sitio está
// desactualizada (última entrada de 2024) — no usar esa, esta es la
// que se actualiza. Confirmado a mano el 11/12/2026.
const URL = "https://elcorreodigital.com.ar/farmacias/"

export class FirmatScraper extends BaseScraper {
  readonly ciudad_slug = "firmat"
  readonly scraper_key = "el_correo_firmat"
  protected readonly url = URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    const $titulo = $("h4.block-title")
      .filter((_, el) => /farmacia de turno:/i.test($(el).text()))
      .first()
    const tituloTexto = $titulo.text().trim()

    const matchTitulo = tituloTexto.match(/farmacia de turno:\s*\S+\s+(\d{1,2})\/(\d{1,2})\s+(.+)$/i)
    if (!matchTitulo) {
      logger.warn(`[${this.ciudad_slug}] No se pudo leer el título del widget: "${tituloTexto}"`)
      return { ciudad_slug: this.ciudad_slug, status: "no_data", rows: [], source_url: this.url }
    }

    const [, diaStr, mesStr, nombre] = matchTitulo
    const [anioHoy, mesHoy, diaHoy] = fecha.split("-")
    if (diaStr.padStart(2, "0") !== diaHoy || mesStr.padStart(2, "0") !== mesHoy) {
      logger.warn(`[${this.ciudad_slug}] El widget muestra ${diaStr}/${mesStr}, se esperaba ${diaHoy}/${mesHoy}`)
      return { ciudad_slug: this.ciudad_slug, status: "no_data", rows: [], source_url: this.url }
    }

    const textoInfo = $titulo.closest(".widget").find(".textwidget").first().text().replace(/\s+/g, " ").trim()
    const matchInfo = textoInfo.match(/^(.+?)\s*[•·]\s*Tel\.?\s*([\d\s-]+)/i)

    if (nombre.trim() && matchInfo) {
      rows.push({
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombre.trim(),
        direccion: matchInfo[1].trim(),
        telefono: matchInfo[2].trim() || undefined,
        inicio_turno: parseARTimeToISO(fecha, "08:00"),
        fin_turno: parseARTimeToISO(siguienteDia(fecha), "08:00"),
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
}

export const firmatScraper = new FirmatScraper()
