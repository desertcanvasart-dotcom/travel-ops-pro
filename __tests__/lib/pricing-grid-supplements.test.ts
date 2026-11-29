import { describe, it, expect } from 'vitest'

// The agency's supplements in the pricing grid (2026-09-13): a hotel or
// cruise pick can carry extra per-person-per-night items — a view, a deck,
// a meal plan from Settings → Vocabulary — priced on the rate row. In the
// grid they ride as extra selected items under the property, identified by
// `<propertyId>#supp:<key>`, so the single quote, the pax-range sheet, the
// save mapping and a reload all see the same thing. The single-supplement
// add-on (`<id>_supp`, the solo traveller's extra) keeps its own meaning.

import { calculateDay, calculatePaxRange, buildTransportTierIndex } from '@/app/pricing-grid/lib/calculator'
import { mapServicesToSlots } from '@/app/pricing-grid/lib/slot-mapping'
import { hydrateDays } from '@/app/pricing-grid/lib/hydrate-items'
import { supplementItemId, isSupplementItem, isSingleSupplementItem } from '@/app/pricing-grid/types'
import type { GridConfig, GridDay, SelectedItem, SlotValue } from '@/app/pricing-grid/types'

function item(over: Partial<SelectedItem> & { rateId: string; rateEur: number; rateNonEur: number }): SelectedItem {
  return { name: over.name ?? over.rateId, ...over }
}
function slot(slotId: string, selectedItems: SelectedItem[], customAmount = 0): SlotValue {
  return { slotId, selectedItems, customAmount }
}
function cfg(over: Partial<GridConfig> = {}): GridConfig {
  return {
    pax: 2, passport: 'eu', tier: 'standard', clientType: 'b2b', withGuide: false,
    currency: 'EUR', marginPercent: 0, exchangeRate: null, startDate: '2026-01-01',
    clientName: '', clientEmail: '', clientPhone: '', tourName: '', nationality: '',
    itineraryId: null, itineraryCode: null, partnerId: null, partnerName: '',
    ...over,
  }
}

const HOTEL = item({ rateId: 'h1', name: 'Hotel A', rateEur: 80, rateNonEur: 90 })
const SINGLE = item({ rateId: 'h1_supp', name: 'Single Supplement', rateEur: 40, rateNonEur: 45 })
const VIEW = item({ rateId: supplementItemId('h1', 'view_nile'), name: 'Nile View (supplement)', rateEur: 20, rateNonEur: 25, supplementKey: 'view_nile' })
const SHIP = item({ rateId: 'c1', name: 'Ship', rateEur: 200, rateNonEur: 220 })
const DECK = item({ rateId: supplementItemId('c1', 'upper_deck'), name: 'Upper Deck (supplement)', rateEur: 30, rateNonEur: 35, supplementKey: 'upper_deck' })

function day(slots: SlotValue[]): GridDay {
  return { id: 'd1', dayNumber: 1, title: 'Day 1', city: 'Cairo', description: '', isExpanded: false, slots }
}

describe('item markers', () => {
  it('tells an agency supplement from the single-supplement add-on, by key or by id', () => {
    expect(isSupplementItem(VIEW)).toBe(true)
    expect(isSupplementItem({ rateId: 'h1#supp:view_nile' })).toBe(true)   // reloaded save, no key
    expect(isSupplementItem(SINGLE)).toBe(false)
    expect(isSingleSupplementItem(SINGLE)).toBe(true)
    expect(isSingleSupplementItem(VIEW)).toBe(false)
  })
})

describe('single quote (calculateDay)', () => {
  it('every traveller pays a hotel supplement per night; the single supplement stays a party-of-one extra', () => {
    const plain = calculateDay(day([slot('accommodation', [HOTEL, SINGLE])]), cfg({ pax: 2 }))
    const withView = calculateDay(day([slot('accommodation', [HOTEL, SINGLE, VIEW])]), cfg({ pax: 2 }))
    expect(plain.perPersonTotal).toBe(80)
    expect(withView.perPersonTotal).toBe(100)
    expect(withView.dailyTotal).toBe(200)
    // Solo: room + single supplement + view, non-EU rates
    const solo = calculateDay(day([slot('accommodation', [HOTEL, SINGLE, VIEW])]), cfg({ pax: 1, passport: 'non_eu' }))
    expect(solo.perPersonTotal).toBe(90 + 45 + 25)
  })

  it('a cruise supplement adds per person too', () => {
    const r = calculateDay(day([slot('cruise', [SHIP, DECK])]), cfg({ pax: 3 }))
    expect(r.perPersonTotal).toBe(230)
    expect(r.dailyTotal).toBe(690)
  })
})

describe('pax-range sheet (calculatePaxRange)', () => {
  it('carries the supplement in PerPerson at every pax count and keeps the single supplement separate', () => {
    const tierIndex = buildTransportTierIndex([])
    const days = [day([slot('accommodation', [HOTEL, SINGLE, VIEW])])]
    const r = calculatePaxRange(days, cfg(), tierIndex, { paxFrom: 1, paxTo: 4 })
    expect(r.singleSupplement).toBe(40)
    for (const row of r.paxPricing) {
      expect(row.withoutLeader.totalCost).toBe(100 * row.numPax)
    }
  })
})

describe('save and reload', () => {
  it('a supplement saved as its own line comes back under the hotel with its key, priced from the rate', () => {
    // The lines as the save writes them (app/api/pricing-grid/save).
    const services = [
      { service_type: 'accommodation', service_name: 'Hotel A', quantity: 2, rate_eur: 80, rate_non_eur: 90, total_cost: 160, notes: '__grid:slot:accommodation|rate_id:h1' },
      { service_type: 'accommodation', service_name: 'Nile View (supplement)', quantity: 2, rate_eur: 20, rate_non_eur: 25, total_cost: 40, notes: '__grid:slot:accommodation|rate_id:h1#supp:view_nile' },
    ]
    const slots = mapServicesToSlots(services.map((s, i) => ({ id: `svc${i}`, ...s })), 2)
    const acc = slots.find(s => s.slotId === 'accommodation')!
    expect(acc.selectedItems.map(i => i.rateId)).toEqual(['h1', 'h1#supp:view_nile'])
    // The reload carries no key; the rate list gives it back (hydrate-items).
    const rates = { accommodation: [{ id: 'h1', name: 'Hotel A', rateEur: 80, rateNonEur: 90, supplements: [{ key: 'view_nile', name: 'Nile View', rateEur: 20, rateNonEur: 25 }] }] }
    const [d] = hydrateDays([day([acc])], rates as never, 2).days
    expect(d.slots[0].selectedItems[1]).toMatchObject({ supplementKey: 'view_nile', rateEur: 20 })
    expect(calculateDay(d, cfg({ pax: 2 })).perPersonTotal).toBe(100)
  })
})

// Operator 2026-11-29: a supplement is per person OR per room. A per-room one
// (a floor, a view) is paid once per room the rooming rule gives the party.
describe('per-room supplements', () => {
  const FLOOR = item({ rateId: supplementItemId('h1', 'upper_floor'), name: 'Upper Floor (supplement)', rateEur: 30, rateNonEur: 30, supplementKey: 'upper_floor', supplementPer: 'room' })
  const CABIN_VIEW = item({ rateId: supplementItemId('c1', 'balcony'), name: 'Balcony (supplement)', rateEur: 50, rateNonEur: 50, supplementKey: 'balcony', supplementPer: 'room' })

  it.each([[1, 1], [2, 1], [3, 1], [4, 2], [5, 2]])('single quote: %i pax pay it for %i room', (pax, rooms) => {
    const r = calculateDay(day([slot('accommodation', [HOTEL, FLOOR])]), cfg({ pax }))
    expect(r.perPersonTotal).toBe(80)
    expect(r.dailyTotal).toBe(80 * pax + 30 * rooms)
  })

  it('a per-cabin cruise supplement too', () => {
    const r = calculateDay(day([slot('cruise', [SHIP, CABIN_VIEW, DECK])]), cfg({ pax: 4 }))
    expect(r.perPersonTotal).toBe(230)
    expect(r.dailyTotal).toBe(230 * 4 + 50 * 2)
  })

  it('pax-range sheet: once per room at every count, and the leader pays a whole room', () => {
    const tierIndex = buildTransportTierIndex([])
    const days = [day([slot('accommodation', [HOTEL, FLOOR])])]
    const r = calculatePaxRange(days, cfg(), tierIndex, { paxFrom: 1, paxTo: 5 })
    const rooms: Record<number, number> = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2 }
    for (const row of r.paxPricing) {
      expect(row.withoutLeader.totalCost).toBe(80 * row.numPax + 30 * rooms[row.numPax])
      expect(row.withLeader.tourLeaderCost).toBe(80 + 30)
    }
  })
})
