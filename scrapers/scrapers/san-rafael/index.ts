import { BaseScraper } from "../base-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../../lib/fecha.js"
import { logger } from "../../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../../lib/types.js"

// informacionoficial.mendoza.gob.ar — PDFs mensuales de turno por ciudad.
// et_link_options_data es un array JSON en el HTML: [{class, url, target}, ...]
// San Rafael = elemento con class "et_pb_column_24".
//
// Formato del PDF (texto plano concatenado):
//   "1 ESPAÑA ALBERDI 16 HORAS 2 ZORRILLA MERCANTIL 16 HORAS ... 31 ... 16 HORAS"
// El número inicial de cada entrada es el día del mes.
const SOURCE_URL =
  "https://informacionoficial.mendoza.gob.ar/saludydeportes/farmacias-de-turno/"

interface EtLinkItem {
  class: string
  url: string
  target: string
}

export class SanRafaelScraper extends BaseScraper {
  readonly ciudad_slug = "san-rafael"
  readonly scraper_key = "mendoza_gob_pdf"
  protected readonly url = SOURCE_URL

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const pdfUrl = this.extractPdfUrl(html)
    if (!pdfUrl) {
      logger.error("[san-rafael] No se encontró URL del PDF en et_link_options_data")
      return { ciudad_slug: this.ciudad_slug, status: "failed", rows: [], source_url: this.url }
    }
    logger.info(`[san-rafael] PDF: ${pdfUrl}`)

    const buffer = await this.downloadPdf(pdfUrl)
    if (!buffer) {
      return { ciudad_slug: this.ciudad_slug, status: "failed", rows: [], source_url: pdfUrl }
    }

    const text = await this.extractText(buffer)
    if (!text) {
      return { ciudad_slug: this.ciudad_slug, status: "failed", rows: [], source_url: pdfUrl }
    }

    const rows = this.parsePdf(text, fecha)

    if (rows.length === 0) {
      logger.warn("[san-rafael] Sin farmacias parseadas. Texto del PDF (primeros 500 chars):")
      logger.warn(text.slice(0, 500).replace(/\s+/g, " "))
    }

    return {
      ciudad_slug: this.ciudad_slug,
      status: rows.length > 0 ? "success" : "no_data",
      rows,
      source_url: pdfUrl,
    }
  }

  // ── Extrae la URL del PDF desde et_link_options_data ────────────────────────

  private extractPdfUrl(html: string): string | null {
    const match = html.match(/var\s+et_link_options_data\s*=\s*(\[[\s\S]*?\]);/)
    if (!match?.[1]) {
      logger.warn("[san-rafael] No se encontró et_link_options_data en el HTML")
      return null
    }

    let items: EtLinkItem[]
    try {
      items = JSON.parse(match[1]) as EtLinkItem[]
    } catch (err) {
      logger.error("[san-rafael] Error parseando et_link_options_data:", err)
      return null
    }

    const item = items.find((i) => i.class === "et_pb_column_24")
    if (!item) {
      logger.warn(
        `[san-rafael] et_pb_column_24 no encontrado. Clases: ${items.map((i) => i.class).join(", ")}`
      )
      return null
    }

    return item.url // JSON.parse decodifica \/ → / automáticamente
  }

  // ── Descarga el PDF ──────────────────────────────────────────────────────────

  private async downloadPdf(pdfUrl: string): Promise<Uint8Array | null> {
    try {
      const res = await fetch(pdfUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" },
        signal: AbortSignal.timeout(30_000),
      })
      if (!res.ok) {
        logger.error(`[san-rafael] HTTP ${res.status} al descargar PDF`)
        return null
      }
      return new Uint8Array(await res.arrayBuffer())
    } catch (err) {
      logger.error("[san-rafael] Error de red al descargar PDF:", err)
      return null
    }
  }

  // ── Extrae texto del PDF con unpdf ──────────────────────────────────────────

  private async extractText(buffer: Uint8Array): Promise<string | null> {
    try {
      const { getDocumentProxy, extractText } = await import("unpdf")
      const pdf = await getDocumentProxy(buffer)
      const { text } = await extractText(pdf, { mergePages: true })
      return text
    } catch (err) {
      logger.error("[san-rafael] Error extrayendo texto del PDF:", err)
      return null
    }
  }

  // ── Parsea el texto del PDF y devuelve la farmacia del día de hoy ────────────
  //
  // Formato: "1 FARMACIA BARRIO 16 HORAS 2 FARMACIA BARRIO 16 HORAS ..."
  //
  // El viejo parser (dividir por "16 HORAS" y tomar "el número antes de la
  // mayúscula") fallaba en ~4 de cada 31 días del mes, de forma distinta mes
  // a mes según qué farmacia tocaba ese día — confirmado con el PDF real de
  // diciembre 2026:
  //   - Día 1: el encabezado ("...LAS 24 HS. 1 INDEPENDENCIA...") hacía que
  //     el día 1 se leyera como día 24.
  //   - Día 11: la farmacia se llama "9 de Julio" — el nombre empieza con un
  //     número, así que el día 11 se leía como día 9.
  //   - Día 16: la farmacia se llama "16 Horas del Carmen" — el propio
  //     nombre contiene el separador "16 HORAS", así que no matcheaba nada.
  // Estrategia nueva: buscar cada día como token exacto (no "cualquier
  // número"), ignorando las ocurrencias que son el separador real (un token
  // "N" seguido de la palabra "HORAS" es el cierre del turno, no el inicio
  // de una entrada) y buscando siempre en orden secuencial 1→31 para no
  // confundir un número que aparece dentro del nombre de una farmacia
  // anterior. Validado contra los 31 días del PDF de diciembre 2026 antes
  // de este cambio.

  private buscarMarcadorDia(texto: string, desde: number, dia: number): { inicio: number; fin: number } | null {
    const patronToken = new RegExp(`(?:^|\\s)${dia}(?=\\s|$)`)
    let pos = desde
    while (true) {
      const resto = texto.slice(pos)
      const match = resto.match(patronToken)
      if (!match || match.index === undefined) return null

      const inicio = pos + match.index
      const fin = inicio + match[0].length
      const siguienteTexto = texto.slice(fin).trimStart()

      if (/^horas\b/i.test(siguienteTexto)) {
        // Es el separador "{día} HORAS" que cierra la entrada anterior, no
        // el inicio de una entrada nueva — seguir buscando más adelante.
        pos = fin
        continue
      }

      return { inicio, fin }
    }
  }

  private parsePdf(text: string, fecha: string): ScrapedTurno[] {
    const diaHoy = parseInt(fecha.split("-")[2], 10)
    const textoNorm = text.replace(/\s+/g, " ").trim()

    // No podemos buscar el marcador del día de hoy directo desde el
    // principio del texto: un número suelto en el encabezado o pie del PDF
    // (ej. "LAS 24 HS." antes del día 1) puede coincidir con el día que
    // buscamos y no hay forma de distinguirlo sin saber dónde terminó el
    // día anterior. Caminamos la cadena 1 → hoy para ir acotando.
    let cursor = 0
    let marcador: { inicio: number; fin: number } | null = null
    for (let dia = 1; dia <= diaHoy; dia++) {
      marcador = this.buscarMarcadorDia(textoNorm, cursor, dia)
      if (!marcador) {
        logger.warn(`[san-rafael] No se encontró el marcador del día ${dia} (buscando día ${diaHoy})`)
        return []
      }
      cursor = marcador.fin
    }

    const finHoy = marcador!.fin
    const siguiente = this.buscarMarcadorDia(textoNorm, finHoy, diaHoy + 1)
    let finNombre: number
    if (siguiente) {
      finNombre = siguiente.inicio
    } else {
      // Día 31 (o el último del mes) — no hay día siguiente que acote el
      // nombre, cortar en el separador "16 HORAS" que cierra la entrada.
      const resto = textoNorm.slice(finHoy)
      const matchCierre = resto.match(/16\s+horas/i)
      finNombre = matchCierre?.index !== undefined ? finHoy + matchCierre.index : textoNorm.length
    }

    const nombreCompleto = textoNorm
      .slice(finHoy, finNombre)
      .replace(/\b16\s*horas\s*$/i, "")
      .trim()

    if (!nombreCompleto) {
      logger.warn(`[san-rafael] Marcador del día ${diaHoy} encontrado pero sin nombre de farmacia`)
      return []
    }

    logger.info(`[san-rafael] Día ${diaHoy}: ${nombreCompleto}`)

    return [
      {
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombreCompleto,
        direccion: "San Rafael, Mendoza",
        inicio_turno: parseARTimeToISO(fecha, "08:30"),
        fin_turno: parseARTimeToISO(siguienteDia(fecha), "08:30"),
      },
    ]
  }
}

export const sanRafaelScraper = new SanRafaelScraper()
