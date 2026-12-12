import { FarmaciaSianoScraper } from "../farmacia-siano-base.js"

class SanBernardoScraper extends FarmaciaSianoScraper {
  readonly ciudad_slug = "san-bernardo"
  protected readonly slugSiano = "san-bernardo"
}

export const sanBernardoScraper = new SanBernardoScraper()
