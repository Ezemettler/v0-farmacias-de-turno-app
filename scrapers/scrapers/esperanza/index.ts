import * as cheerio from "cheerio"
import { BaseScraper } from "../base-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// fmaaroncastellanos.com.ar (radio FM Aarón Castellanos) — lista
// histórica de farmacias de turno, una entrada por fecha (día y
// noche, dos farmacias). Cada bloque .card-group tiene un
// h4.title-small con la fecha "dd-mm-yyyy" y un párrafo .card-text
// con "{Nombre}{-/–/nada}&nbsp;{Dirección}. Tel: {Teléfono}" por
// farmacia, separadas por <br>. El HTML real tiene un bug propio del
// sitio: el párrafo con class="card-text" queda vacío (autocierra mal
// un <p> anidado) y el contenido real cae como texto suelto al lado,
// dentro del mismo card-block — por eso se toma el padre entero en
// vez de solo .card-text. El nombre se separa buscando el cierre de
// <strong> en vez de un separador fijo, porque a veces no hay guión
// entre el nombre y la dirección. Confirmado a mano el 11/12/2026.
// El horario 08:00→08:00 es un supuesto (igual al resto de Santa Fe
// vía El Litoral) — la página no declara el horario explícitamente,
// a diferencia de las otras fuentes nuevas de esta tanda.
const URL = "https://www.fmaaroncastellanos.com.ar/farmacias-de-turno/"

export class EsperanzaScraper extends BaseScraper {
  readonly ciudad_slug = "esperanza"
  readonly scraper_key = "fm_aaron_castellanos"
  protected readonly url = URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []
    const fechaDDMMYYYY = this.formatearFecha(fecha)

    $(".card-group").each((_, group) => {
      const $group = $(group)
      const fechaTexto = $group.find("h4.title-small").first().text().trim()
      if (fechaTexto !== fechaDDMMYYYY) return

      const $bloque = $group.find(".card-text").first().parent()
      const htmlBloque = $bloque.html() ?? ""
      const lineasHtml = htmlBloque
        .replace(/<br\s*\/?>/gi, "\n")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)

      for (const lineaHtml of lineasHtml) {
        const matchStrong = lineaHtml.match(/<strong>(.*?)<\/strong>\s*(.*)$/is)
        if (!matchStrong) continue

        const nombre = cheerio
          .load(`<div>${matchStrong[1]}</div>`)
          .text()
          .replace(/[-–\s]+$/, "")
          .trim()
        const resto = cheerio.load(`<div>${matchStrong[2]}</div>`).text().replace(/ /g, " ").trim()
        const matchResto = resto.match(/^(.+?)\.\s*Tel:\s*(.+)$/i)
        if (!matchResto || !nombre) continue

        rows.push({
          ciudad_slug: this.ciudad_slug,
          fecha_turno: fecha,
          nombre_farmacia: nombre,
          direccion: matchResto[1].trim(),
          telefono: matchResto[2].trim() || undefined,
          inicio_turno: parseARTimeToISO(fecha, "08:00"),
          fin_turno: parseARTimeToISO(siguienteDia(fecha), "08:00"),
        })
      }
    })

    logger.info(`[${this.ciudad_slug}] ${rows.length} farmacias`)
    return {
      ciudad_slug: this.ciudad_slug,
      status: rows.length > 0 ? "success" : "no_data",
      rows,
      source_url: this.url,
    }
  }

  private formatearFecha(fecha: string): string {
    const [anio, mes, dia] = fecha.split("-")
    return `${dia}-${mes}-${anio}`
  }
}

export const esperanzaScraper = new EsperanzaScraper()
