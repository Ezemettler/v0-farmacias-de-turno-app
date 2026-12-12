import { MendozaPdfScraper } from "../mendoza-pdf-base.js"

// Misma fuente que San Rafael/Tunuyán/General Alvear
// (informacionoficial.mendoza.gob.ar), PDF propio del departamento de
// Tupungato. Validado contra el PDF real de diciembre 2026.
class TupungatoScraper extends MendozaPdfScraper {
  readonly ciudad_slug = "tupungato"
  protected readonly nombrePdf = "TUPUNGATO.pdf"
  protected readonly direccionGenerica = "Tupungato, Mendoza"
}

export const tupungatoScraper = new TupungatoScraper()
