import { FarmaciaSianoScraper } from "../farmacia-siano-base.js"

class SantaTeresitaScraper extends FarmaciaSianoScraper {
  readonly ciudad_slug = "santa-teresita"
  protected readonly slugSiano = "santa-teresita"
}

export const santaTeresitaScraper = new SantaTeresitaScraper()
