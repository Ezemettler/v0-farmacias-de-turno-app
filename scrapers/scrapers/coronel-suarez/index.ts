import * as cheerio from "cheerio"
import { BaseScraper } from "../base-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// lanuevaradiosuarez.com.ar — widget de la radio local, en la home,
// con la farmacia de turno de HOY (una sola, no día/noche). Estructura:
// <div class="farm_info"><span class="mdisplay">Farmacia {Nombre}<br></span>
// {Dirección}<br>{Teléfono}<img...><a>Ver en el mapa</a><a>Ver todas...</a></div>
// Horario fijo: "8:30 horas a 8:30 horas del día siguiente" (texto
// propio de la página). Confirmado a mano el 11/12/2026 — sin fecha
// explícita que validar en el HTML (la fecha visible está en otro
// bloque de la página), se confía en que el widget siempre muestra el
// turno vigente.
const URL = "https://www.lanuevaradiosuarez.com.ar/farmacias-de-turno.html"

export class CoronelSuarezScraper extends BaseScraper {
  readonly ciudad_slug = "coronel-suarez"
  readonly scraper_key = "radio_suarez"
  protected readonly url = URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    const $info = $(".farm_info").first()
    const nombreCrudo = $info.find(".mdisplay").first().text().trim()
    const nombre = nombreCrudo.replace(/^farmacia\s+/i, "").trim()

    const textoResto = $info
      .clone()
      .find(".mdisplay, img, a")
      .remove()
      .end()
      .html()
    const lineas = (textoResto ?? "")
      .replace(/<br\s*\/?>/gi, "\n")
      .split("\n")
      .map((l) => cheerio.load(l).text().trim())
      .filter(Boolean)

    const direccion = lineas[0]
    const telefono = lineas[1]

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
}

export const coronelSuarezScraper = new CoronelSuarezScraper()
