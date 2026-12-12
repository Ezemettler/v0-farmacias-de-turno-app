import { MendozaPdfScraper } from "../mendoza-pdf-base.js"

// Misma fuente que San Rafael (informacionoficial.mendoza.gob.ar), PDF
// propio del departamento de General Alvear. Validado contra el PDF
// real de diciembre 2026 — ver mendoza-pdf-base.ts para el detalle del
// parseo.
class GeneralAlvearScraper extends MendozaPdfScraper {
  readonly ciudad_slug = "general-alvear"
  protected readonly nombrePdf = "GENERAL-ALVEAR.pdf"
  protected readonly direccionGenerica = "General Alvear, Mendoza"
}

export const generalAlvearScraper = new GeneralAlvearScraper()
