import { BaseScraper } from "../base-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// www.ellitoral.com (diario El Litoral) — el sitio viejo
// (servicios.ellitoral.com, HTML con tabla #columna1-3) migró a este
// dominio a fines de noviembre 2026 (confirmado a mano el 11/12): la
// URL vieja de Santa Fe ahora redirige acá, pero la de Santo Tomé
// redirige MAL (termina en la página de Santa Fe) — hay que usar la
// URL nueva directo para cada ciudad. La página ya no tiene la tabla
// vieja; en cambio trae un <script type="application/ld+json"> con
// CollectionPage → mainEntity.itemListElement[].item = Pharmacy (name,
// telephone, address.streetAddress), mucho más robusto que parsear el
// DOM. El turno es de 08:00 a 08:00 del día siguiente (confirmado en
// el texto de la propia página).
interface PharmacyJsonLd {
  "@type": string
  name: string
  telephone?: string
  address?: { streetAddress?: string }
}

class ElLitoralScraper extends BaseScraper {
  readonly ciudad_slug: string
  readonly scraper_key = "el_litoral"
  protected readonly url: string

  constructor(ciudadSlug: "santa-fe" | "santo-tome", url: string) {
    super()
    this.ciudad_slug = ciudadSlug
    this.url = url
  }

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const rows: ScrapedTurno[] = []

    const match = html.match(/<script type="application\/ld\+json"[^>]*>(\{.*?\})<\/script>/s)
    if (!match) {
      logger.error(`[${this.ciudad_slug}] No se encontró el JSON-LD en la página`)
      return { ciudad_slug: this.ciudad_slug, status: "failed", rows: [], source_url: this.url }
    }

    let data: { mainEntity?: { itemListElement?: { item: PharmacyJsonLd }[] } }
    try {
      data = JSON.parse(match[1])
    } catch (err) {
      logger.error(`[${this.ciudad_slug}] Error parseando el JSON-LD:`, err)
      return { ciudad_slug: this.ciudad_slug, status: "failed", rows: [], source_url: this.url }
    }

    const items = data.mainEntity?.itemListElement ?? []
    for (const { item } of items) {
      if (item["@type"] !== "Pharmacy") continue
      const nombre = item.name?.trim()
      const direccion = item.address?.streetAddress?.trim()
      if (!nombre || !direccion) continue

      rows.push({
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombre,
        direccion,
        telefono: item.telephone?.trim() || undefined,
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

export const santaFeScraper = new ElLitoralScraper(
  "santa-fe",
  "https://www.ellitoral.com/servicios/farmacias-de-turno/santa-fe"
)

export const santoTomeScraper = new ElLitoralScraper(
  "santo-tome",
  "https://www.ellitoral.com/servicios/farmacias-de-turno/santo-tome"
)
