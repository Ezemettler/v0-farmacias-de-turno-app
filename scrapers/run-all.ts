import { hoyArgentinaYYYYMMDD } from "./lib/fecha.js"
import { logger } from "./lib/logger.js"
import { upsertTurnos, registrarScraperRun } from "./lib/upsert.js"
import { sendTelegramAlert } from "./lib/telegram.js"
import { supabase } from "./lib/supabase-client.js"
import type { ICityScraper, ScraperResult } from "./lib/types.js"
import { ManualFallbackError } from "./lib/types.js"

import { santaRosaScraper, generalPicoScraper } from "./scrapers/santa-rosa/index.js"
import { sanNicolasScraper } from "./scrapers/san-nicolas/index.js"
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

// Venado Tuerto sale temporalmente de la rotación: su única fuente
// (cofarsf.org.ar) quedó con el dominio caído (NXDOMAIN) y no se encontró
// un reemplazo confiable. La ciudad también se sacó de app/page.tsx y del
// sitemap. Reactivar acá cuando haya una fuente nueva.
const ALL_SCRAPERS: ICityScraper[] = [
  sanNicolasScraper,
  sanPedroScraper,
  santaRosaScraper,
  generalPicoScraper,
  sanFernandoScraper,
  sanRafaelScraper,
  laPlataScraper,
  losHornosScraper,
  berazateguiScraper,
  platanosScraper,
  hudsonScraper,
  santaFeScraper,
  santoTomeScraper,
  rioGrandeScraper,
  ushuaiaScraper,
  moronScraper,
  castelarScraper,
  haedoScraper,
  hurlinghamScraper,
  ituzaingoScraper,
  villaTeseiScraper,
  tupungatoScraper,
  bahiaBlancaScraper,
  donTorcuatoScraper,
  azulScraper,
  sanIsidroScraper,
  sanFranciscoCordobaScraper,
]

// Ciudades nuevas (aprobadas por Eze el 11/12/2026 y el 12/12/2026) —
// corren a diario para juntar datos reales en Supabase, pero quedan
// afuera de verificarYAlertar (abajo) mientras dura la validación de
// 3 días: son fuentes nuevas sin trayectoria todavía, así que un día
// sin datos acá es señal a revisar a mano, no una alerta inmediata
// por Telegram. Se suman a ALL_SCRAPERS (y a la alerta de 3 días de
// farmacias-seo-data) recién cuando se confirme que la fuente es
// estable. Tupungato, Bahía Blanca, Don Torcuato, Azul, San Isidro y
// San Francisco (Córdoba) pasaron la validación el 16/12/2026 y ya
// se movieron a ALL_SCRAPERS. Las que siguen acá: virreyes/Mendoza
// gob (7a-7g del 11/12, sin revisar todavía) y Santa Teresita/San
// Clemente del Tuyú/San Bernardo (bloqueadas por su fuente desde el
// 14/12, ver comentario abajo).
const SCRAPERS_EN_VALIDACION: ICityScraper[] = [
  virreyesScraper,
  tunuyanScraper,
  generalAlvearScraper,
  coronelSuarezScraper,
  esperanzaScraper,
  rafaelaScraper,
  firmatScraper,
  // Santa Teresita, San Clemente del Tuyú y San Bernardo comparten fuente
  // (farmaciasiano.com.ar, Colegio de Farmacéuticos de La Costa). Las tres
  // andaban bien hasta el 13/12/2026; desde el 14/12/2026 la fuente
  // devuelve HTTP 403 Forbidden en todas las corridas — quedan en
  // validación hasta que la fuente se recupere o se encuentre alternativa.
  santaTeresitaScraper,
  sanClementeDelTuyuScraper,
  sanBernardoScraper,
  // caserosScraper NO está activo: guia3f.com.ar tiene un checkpoint
  // anti-bot (Vercel Security Checkpoint) que deja pasar un navegador
  // real desde una IP residencial/de desarrollo, pero bloquea
  // consistentemente la IP de Cloud Run (confirmado el 12/12/2026,
  // 2 corridas reales seguidas). El código queda listo por si en el
  // futuro se prueba con un proxy o la fuente deja de bloquear.
]

// Ciudades sin cobertura diaria garantizada por scraper — se usa acá
// solo para el aviso proactivo de "mandá una foto nueva" (una ciudad
// con fuente automática que escribe todos los días siempre tendría
// "hoy es el último día cargado", disparando el aviso a diario sin
// sentido). San Pedro salió de esta lista al conseguir fuente propia
// (afsp.ar) — sigue habilitada para carga manual por Telegram como
// respaldo (ver CIUDADES_MANUALES en telegram-bot/lib/types.ts), pero
// ya no necesita este recordatorio proactivo.
const CIUDADES_MANUALES = ["venado-tuerto", "san-nicolas"]

interface RunOutcome {
  ciudad_slug: string
  outcome: "manual" | "success" | "no_data" | "failed"
  error_msg?: string
}

async function runScraper(scraper: ICityScraper, fecha: string): Promise<RunOutcome> {
  const started_at = new Date().toISOString()

  try {
    const result: ScraperResult = await scraper.scrape(fecha)

    // Stubs de ciudades sin fuente: no registrar error, solo skip silencioso
    if (result.error instanceof ManualFallbackError) {
      logger.info(`[${scraper.ciudad_slug}] Sin fuente oficial — skip (carga manual en Supabase)`)
      return { ciudad_slug: scraper.ciudad_slug, outcome: "manual" }
    }

    // Insertar run en scraper_runs (antes del upsert para obtener el ID)
    const upsertResult = result.status !== "failed"
      ? await upsertTurnos(result, 0) // ID provisional; actualizar con run real abajo
      : { rows_upserted: 0, error: result.error?.message }

    await registrarScraperRun({
      ciudad_slug: scraper.ciudad_slug,
      scraper_key: scraper.scraper_key,
      fecha_turno: fecha,
      status: result.status,
      rows_upserted: upsertResult.rows_upserted,
      error_msg: result.error?.message,
      source_url: result.source_url,
      started_at,
    })

    return {
      ciudad_slug: scraper.ciudad_slug,
      outcome: result.status === "success" ? "success" : result.status === "no_data" ? "no_data" : "failed",
      error_msg: result.error?.message,
    }
  } catch (err) {
    // Cualquier excepción no capturada por el scraper individual se
    // convierte en outcome "failed" en vez de tumbar Promise.allSettled,
    // así la verificación post-corrida siempre conoce el estado real de
    // cada ciudad pedida (necesario para no perder alertas).
    const message = err instanceof Error ? err.message : String(err)
    logger.error(`[${scraper.ciudad_slug}] Excepción no capturada:`, err)
    return { ciudad_slug: scraper.ciudad_slug, outcome: "failed", error_msg: message }
  }
}

// Confirma contra Supabase (no solo contra lo que reportó el scraper en
// memoria) que cada ciudad automatizada haya quedado con datos de la fecha
// de hoy, y avisa por Telegram si alguna quedó sin actualizar.
async function verificarYAlertar(fecha: string, outcomes: RunOutcome[]): Promise<void> {
  const ciudadesAutomatizadas = outcomes.filter((o) => o.outcome !== "manual")
  if (ciudadesAutomatizadas.length === 0) return

  const { data, error } = await supabase
    .from("farmacias_turno")
    .select("ciudad_slug")
    .eq("fecha_turno", fecha)
    .in("ciudad_slug", ciudadesAutomatizadas.map((o) => o.ciudad_slug))

  if (error) {
    logger.error("[verificacion] Error al consultar Supabase:", error.message)
    await sendTelegramAlert(
      `⚠️ <b>Farmacias de turno</b>\nNo se pudo verificar el estado post-corrida (${fecha}): ${error.message}`
    )
    return
  }

  const ciudadesConDatos = new Set((data ?? []).map((r) => r.ciudad_slug as string))
  const faltantes = ciudadesAutomatizadas.filter((o) => !ciudadesConDatos.has(o.ciudad_slug))

  if (faltantes.length === 0) {
    logger.info(
      `[verificacion] OK — las ${ciudadesAutomatizadas.length} ciudades automatizadas tienen datos de hoy (${fecha})`
    )
    return
  }

  const detalle = faltantes
    .map((f) => `• <b>${f.ciudad_slug}</b>${f.error_msg ? ` — ${f.error_msg}` : " — sin datos de hoy"}`)
    .join("\n")

  logger.error(
    `[verificacion] ${faltantes.length} ciudades sin datos de hoy: ${faltantes.map((f) => f.ciudad_slug).join(", ")}`
  )

  await sendTelegramAlert(`🚨 <b>Farmacias de turno — sin actualizar (${fecha})</b>\n\n${detalle}`)
}

// Ciudades sin scraper (cargadas a mano por Telegram) no tienen una corrida
// diaria que las renueve — el cronograma cargado se agota solo. Avisa por
// Telegram cuando el último día con datos es hoy o ya pasó, para que se
// mande una foto nueva antes de que la web quede sin turno vigente.
async function verificarCoberturaManual(fecha: string): Promise<void> {
  const { data, error } = await supabase
    .from("farmacias_turno")
    .select("ciudad_slug, fecha_turno")
    .in("ciudad_slug", CIUDADES_MANUALES)
    .order("fecha_turno", { ascending: false })

  if (error) {
    logger.error("[cobertura-manual] Error al consultar Supabase:", error.message)
    return
  }

  const ultimaFechaPorCiudad = new Map<string, string>()
  for (const row of data ?? []) {
    if (!ultimaFechaPorCiudad.has(row.ciudad_slug)) {
      ultimaFechaPorCiudad.set(row.ciudad_slug, row.fecha_turno)
    }
  }

  const porVencer = CIUDADES_MANUALES
    .filter((ciudad) => ultimaFechaPorCiudad.has(ciudad)) // ignorar ciudades nunca cargadas (ej. San Pedro todavía sin usar)
    .map((ciudad) => ({ ciudad, ultimaFecha: ultimaFechaPorCiudad.get(ciudad)! }))
    .filter(({ ultimaFecha }) => ultimaFecha <= fecha)

  if (porVencer.length === 0) {
    logger.info("[cobertura-manual] OK — todas las ciudades manuales con cronograma tienen días por delante")
    return
  }

  const detalle = porVencer
    .map(({ ciudad, ultimaFecha }) =>
      ultimaFecha === fecha
        ? `• <b>${ciudad}</b> — hoy es el último día cargado`
        : `• <b>${ciudad}</b> — sin cronograma desde el ${ultimaFecha}`
    )
    .join("\n")

  logger.error(`[cobertura-manual] ${porVencer.length} ciudades manuales por quedarse sin cronograma`)

  await sendTelegramAlert(
    `📸 <b>Farmacias de turno — mandá una foto nueva</b>\n\n${detalle}`
  )
}

async function correrGrupo(scrapers: ICityScraper[], fecha: string): Promise<{ outcomes: RunOutcome[]; excepciones: number }> {
  const results = await Promise.allSettled(
    scrapers.map((s) => runScraper(s, fecha))
  )

  const outcomes: RunOutcome[] = []
  let excepciones = 0
  for (const r of results) {
    if (r.status === "rejected") {
      logger.error(`Scraper terminó con excepción no capturada:`, r.reason)
      excepciones++
    } else {
      outcomes.push(r.value)
    }
  }
  return { outcomes, excepciones }
}

async function main(): Promise<void> {
  const fecha = process.env.TARGET_FECHA || hoyArgentinaYYYYMMDD()
  const targetCiudad = process.env.TARGET_CIUDAD || ""

  if (targetCiudad) {
    const scraper = [...ALL_SCRAPERS, ...SCRAPERS_EN_VALIDACION].find((s) => s.ciudad_slug === targetCiudad)
    if (!scraper) {
      logger.error(`No se encontró scraper para ciudad: "${targetCiudad}"`)
      process.exit(1)
    }
    const { outcomes, excepciones } = await correrGrupo([scraper], fecha)
    if (outcomes.some((o) => o.outcome === "failed") || excepciones > 0) process.exit(1)
    logger.info("Scraper completado.")
    return
  }

  logger.info(`Iniciando scrapers para fecha ${fecha} — ${ALL_SCRAPERS.length} ciudades + ${SCRAPERS_EN_VALIDACION.length} en validación`)

  const { outcomes, excepciones } = await correrGrupo(ALL_SCRAPERS, fecha)
  // Las ciudades en validación corren igual (para juntar datos reales en
  // Supabase) pero quedan afuera de verificarYAlertar — ver el comentario
  // de SCRAPERS_EN_VALIDACION más arriba.
  const { outcomes: outcomesValidacion, excepciones: excepcionesValidacion } = await correrGrupo(SCRAPERS_EN_VALIDACION, fecha)

  await verificarYAlertar(fecha, outcomes)
  await verificarCoberturaManual(fecha)

  const fallaron = outcomes.filter((o) => o.outcome === "failed").length
  const fallaronValidacion = outcomesValidacion.filter((o) => o.outcome === "failed").length
  if (fallaronValidacion > 0 || excepcionesValidacion > 0) {
    logger.warn(
      `[en-validación] ${fallaronValidacion + excepcionesValidacion} de ${SCRAPERS_EN_VALIDACION.length} fallaron (no dispara alerta ni corta el job, revisar a mano)`
    )
  }
  if (fallaron > 0 || excepciones > 0) {
    logger.error(`${fallaron + excepciones} scrapers fallaron`)
    process.exit(1)
  }

  logger.info("Scrapers completados.")
}

main().catch((err) => {
  logger.error("Error fatal:", err)
  process.exit(1)
})
