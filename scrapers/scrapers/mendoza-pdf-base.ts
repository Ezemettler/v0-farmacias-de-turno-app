import { BaseScraper } from "./base-scraper.js"
import { parseARTimeToISO, siguienteDia } from "../lib/fecha.js"
import { logger } from "../lib/logger.js"
import type { ScrapedTurno, ScraperResult } from "../lib/types.js"

// informacionoficial.mendoza.gob.ar — PDFs mensuales de turno por
// departamento. et_link_options_data es un array JSON en el HTML:
// [{class, url, target}, ...], uno por departamento. Se busca por el
// nombre del PDF (ej. "TUNUYAN.pdf") en vez del número de columna
// (et_pb_column_N), que es posicional y podría cambiar si reordenan
// la lista — más robusto que lo que usa san-rafael (que ya estaba en
// producción antes de este cambio y no se tocó).
//
// Formato del PDF: igual lógica que san-rafael (texto plano
// concatenado "{día} {nombre} {día siguiente} {nombre}..."), pero
// estos PDFs de otros departamentos no siempre usan "16 HORAS" como
// separador entre entradas — por eso el corte del último día del mes
// también prueba con "FARMACIAS DE TURNO" y "SE EXIME" (boilerplate
// legal que aparece después del calendario en algunos departamentos).
interface EtLinkItem {
  class: string
  url: string
  target: string
}

export abstract class MendozaPdfScraper extends BaseScraper {
  abstract readonly ciudad_slug: string
  readonly scraper_key = "mendoza_gob_pdf"
  protected readonly url = "https://informacionoficial.mendoza.gob.ar/saludydeportes/farmacias-de-turno/"
  protected abstract readonly nombrePdf: string // ej. "TUNUYAN.pdf"

  protected async scrapeHtml(html: string, fecha: string): Promise<ScraperResult> {
    const pdfUrl = this.extractPdfUrl(html)
    if (!pdfUrl) {
      logger.error(`[${this.ciudad_slug}] No se encontró la URL del PDF (${this.nombrePdf}) en et_link_options_data`)
      return { ciudad_slug: this.ciudad_slug, status: "failed", rows: [], source_url: this.url }
    }
    logger.info(`[${this.ciudad_slug}] PDF: ${pdfUrl}`)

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
      logger.warn(`[${this.ciudad_slug}] Sin farmacias parseadas. Texto del PDF (primeros 500 chars):`)
      logger.warn(text.slice(0, 500).replace(/\s+/g, " "))
    }

    return {
      ciudad_slug: this.ciudad_slug,
      status: rows.length > 0 ? "success" : "no_data",
      rows,
      source_url: pdfUrl,
    }
  }

  private extractPdfUrl(html: string): string | null {
    const match = html.match(/var\s+et_link_options_data\s*=\s*(\[[\s\S]*?\]);/)
    if (!match?.[1]) {
      logger.warn(`[${this.ciudad_slug}] No se encontró et_link_options_data en el HTML`)
      return null
    }

    let items: EtLinkItem[]
    try {
      items = JSON.parse(match[1]) as EtLinkItem[]
    } catch (err) {
      logger.error(`[${this.ciudad_slug}] Error parseando et_link_options_data:`, err)
      return null
    }

    const item = items.find((i) => i.url.toUpperCase().includes(this.nombrePdf.toUpperCase()))
    if (!item) {
      logger.warn(`[${this.ciudad_slug}] No se encontró un PDF que contenga "${this.nombrePdf}"`)
      return null
    }

    return item.url
  }

  private async downloadPdf(pdfUrl: string): Promise<Uint8Array | null> {
    try {
      const res = await fetch(pdfUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" },
        signal: AbortSignal.timeout(30_000),
      })
      if (!res.ok) {
        logger.error(`[${this.ciudad_slug}] HTTP ${res.status} al descargar PDF`)
        return null
      }
      return new Uint8Array(await res.arrayBuffer())
    } catch (err) {
      logger.error(`[${this.ciudad_slug}] Error de red al descargar PDF:`, err)
      return null
    }
  }

  private async extractText(buffer: Uint8Array): Promise<string | null> {
    try {
      const { getDocumentProxy, extractText } = await import("unpdf")
      const pdf = await getDocumentProxy(buffer)
      const { text } = await extractText(pdf, { mergePages: true })
      return text
    } catch (err) {
      logger.error(`[${this.ciudad_slug}] Error extrayendo texto del PDF:`, err)
      return null
    }
  }

  // Busca el día como token exacto, no "cualquier número" — un nombre de
  // farmacia puede empezar con un número (ej. San Rafael tiene "9 de
  // Julio") y el separador "{N} HORAS" puede coincidir con el día N. Ver
  // san-rafael/index.ts para el detalle de por qué se diseñó así.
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
        pos = fin
        continue
      }

      return { inicio, fin }
    }
  }

  private parsePdf(text: string, fecha: string): ScrapedTurno[] {
    const diaHoy = parseInt(fecha.split("-")[2], 10)
    const textoNorm = text.replace(/\s+/g, " ").trim()

    let cursor = 0
    let marcador: { inicio: number; fin: number } | null = null
    for (let dia = 1; dia <= diaHoy; dia++) {
      marcador = this.buscarMarcadorDia(textoNorm, cursor, dia)
      if (!marcador) {
        logger.warn(`[${this.ciudad_slug}] No se encontró el marcador del día ${dia} (buscando día ${diaHoy})`)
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
      // Último día del mes — no hay día siguiente que acote el nombre,
      // cortar en el separador o boilerplate legal que cierre la entrada.
      const resto = textoNorm.slice(finHoy)
      const matchCierre = resto.match(/16\s+horas|farmacias\s+de\s+turno|se\s+exime/i)
      finNombre = matchCierre?.index !== undefined ? finHoy + matchCierre.index : textoNorm.length
    }

    const nombreCompleto = textoNorm
      .slice(finHoy, finNombre)
      .replace(/\b16\s*horas\s*$/i, "")
      .trim()

    if (!nombreCompleto) {
      logger.warn(`[${this.ciudad_slug}] Marcador del día ${diaHoy} encontrado pero sin nombre de farmacia`)
      return []
    }

    logger.info(`[${this.ciudad_slug}] Día ${diaHoy}: ${nombreCompleto}`)

    return [
      {
        ciudad_slug: this.ciudad_slug,
        fecha_turno: fecha,
        nombre_farmacia: nombreCompleto,
        direccion: this.direccionGenerica,
        inicio_turno: parseARTimeToISO(fecha, "08:30"),
        fin_turno: parseARTimeToISO(siguienteDia(fecha), "08:30"),
      },
    ]
  }

  protected abstract readonly direccionGenerica: string
}
