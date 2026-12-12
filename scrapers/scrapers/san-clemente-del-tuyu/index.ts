import { FarmaciaSianoScraper } from "../farmacia-siano-base.js"

class SanClementeDelTuyuScraper extends FarmaciaSianoScraper {
  readonly ciudad_slug = "san-clemente-del-tuyu"
  protected readonly slugSiano = "san-clemente-del-tuyu"
}

export const sanClementeDelTuyuScraper = new SanClementeDelTuyuScraper()
