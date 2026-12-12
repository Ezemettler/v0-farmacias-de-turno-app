import { MendozaPdfScraper } from "../mendoza-pdf-base.js"

// Misma fuente que San Rafael (informacionoficial.mendoza.gob.ar), PDF
// propio del departamento de Tunuyán. Validado contra el PDF real de
// diciembre 2026 — ver mendoza-pdf-base.ts para el detalle del parseo.
class TunuyanScraper extends MendozaPdfScraper {
  readonly ciudad_slug = "tunuyan"
  protected readonly nombrePdf = "TUNUYAN.pdf"
  protected readonly direccionGenerica = "Tunuyán, Mendoza"
}

export const tunuyanScraper = new TunuyanScraper()
