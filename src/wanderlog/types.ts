export interface TripSummary {
  id: string;
  title: string;
  destination: string | null;
  startDate: string | null;
  endDate: string | null;
  url: string;
}

export interface TripDetail extends TripSummary {
  forwardingEmail: string | null;
  days: TripDay[];
  lists: TripList[];
}

export const HOTEL_SORTS = [
  "ratings",
  "price_low_to_high",
  "price_high_to_low",
  "deals",
] as const;

export interface SearchHotelsInput {
  destination: string;
  checkIn: string;
  checkOut: string;
  adults?: number;
  rooms?: number;
  sortBy?: (typeof HOTEL_SORTS)[number];
  maxNightlyPrice?: number;
  minRating?: number;
  freeCancellationOnly?: boolean;
  limit?: number;
}

export interface HotelOffer {
  name: string;
  hotelClass: number | null;
  rating: number | null;
  ratingSource: string | null;
  ratingCount: number | null;
  nightlyPrice: number;
  totalPrice: number | null;
  currency: string;
  freeCancellation: boolean;
  source: string | null;
  bookingUrl: string | null;
  location: { lat: number; lng: number } | null;
}

export interface HotelSearchResult {
  destination: string;
  complete: boolean;
  hotels: HotelOffer[];
}

export interface DayRoute {
  day: number;
  date: string;
  title: string | null;
  stops: string[];
  legs: Array<{
    from: string;
    to: string;
    travel: Array<{ mode: string; duration: string; distance: string }>;
    directionsUrl: string;
  }>;
}

export interface TripList {
  title: string;
  items: TripItem[];
}

export interface TripDay {
  day: number;
  date: string | null;
  title: string | null;
  items: TripItem[];
}

export interface TripItem {
  type: string;
  title: string;
  note: string | null;
  startTime: string | null;
  endTime: string | null;
}

export interface CreateTripInput {
  destination: string;
  startDate: string;
  endDate: string;
  title?: string;
  privacy?: "private" | "friends" | "public";
}

export interface CreatedTrip {
  id: string;
  numericId: number;
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  url: string;
}

export interface SearchPlacesInput {
  query: string;
  latitude: number;
  longitude: number;
}

export interface PlaceSearchResult {
  id: string;
  title: string;
  description: string | null;
}

export interface PlaceDetails {
  placeId: string;
  name: string;
  address: string | null;
  location: { lat: number; lng: number } | null;
  rating: number | null;
  ratingCount: number | null;
  website: string | null;
  phone: string | null;
  openingHours: string[];
  types: string[];
  googleMapsUrl: string | null;
  businessStatus: string | null;
}

export interface SearchGuidesInput {
  destination: string;
}

export interface GuideSearchResult {
  geo: GuideGeo;
  guides: GuideSummary[];
}

export interface GuideGeo {
  id: number;
  name: string;
  country: string | null;
}

export interface GuideSummary {
  id: string;
  title: string;
  author: string;
  placeCount: number | null;
  viewCount: number | null;
  likeCount: number | null;
  blurb: string | null;
  editedAt: string | null;
  url: string;
}

export interface TripMutationResult {
  tripId: string;
  message: string;
}

export const TRANSIT_MODES = ["train", "bus", "ferry"] as const;

export interface AddFlightInput {
  tripId: string;
  airline: string;
  airlineName?: string;
  flightNumber: number;
  date: string;
  departAirport?: string;
  note?: string;
}

export interface AddTransitInput {
  tripId: string;
  mode: (typeof TRANSIT_MODES)[number];
  from: string;
  to: string;
  date: string;
  departTime?: string;
  arriveDate?: string;
  arriveTime?: string;
  carrier?: string;
  note?: string;
}

export interface AddRentalCarInput {
  tripId: string;
  pickUp: string;
  pickUpDate: string;
  pickUpTime?: string;
  dropOff?: string;
  dropOffDate: string;
  dropOffTime?: string;
  note?: string;
}

export interface JournalStop {
  index: number;
  title: string;
  date: string | null;
  time: string | null;
  place: string | null;
  text: string;
}

export interface JournalReport {
  stops: JournalStop[];
  summary: string;
}

export interface AddJournalStopInput {
  tripId: string;
  place: string;
  placeId?: string;
  date: string;
  time?: string;
  title?: string;
  text?: string;
}

export interface EditJournalStopInput {
  tripId: string;
  stop: string;
  stopDate?: string;
  title?: string;
  date?: string;
  time?: string;
  text?: string;
}

export interface RemoveJournalStopInput {
  tripId: string;
  stop: string;
  stopDate?: string;
}

export interface TripExpense {
  index: number;
  id: string | number | null;
  amount: number | null;
  currency: string | null;
  category: string | null;
  description: string;
  date: string | null;
  place: string | null;
  paidByYou: boolean;
}

export interface ExpenseReport {
  expenses: TripExpense[];
  totalsByCategory: Array<{
    category: string;
    currency: string;
    amount: number;
  }>;
  budget: {
    amount: number;
    currency: string;
    spent: number;
    remaining: number;
  } | null;
}

export const EXPENSE_CATEGORIES = [
  "food",
  "drinks",
  "groceries",
  "publicTransit",
  "carRental",
  "gas",
  "flights",
  "lodging",
  "sightseeing",
  "activities",
  "shopping",
  "other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface AddPlaceInput {
  tripId: string;
  place: string;
  placeId?: string;
  day?: string;
  section?: string;
  note?: string;
  startTime?: string;
  endTime?: string;
}

export interface AddNoteInput {
  tripId: string;
  text: string;
  day?: string;
  section?: string;
}

export interface AddHotelInput {
  tripId: string;
  hotel: string;
  placeId?: string;
  checkIn: string;
  checkOut: string;
}

export interface UpdateChecklistInput {
  tripId: string;
  checklist?: string;
  check?: string[];
  uncheck?: string[];
  add?: string[];
  remove?: string[];
  title?: string;
}

export interface AddChecklistInput {
  tripId: string;
  items: string[];
  title?: string;
  day?: string;
  section?: string;
}

export interface AnnotatePlaceInput {
  tripId: string;
  place: string;
  note?: string;
  startTime?: string;
  endTime?: string;
}

export interface EditNoteInput {
  tripId: string;
  oldText: string;
  newText: string;
}

export interface MovePlaceInput {
  tripId: string;
  place: string;
  targetDay?: string;
  targetSection?: string;
  position?: number;
}

export interface SortDayInput {
  tripId: string;
  day: string;
}

export interface ReorderSectionInput {
  tripId: string;
  section: string;
  position: number;
}

export const REMOVABLE_KINDS = ["place", "note", "checklist"] as const;

export interface RemoveItemInput {
  tripId: string;
  item: string;
  kind?: (typeof REMOVABLE_KINDS)[number];
}

export interface ListExpensesInput {
  tripId: string;
  description?: string;
  date?: string;
  amount?: number;
  currency?: string;
}

export interface AddExpenseInput {
  tripId: string;
  title: string;
  amount: number;
  currency: string;
  category?: ExpenseCategory;
  date?: string;
  place?: string;
}

export interface SetBudgetInput {
  tripId: string;
  amount: number;
  currency: string;
}

export interface EditExpenseInput extends ListExpensesInput {
  description: string;
  newDescription?: string;
  newAmount?: number;
  newCurrency?: string;
  newCategory?: ExpenseCategory;
  newDate?: string;
  newPlace?: string;
}

export interface RemoveExpenseInput extends ListExpensesInput {
  description: string;
}

export interface UpdateTripDatesInput {
  tripId: string;
  startDate: string;
  endDate: string;
  force?: boolean;
}

export interface RenameDayInput {
  tripId: string;
  day: string;
  heading: string;
}

export interface AddSectionInput {
  tripId: string;
  heading?: string;
  afterSection?: string;
}

export interface UpdateSectionInput {
  tripId: string;
  section: string;
  heading: string;
}

export interface DeleteSectionInput {
  tripId: string;
  section: string;
}

export interface RawWanderlogGeo {
  id?: number | null;
  name?: string | null;
  countryName?: string | null;
  stateName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  popularity?: number | null;
  bounds?: number[] | null;
}

export interface RawWanderlogGuide {
  key?: string | null;
  title?: string | null;
  user?: {
    username?: string | null;
  } | null;
  placeCount?: number | null;
  viewCount?: number | null;
  likeCount?: number | null;
  authorBlurb?: string | null;
  editedAt?: string | null;
}

export interface RawWanderlogGuidesForGeo {
  id?: number | null;
  name?: string | null;
  countryName?: string | null;
  guides?: RawWanderlogGuide[];
}

export interface RawWanderlogPlaceSuggestion {
  place_id?: string | null;
  description?: string | null;
  structured_formatting?: {
    main_text?: string | null;
    secondary_text?: string | null;
  } | null;
}

export interface RawWanderlogTrip {
  id?: string | number | null;
  key?: string | null;
  name?: string | null;
  title?: string | null;
  destination?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  slug?: string | null;
}

export interface WanderlogTripListResponse {
  trips?: RawWanderlogTrip[];
  ownTripPlans?: RawWanderlogTrip[];
  friendsTripPlans?: RawWanderlogTrip[];
  friendsPrivateSharedTripPlans?: RawWanderlogTrip[];
}

export interface WanderlogTripDetailResponse {
  tripPlan: RawWanderlogTrip & Record<string, unknown>;
}

export interface WanderlogGeoAutocompleteResponse {
  data?: RawWanderlogGeo[];
}

export interface WanderlogCreateTripResponse {
  data?: {
    key?: string | null;
    viewKey?: string | null;
    id?: number | null;
    title?: string | null;
  };
}

export interface WanderlogPlaceAutocompleteResponse {
  data?: RawWanderlogPlaceSuggestion[];
}

export interface WanderlogGuidesForGeoResponse {
  data?: {
    geoWithGoodGuides?: RawWanderlogGuidesForGeo;
  };
}
