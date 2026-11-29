import type { PricingBasis } from '@/lib/pricing/pricing-basis'
import type { OptionPeriod } from '@/lib/rates/date-window'
import type { PackageType } from '@/lib/package-types'

// ============================================
// PRICING GRID — Type Definitions
// ============================================

// --- Grid Configuration (header controls) ---

/** A tier KEY from Settings → Vocabulary → Service tiers (a preset or one the
 *  agency added) — the grid header offers whatever the vocabulary holds. */
export type Tier = string
export type ClientType = 'b2b' | 'b2c'
export type PassportType = 'eu' | 'non_eu'

export interface GridConfig {
  pax: number
  passport: PassportType
  tier: Tier
  clientType: ClientType
  /** What the customer is buying — decides which day components the grid
   *  requires. The grid was a full-package engine in disguise: it demanded
   *  accommodation on every overnight and airport services on every arrival
   *  whatever the product was (see lib/package-types.ts, AUT taxonomy
   *  review). Older saved configs lack the field; consumers default it to
   *  'full-package', which is exactly the old behaviour. */
  packageType?: PackageType
  withGuide: boolean
  /** 'spot' (default): the guide is only what the guide slot holds — the
   *  historical behaviour. 'throughout': the "+1" travels with the group
   *  (operator model, 2026-09-04) — his bed is added from the chosen
   *  hotel/cruise row's guide rate, his meals when the group is 3 or fewer,
   *  one seat on every flight slot pick (at the row's guide fare when
   *  entered), and the rate sheet sizes vehicles at pax+1. Meet/assist days
   *  stay manual: pick the "Meet & Assist day" guide row on those days. */
  guideMode?: 'spot' | 'throughout'
  /** The trip's guide language (a guide rate's language, in the agency's
   *  word). A parsed trip's guides follow it; '' or unset = taken from the
   *  guides most days already have (lib/guide-language.ts). */
  guideLanguage?: string
  /** The currency the operator chose to SEE the figures in. Display only:
   *  the save stores the trip in the org's rate currency (save route). */
  currency: string
  marginPercent: number
  /** Derived each render, never trusted (display-fx.ts): the org's rate
   *  currency → `shownCurrency`; null = no conversion. */
  exchangeRate: number | null
  /** The org's rate currency — what every rate, line and total is in. */
  rateCurrency?: string | null
  /** The active Rates › Fixed Costs the grid charges on every sightseeing day,
   *  per person, in the rate currency. Derived each render from the rates
   *  route, never trusted: the save reads the table itself. */
  fixedCosts?: GridFixedCost[]
  /** The currency the figures are actually shown in: `currency`, or the rate
   *  currency when there is no rate to convert by. Derived, display only. */
  shownCurrency?: string | null
  startDate: string  // ISO date string (YYYY-MM-DD) — for seasonality pricing
  // Client & trip info (maps to itineraries table)
  clientName: string
  clientEmail: string
  clientPhone: string
  tourName: string
  nationality: string
  // Linked itinerary (set after save or load)
  itineraryId: string | null
  itineraryCode: string | null
  // B2B partner (when clientType === 'b2b')
  partnerId: string | null
  partnerName: string
  /** The client record the trip is priced for (the inbox hands it over);
   *  the save links the itinerary to it when it is this company's. */
  clientId?: string | null
}

// --- Day Type Preset + Component Model (consolidation Phase B / rich gate) ---
//
// Each day in the grid carries a `dayType` preset that fills the component
// flags via DAY_TYPE_DEFAULTS. Per-day boolean overrides on GridDay take
// precedence when set, so a "transfer day that also sightsees" is just a
// transfer preset with hasSightseeing = true.
//
// The rich completeness gate (grid-completeness.ts) reads these via
// resolveComponents(day) to decide what each day requires and what's
// missing. The 6 day_type values map 1:1 to the DB CHECK constraint added
// in migrations/20260627_itinerary_days_day_type_components.sql.

export type DayType = 'arrival' | 'tour' | 'transfer' | 'cruise' | 'free' | 'departure'

export const DAY_TYPES: DayType[] = ['arrival', 'tour', 'transfer', 'cruise', 'free', 'departure']

// What the day IS, for the completeness gate — never a transport route. The
// words keep clear of the transport rates' ("overnight return" is a road
// rate; a day that ends in a hotel is "hotel tonight"), so the two lists are
// not read as one (ported from autoura-saas #612).
export const DAY_TYPE_LABELS: Record<DayType, string> = {
  arrival:   'Arrival day (airport in + hotel check-in)',
  tour:      'Sightseeing day (hotel tonight)',
  transfer:  'Travel day (move to another city)',
  cruise:    'Cruise day (on board)',
  free:      'Free day (hotel tonight, no sightseeing)',
  departure: 'Departure day (hotel check-out + airport out)',
}

export const DEFAULT_DAY_TYPE: DayType = 'tour'

export type Intercity = 'none' | 'road' | 'flight'

export interface DayComponents {
  overnight: boolean
  hasSightseeing: boolean
  airportArrival: boolean
  airportDeparture: boolean
  hotelCheckIn: boolean
  hotelCheckOut: boolean
  intercity: Intercity
}

export const DAY_TYPE_DEFAULTS: Record<DayType, DayComponents> = {
  arrival:   { overnight: true,  hasSightseeing: false, airportArrival: true,  airportDeparture: false, hotelCheckIn: true,  hotelCheckOut: false, intercity: 'none' },
  tour:      { overnight: true,  hasSightseeing: true,  airportArrival: false, airportDeparture: false, hotelCheckIn: false, hotelCheckOut: false, intercity: 'none' },
  transfer:  { overnight: true,  hasSightseeing: false, airportArrival: false, airportDeparture: false, hotelCheckIn: true,  hotelCheckOut: true,  intercity: 'road' },
  cruise:    { overnight: true,  hasSightseeing: false, airportArrival: false, airportDeparture: false, hotelCheckIn: false, hotelCheckOut: false, intercity: 'none' },
  free:      { overnight: true,  hasSightseeing: false, airportArrival: false, airportDeparture: false, hotelCheckIn: false, hotelCheckOut: false, intercity: 'none' },
  departure: { overnight: false, hasSightseeing: false, airportArrival: false, airportDeparture: true,  hotelCheckIn: false, hotelCheckOut: true,  intercity: 'none' },
}

// Entrance-fee class — used by the rich gate so a `mandatory` fee that's
// not priced blocks save, while `optional` / `free` are never required.
// Selections that carry this attribute are gate-aware; ones that don't
// fall through to the count-based fallback path.
export type PricingClass = 'mandatory' | 'optional' | 'free'

// --- Slot Definitions (fixed structure) ---

export type SlotBucket = 'group' | 'per_person'
export type SelectionMode = 'single' | 'multi' | 'custom' | 'auto'

export interface SlotDefinition {
  slotId: string
  label: string
  bucket: SlotBucket
  selectionMode: SelectionMode
  icon: string
  rateTable: string | null  // null = manual entry
}

// All 14 fixed slots (Water is gone: Rates › Fixed Costs are charged by the
// grid itself on every sightseeing day — lib/fixed-cost-lines.ts)
export const SLOT_DEFINITIONS: SlotDefinition[] = [
  // GROUP SERVICES (charged once, divided by pax)
  { slotId: 'route',            label: 'Transport',        bucket: 'group',      selectionMode: 'multi',  icon: '🚗', rateTable: 'transportation_rates' },
  { slotId: 'guide',            label: 'Guide',            bucket: 'group',      selectionMode: 'single', icon: '👨‍🏫', rateTable: 'guide_rates' },
  { slotId: 'airport_services', label: 'Airport Services', bucket: 'group',      selectionMode: 'multi',  icon: '✈️', rateTable: 'airport_staff_rates' },
  { slotId: 'hotel_services',   label: 'Hotel Services',   bucket: 'group',      selectionMode: 'multi',  icon: '🏨', rateTable: 'hotel_staff_rates' },
  { slotId: 'tipping',          label: 'Tipping',          bucket: 'group',      selectionMode: 'multi',  icon: '💰', rateTable: 'tipping_rates' },
  { slotId: 'boat_rides',       label: 'Boat Rides',       bucket: 'group',      selectionMode: 'multi',  icon: '⛵', rateTable: 'activity_rates' },
  { slotId: 'other_group',      label: 'Other (Group)',    bucket: 'group',      selectionMode: 'custom', icon: '📋', rateTable: null },
  // PER-PERSON SERVICES (multiplied by pax)
  { slotId: 'accommodation',    label: 'Accommodation',    bucket: 'per_person', selectionMode: 'single', icon: '🛏️', rateTable: 'accommodation_rates' },
  { slotId: 'entrance_fees',    label: 'Entrance Fees',    bucket: 'per_person', selectionMode: 'multi',  icon: '🎫', rateTable: 'entrance_fees' },
  { slotId: 'flights',          label: 'Flights',          bucket: 'per_person', selectionMode: 'multi',  icon: '🛩️', rateTable: null },
  { slotId: 'experiences',      label: 'Experiences',      bucket: 'per_person', selectionMode: 'multi',  icon: '🎈', rateTable: 'activity_rates' },
  { slotId: 'meals',            label: 'Meals',            bucket: 'per_person', selectionMode: 'multi',  icon: '🍽️', rateTable: 'meal_rates' },
  { slotId: 'cruise',           label: 'Nile Cruise',      bucket: 'per_person', selectionMode: 'single', icon: '🚢', rateTable: 'cruise_rates' },
  { slotId: 'other_pp',         label: 'Other (PP)',       bucket: 'per_person', selectionMode: 'custom', icon: '📋', rateTable: null },
]

export const GROUP_SLOTS = SLOT_DEFINITIONS.filter(s => s.bucket === 'group')
export const PP_SLOTS = SLOT_DEFINITIONS.filter(s => s.bucket === 'per_person')

// --- Runtime Slot Values ---

export interface SelectedItem {
  rateId: string
  name: string
  rateEur: number
  rateNonEur: number
  // Optional metadata attached at selection time so the rich gate can do
  // type/class-aware checks. Slot pickers populate these from the rate row;
  // legacy selections without them fall through to the gate's count-based
  // path. See app/pricing-grid/lib/grid-completeness.ts.
  serviceType?: string         // e.g. 'airport_transfer' / 'day_tour' / 'intercity_transfer' on route slot
  pricingClass?: PricingClass  // 'mandatory' / 'optional' / 'free' on entrance_fees
  guideRate?: number | null    // throughout-guide money on this pick (bed / guide fare) — see RateOption.guide_rate
  /** Tipping: whose tip it is (tipping_rates.role_type — 'guide', 'driver' …).
   *  Switching the guide off drops the guide's tips by it (lib/guide-rule.ts). */
  tipRole?: string | null
  /** Road transfers: one_way / same_day_return / overnight_return
   *  (transportation_rates.trip_shape) — what the gate counts it as. */
  tripShape?: string | null
  /** An agency supplement (Settings → Vocabulary) riding on the hotel or
   *  cruise pick above it in the same slot — a view, a deck, a meal plan —
   *  priced PER PERSON PER NIGHT on top of the room. Its rateId is
   *  `<propertyId>#supp:<key>`, so a reloaded save is recognised too. */
  supplementKey?: string
  /** 'room' = the supplement is priced PER ROOM per night (a floor, a view):
   *  paid once per room the rooming rule gives the party. Absent = per person. */
  supplementPer?: 'room'
  /** The dated periods of the picked rate, each with its own price. The day
   *  is priced by the one covering its date — a date no period covers has NO
   *  rate, the same rule the auto engine applies to a hotel night. */
  periods?: OptionPeriod[]
  /** Cruises: the weekdays this sailing departs on. A trip that boards on
   *  another day is a quote that cannot be booked. */
  sailingDays?: string[]
  /** How the rate applies to the group — per group (flat), per person or per
   *  unit (lib/pricing/pricing-basis.ts). Set on airport / hotel services and
   *  activities (boat rides, experiences); absent = the slot's own bucket. */
  pricingBasis?: PricingBasis
  /** per_unit only: people per unit. */
  unitCapacity?: number | null
  /** A line loaded from a saved itinerary: its itinerary_services row id.
   *  The save reads that row's stored price when the line has no current
   *  rate (lib/saved-price.ts). */
  serviceId?: string
  /** The price is the one the line was saved with, not a current rate's —
   *  shown as such. Only the save's own lookup sets it on what it stores. */
  savedPrice?: boolean
}

export interface SlotValue {
  slotId: string
  selectedItems: SelectedItem[]
  customAmount: number  // For 'custom' slots (Other Group / Other PP)
}

// --- Day State ---

export interface GridDay {
  id: string
  dayNumber: number
  title: string
  city: string
  description: string
  isExpanded: boolean
  slots: SlotValue[]
  // Day-type preset + per-component overrides (consolidation Phase B rich).
  // dayType picks a preset from DAY_TYPE_DEFAULTS; the override fields below
  // (each nullable / undefined = "use the preset's default") let operators
  // build combined days like "transfer + sightseeing". resolveComponents()
  // in grid-completeness.ts merges the two.
  dayType?: DayType
  overnight?: boolean
  hasSightseeing?: boolean
  airportArrival?: boolean
  airportDeparture?: boolean
  hotelCheckIn?: boolean
  hotelCheckOut?: boolean
  intercity?: Intercity
}

// --- Rate Options (fetched from DB, used in dropdowns) ---

export interface RateOption {
  id: string
  name: string
  rateEur: number
  rateNonEur: number
  city?: string
  /** Guides: the cities the guide works in ([] = every city). */
  cities?: string[]
  category?: string
  details?: string  // e.g., "4★", "Standard cabin", "Aswan → Luxor"
  /** Guides: the language, in the agency's word (a dropdown filter). */
  language?: string
  /** Guides: every language the rate serves: its own and the guide's
   *  (suppliers.languages). A guide's rate serves every language they speak. */
  languages?: string[]
  /** Hotels: the board basis (BB, HB …) — a dropdown filter. */
  board_basis?: string
  // Optional metadata used by the rich gate. Transport rates carry
  // service_type (airport_transfer / day_tour / intercity_transfer / etc.);
  // entrance fees carry pricing_class (mandatory / optional / free). Slot
  // pickers pass these through to SelectedItem so the gate can do
  // type-/class-aware checks.
  service_type?: string
  pricing_class?: PricingClass
  // Vehicle-tier capacity (transport rates only). The rates route expands each
  // transportation_rates row into one option per vehicle tier (sedan/minivan/
  // van/minibus/bus), each carrying its capacity band. The multi-pax engine
  // (calculator.ts → buildTransportTierIndex) uses these to re-select the right
  // vehicle as group size grows — the one cost that is non-linear in pax.
  capacity_min?: number
  capacity_max?: number
  /** Throughout-guide money riding on this option: the hotel/cruise bed per
   *  night (first rate period's guide_rate — the same period the headline
   *  pp_double mirrors), or the flight's guide fare (null = customer fare). */
  guide_rate?: number | null
  /** Tipping options: tipping_rates.role_type. */
  tip_role?: string | null
  /** Road transfers: transportation_rates.trip_shape. */
  trip_shape?: string | null
  /** Hotel / cruise options only: the supplements the property prices, each
   *  with its first-period per-person-per-night rate — the same period the
   *  headline rate mirrors (lib/rates/supplements). */
  supplements?: GridSupplement[]
  /** Every dated period on the row, each carrying its OWN rate. A day is
   *  priced by the period covering that day's date; periods[0] is only what
   *  the base columns mirror, for a quote with no departure yet. */
  periods?: OptionPeriod[]
  /** The same periods for the single supplement (hotels) or single cabin
   *  (cruises), so a derived line prices on the same day's period. */
  singleSuppPeriods?: OptionPeriod[]
  /** Cruises: the weekdays this sailing departs on. Empty = no fixed day. */
  sailingDays?: string[]
  /** The rate's pricing basis and, for per_unit, people per unit
   *  (airport / hotel services, activities). */
  pricing_basis?: PricingBasis
  unit_capacity?: number | null
}

/** One Rates › Fixed Costs row the grid charges (lib/fixed-costs getFixedDailyCosts):
 *  per person per sightseeing day, in the rate currency. */
export interface GridFixedCost {
  name: string
  perPersonPerDay: number
}

/** What GET /api/pricing-grid/rates hands the screen: the costs to charge and
 *  why any was not (or fell back to the built-in water default). */
export interface GridFixedCosts {
  items: GridFixedCost[]
  warnings: string[]
}

export interface GridSupplement {
  /** Dated periods for this supplement — it is priced per night like the room
   *  it rides on, so it follows the same calendar. */
  periods?: OptionPeriod[]
  key: string
  name: string
  rateEur: number
  rateNonEur: number
  /** 'room' = per room per night; absent = per person per night. */
  per?: 'room'
}

/** The selected-item id of a supplement riding on a property pick. */
export const supplementItemId = (propertyId: string, key: string) => `${propertyId}#supp:${key}`
export const isSupplementItem = (item: { rateId: string; supplementKey?: string }) =>
  Boolean(item.supplementKey) || item.rateId.includes('#supp:')
/** The grid's single-supplement add-on under a hotel pick (SlotRow `${id}_supp`). */
export const isSingleSupplementItem = (item: { rateId: string }) => item.rateId.endsWith('_supp')
/** A supplement priced per room per night, not per person. */
export const isPerRoomSupplementItem = (item: { rateId: string; supplementKey?: string; supplementPer?: string }) =>
  isSupplementItem(item) && item.supplementPer === 'room'

export interface AllRates {
  route: RateOption[]
  guide: RateOption[]
  airport_services: RateOption[]
  hotel_services: RateOption[]
  tipping: RateOption[]
  boat_rides: RateOption[]
  accommodation: RateOption[]
  entrance_fees: RateOption[]
  flights: RateOption[]
  experiences: RateOption[]
  meals: RateOption[]
  cruise: RateOption[]
}

// --- Calculation Results ---

export interface DayCalc {
  groupTotal: number
  perPersonTotal: number
  groupPerPerson: number
  dailyPerPerson: number
  dailyTotal: number
  /** The day's whole cost, unrounded (group + per person × pax) — what the
   *  grand totals add up, as the save adds its lines. */
  exactTotal: number
}

export interface GridTotals {
  costPerPerson: number
  totalCost: number
  marginAmount: number
  // Selling figures INCLUDE the operator's seasonal premium, because they are
  // what the customer is quoted. The base figures below say what the same trip
  // costs on an ordinary date, so a quote can show both.
  sellingPricePerPerson: number
  sellingPriceTotal: number
  baseSellingPriceTotal: number
  seasonName: string | null
  seasonPercent: number
  seasonUplift: number
}

// --- Multi-Pax Rate Sheet (B2B shape of the one grid engine) ---
//
// The grid produces a single quote per GridConfig.pax. The B2B "shape" is the
// same trip priced across a pax RANGE, with the vehicle tier re-selected per
// pax count. The per-pax row shape lives in the canonical core primitive
// (lib/pricing/pax-range.ts) so both shapes — grid and auto-pricing — share it.
import type { PaxPricingRow } from '@/lib/pricing/pax-range'
export type { PaxPriceCell, PaxPricingRow } from '@/lib/pricing/pax-range'

export interface PaxRangeResult {
  paxPricing: PaxPricingRow[]
  // One number for the whole tour (single-room add-on), summed from
  // accommodation single-supplement selections + cruise single rates.
  singleSupplement: number
  currency: string
}
