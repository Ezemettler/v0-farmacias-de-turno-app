import * as cheerio from "cheerio"
import { BrowserScraper } from "../browser-scraper.js"
import { parseARTimeToISO } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// tigre.gob.ar — página oficial de la Municipalidad de Tigre. Lista
// TODAS las farmacias de turno del partido en una sola página (no
// hace falta elegir la localidad en el combo "LISTAR FARMACIAS POR
// LOCALIDAD" — ese filtro es solo visual, cliente-side; la dirección
// de cada farmacia ya incluye la localidad al final, ej. "Av. Angel
// Torcuato de Alvear 1472, Don Torcuato"). Contenido armado con
// JavaScript — hace falta BrowserScraper. El texto
// "#list-farmacias p.text-rojo" dice "Vigentes desde el día
// DD/MM/YYYY a las HH:MM hs. hasta el día DD/MM/YYYY hasta las HH:MM
// hs." — de ahí sale tanto la validación de frescura como el horario
// real (no se asume 08:30→08:30 a mano). Confirmado a mano el
// 11/12/2026.
const URL = "https://www.tigre.gob.ar/salud/farmacias"

export class DonTorcuatoScraper extends BrowserScraper {
  readonly ciudad_slug = "don-torcuato"
  readonly scraper_key = "tigre_gob"
  protected readonly url = URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    const vigencia = $("#list-farmacias p.text-rojo").first().text().trim()
    const horario = this.parsearVigencia(vigencia, fecha)
    if (!horario) {
      logger.warn(`[${this.ciudad_slug}] No se pudo leer o confirmar la vigencia: "${vigencia}"`)
      return { ciudad_slug: this.ciudad_slug, status: "no_data", rows: [], source_url: this.url }
    }

    $("ul[idfarm] li").each((_, el) => {
      const $el = $(el)
      const nombre = $el.find("p.farm").first().text().replace(/^farmacia\s+/i, "").trim()
      const direccionCompleta = $el.find("p.dir").first().text().trim()
      const telefono = $el.find("p.tel").first().text().replace(/^tel\.?:?\s*/i, "").trim()

      if (!nombre || !direccionCompleta.toLowerCase().endsWith("don torcuato")) return

      rows.push({
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombre,
        direccion: direccionCompleta,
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

  private parsearVigencia(texto: string, fecha: string): { inicio: string; fin: string } | null {
    const match = texto.match(
      /desde el día (\d{2})\/(\d{2})\/(\d{4}) a las (\d{2}:\d{2}) hs\.\s*hasta el día (\d{2})\/(\d{2})\/(\d{4}) hasta las (\d{2}:\d{2})/i
    )
    if (!match) return null

    const [, diaI, mesI, anioI, horaI, diaF, mesF, anioF, horaF] = match
    const fechaInicio = `${anioI}-${mesI}-${diaI}`
    const fechaFin = `${anioF}-${mesF}-${diaF}`

    // Confirmar que la vigencia de la página corresponde al día pedido.
    if (fechaInicio !== fecha) return null

    const inicio = parseARTimeToISO(fechaInicio, horaI)
    const fin = parseARTimeToISO(fechaFin, horaF)
    if (!inicio || !fin) return null
    return { inicio, fin }
  }
}

export const donTorcuatoScraper = new DonTorcuatoScraper()
