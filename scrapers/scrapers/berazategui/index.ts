import * as cheerio from "cheerio"
import { BaseScraper } from "../base-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// berazategui.gob.ar (sitio municipal) — HTML en vivo con las farmacias
// de turno AHORA para todo el partido de Berazategui (incluye
// localidades como Plátanos y Hudson cuando hay alguna de turno ese
// día). El sitio se rediseñó entre octubre y noviembre 2026
// (confirmado a mano el 01/11, rompió el parser viejo basado en
// .farma/.texto1/.texto2/.texto3) y volvió a cambiar a fines de
// noviembre (confirmado a mano el 11/12): sacaron el <span
// class="localidad"> que antes traía la localidad separada. Ahora
// cada farmacia es un <article class="tarjeta">: <h2
// class="tarjeta-nombre"> para el nombre, y dentro de
// .tarjeta-cuerpo varios div.dato: el de la dirección es texto
// suelto donde la localidad (cuando no es Berazategui) queda como
// últimas palabras del mismo texto (ej. "158 y 44 Plátanos", "131 N°
// 5698 Hudson") — si no termina en "Plátanos" ni "Hudson" asumimos
// Berazategui (el resto de las localidades del partido, como barrios
// de Berazategui, no se trackean acá). El del teléfono trae un <span
// class="dato-etiqueta">Teléfono:</span> seguido del número como
// texto suelto en el mismo div.
const URL = "https://berazategui.gob.ar/farmacias_web/prueba.php"

// Detecta si la dirección termina con el nombre de una localidad
// distinta de Berazategui y la separa del resto del texto.
function separarLocalidad(direccionCruda: string): { localidad: "berazategui" | "platanos" | "hudson"; direccion: string } {
  const matchPlatanos = direccionCruda.match(/\s+Pl[aá]tanos\s*$/i)
  if (matchPlatanos?.index !== undefined) {
    return { localidad: "platanos", direccion: direccionCruda.slice(0, matchPlatanos.index).trim() }
  }
  const matchHudson = direccionCruda.match(/\s+Hudson\s*$/i)
  if (matchHudson?.index !== undefined) {
    return { localidad: "hudson", direccion: direccionCruda.slice(0, matchHudson.index).trim() }
  }
  return { localidad: "berazategui", direccion: direccionCruda.trim() }
}

class BerazateguiScraper extends BaseScraper {
  readonly ciudad_slug: "berazategui" | "platanos" | "hudson"
  readonly scraper_key = "berazategui_muni"
  protected readonly url = URL

  constructor(ciudadSlug: "berazategui" | "platanos" | "hudson") {
    super()
    this.ciudad_slug = ciudadSlug
  }

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const $ = cheerio.load(html)
    const rows: ScrapedTurno[] = []

    $(".tarjeta").each((_, card) => {
      const $card = $(card)
      const nombre = $card.find(".tarjeta-nombre").first().text().trim()

      const datos = $card.find(".dato")
      // El div de dirección es el único sin <span class="dato-etiqueta">
      // (teléfono y whatsapp sí lo tienen).
      const $direccionDato = datos.filter((_, el) => $(el).find(".dato-etiqueta").length === 0).first()
      const direccionCruda = $direccionDato.find("> div").first().text().replace(/\s+/g, " ").trim()
      const { localidad, direccion } = separarLocalidad(direccionCruda)

      let telefono: string | undefined
      datos.each((_, datoEl) => {
        const $dato = $(datoEl)
        const etiqueta = $dato.find(".dato-etiqueta").first().text().trim()
        if (/^tel[eé]fono:?$/i.test(etiqueta)) {
          const crudo = $dato
            .find("> div")
            .first()
            .clone()
            .find(".dato-etiqueta")
            .remove()
            .end()
            .text()
            .trim()
          // "-" y "S/E" (sin especificar) significan que no hay teléfono cargado.
          telefono = crudo && !["-", "s/e"].includes(crudo.toLowerCase()) ? crudo : undefined
        }
      })

      if (localidad !== this.ciudad_slug) return
      if (!nombre || !direccion) return

      rows.push({
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombre,
        direccion,
        telefono,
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

export const berazateguiScraper = new BerazateguiScraper("berazategui")
export const platanosScraper = new BerazateguiScraper("platanos")
export const hudsonScraper = new BerazateguiScraper("hudson")
