// ============================================
// PRICING GRID — Pure Calculation Engine
// No conditionals about day type. Just math.
// ============================================

import { BASIS_SLOTS, itemCost, itemBasis } from './item-basis'
import { unitsFor } from '@/lib/pricing/pricing-basis'
import type {
  GridDay, GridConfig, SlotValue, SelectedItem, RateOption,
  DayCalc, GridTotals, PaxRangeResult,
} from '../types'
import { isSupplementItem, isSingleSupplementItem, isPerRoomSupplementItem, SLOT_DEFINITIONS } from '../types'
import { roomCount } from '@/lib/pricing/rooming'
import { priceAcrossPax } from '@/lib/pricing/pax-range'
import { computeUplift, seasonForDate, type SeasonMatch, type SeasonWindow } from '@/lib/pricing/season-uplift'
import { roundToCurrency } from '@/lib/currency-totals'
import { dayDate, rateOnDate } from '@/lib/rates/date-window'
import { soldItems, customAmountSold } from './guide-rule'
import { soldAccommodationItems } from './sold-lines'
import { fixedCostPerPerson } from './fixed-cost-lines'

// --- Helpers ---

/**
 * What a picked rate costs ON THE DAY IT IS USED.
 *
 * The grid used to read one number per rate — the base columns, which mirror
 * the FIRST dated period — so a December quote carried the June rate and the
 * grid and the auto engine disagreed about the same trip. Each day now resolves
 * its own period, which is what the engine has always done for a hotel night.
 *
 * A date NO period covers prices 0, deliberately: there is no default period
 * (a trip after the contract ends must not take the first one), and 0 is what
 * the grid already treats as unpriced — the completeness gate turns it into a
 * blocking issue on a night, and names the periods that DO exist.
 */
function getRate(
  item: { rateEur: number; rateNonEur: number; periods?: { from: string; to: string; rateEur: number; rateNonEur: number; name: string }[] | null },
  passport: 'eu' | 'non_eu',
  date: string | null
): number {
  return rateOnDate(item, passport, date) ?? 0
}

/** A property slot's items split by how they are charged: per room per
 *  night (supplements priced per room — paid once per room the party takes,
 *  lib/pricing/rooming roomCount) and everything else, per person. */
function splitPerRoom<T extends { rateId: string; supplementKey?: string; supplementPer?: string }>(items: readonly T[]) {
  return {
    perRoom: items.filter(i => isPerRoomSupplementItem(i)),
    perPerson: items.filter(i => !isPerRoomSupplementItem(i)),
  }
}

function slotTotal(slot: SlotValue, passport: 'eu' | 'non_eu', date: string | null): number {
  if (slot.customAmount > 0) return slot.customAmount
  return slot.selectedItems.reduce((sum, item) => sum + getRate(item, passport, date), 0)
}

// --- Per-Day Calculation ---

const GROUP_SLOT_IDS = new Set([
  'route', 'guide', 'airport_services', 'hotel_services',
  'tipping', 'boat_rides', 'other_group'
])

const PP_SLOT_IDS = new Set([
  'accommodation', 'entrance_fees', 'flights', 'experiences',
  'meals', 'cruise', 'other_pp'
])

export function calculateDay(day: GridDay, config: GridConfig): DayCalc {
  const { pax, passport } = config
  // The throughout "+1" (operator model, 2026-09-04): the guide's own bed,
  // meals and seats join the GROUP costs — computed purely from what the
  // day's slots already selected, never fetched here.
  const throughout = config.guideMode === 'throughout' && config.withGuide
  // THE DAY'S OWN DATE. A twelve-day trip can cross a season boundary, so
  // pricing every day at the trip's start would be the same first-period
  // mistake in a different place.
  const on = dayDate(config.startDate, day.dayNumber)
  let groupTotal = 0
  let perPersonTotal = 0

  for (const slot of day.slots) {
    const cost = slotTotal(slot, passport, on)

    if (throughout) {
      if ((slot.slotId === 'accommodation' || slot.slotId === 'cruise') && slot.selectedItems.length > 0) {
        // His bed at the property's guide rate. 0 = not entered — nothing is
        // added and countMissingGuideBeds() surfaces the gap.
        groupTotal += Number(slot.selectedItems[0].guideRate) || 0
      }
      if (slot.slotId === 'flights') {
        // One more seat per picked flight, at the guide fare when entered,
        // else the customer fare (a ticket always has a public price).
        groupTotal += slot.selectedItems.reduce(
          (sum, item) => sum + (item.guideRate != null ? Number(item.guideRate) || 0 : getRate(item, passport, on)), 0)
      }
      if (slot.slotId === 'meals' && pax <= 3) {
        // Restaurants feed the guide free from 4 paying pax; at 3 or fewer
        // his plate is one more portion at the same rates.
        groupTotal += cost
      }
    }

    // Airport / hotel services and activities: each item by its own rate's
    // basis — per group, per person or per unit (item-basis.ts).
    if (BASIS_SLOTS.has(slot.slotId) && !(slot.customAmount > 0)) {
      // Only what is sold: guide off drops the guide's tips (guide-rule.ts).
      for (const item of soldItems(slot, config.withGuide)) {
        const part = itemCost(slot.slotId, item, getRate(item, passport, on), pax)
        groupTotal += part.group
        perPersonTotal += part.perPerson
      }
      continue
    }

    if (GROUP_SLOT_IDS.has(slot.slotId)) {
      // The guide switch (guide-rule.ts): guide off sells no guide and none of
      // the guide's tips — decided by each tip's role, the same rule the save
      // uses. (It looked for "guide" in the tip's id, a row UUID, so the
      // guide's tips stayed in the price.)
      if (slot.customAmount > 0) {
        if (customAmountSold(slot.slotId, config.withGuide)) groupTotal += slot.customAmount
        continue
      }
      groupTotal += soldItems(slot, config.withGuide).reduce((sum, item) => sum + getRate(item, passport, on), 0)

    } else if (PP_SLOT_IDS.has(slot.slotId)) {
      if (slot.slotId === 'accommodation') {
        // Accommodation: pp_double_eur is already a per-person rate. Under
        // the hotel pick ride the agency's supplements (`#supp:<key>` — a
        // view, a meal plan, every traveller pays them) and the single
        // supplement (`${id}_supp`, a party of one only) — sold-lines.ts,
        // the rule the save follows too. A typed amount is per person and
        // wins, as in every slot and the save.
        if (slot.customAmount > 0) {
          perPersonTotal += slot.customAmount
        } else {
          // A supplement priced per room is the group's, once per room.
          const sold = splitPerRoom(soldAccommodationItems(slot.selectedItems, pax))
          perPersonTotal += sold.perPerson.reduce((sum, i) => sum + getRate(i, passport, on), 0)
          groupTotal += sold.perRoom.reduce((sum, i) => sum + getRate(i, passport, on), 0) * roomCount(pax)
        }
      } else if (slot.slotId === 'cruise' && !(slot.customAmount > 0)) {
        // The cabin per person; a supplement priced per cabin once per cabin.
        const items = splitPerRoom(slot.selectedItems)
        perPersonTotal += items.perPerson.reduce((sum, i) => sum + getRate(i, passport, on), 0)
        groupTotal += items.perRoom.reduce((sum, i) => sum + getRate(i, passport, on), 0) * roomCount(pax)
      } else {
        perPersonTotal += cost
      }
    }
  }

  // Rates › Fixed Costs, on a sightseeing day: per person, with no pick to make
  // (fixed-cost-lines.ts). The save writes the same lines.
  perPersonTotal += fixedCostPerPerson(day, config)

  const groupPerPerson = pax > 0 ? groupTotal / pax : 0
  const dailyPerPerson = groupPerPerson + perPersonTotal
  // The day's whole cost, unrounded and without dividing the group costs:
  // what the save's lines for this day add up to.
  const exactTotal = groupTotal + perPersonTotal * pax

  return {
    groupTotal: round2(groupTotal),
    perPersonTotal: round2(perPersonTotal),
    groupPerPerson: round2(groupPerPerson),
    dailyPerPerson: round2(dailyPerPerson),
    dailyTotal: round2(exactTotal),
    exactTotal,
  }
}

// --- Grand Totals ---

/**
 * The selling figures from a trip's whole cost — ONE rounding for the screen
 * and the save. The screen used to round each day's per-person figure and
 * then multiply by pax, while the save summed its lines: a group cost of 100
 * for 3 at 25% showed 124.98 and stored 125.00. Now both take the whole cost,
 * apply the margin once, round once in the rate currency (a yen has no
 * cents), and add the premium (departure date) on top, rounded the same way.
 */
export function sellingFromCost(input: {
  totalCost: number
  marginPercent: number
  season: SeasonMatch | null
  currency?: string | null
}): { baseSellingPriceTotal: number; seasonUplift: number; sellingPriceTotal: number } {
  const round = (n: number) => roundToCurrency(n, input.currency || 'EUR')
  const margin = Math.max(0, Math.min(isNaN(input.marginPercent) ? 0 : input.marginPercent, MARGIN_CAP))
  const baseSellingPriceTotal = round(input.totalCost * (1 + margin / 100))
  const seasonUplift = round(computeUplift({ sellingPrice: baseSellingPriceTotal, season: input.season }).amount)
  return { baseSellingPriceTotal, seasonUplift, sellingPriceTotal: round(baseSellingPriceTotal + seasonUplift) }
}

export function calculateGrandTotals(
  days: GridDay[],
  config: GridConfig,
  // The operator's own high dates. Passed in rather than fetched, because this
  // file is pure arithmetic — the page loads the calendar once and hands it
  // down. No calendar means no premium, which is what an ordinary date is.
  seasonWindows: SeasonWindow[] = [],
): GridTotals {
  const { pax } = config

  // The whole cost, unrounded: each day's group costs plus its per-person
  // costs × pax — the same lines the save writes and sums.
  let totalCost = 0
  for (const day of days) {
    const calc = calculateDay(day, config)
    totalCost += calc.exactTotal
  }

  // The premium rides on top of the selling price, on the whole of it, and the
  // DEPARTURE date decides — the same rule the B2B engine follows, so the same
  // trip cannot be quoted two ways depending on which screen produced it.
  const season = seasonForDate(seasonWindows, config.startDate)
  const { baseSellingPriceTotal, seasonUplift, sellingPriceTotal } = sellingFromCost({
    totalCost, marginPercent: config.marginPercent, season, currency: config.rateCurrency,
  })
  const marginAmount = round2(baseSellingPriceTotal - totalCost)

  return {
    costPerPerson: pax > 0 ? round2(totalCost / pax) : 0,
    totalCost: round2(totalCost),
    marginAmount,
    sellingPricePerPerson: pax > 0 ? round2(sellingPriceTotal / pax) : sellingPriceTotal,
    sellingPriceTotal,
    baseSellingPriceTotal,
    seasonName: season?.name ?? null,
    seasonPercent: season?.upliftPercent ?? 0,
    seasonUplift,
  }
}

// ============================================
// MULTI-PAX RATE SHEET (B2B shape)
// ============================================
// The grid prices a single GridConfig.pax. The B2B rate sheet is the SAME trip
// priced across a pax range. The cost decomposes as:
//
//     totalCost(pax) = GroupFixed + Transport(pax) + PerPerson × pax
//
// where PerPerson (accommodation double-occupancy PPD, entrance, meals, fixed
// costs, cruise, flights) and GroupFixed (guide, tipping, airport/hotel services, boat
// rides) are pax-invariant, and Transport(pax) is the ONE non-linear term — the
// vehicle tier (Sedan→Minivan→Van→Minibus→Bus) is re-selected by group size.
// This mirrors auto-pricing-service's per-pax loop exactly; here the inputs are
// grid slots instead of derived day services. "One engine, two shapes."

const MARGIN_CAP = 200

/** One vehicle tier of a transport row: a capacity band and its rates. */
export interface TransportTier {
  capMin: number
  capMax: number
  rateEur: number
  rateNonEur: number
}

/**
 * Index of transport rowId → its vehicle tiers, built from the route rate
 * options the grid already fetched. The rates route encodes each option id as
 * `${rowId}__${tier}` (e.g. `abc__minivan`) and attaches capacity_min/max, so
 * a single transport SERVICE (the rowId) recovers all of its vehicle tiers.
 */
export type TransportTierIndex = Map<string, TransportTier[]>

export function buildTransportTierIndex(routeOptions: RateOption[]): TransportTierIndex {
  const index: TransportTierIndex = new Map()
  for (const opt of routeOptions) {
    const sep = opt.id.indexOf('__')
    if (sep === -1) continue // non-tiered (e.g. cruise transport package) — priced flat
    const rowId = opt.id.slice(0, sep)
    const tier: TransportTier = {
      capMin: opt.capacity_min ?? 1,
      capMax: opt.capacity_max ?? Number.MAX_SAFE_INTEGER,
      rateEur: opt.rateEur,
      rateNonEur: opt.rateNonEur,
    }
    const existing = index.get(rowId)
    if (existing) existing.push(tier)
    else index.set(rowId, [tier])
  }
  return index
}

/**
 * Rate for one transport selection at a given pax count. A tier-encoded
 * selection (`rowId__tier`) is RE-RESOLVED to the vehicle whose capacity band
 * covers `pax` (falling back to the largest tier when the group exceeds every
 * band) — the stored tier's rate is ignored. A non-tiered selection (cruise
 * package, custom) is treated as a flat group cost at its stored rate.
 */
function resolveTransportRate(
  item: SelectedItem,
  pax: number,
  passport: 'eu' | 'non_eu',
  tierIndex: TransportTierIndex,
): number {
  const sep = item.rateId.indexOf('__')
  const tiers = sep === -1 ? undefined : tierIndex.get(item.rateId.slice(0, sep))
  if (!tiers || tiers.length === 0) {
    return passport === 'eu' ? item.rateEur : item.rateNonEur
  }
  const sorted = [...tiers].sort((a, b) => a.capMin - b.capMin)
  const match = sorted.find(t => pax >= t.capMin && pax <= t.capMax) ?? sorted[sorted.length - 1]
  return passport === 'eu' ? match.rateEur : match.rateNonEur
}

/**
 * Pax-invariant aggregates: group costs (excluding transport) and per-person
 * costs, plus the whole-tour single supplement. Computed once; reused at every
 * pax count. Mirrors calculateDay's group/per-person rules (withGuide toggle,
 * tipping guide-exclusion, accommodation double-occupancy PPD).
 */
function aggregateNonTransport(days: GridDay[], config: GridConfig) {
  const { passport, withGuide } = config
  const throughout = config.guideMode === 'throughout' && withGuide
  let groupFixed = 0
  let perPerson = 0
  let singleSupplement = 0
  // Supplements priced per room, summed over the nights: × the party's rooms
  // at each pax count (calculatePaxRange).
  let perRoom = 0

  for (const day of days) {
    // Each day at its own date, the same rule calculateDay applies — the pax
    // sheet and the day cards must agree about what a night costs.
    const on = dayDate(config.startDate, day.dayNumber)
    // The day's fixed costs are per person like water was, so the tour
    // leader pays them too (tourLeaderCost = perPerson + single supplement).
    perPerson += fixedCostPerPerson(day, config)
    for (const slot of day.slots) {
      if (slot.slotId === 'route') continue // transport is pax-dependent — handled separately

      if (throughout) {
        if ((slot.slotId === 'accommodation' || slot.slotId === 'cruise') && slot.selectedItems.length > 0) {
          groupFixed += Number(slot.selectedItems[0].guideRate) || 0
        }
        if (slot.slotId === 'flights') {
          groupFixed += slot.selectedItems.reduce(
            (sum, item) => sum + (item.guideRate != null ? Number(item.guideRate) || 0 : getRate(item, passport, on)), 0)
        }
        // Guide meals at the CONFIGURED group size — the sheet keeps this
        // fixed line at every pax count, the same documented approximation
        // the auto engine makes; the quote's own pax is always exact.
        if (slot.slotId === 'meals' && config.pax <= 3) {
          groupFixed += slotTotal(slot, passport, on)
        }
      }

      // Items priced by their own basis: per group → fixed, per person →
      // per person; per unit depends on the group size, so unitCostsForPax
      // adds it at each count.
      if (BASIS_SLOTS.has(slot.slotId) && !(slot.customAmount > 0)) {
        for (const item of soldItems(slot, withGuide)) {
          const basis = itemBasis(slot.slotId, item)
          const rate = getRate(item, passport, on)
          if (basis === 'per_person') perPerson += rate
          else if (basis === 'flat') groupFixed += rate
        }
        continue
      }

      if (GROUP_SLOT_IDS.has(slot.slotId)) {
        // The guide switch, as in calculateDay (guide-rule.ts).
        if (slot.customAmount > 0) {
          if (customAmountSold(slot.slotId, withGuide)) groupFixed += slot.customAmount
          continue
        }
        groupFixed += soldItems(slot, withGuide).reduce((sum, item) => sum + getRate(item, passport, on), 0)

      } else if (PP_SLOT_IDS.has(slot.slotId)) {
        if (slot.slotId === 'accommodation') {
          // A typed amount wins, as in calculateDay and the save.
          if (slot.customAmount > 0) {
            perPerson += slot.customAmount
          } else if (slot.selectedItems.length > 0) {
            // First item = double-occupancy per-person rate. Under it: the
            // single-supplement add-on (SlotRow's `${id}_supp`, the solo
            // traveller's extra) and the agency's supplements (`#supp:<key>`),
            // which every traveller pays per night — per person, like the room.
            perPerson += getRate(slot.selectedItems[0], passport, on)
            for (const extra of slot.selectedItems.slice(1)) {
              if (isPerRoomSupplementItem(extra)) perRoom += getRate(extra, passport, on)
              else if (isSupplementItem(extra)) perPerson += getRate(extra, passport, on)
              else if (isSingleSupplementItem(extra)) singleSupplement += getRate(extra, passport, on)
              else singleSupplement += getRate(extra, passport, on) // legacy: anything else under the hotel was the single supp
            }
          }
        } else if (slot.slotId === 'cruise' && !(slot.customAmount > 0)) {
          const items = splitPerRoom(slot.selectedItems)
          perPerson += items.perPerson.reduce((sum, i) => sum + getRate(i, passport, on), 0)
          perRoom += items.perRoom.reduce((sum, i) => sum + getRate(i, passport, on), 0)
        } else {
          perPerson += slotTotal(slot, passport, on)
        }
      }
    }
  }

  return { groupFixed, perPerson, singleSupplement, perRoom }
}

/** Per-unit items (a room of 2, a boat of 6) at a given pax count. */
function unitCostsForPax(days: GridDay[], config: GridConfig, pax: number): number {
  let total = 0
  for (const day of days) {
    const on = dayDate(config.startDate, day.dayNumber)
    for (const slot of day.slots) {
      if (!BASIS_SLOTS.has(slot.slotId) || slot.customAmount > 0) continue
      for (const item of slot.selectedItems) {
        if (itemBasis(slot.slotId, item) !== 'per_unit') continue
        total += getRate(item, config.passport, on) * unitsFor(pax, item.unitCapacity)
      }
    }
  }
  return total
}

/** Whole-tour transport cost at a given pax count (vehicle re-selected per pax). */
function transportForPax(
  days: GridDay[],
  config: GridConfig,
  pax: number,
  tierIndex: TransportTierIndex,
): number {
  const { passport } = config
  let total = 0
  for (const day of days) {
    const slot = day.slots.find(s => s.slotId === 'route')
    if (!slot) continue
    if (slot.customAmount > 0) {
      total += slot.customAmount // flat custom transport — pax-invariant
      continue
    }
    for (const item of slot.selectedItems) {
      total += resolveTransportRate(item, pax, passport, tierIndex)
    }
  }
  return total
}

/**
 * Price the trip across a pax range — the B2B rate sheet, produced from the
 * same grid slots that drive the single-quote (B2C) shape.
 *
 * @param tierIndex Built from the grid's already-fetched route rate options via
 *   buildTransportTierIndex(allRates.route).
 */
export function calculatePaxRange(
  days: GridDay[],
  config: GridConfig,
  tierIndex: TransportTierIndex,
  opts?: { paxFrom?: number; paxTo?: number; seasonWindows?: SeasonWindow[] },
): PaxRangeResult {
  const safeMargin = Math.max(0, Math.min(isNaN(config.marginPercent) ? 0 : config.marginPercent, MARGIN_CAP))
  const { groupFixed, perPerson, singleSupplement, perRoom } = aggregateNonTransport(days, config)

  // The per-pax math is the shared core primitive — the grid only supplies the
  // shape-specific bits: aggregates, a tier-index transport resolver, and the
  // leader-cost policy (leader takes a single room + their own per-person costs).
  const paxPricing = priceAcrossPax({
    groupFixed,
    perPerson,
    marginPercent: safeMargin,
    // The throughout guide is one more body in the vehicle — the same
    // pax+1 sizing the auto engine and the tour-leader variant use.
    // Transport and per-unit items are the costs that step with group size.
    transportAt: (pax) => transportForPax(
      days, config,
      pax + (config.guideMode === 'throughout' && config.withGuide ? 1 : 0),
      tierIndex) + unitCostsForPax(days, config, pax),
    // The leader sleeps alone, so a per-room supplement is his whole room.
    tourLeaderCost: perPerson + singleSupplement + perRoom,
    // Per-room supplements: once per room the party takes at that size.
    accommodationAt: (pax) => perRoom * roomCount(pax),
    paxFrom: opts?.paxFrom,
    paxTo: opts?.paxTo,
  })

  // Every row carries the premium the single quote carries — a rate sheet that
  // disagreed with the headline would be two prices for one departure.
  const season = seasonForDate(opts?.seasonWindows ?? [], config.startDate)
  const upliftCell = <T extends { sellingPrice: number; pricePerPerson: number }>(cell: T, pax: number): T => {
    const { amount } = computeUplift({ sellingPrice: cell.sellingPrice, season })
    const selling = round2(cell.sellingPrice + amount)
    return { ...cell, sellingPrice: selling, pricePerPerson: pax > 0 ? round2(selling / pax) : cell.pricePerPerson }
  }

  return {
    paxPricing: season && season.upliftPercent > 0
      ? paxPricing.map(row => ({
          ...row,
          withoutLeader: upliftCell(row.withoutLeader, row.numPax),
          withLeader: upliftCell(row.withLeader, row.numPax),
        }))
      : paxPricing,
    singleSupplement: round2(singleSupplement),
    currency: config.currency,
  }
}

/** Nights whose chosen hotel/cruise has NO guide rate entered — a throughout
 *  quote is missing his bed on these, and the summary must say so rather
 *  than silently pricing the bed at zero. */
export function countMissingGuideBeds(days: GridDay[], config: GridConfig): number {
  if (!(config.guideMode === 'throughout' && config.withGuide)) return 0
  let missing = 0
  for (const day of days) {
    for (const slot of day.slots) {
      if ((slot.slotId === 'accommodation' || slot.slotId === 'cruise') && slot.selectedItems.length > 0) {
        if (!(Number(slot.selectedItems[0].guideRate) > 0)) missing++
      }
    }
  }
  return missing
}

// --- Currency Conversion ---

/** A rate-currency amount in the currency the grid shows. The factor is
 *  rate currency → shown currency (display-fx.ts); null = no conversion —
 *  the figure is shown in the rate currency and labelled so, never under
 *  another currency's sign. */
export function convertAmount(rateAmount: number, exchangeRate: number | null): number {
  if (!exchangeRate) return rateAmount
  return round2(rateAmount * exchangeRate)
}

// --- Utility ---

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

// --- Create empty slot values for a new day ---

export function createEmptySlots(): SlotValue[] {
  return SLOT_DEFINITIONS.map((def: typeof SLOT_DEFINITIONS[number]) => ({
    slotId: def.slotId,
    selectedItems: [],
    customAmount: 0,
  }))
}
