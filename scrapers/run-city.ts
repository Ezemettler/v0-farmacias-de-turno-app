/**
 * Entry point para testing de un scraper individual sin escribir en Supabase.
 * Uso: tsx run-city.ts <ciudad-slug> [fecha-YYYY-MM-DD]
 * Ejemplo: tsx run-city.ts santa-rosa 2025-12-23
 */
import { logger } from "./lib/logger.js"
import { hoyArgentinaYYYYMMDD } from "./lib/fecha.js"
import type { ICityScraper } from "./lib/types.js"

import { santaRosaScraper, generalPicoScraper } from "./scrapers/santa-rosa/index.js"
import { sanNicolasScraper } from "./scrapers/san-nicolas/index.js"
import { venadoTuertoScraper } from "./scrapers/venado-tuerto/index.js"
import { sanRafaelScraper } from "./scrapers/san-rafael/index.js"
import { sanPedroScraper } from "./scrapers/san-pedro/index.js"
import { sanFernandoScraper, virreyesScraper } from "./scrapers/san-fernando/index.js"
import { laPlataScraper, losHornosScraper } from "./scrapers/la-plata/index.js"
import { berazateguiScraper, platanosScraper, hudsonScraper } from "./scrapers/berazategui/index.js"
import { santaFeScraper, santoTomeScraper } from "./scrapers/santa-fe/index.js"
import { rioGrandeScraper } from "./scrapers/rio-grande/index.js"
import { ushuaiaScraper } from "./scrapers/ushuaia/index.js"
import { moronScraper } from "./scrapers/moron/index.js"
import { castelarScraper } from "./scrapers/castelar/index.js"
import { haedoScraper } from "./scrapers/haedo/index.js"
import { hurlinghamScraper } from "./scrapers/hurlingham/index.js"
import { ituzaingoScraper } from "./scrapers/ituzaingo/index.js"
import { villaTeseiScraper } from "./scrapers/villa-tesei/index.js"
import { tunuyanScraper } from "./scrapers/tunuyan/index.js"
import { generalAlvearScraper } from "./scrapers/general-alvear/index.js"
import { coronelSuarezScraper } from "./scrapers/coronel-suarez/index.js"
import { esperanzaScraper } from "./scrapers/esperanza/index.js"
import { rafaelaScraper } from "./scrapers/rafaela/index.js"
import { firmatScraper } from "./scrapers/firmat/index.js"
import { tupungatoScraper } from "./scrapers/tupungato/index.js"
import { santaTeresitaScraper } from "./scrapers/santa-teresita/index.js"
import { sanClementeDelTuyuScraper } from "./scrapers/san-clemente-del-tuyu/index.js"
import { sanBernardoScraper } from "./scrapers/san-bernardo/index.js"
import { bahiaBlancaScraper } from "./scrapers/bahia-blanca/index.js"
import { donTorcuatoScraper } from "./scrapers/don-torcuato/index.js"
import { azulScraper } from "./scrapers/azul/index.js"
import { caserosScraper } from "./scrapers/caseros/index.js"
import { sanIsidroScraper } from "./scrapers/san-isidro/index.js"
import { sanFranciscoCordobaScraper } from "./scrapers/san-francisco-cordoba/index.js"

const SCRAPERS: Record<string, ICityScraper> = {
  "san-nicolas": sanNicolasScraper,
  "san-pedro": sanPedroScraper,
  "santa-rosa": santaRosaScraper,
  "general-pico": generalPicoScraper,
  "san-fernando": sanFernandoScraper,
  "venado-tuerto": venadoTuertoScraper,
  "san-rafael": sanRafaelScraper,
  "la-plata": laPlataScraper,
  "los-hornos": losHornosScraper,
  "berazategui": berazateguiScraper,
  "platanos": platanosScraper,
  "hudson": hudsonScraper,
  "santa-fe": santaFeScraper,
  "santo-tome": santoTomeScraper,
  "rio-grande": rioGrandeScraper,
  "ushuaia": ushuaiaScraper,
  "moron": moronScraper,
  "castelar": castelarScraper,
  "haedo": haedoScraper,
  "hurlingham": hurlinghamScraper,
  "ituzaingo": ituzaingoScraper,
  "villa-tesei": villaTeseiScraper,
  "virreyes": virreyesScraper,
  "tunuyan": tunuyanScraper,
  "general-alvear": generalAlvearScraper,
  "coronel-suarez": coronelSuarezScraper,
  "esperanza": esperanzaScraper,
  "rafaela": rafaelaScraper,
  "firmat": firmatScraper,
  "tupungato": tupungatoScraper,
  "santa-teresita": santaTeresitaScraper,
  "san-clemente-del-tuyu": sanClementeDelTuyuScraper,
  "san-bernardo": sanBernardoScraper,
  "bahia-blanca": bahiaBlancaScraper,
  "don-torcuato": donTorcuatoScraper,
  "azul": azulScraper,
  "caseros": caserosScraper,
  "san-isidro": sanIsidroScraper,
  "san-francisco-cordoba": sanFranciscoCordobaScraper,
}

async function main(): Promise<void> {
  const ciudadSlug = process.argv[2]
  const fecha = process.argv[3] || hoyArgentinaYYYYMMDD()

  if (!ciudadSlug) {
    console.log("Uso: tsx run-city.ts <ciudad-slug> [fecha-YYYY-MM-DD]")
    console.log("Ciudades disponibles:", Object.keys(SCRAPERS).join(", "))
    process.exit(1)
  }

  const scraper = SCRAPERS[ciudadSlug]
  if (!scraper) {
    logger.error(`Ciudad no reconocida: "${ciudadSlug}"`)
    console.log("Ciudades disponibles:", Object.keys(SCRAPERS).join(", "))
    process.exit(1)
  }

  logger.info(`Testing scraper "${ciudadSlug}" para fecha ${fecha}...`)
  const result = await scraper.scrape(fecha)

  console.log("\n=== RESULTADO ===")
  console.log("Status:", result.status)
  console.log("Filas:", result.rows.length)
  console.log("Fuente:", result.source_url)
  if (result.error) console.log("Error:", result.error.message)
  if (result.rows.length > 0) {
    console.log("\nPrimeras 3 filas:")
    console.log(JSON.stringify(result.rows.slice(0, 3), null, 2))
  }
}

main().catch((err) => {
  logger.error("Error:", err)
  process.exit(1)
})
