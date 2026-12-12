import * as cheerio from "cheerio"
import { BaseScraper } from "../base-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// colfarma.info/colfarmasanisidro — calendario mensual (plugin
// WordPress "Simple Calendar"). Cubre todo el partido de San Isidro,
// no solo la ciudad cabecera: cada evento trae la dirección completa
// con la localidad al final ("... San Isidro, Provincia de Buenos
// Aires" / "... Martínez..." / "... Béccar..." / "... Boulogne..." /
// "... Villa Adelina..." / "... Acassuso..."), se filtra por eso.
// San Isidro (la cabecera) no sale todos los días — es una más entre
// varias localidades del partido — pero aparece con frecuencia
// razonable (~22 de 31 días en diciembre 2026), confirmado a mano.
//
// El HTML tiene <meta itemprop="..."> anidados dentro de <span> de
// forma no estándar — parsear el nodo <li> completo con cheerio
// directamente da resultados inconsistentes (el parser reubica los
// meta). Se re-parsea el outerHTML de cada evento en una instancia de
// cheerio nueva, que sí lee bien los atributos.
const URL = "https://colfarma.info/colfarmasanisidro/farmacias-de-turno/"
const LOCALIDAD = "San Isidro, Provincia de Buenos Aires"

export class SanIsidroScraper extends BaseScraper {
  readonly ciudad_slug = "san-isidro"
  readonly scraper_key = "colfarma_san_isidro"
  protected readonly url = URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    $("li.simcal-event").each((_, el) => {
      const $evento = cheerio.load($.html(el))

      const fechaEvento = $evento(".simcal-event-start-date").first().attr("content")
      if (!fechaEvento?.startsWith(fecha)) return

      const direccion = $evento('meta[itemprop="address"]').first().attr("content")?.trim()
      if (!direccion?.includes(LOCALIDAD)) return

      const nombre = $evento(".simcal-event-title").first().text().trim()
      const descripcion = $evento(".simcal-event-description").first().text()
      const telefono = descripcion.match(/Tel[eé]fono:\s*([\d\s-]+)/i)?.[1]?.trim()

      if (!nombre || !direccion) return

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
}

export const sanIsidroScraper = new SanIsidroScraper()
