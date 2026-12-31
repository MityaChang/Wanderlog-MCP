import type {
  AddChecklistInput,
  AddExpenseInput,
  AddFlightInput,
  AddHotelInput,
  AddJournalStopInput,
  AddNoteInput,
  AddPlaceInput,
  AddRentalCarInput,
  AddSectionInput,
  AddTransitInput,
  AnnotatePlaceInput,
  CreatedTrip,
  DayRoute,
  CreateTripInput,
  DeleteSectionInput,
  EditExpenseInput,
  EditJournalStopInput,
  ExpenseReport,
  EditNoteInput,
  GuideSearchResult,
  HotelOffer,
  HotelSearchResult,
  JournalReport,
  ListExpensesInput,
  MovePlaceInput,
  PlaceDetails,
  PlaceSearchResult,
  RawWanderlogGeo,
  RawWanderlogGuide,
  RawWanderlogGuidesForGeo,
  RawWanderlogPlaceSuggestion,
  RawWanderlogTrip,
  RenameDayInput,
  RemoveExpenseInput,
  RemoveItemInput,
  RemoveJournalStopInput,
  ReorderSectionInput,
  SetBudgetInput,
  SortDayInput,
  SearchGuidesInput,
  SearchHotelsInput,
  SearchPlacesInput,
  TripDetail,
  TripExpense,
  TripItem,
  TripMutationResult,
  TripSummary,
  UpdateChecklistInput,
  UpdateSectionInput,
  UpdateTripDatesInput,
  WanderlogCreateTripResponse,
  WanderlogGeoAutocompleteResponse,
  WanderlogGuidesForGeoResponse,
  WanderlogPlaceAutocompleteResponse,
  WanderlogTripDetailResponse,
  WanderlogTripListResponse,
} from "./types.js";
import type { ServerConfig } from "../config.js";
import type { Json0Op } from "../ot/apply.js";
import { findChecklist, planChecklistUpdate } from "./checklist.js";
import { findDaySections, listDaySections } from "./itinerary.js";
import {
  buildDateTime,
  chronologicalIndex,
  createJournalStop,
  findJournalStop,
  formatUtcOffset,
  getDateTimeOffset,
  getJournalStops,
  JOURNAL_STOPS_PATH,
  mapJournal,
} from "./journal.js";
import { deltaToMarkdown, markdownToDelta } from "./rich-text.js";
import { TripMutationCache } from "./trip-cache.js";
import { type PlaceRefMatch, resolvePlaceRef } from "./resolvers/place-ref.js";
import {
  getItinerarySections,
  isRecord,
  normalizeSearchText,
} from "./snapshot.js";
import {
  appendToSystemSection,
  mapReservationBlock,
  SYSTEM_SECTION_TYPES,
  type SystemSectionType,
} from "./system-sections.js";

export const LIST_TRIPS_PATH = "/api/tripPlans/home";

const REQUEST_TIMEOUT_MS = 30_000;

export function getTripPath(tripId: string): string {
  return `/api/tripPlans/${encodeURIComponent(tripId)}?clientSchemaVersion=2&registerView=true`;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

type ClientSession = { userId: Promise<number> | null };

export class WanderlogClient {
  constructor(
    private readonly config: ServerConfig,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly tripMutationCache = TripMutationCache.fromConfig(config),
    private readonly session: ClientSession = { userId: null },
    private readonly signal?: AbortSignal,
  ) {}

  /**
   * A client for one tool call: its HTTP requests abort when the call is
   * cancelled. ShareDB writes ignore the signal, since a sent op cannot be
   * taken back safely.
   */
  withSignal(signal: AbortSignal): WanderlogClient {
    return new WanderlogClient(
      this.config,
      this.fetchImpl,
      this.tripMutationCache,
      this.session,
      signal,
    );
  }

  // Wanderlog's server rejects the whole trip document if a block lacks addedBy.
  private async getAuthor(): Promise<BlockAuthor> {
    this.session.userId ??= this.request("GET", "/api/user").then((raw) => {
      const user = isRecord(raw) && isRecord(raw.user) ? raw.user : null;
      if (typeof user?.id !== "number") {
        throw new Error(
          "Wanderlog did not return the signed-in user. Copy a fresh connect.sid cookie into WANDERLOG_COOKIE and restart the server.",
        );
      }
      return user.id;
    });
    this.session.userId.catch(() => {
      this.session.userId = null;
    });
    return { type: "user", userId: await this.session.userId };
  }

  async listTrips(): Promise<TripSummary[]> {
    return mapTripSummaries(await this.request("GET", LIST_TRIPS_PATH));
  }

  async getTrip(
    tripId: string,
    options: { day?: number } = {},
  ): Promise<TripDetail | null> {
    return mapTripDetail(
      await this.request("GET", getTripPath(tripId)),
      options,
    );
  }

  async getDayRoute(tripId: string, day: number): Promise<DayRoute> {
    const raw = await this.request("GET", getTripPath(tripId));
    const trip = isTripDetailResponse(raw) ? raw.tripPlan : null;
    const daySection = listDaySections(getItinerarySections(trip))[day - 1];
    if (!daySection) {
      throw new Error(
        `This trip has no day ${day}. Use wanderlog_get_trip to see its days.`,
      );
    }

    const stops = getSectionBlocks(daySection.section).flatMap((block) =>
      isRecord(block) && block.type === "place" && isRecord(block.place)
        ? [block.place]
        : [],
    );
    const distances =
      isRecord(raw) &&
      isRecord(raw.resources) &&
      isRecord(raw.resources.distancesBetweenPlaces)
        ? Object.values(raw.resources.distancesBetweenPlaces).filter(isRecord)
        : [];

    return {
      day,
      date: daySection.date,
      title: getHeading(daySection.section) || null,
      stops: stops.map((place) => String(place.name)),
      legs: stops.slice(1).map((to, index) => {
        const from = stops[index]!;
        return {
          from: String(from.name),
          to: String(to.name),
          travel: distances.flatMap((entry) =>
            entry.fromPlaceId === from.place_id &&
            entry.toPlaceId === to.place_id &&
            isRecord(entry.route) &&
            isRecord(entry.route.duration) &&
            isRecord(entry.route.distance)
              ? [
                  {
                    mode: String(entry.travelMode),
                    duration: String(entry.route.duration.text),
                    distance: String(entry.route.distance.text),
                  },
                ]
              : [],
          ),
          directionsUrl: buildDirectionsUrl(from, to),
        };
      }),
    };
  }

  async createTrip(input: CreateTripInput): Promise<CreatedTrip> {
    const geos = mapGeos(
      await this.request(
        "GET",
        `/api/geo/autocomplete/${encodeURIComponent(input.destination)}`,
      ),
    );
    const [geo] = geos;

    if (!geo) {
      throw new Error(
        `No Wanderlog destination found for ${input.destination}.`,
      );
    }

    const raw = (await this.request("POST", "/api/tripPlans", {
      geoIds: [geo.id],
      initialMapsPlaceIds: [],
      initialEmailId: null,
      type: "plan",
      startDate: input.startDate,
      endDate: input.endDate,
      privacy: input.privacy ?? "private",
      isMapEmbed: false,
      title: input.title ?? null,
      language: "en",
    })) as WanderlogCreateTripResponse;

    if (!raw.data?.key || raw.data.id === undefined || raw.data.id === null) {
      throw new Error("Wanderlog trip creation returned no trip data.");
    }

    return {
      id: raw.data.key,
      numericId: raw.data.id,
      title: raw.data.title ?? input.title ?? `Trip to ${geo.name}`,
      destination: formatGeoLabel(geo),
      startDate: input.startDate,
      endDate: input.endDate,
      url: `https://wanderlog.com/view/${raw.data.key}`,
    };
  }

  async searchPlaces(input: SearchPlacesInput): Promise<PlaceSearchResult[]> {
    return this.autocompletePlaces(input.query, {
      latitude: input.latitude,
      longitude: input.longitude,
    });
  }

  async getPlaceDetails(placeId: string): Promise<PlaceDetails> {
    return mapPlaceDetails(await this.fetchPlaceData(placeId));
  }

  private async autocompletePlaces(
    query: string,
    location: { latitude: number; longitude: number } | null,
  ): Promise<PlaceSearchResult[]> {
    const request = {
      input: query,
      sessiontoken: crypto.randomUUID(),
      ...(location && { location, radius: 15000 }),
      language: "en",
    };
    const raw = (await this.request(
      "GET",
      `/api/placesAPI/autocomplete/v2?request=${encodeURIComponent(JSON.stringify(request))}`,
    )) as WanderlogPlaceAutocompleteResponse;

    return (raw.data ?? [])
      .filter(
        (
          place,
        ): place is RawWanderlogPlaceSuggestion & { place_id: string } => {
          return (
            typeof place.place_id === "string" && place.place_id.length > 0
          );
        },
      )
      .map((place) => ({
        id: place.place_id,
        title:
          place.structured_formatting?.main_text ??
          place.description ??
          "Untitled place",
        description: place.structured_formatting?.secondary_text ?? null,
      }));
  }

  async searchHotels(input: SearchHotelsInput): Promise<HotelSearchResult> {
    if (input.checkOut <= input.checkIn) {
      throw new Error(
        `checkOut (${input.checkOut}) must be after checkIn (${input.checkIn}).`,
      );
    }
    const geo = mapGeos(
      await this.request(
        "GET",
        `/api/geo/autocomplete/${encodeURIComponent(input.destination)}`,
      ),
    ).sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))[0];
    if (!geo?.bounds) {
      throw new Error(
        `No Wanderlog destination found for ${input.destination}.`,
      );
    }

    // No currency field: setting one changes the account's session currency.
    const raw = await this.request("POST", "/api/lodging/searchLodgings", {
      geoId: geo.id,
      bounds: geo.bounds,
      dates: { startDate: input.checkIn, endDate: input.checkOut },
      guests: {
        adultCount: input.adults ?? 2,
        roomCount: input.rooms ?? 1,
        childrenAges: [],
      },
      sortBy: input.sortBy ?? "ratings",
      filters: {
        priceRange: null,
        hotelClasses: null,
        minGuestRating: null,
        propertyTypes: { lodgingTypes: null, accommodationTypes: null },
        hotelOrVacationRental: "both",
        amenities: null,
        minBedsInRoom: null,
        propertyName: "",
        vacationRentalFilters: { amenities: [] },
      },
      sources: ["airbnb", "expedia", "google", "kayak"],
    });
    const data = isRecord(raw) && isRecord(raw.data) ? raw.data : {};
    const offers = Array.isArray(data.offers) ? data.offers : [];

    return {
      destination: formatGeoLabel(geo),
      complete: data.isComplete !== false,
      hotels: offers
        .flatMap((offer) => {
          const hotel = mapHotelOffer(offer);
          return hotel ? [hotel] : [];
        })
        .filter(
          (hotel) =>
            (input.maxNightlyPrice === undefined ||
              hotel.nightlyPrice <= input.maxNightlyPrice) &&
            (input.minRating === undefined ||
              (hotel.rating ?? 0) >= input.minRating) &&
            (!input.freeCancellationOnly || hotel.freeCancellation),
        )
        .slice(0, input.limit ?? 10),
    };
  }

  async searchGuides(input: SearchGuidesInput): Promise<GuideSearchResult> {
    const geos = mapGeos(
      await this.request(
        "GET",
        `/api/geo/autocomplete/${encodeURIComponent(input.destination)}`,
      ),
    ).sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
    const [geo] = geos;

    if (!geo) {
      throw new Error(
        `No Wanderlog destination found for ${input.destination}.`,
      );
    }

    const raw = (await this.request(
      "GET",
      `/api/tripPlans/browse/guides/${encodeURIComponent(String(geo.id))}`,
    )) as WanderlogGuidesForGeoResponse;
    const guidesForGeo = raw.data?.geoWithGoodGuides;

    if (!guidesForGeo) {
      return {
        geo: { id: geo.id, name: geo.name, country: geo.countryName ?? null },
        guides: [],
      };
    }

    return mapGuideSearchResult(guidesForGeo, geo);
  }

  async getGuide(
    guideKey: string,
    options: { day?: number } = {},
  ): Promise<TripDetail | null> {
    return mapTripDetail(
      await this.request(
        "GET",
        `/api/tripPlans/${encodeURIComponent(guideKey)}?clientSchemaVersion=2`,
      ),
      options,
    );
  }

  async addPlace(input: AddPlaceInput): Promise<TripMutationResult> {
    const author = await this.getAuthor();
    const place = await this.resolvePlace(
      input.tripId,
      input.place,
      input.placeId,
    );
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const match = findBlockTarget(snapshot, input);
      const blocks = getSectionBlocks(match.section);
      const placeBlock = createPlaceBlock(place, author, input);

      const ops: Json0Op[] = [
        {
          p: ["itinerary", "sections", match.index, "blocks", blocks.length],
          li: placeBlock,
        },
      ];

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Added ${describePlace(place.data)} to ${match.label} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async addNote(input: AddNoteInput): Promise<TripMutationResult> {
    const author = await this.getAuthor();
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const match = findBlockTarget(snapshot, input);
      const blocks = getSectionBlocks(match.section);
      const noteBlock = createNoteBlock(input.text, author);

      const ops: Json0Op[] = [
        {
          p: ["itinerary", "sections", match.index, "blocks", blocks.length],
          li: noteBlock,
        },
      ];

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Added note to ${match.label} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async addHotel(input: AddHotelInput): Promise<TripMutationResult> {
    if (input.checkOut <= input.checkIn) {
      throw new Error(
        `checkOut (${input.checkOut}) must be after checkIn (${input.checkIn}).`,
      );
    }

    const author = await this.getAuthor();
    const place = await this.resolvePlace(
      input.tripId,
      input.hotel,
      input.placeId,
    );
    return this.addToSystemSection(
      input.tripId,
      "hotels",
      {
        ...createPlaceBlock(place, author),
        hotel: {
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          travelerNames: [],
          confirmationNumber: null,
        },
      },
      describePlace(place.data),
    );
  }

  async addFlight(input: AddFlightInput): Promise<TripMutationResult> {
    const airline = input.airline.toUpperCase();
    const legs = await this.lookUpFlightLegs(
      airline,
      input.flightNumber,
      input.date,
    );
    const flight = `${airline} ${input.flightNumber}`;
    const label = (leg: FlightLeg) =>
      `${leg.depart.airport.iata} → ${leg.arrive.airport.iata}`;
    const wanted = input.departAirport?.toUpperCase();
    const matches = wanted
      ? legs.filter((leg) => leg.depart.airport.iata === wanted)
      : legs;

    if (legs.length === 0) {
      throw new Error(
        `No ${flight} flight found on ${input.date}. Check the airline code, flight number and departure date.`,
      );
    }
    if (matches.length !== 1) {
      throw new Error(
        `${flight} on ${input.date} has legs ${legs.map(label).join(", ")}. Pass departAirport to pick one.`,
      );
    }

    const [leg] = matches as [FlightLeg];
    const author = await this.getAuthor();
    const name = input.airlineName ?? airline;
    return this.addToSystemSection(
      input.tripId,
      "flights",
      {
        ...createBlock("flight", author),
        flightInfo: {
          airline: { iata: airline, icao: null, name, localizedName: name },
          number: input.flightNumber,
        },
        depart: leg.depart,
        arrive: leg.arrive,
        text: { ops: [{ insert: `${input.note ?? ""}\n` }] },
        travelerNames: [],
        confirmationNumber: "",
      },
      `${flight} (${label(leg)}, ${leg.depart.date} ${leg.depart.time})`,
    );
  }

  async addTransit(input: AddTransitInput): Promise<TripMutationResult> {
    const author = await this.getAuthor();
    const { data: from } = await this.resolvePlaceData(
      input.tripId,
      input.from,
      undefined,
    );
    const { data: to } = await this.resolvePlaceData(
      input.tripId,
      input.to,
      undefined,
    );
    return this.addToSystemSection(
      input.tripId,
      "transit",
      {
        ...createBlock(input.mode, author),
        carrier: input.carrier ?? null,
        depart: {
          place: from,
          time: input.departTime ?? null,
          date: input.date,
        },
        arrive: {
          place: to,
          time: input.arriveTime ?? null,
          date: input.arriveDate ?? input.date,
        },
        text: { ops: [{ insert: `${input.note ?? ""}\n` }] },
      },
      `the ${input.mode} from ${String(from.name)} to ${String(to.name)} on ${input.date}`,
    );
  }

  async addRentalCar(input: AddRentalCarInput): Promise<TripMutationResult> {
    if (input.dropOffDate < input.pickUpDate) {
      throw new Error(
        `dropOffDate (${input.dropOffDate}) must not be before pickUpDate (${input.pickUpDate}).`,
      );
    }

    const author = await this.getAuthor();
    const { data: pickUp } = await this.resolvePlaceData(
      input.tripId,
      input.pickUp,
      undefined,
    );
    const dropOff = input.dropOff
      ? (await this.resolvePlaceData(input.tripId, input.dropOff, undefined))
          .data
      : pickUp;
    return this.addToSystemSection(
      input.tripId,
      "rentalCars",
      {
        ...createBlock("rentalCar", author),
        pickUp: {
          place: pickUp,
          airportOrGeo: null,
          time: input.pickUpTime ?? null,
          date: input.pickUpDate,
        },
        dropOff: {
          place: dropOff,
          airportOrGeo: null,
          time: input.dropOffTime ?? null,
          date: input.dropOffDate,
        },
        text: { ops: [{ insert: `${input.note ?? ""}\n` }] },
      },
      `the rental car from ${String(pickUp.name)} (${input.pickUpDate} to ${input.dropOffDate})`,
    );
  }

  async addExpense(input: AddExpenseInput): Promise<TripMutationResult> {
    const { userId } = await this.getAuthor();
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const expenses = getRawExpenses(snapshot);
      const blockId = input.place
        ? getBlockId(resolveSinglePlace(snapshot, input.place))
        : null;
      const expense = {
        id: createMutationId(),
        description: input.title,
        amount: {
          amount: input.amount,
          currencyCode: input.currency.toUpperCase(),
        },
        category: input.category ?? "other",
        date: input.date ?? new Date().toISOString().slice(0, 10),
        blockId,
        paidByUserId: userId,
        paidByUser: { type: "registered", id: userId },
        splitWith: { type: "individuals", users: [] },
      };

      const ops: Json0Op[] = [
        {
          p: ["itinerary", "budget", "expenses", expenses.length],
          li: expense,
        },
      ];

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Added expense ${input.title} to ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async addChecklist(input: AddChecklistInput): Promise<TripMutationResult> {
    const author = await this.getAuthor();
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const match = findBlockTarget(snapshot, input);
      const blocks = getSectionBlocks(match.section);
      const checklistBlock = createChecklistBlock(
        input.items,
        input.title ?? "Checklist",
        author,
      );

      const ops: Json0Op[] = [
        {
          p: ["itinerary", "sections", match.index, "blocks", blocks.length],
          li: checklistBlock,
        },
      ];

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Added checklist to ${match.label} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async updateChecklist(
    input: UpdateChecklistInput,
  ): Promise<TripMutationResult> {
    const { check, uncheck, add, remove, title } = input;
    if (
      [check, uncheck, add, remove].every((list) => !list?.length) &&
      title === undefined
    ) {
      throw new Error(
        "Nothing to change. Pass check, uncheck, add, remove or title.",
      );
    }

    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const sections = getItinerarySections(snapshot);
      const match = findChecklist(sections, input.checklist, sectionLabel);
      const plan = planChecklistUpdate(
        [
          "itinerary",
          "sections",
          match.sectionIndex,
          "blocks",
          match.blockIndex,
        ],
        match.block,
        input,
        createMutationId,
      );
      const changes = plan.summary ? `: ${plan.summary}` : "";
      return {
        ops: plan.ops,
        result: {
          tripId: input.tripId,
          message: `Updated checklist "${plan.title}" in ${getSnapshotTitle(snapshot)}${changes}.`,
        },
      };
    });
  }

  async annotatePlace(input: AnnotatePlaceInput): Promise<TripMutationResult> {
    if (!input.note && !input.startTime && !input.endTime) {
      throw new Error(
        "At least one of note, startTime, or endTime is required.",
      );
    }

    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const match = resolveSinglePlace(snapshot, input.place);
      const block = match.block as Record<string, unknown>;
      const path = [
        "itinerary",
        "sections",
        match.sectionIndex,
        "blocks",
        match.blockIndex,
      ];
      const ops: Json0Op[] = [];

      if (input.note) {
        ops.push({
          p: [...path, "text"],
          t: "rich-text",
          o: [{ insert: `${input.note}\n` }],
        });
      }
      if (input.startTime) {
        ops.push(
          createObjectSetOp(
            [...path, "startTime"],
            block,
            "startTime",
            input.startTime,
          ),
        );
      }
      if (input.endTime) {
        ops.push(
          createObjectSetOp(
            [...path, "endTime"],
            block,
            "endTime",
            input.endTime,
          ),
        );
      }

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Updated ${match.name} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async editNote(input: EditNoteInput): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const match = findNoteTextMatch(snapshot, input.oldText);
      const replacementOps: Array<Record<string, unknown>> = [];
      if (match.offset > 0) {
        replacementOps.push({ retain: match.offset });
      }
      replacementOps.push({ delete: input.oldText.length });
      if (input.newText.length > 0) {
        replacementOps.push({ insert: input.newText });
      }

      const ops: Json0Op[] = [
        {
          p: [
            "itinerary",
            "sections",
            match.sectionIndex,
            "blocks",
            match.blockIndex,
            "text",
          ],
          t: "rich-text",
          o: replacementOps,
        },
      ];

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Updated note in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async removeItem(input: RemoveItemInput): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const sections = getItinerarySections(snapshot);
      const matches = findRemovalCandidates(snapshot, input);
      const describe = (match: RemovalCandidate) =>
        `${match.kind} "${match.label}"`;
      const where = (match: RemovalCandidate) =>
        sectionLabel(sections[match.sectionIndex]);

      if (matches.length === 0) {
        throw new Error(
          input.kind
            ? `No ${input.kind} matching "${input.item}" found. Use wanderlog_get_trip to see the ${input.kind}s in this trip.`
            : `Nothing matching "${input.item}" found. Use wanderlog_get_trip to see the places, notes and checklists in this trip.`,
        );
      }
      if (matches.length > 1) {
        const candidates = matches
          .map((match) => `${describe(match)} on ${where(match)}`)
          .join(", ");
        throw new Error(
          `Multiple items match "${input.item}": ${candidates}. Pass kind, an ordinal like "2nd ${input.item}", "on day N", or more of the text.`,
        );
      }

      const [match] = matches as [RemovalCandidate];
      return {
        ops: [
          {
            p: [
              "itinerary",
              "sections",
              match.sectionIndex,
              "blocks",
              match.blockIndex,
            ],
            ld: match.block,
          },
        ],
        result: {
          tripId: input.tripId,
          message: `Removed ${describe(match)} from ${where(match)} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async movePlace(input: MovePlaceInput): Promise<TripMutationResult> {
    if (
      input.targetDay === undefined &&
      input.targetSection === undefined &&
      input.position === undefined
    ) {
      throw new Error("Pass targetDay, targetSection or position.");
    }

    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const sections = getItinerarySections(snapshot);
      const match = resolveSinglePlace(snapshot, input.place);
      const source = [
        "itinerary",
        "sections",
        match.sectionIndex,
        "blocks",
        match.blockIndex,
      ];
      const target =
        input.targetDay === undefined && input.targetSection === undefined
          ? {
              index: match.sectionIndex,
              section: sections[match.sectionIndex] as Record<string, unknown>,
              label: sectionLabel(sections[match.sectionIndex]),
            }
          : findBlockTarget(snapshot, {
              day: input.targetDay,
              section: input.targetSection,
            });
      const blocks = getSectionBlocks(target.section);
      const sameSection = target.index === match.sectionIndex;
      // Moving within a section keeps the count; moving in adds one slot.
      const last = sameSection ? blocks.length - 1 : blocks.length;
      const to = Math.min(Math.max((input.position ?? last + 1) - 1, 0), last);

      const ops: Json0Op[] = sameSection
        ? to === match.blockIndex
          ? []
          : [{ p: source, lm: to }]
        : [
            { p: source, ld: match.block },
            {
              p: ["itinerary", "sections", target.index, "blocks", to],
              li: match.block,
            },
          ];

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Moved ${match.name} to position ${to + 1} of ${target.label} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async sortDay(input: SortDayInput): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const day = findDaySection(snapshot, input.day);
      const blocks = getSectionBlocks(day.section);
      const timedSlots = blocks.flatMap((block, index) =>
        getStartTime(block) ? [index] : [],
      );
      const byTime = timedSlots
        .map((index) => blocks[index])
        .sort((a, b) => getStartTime(a)!.localeCompare(getStartTime(b)!));
      const desired = [...blocks];
      timedSlots.forEach((slot, order) => {
        desired[slot] = byTime[order];
      });

      // Turn the current order into the desired one with list moves.
      const working = [...blocks];
      const ops: Json0Op[] = [];
      desired.forEach((block, target) => {
        const current = working.indexOf(block, target);
        if (current !== target) {
          ops.push({
            p: ["itinerary", "sections", day.index, "blocks", current],
            lm: target,
          });
          working.splice(target, 0, ...working.splice(current, 1));
        }
      });

      return {
        ops,
        result: {
          tripId: input.tripId,
          message:
            ops.length === 0
              ? `Day ${day.date} is already in start-time order in ${getSnapshotTitle(snapshot)}.`
              : `Sorted ${timedSlots.length} timed stops on day ${day.date} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async reorderSection(
    input: ReorderSectionInput,
  ): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const sections = getItinerarySections(snapshot);
      const index = findSectionByNormalizedHeading(sections, input.section);
      const section = sections[index] as Record<string, unknown>;
      assertCustomSection(section, "moved");
      if (section.type === "textOnly") {
        throw new Error(
          `The "${getHeading(section)}" section cannot be moved — it holds the trip's free-text notes.`,
        );
      }

      const customLists = sections.flatMap((candidate, candidateIndex) =>
        isCustomList(candidate) ? [candidateIndex] : [],
      );
      const position = Math.min(
        Math.max(input.position, 1),
        customLists.length,
      );
      const to = customLists[position - 1]!;

      return {
        ops: to === index ? [] : [{ p: ["itinerary", "sections", index], lm: to }],
        result: {
          tripId: input.tripId,
          message: `Moved "${getHeading(section)}" to position ${position} of ${customLists.length} custom lists in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async listExpenses(input: ListExpensesInput): Promise<ExpenseReport> {
    const { userId } = await this.getAuthor();
    const snapshot = await this.tripMutationCache.getSnapshot(input.tripId);
    const placeNames = getPlaceNamesByBlockId(snapshot);
    const expenses = findExpenseMatches(snapshot, input).map(
      ({ index, expense }) =>
        mapTripExpense(index, expense, placeNames, userId),
    );
    return {
      expenses,
      totalsByCategory: totalByCategory(expenses),
      budget: summarizeBudget(snapshot),
    };
  }

  async setBudget(input: SetBudgetInput): Promise<TripMutationResult> {
    const amount = {
      amount: input.amount,
      currencyCode: input.currency.toUpperCase(),
    };
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const budget =
        isRecord(snapshot) &&
        isRecord(snapshot.itinerary) &&
        isRecord(snapshot.itinerary.budget)
          ? snapshot.itinerary.budget
          : null;
      if (!budget) {
        throw new Error(
          "This trip has no budget section to update. Open it once in Wanderlog, then try again.",
        );
      }
      return {
        ops: [
          createObjectSetOp(
            ["itinerary", "budget", "amount"],
            budget,
            "amount",
            amount,
          ),
        ],
        result: {
          tripId: input.tripId,
          message: `Set the budget of ${getSnapshotTitle(snapshot)} to ${amount.currencyCode} ${amount.amount}.`,
        },
      };
    });
  }

  async editExpense(input: EditExpenseInput): Promise<TripMutationResult> {
    const hasNewValue =
      input.newDescription !== undefined ||
      input.newAmount !== undefined ||
      input.newCurrency !== undefined ||
      input.newCategory !== undefined ||
      input.newDate !== undefined ||
      input.newPlace !== undefined;
    if (!hasNewValue) {
      throw new Error("At least one new expense field is required.");
    }

    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const match = findSingleExpenseMatch(snapshot, input);
      const newBlockId = input.newPlace
        ? getBlockId(resolveSinglePlace(snapshot, input.newPlace))
        : undefined;
      const ops = buildExpenseEditOps(
        match.index,
        match.expense,
        input,
        newBlockId,
      );

      if (ops.length === 0) {
        return {
          ops: [],
          result: {
            tripId: input.tripId,
            message: `No changes needed for ${formatExpenseLabel(match.expense)} in ${getSnapshotTitle(snapshot)}.`,
          },
        };
      }

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Updated expense ${formatExpenseLabel(match.expense)} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async removeExpense(input: RemoveExpenseInput): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const match = findSingleExpenseMatch(snapshot, input);

      const ops: Json0Op[] = [
        {
          p: ["itinerary", "budget", "expenses", match.index],
          ld: match.expense,
        },
      ];

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Removed expense ${formatExpenseLabel(match.expense)} from ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async updateTripDates(
    input: UpdateTripDatesInput,
  ): Promise<TripMutationResult> {
    if (input.endDate < input.startDate) {
      throw new Error(
        `endDate (${input.endDate}) is before startDate (${input.startDate}).`,
      );
    }

    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const ops = buildUpdateTripDateOps(snapshot, input);

      if (ops.length === 0) {
        return {
          ops: [],
          result: {
            tripId: input.tripId,
            message: `Trip dates already match ${input.startDate} to ${input.endDate}.`,
          },
        };
      }

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Updated trip dates in ${getSnapshotTitle(snapshot)} to ${input.startDate} to ${input.endDate}.`,
        },
      };
    });
  }

  async renameDay(input: RenameDayInput): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const match = findDaySection(snapshot, input.day);
      const section = match.section;
      const oldHeading =
        typeof section.heading === "string" ? section.heading : undefined;

      if (oldHeading === input.heading) {
        return {
          ops: [],
          result: {
            tripId: input.tripId,
            message: `Day ${match.date} already has heading "${input.heading}".`,
          },
        };
      }

      const ops: Json0Op[] = [
        createObjectSetOp(
          ["itinerary", "sections", match.index, "heading"],
          section,
          "heading",
          input.heading,
        ),
      ];

      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Renamed day ${match.date} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async addSection(input: AddSectionInput): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const sections = getItinerarySections(snapshot);

      let insertIndex: number;
      if (input.afterSection !== undefined) {
        const found = findSectionByNormalizedHeading(
          sections,
          input.afterSection,
        );
        insertIndex = found + 1;
      } else {
        insertIndex = sections.length;
      }

      const heading = input.heading ?? "";
      const section = createCustomSection(heading);

      const ops: Json0Op[] = [
        { p: ["itinerary", "sections", insertIndex], li: section },
      ];

      const headingLabel = heading || "(untitled)";
      const positionLabel = input.afterSection
        ? `after "${input.afterSection}"`
        : "at the end";
      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Added section "${headingLabel}" ${positionLabel} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async updateSection(input: UpdateSectionInput): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const sections = getItinerarySections(snapshot);
      const index = findSectionByNormalizedHeading(sections, input.section);
      const section = sections[index] as Record<string, unknown>;
      assertCustomSection(section, "renamed");

      const oldHeading =
        typeof section.heading === "string" ? section.heading : undefined;
      const newHeading = input.heading;

      if (oldHeading === newHeading) {
        return {
          ops: [],
          result: {
            tripId: input.tripId,
            message: `Section heading is already "${newHeading || "(untitled)"}" — no change made.`,
          },
        };
      }

      const ops: Json0Op[] = [
        createObjectSetOp(
          ["itinerary", "sections", index, "heading"],
          section,
          "heading",
          newHeading,
        ),
      ];

      const oldLabel = oldHeading || "(untitled)";
      const newLabel = newHeading || "(untitled)";
      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Renamed section "${oldLabel}" → "${newLabel}" in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async deleteSection(input: DeleteSectionInput): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const sections = getItinerarySections(snapshot);
      const index = findSectionByNormalizedHeading(sections, input.section);
      const section = sections[index] as Record<string, unknown>;
      assertCustomSection(section, "deleted");

      const ops: Json0Op[] = [
        { p: ["itinerary", "sections", index], ld: section },
      ];

      const label =
        typeof section.heading === "string" && section.heading
          ? section.heading
          : "(untitled)";
      return {
        ops,
        result: {
          tripId: input.tripId,
          message: `Deleted section "${label}" from ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async listJournal(tripId: string): Promise<JournalReport> {
    const raw = await this.request("GET", getTripPath(tripId));
    return mapJournal(isRecord(raw) ? raw.tripPlan : null);
  }

  async addJournalStop(
    input: AddJournalStopInput,
  ): Promise<TripMutationResult> {
    const { data: place } = await this.resolvePlaceData(
      input.tripId,
      input.place,
      input.placeId,
    );
    const offset = await this.getTripUtcOffset(input.tripId, place.place_id);
    const time = input.time ?? "10:00";
    const dateTime = buildDateTime(input.date, time, offset ?? "+00:00");
    const title = input.title ?? String(place.name);

    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const stops = getJournalStops(snapshot);
      const stop = createJournalStop({
        id: createMutationId(),
        title,
        dateTime,
        place,
        text: input.text ?? "",
      });
      const utcNote = offset
        ? ""
        : " The trip has no timezone data, so the time is stored as UTC.";
      return {
        ops: [
          {
            p: [...JOURNAL_STOPS_PATH, chronologicalIndex(stops, dateTime)],
            li: stop,
          },
        ],
        result: {
          tripId: input.tripId,
          message: `Added journal stop "${title}" on ${input.date} at ${time} to ${getSnapshotTitle(snapshot)}.${utcNote}`,
        },
      };
    });
  }

  async editJournalStop(
    input: EditJournalStopInput,
  ): Promise<TripMutationResult> {
    const { title, date, time, text } = input;
    if ([title, date, time, text].every((value) => value === undefined)) {
      throw new Error(
        "Nothing to change. Pass at least one of title, date, time or text.",
      );
    }

    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const stops = getJournalStops(snapshot);
      const { index, stop } = findJournalStop(
        stops,
        input.stop,
        input.stopDate,
      );
      const current = typeof stop.dateTime === "string" ? stop.dateTime : "";
      const dateTime = buildDateTime(
        date ?? current.slice(0, 10),
        time ?? current.slice(11, 16),
        getDateTimeOffset(current) ?? "+00:00",
      );
      const updated = {
        ...stop,
        dateTime,
        ...(title === undefined ? {} : { title }),
        ...(text === undefined ? {} : { text: { ops: [{ insert: text }] } }),
      };
      const target =
        date === undefined && time === undefined
          ? index
          : chronologicalIndex(
              stops.filter((_, other) => other !== index),
              dateTime,
            );

      return {
        ops: [
          { p: [...JOURNAL_STOPS_PATH, index], ld: stop },
          { p: [...JOURNAL_STOPS_PATH, target], li: updated },
        ],
        result: {
          tripId: input.tripId,
          message: `Updated journal stop "${String(updated.title)}" in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  async removeJournalStop(
    input: RemoveJournalStopInput,
  ): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(input.tripId, (snapshot) => {
      const { index, stop } = findJournalStop(
        getJournalStops(snapshot),
        input.stop,
        input.stopDate,
      );
      return {
        ops: [{ p: [...JOURNAL_STOPS_PATH, index], ld: stop }],
        result: {
          tripId: input.tripId,
          message: `Removed journal stop "${String(stop.title)}" from ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  private addToSystemSection(
    tripId: string,
    type: SystemSectionType,
    block: Record<string, unknown>,
    description: string,
  ): Promise<TripMutationResult> {
    return this.tripMutationCache.edit(tripId, (snapshot) => {
      const { op, heading } = appendToSystemSection(
        getItinerarySections(snapshot),
        type,
        block,
        createMutationId(),
      );
      return {
        ops: [op],
        result: {
          tripId,
          message: `Added ${description} to ${heading} in ${getSnapshotTitle(snapshot)}.`,
        },
      };
    });
  }

  private async lookUpFlightLegs(
    airline: string,
    flightNumber: number,
    date: string,
  ): Promise<FlightLeg[]> {
    const query = new URLSearchParams({
      airlineIata: airline,
      flightNumber: String(flightNumber),
      departDate: date,
    });
    const raw = await this.request(
      "GET",
      `/api/flights/flightStops?${query.toString()}`,
    );
    const legs = isRecord(raw) && Array.isArray(raw.data) ? raw.data : [];
    return legs.filter(isFlightLeg);
  }

  private async resolvePlace(
    tripId: string,
    query: string,
    placeId: string | undefined,
  ): Promise<ResolvedPlace> {
    const { id, data } = await this.resolvePlaceData(tripId, query, placeId);
    return { data, imageKeys: await this.fetchImageKeys(id, data) };
  }

  private async resolvePlaceData(
    tripId: string,
    query: string,
    placeId: string | undefined,
  ): Promise<{ id: string; data: Record<string, unknown> }> {
    let id = placeId;
    if (!id) {
      const location = await this.getTripLocation(tripId);
      const [top] = await this.autocompletePlaces(query, location);
      id = top?.id;
    }
    if (!id) {
      throw new Error(
        `No Wanderlog place found for "${query}". Use wanderlog_search_places to find it and pass its placeId.`,
      );
    }
    return { id, data: await this.fetchPlaceData(id) };
  }

  // Wanderlog keeps a UTC offset (minutes) for each place in the trip.
  private async getTripUtcOffset(
    tripId: string,
    placeId: unknown,
  ): Promise<string | null> {
    const raw = await this.request("GET", getTripPath(tripId));
    const metadata =
      isRecord(raw) &&
      isRecord(raw.resources) &&
      Array.isArray(raw.resources.placeMetadata)
        ? raw.resources.placeMetadata.filter(
            (entry): entry is Record<string, unknown> =>
              isRecord(entry) && typeof entry.utcOffset === "number",
          )
        : [];
    const entry =
      metadata.find((candidate) => candidate.placeId === placeId) ??
      metadata[0];
    return entry ? formatUtcOffset(entry.utcOffset as number) : null;
  }

  private async getTripLocation(
    tripId: string,
  ): Promise<{ latitude: number; longitude: number } | null> {
    const raw = await this.request("GET", getTripPath(tripId));
    const geo =
      isRecord(raw) && isRecord(raw.resources) && isRecord(raw.resources.geo)
        ? raw.resources.geo
        : null;
    return typeof geo?.latitude === "number" &&
      typeof geo.longitude === "number"
      ? { latitude: geo.latitude, longitude: geo.longitude }
      : null;
  }

  private async fetchPlaceData(
    placeId: string,
  ): Promise<Record<string, unknown>> {
    const raw = await this.request(
      "GET",
      `/api/placesAPI/getPlaceDetails/v2?placeId=${encodeURIComponent(placeId)}&language=en`,
    );
    const data = isRecord(raw) && isRecord(raw.data) ? raw.data : null;
    if (typeof data?.name !== "string") {
      throw new Error(
        `Wanderlog has no details for place "${placeId}". Check the placeId from wanderlog_search_places.`,
      );
    }
    return data;
  }

  private async fetchImageKeys(
    placeId: string,
    place: Record<string, unknown>,
  ): Promise<string[]> {
    // Thumbnails are cosmetic; a failed photo lookup must not block the add.
    try {
      const raw = await this.request(
        "POST",
        `/api/placePhotos/${encodeURIComponent(placeId)}`,
        { place },
      );
      return isRecord(raw) && Array.isArray(raw.data)
        ? raw.data.filter((key): key is string => typeof key === "string")
        : [];
    } catch {
      return [];
    }
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      accept: "application/json",
      cookie: `connect.sid=${this.config.wanderlogCookie}`,
    };

    if (body !== undefined) {
      headers["content-type"] = "application/json";
    }

    const response = await this.fetchImpl(`https://wanderlog.com${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: this.signal
        ? AbortSignal.any([
            this.signal,
            AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          ])
        : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch((error: unknown) => {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(
          `Wanderlog did not respond within ${REQUEST_TIMEOUT_MS / 1000} seconds. Check your connection and try again.`,
        );
      }
      throw error;
    });

    if (!response.ok) {
      throw new Error(describeHttpFailure(response.status));
    }

    return readJsonResponse(response);
  }
}

function describeHttpFailure(status: number): string {
  if (status === 401 || status === 403) {
    return `Wanderlog rejected the session (status ${status}). Copy a fresh connect.sid cookie into WANDERLOG_COOKIE and restart the server.`;
  }
  if (status === 404) {
    return `Wanderlog could not find that trip or guide (status ${status}). Check the key with wanderlog_list_trips or wanderlog_search_guides.`;
  }
  return `Wanderlog request failed with status ${status}.`;
}

async function readJsonResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";

  if (!contentType.includes("application/json")) {
    throw new Error(
      "Wanderlog returned HTML instead of JSON. Check that WANDERLOG_COOKIE is fresh and the Wanderlog API path is still valid.",
    );
  }

  try {
    return await response.json();
  } catch {
    throw new Error(
      "Wanderlog returned invalid JSON. Check that the Wanderlog API response shape is still supported.",
    );
  }
}

export function mapTripSummaries(raw: unknown): TripSummary[] {
  const trips = isTripListResponse(raw)
    ? [
        ...(raw.trips ?? []),
        ...(raw.ownTripPlans ?? []),
        ...(raw.friendsPrivateSharedTripPlans ?? []),
        ...(raw.friendsTripPlans ?? []),
      ]
    : [];

  return trips.flatMap((trip) => {
    const id = getTripIdentifier(trip);
    return id === null ? [] : [mapTripSummary(trip, id)];
  });
}

function mapTripSummary(trip: RawWanderlogTrip, id: string): TripSummary {
  const slug =
    typeof trip.slug === "string" && trip.slug.length > 0 ? trip.slug : null;

  return {
    id,
    title: trip.name ?? trip.title ?? "Untitled trip",
    destination: trip.destination ?? null,
    startDate: trip.startDate ?? null,
    endDate: trip.endDate ?? null,
    url: slug
      ? `https://wanderlog.com/view/${id}/${slug}`
      : `https://wanderlog.com/view/${id}`,
  };
}

export function mapTripDetail(
  raw: unknown,
  options: { day?: number } = {},
): TripDetail | null {
  const trip = isTripDetailResponse(raw) ? raw.tripPlan : null;
  const id = trip ? getTripIdentifier(trip) : null;

  if (!trip || id === null) {
    return null;
  }

  const sections = getItinerarySections(trip);
  const days = listDaySections(sections)
    .map(({ section, date }, index) => ({
      day: index + 1,
      date,
      title: getHeading(section) || null,
      items: mapSectionItems(section),
    }))
    .filter((day) => options.day === undefined || day.day === options.day);
  const lists = sections.flatMap((section) => {
    if (!isRecord(section) || section.mode === "dayPlan") {
      return [];
    }
    const items = mapSectionItems(section);
    return items.length > 0
      ? [{ title: getHeading(section) || "Untitled list", items }]
      : [];
  });

  return {
    ...mapTripSummary(trip, id),
    destination: formatTripDestination(raw),
    forwardingEmail:
      typeof trip.id === "number" ? `trip+${trip.id}@wanderlog.com` : null,
    days,
    lists,
  };
}

function formatTripDestination(raw: unknown): string | null {
  const geo =
    isRecord(raw) && isRecord(raw.resources) && isRecord(raw.resources.geo)
      ? raw.resources.geo
      : null;
  if (typeof geo?.name !== "string") {
    return null;
  }
  return typeof geo.countryName === "string"
    ? `${geo.name}, ${geo.countryName}`
    : geo.name;
}

// Google Maps URLs API: https://developers.google.com/maps/documentation/urls/get-started
function buildDirectionsUrl(
  from: Record<string, unknown>,
  to: Record<string, unknown>,
): string {
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  for (const [prefix, place] of [
    ["origin", from],
    ["destination", to],
  ] as const) {
    const location =
      isRecord(place.geometry) && isRecord(place.geometry.location)
        ? place.geometry.location
        : null;
    url.searchParams.set(
      prefix,
      location ? `${location.lat},${location.lng}` : String(place.name),
    );
    if (typeof place.place_id === "string") {
      url.searchParams.set(`${prefix}_place_id`, place.place_id);
    }
  }
  return url.toString();
}

type RemovalCandidate = {
  kind: "place" | "note" | "checklist";
  sectionIndex: number;
  blockIndex: number;
  block: unknown;
  label: string;
};

function findRemovalCandidates(
  snapshot: unknown,
  input: RemoveItemInput,
): RemovalCandidate[] {
  const wants = (kind: RemovalCandidate["kind"]) =>
    input.kind === undefined || input.kind === kind;
  const candidates: RemovalCandidate[] = [];

  if (wants("place")) {
    const resolved = resolvePlaceRef(snapshot, input.item);
    const places =
      resolved.kind === "unique"
        ? [resolved.match]
        : resolved.kind === "ambiguous"
          ? resolved.candidates
          : [];
    candidates.push(
      ...places.map((place) => ({
        ...place,
        kind: "place" as const,
        label: place.name,
      })),
    );
  }

  const query = normalizeSearchText(input.item);
  forEachBlock(snapshot, (block, sectionIndex, blockIndex) => {
    if (!isRecord(block)) {
      return;
    }
    const text =
      block.type === "note" && wants("note")
        ? extractDeltaText(block.text)
        : block.type === "checklist" && wants("checklist")
          ? String(block.title ?? "")
          : null;
    if (text !== null && normalizeSearchText(text).includes(query)) {
      candidates.push({
        kind: block.type as "note" | "checklist",
        sectionIndex,
        blockIndex,
        block,
        label: summarizeText(text),
      });
    }
  });
  return candidates;
}

function sectionLabel(section: unknown): string {
  if (!isRecord(section)) {
    return "the trip";
  }
  if (section.mode === "dayPlan" && typeof section.date === "string") {
    return `day ${section.date}`;
  }
  return `"${getHeading(section) || "(untitled)"}"`;
}

function getHeading(section: Record<string, unknown>): string {
  return typeof section.heading === "string" ? section.heading : "";
}

function mapSectionItems(section: Record<string, unknown>): TripItem[] {
  const sectionText = deltaToMarkdown(section.text).trim();
  const textItems = sectionText ? [createTripItem("note", sectionText)] : [];
  return [...textItems, ...getSectionBlocks(section).map(mapBlock)];
}

function createTripItem(
  type: string,
  title: string,
  note: string | null = null,
): TripItem {
  return { type, title, note, startTime: null, endTime: null };
}

function mapBlock(block: unknown): TripItem {
  if (!isRecord(block)) {
    return createTripItem("item", "Untitled item");
  }
  const type = typeof block.type === "string" ? block.type : "item";
  const text = extractDeltaText(block.text).trim() || null;

  if (type === "note") {
    const note = deltaToMarkdown(block.text).trim();
    return createTripItem("note", note || "(empty note)");
  }
  if (type === "checklist") {
    const items = Array.isArray(block.items) ? block.items : [];
    const summary = items
      .filter(isRecord)
      .map(
        (item) =>
          `${item.checked === true ? "☑" : "☐"} ${extractDeltaText(item.text).trim()}`,
      )
      .join("; ");
    return createTripItem(
      "checklist",
      typeof block.title === "string" ? block.title : "Checklist",
      summary || null,
    );
  }
  if (type === "place") {
    const name =
      isRecord(block.place) && typeof block.place.name === "string"
        ? block.place.name
        : "Untitled place";
    const hotel = isRecord(block.hotel) ? block.hotel : null;
    return {
      type: hotel ? "hotel" : "place",
      title: name,
      note: hotel
        ? `Check-in ${String(hotel.checkIn)}, check-out ${String(hotel.checkOut)}`
        : text,
      startTime: typeof block.startTime === "string" ? block.startTime : null,
      endTime: typeof block.endTime === "string" ? block.endTime : null,
    };
  }
  return mapReservationBlock(block, text) ?? createTripItem(type, type, text);
}

function getTripIdentifier(trip: RawWanderlogTrip): string | null {
  if (typeof trip.key === "string" && trip.key.length > 0) {
    return trip.key;
  }

  if (trip.id !== undefined && trip.id !== null) {
    return String(trip.id);
  }

  return null;
}

function mapGeos(
  raw: unknown,
): Array<RawWanderlogGeo & { id: number; name: string }> {
  const data = (raw as WanderlogGeoAutocompleteResponse).data;

  if (!Array.isArray(data)) {
    return [];
  }

  return data.filter(
    (geo): geo is RawWanderlogGeo & { id: number; name: string } =>
      typeof geo.id === "number" &&
      typeof geo.name === "string" &&
      geo.name.length > 0,
  );
}

function mapGuideSearchResult(
  raw: RawWanderlogGuidesForGeo,
  resolvedGeo: RawWanderlogGeo & { id: number; name: string },
): GuideSearchResult {
  return {
    geo: {
      id: typeof raw.id === "number" ? raw.id : resolvedGeo.id,
      name: raw.name ?? resolvedGeo.name,
      country: raw.countryName ?? resolvedGeo.countryName ?? null,
    },
    guides: (raw.guides ?? [])
      .filter(
        (
          guide,
        ): guide is RawWanderlogGuide & { key: string; title: string } => {
          return (
            typeof guide.key === "string" &&
            guide.key.length > 0 &&
            typeof guide.title === "string" &&
            guide.title.length > 0
          );
        },
      )
      .map((guide) => ({
        id: guide.key,
        title: guide.title,
        author: guide.user?.username ?? "unknown",
        placeCount: guide.placeCount ?? null,
        viewCount: guide.viewCount ?? null,
        likeCount: guide.likeCount ?? null,
        blurb: guide.authorBlurb ?? null,
        editedAt: guide.editedAt ?? null,
        url: `https://wanderlog.com/view/${guide.key}`,
      })),
  };
}

function mapHotelOffer(offer: unknown): HotelOffer | null {
  const price =
    isRecord(offer) && isRecord(offer.priceRate) ? offer.priceRate : null;
  const lodging =
    isRecord(offer) && isRecord(offer.lodging) ? offer.lodging : null;
  const nightlyPrice = price?.amount;
  const name = lodging?.name;
  if (
    !price ||
    !lodging ||
    typeof nightlyPrice !== "number" ||
    typeof name !== "string"
  ) {
    return null;
  }
  const rating = isRecord(lodging.rating) ? lodging.rating : null;
  const total = isRecord(price.total) ? price.total.amount : null;
  const location = isRecord(lodging.location) ? lodging.location : null;
  return {
    name,
    hotelClass:
      typeof lodging.hotelClass === "number" ? lodging.hotelClass : null,
    rating: typeof rating?.value === "number" ? rating.value : null,
    ratingSource: typeof rating?.source === "string" ? rating.source : null,
    ratingCount:
      typeof lodging.ratingCount === "number" ? lodging.ratingCount : null,
    nightlyPrice,
    totalPrice: typeof total === "number" ? total : null,
    currency: typeof price.currencyCode === "string" ? price.currencyCode : "",
    freeCancellation: price.hasFreeCancellation === true,
    source:
      isRecord(offer) && typeof offer.source === "string" ? offer.source : null,
    bookingUrl:
      typeof price.bookingUrl === "string"
        ? new URL(price.bookingUrl, "https://wanderlog.com").href
        : null,
    location:
      typeof location?.latitude === "number" &&
      typeof location.longitude === "number"
        ? { lat: location.latitude, lng: location.longitude }
        : null,
  };
}

function formatGeoLabel(geo: RawWanderlogGeo & { name: string }): string {
  if (geo.stateName && geo.countryName) {
    return `${geo.name}, ${geo.stateName}, ${geo.countryName}`;
  }

  if (geo.countryName) {
    return `${geo.name}, ${geo.countryName}`;
  }

  return geo.name;
}

type BlockAuthor = { type: "user"; userId: number };

type FlightStop = {
  date: string;
  time: string | null;
  airport: { iata: string } & Record<string, unknown>;
} & Record<string, unknown>;

type FlightLeg = { depart: FlightStop; arrive: FlightStop };

function isFlightLeg(value: unknown): value is FlightLeg {
  const isStop = (stop: unknown) =>
    isRecord(stop) &&
    typeof stop.date === "string" &&
    isRecord(stop.airport) &&
    typeof stop.airport.iata === "string";
  return isRecord(value) && isStop(value.depart) && isStop(value.arrive);
}

function createBlock(
  type: string,
  author: BlockAuthor,
): Record<string, unknown> {
  return { id: createMutationId(), type, addedBy: author, attachments: [] };
}

type ResolvedPlace = { data: Record<string, unknown>; imageKeys: string[] };

// Mirrors the place blocks the Wanderlog app writes (seen in the sandbox).
function createPlaceBlock(
  place: ResolvedPlace,
  author: BlockAuthor,
  extras: { note?: string; startTime?: string; endTime?: string } = {},
): Record<string, unknown> {
  return {
    ...createBlock("place", author),
    place: place.data,
    text: { ops: [{ insert: `${extras.note ?? ""}\n` }] },
    imageSize: "small",
    upvotedBy: [],
    travelMode: null,
    imageKeys: place.imageKeys,
    ...(extras.startTime !== undefined && { startTime: extras.startTime }),
    ...(extras.endTime !== undefined && { endTime: extras.endTime }),
  };
}

function describePlace(place: Record<string, unknown>): string {
  return typeof place.formatted_address === "string"
    ? `${String(place.name)} (${place.formatted_address})`
    : String(place.name);
}

function mapPlaceDetails(place: Record<string, unknown>): PlaceDetails {
  const location =
    isRecord(place.geometry) && isRecord(place.geometry.location)
      ? place.geometry.location
      : null;
  const hours = isRecord(place.opening_hours)
    ? place.opening_hours.weekday_text
    : null;
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  const number = (value: unknown) =>
    typeof value === "number" ? value : null;
  return {
    placeId: String(place.place_id),
    name: String(place.name),
    address: text(place.formatted_address),
    location:
      typeof location?.lat === "number" && typeof location.lng === "number"
        ? { lat: location.lat, lng: location.lng }
        : null,
    rating: number(place.rating),
    ratingCount: number(place.user_ratings_total),
    website: text(place.website),
    phone: text(place.international_phone_number),
    openingHours: Array.isArray(hours)
      ? hours.filter((line): line is string => typeof line === "string")
      : [],
    types: Array.isArray(place.types)
      ? place.types.filter((type): type is string => typeof type === "string")
      : [],
    googleMapsUrl: text(place.url),
    businessStatus: text(place.business_status),
  };
}

function resolveSinglePlace(snapshot: unknown, ref: string): PlaceRefMatch {
  const resolved = resolvePlaceRef(snapshot, ref);
  if (resolved.kind === "none") {
    throw new Error(
      `No place matching "${ref}" found. Use wanderlog_get_trip to see the places in this trip.`,
    );
  }
  if (resolved.kind === "ambiguous") {
    const names = resolved.candidates.map((c) => c.name).join(", ");
    throw new Error(`Multiple places matching "${ref}" found: ${names}.`);
  }
  return resolved.match;
}

function getBlockId(match: PlaceRefMatch): number {
  const id = isRecord(match.block) ? match.block.id : undefined;
  if (typeof id !== "number") {
    throw new Error(
      `${match.name} has no Wanderlog block id, so an expense cannot be linked to it.`,
    );
  }
  return id;
}

function createObjectSetOp(
  path: Array<string | number>,
  source: Record<string, unknown>,
  key: string,
  value: unknown,
): Json0Op {
  const op: Json0Op = { p: path, oi: value };
  if (key in source) {
    op.od = source[key];
  }
  return op;
}

function findNoteTextMatch(
  snapshot: unknown,
  query: string,
): {
  sectionIndex: number;
  blockIndex: number;
  block: unknown;
  offset: number;
} {
  const matches: Array<{
    sectionIndex: number;
    blockIndex: number;
    block: unknown;
    offset: number;
    text: string;
  }> = [];
  const lowerQuery = query.toLowerCase();

  forEachBlock(snapshot, (block, sectionIndex, blockIndex) => {
    if (!isRecord(block) || block.type !== "note") {
      return;
    }
    const text = extractDeltaText(block.text);
    const offset = text.toLowerCase().indexOf(lowerQuery);
    if (offset >= 0) {
      matches.push({ sectionIndex, blockIndex, block, offset, text });
    }
  });

  if (matches.length === 0) {
    throw new Error(
      `No note matching "${query}" found. Use wanderlog_get_trip to see the notes in this trip.`,
    );
  }
  if (matches.length > 1) {
    const candidates = matches
      .map((match) => `"${summarizeText(match.text)}"`)
      .join(", ");
    throw new Error(
      `Multiple notes match "${query}": ${candidates}. Use more of the note's text.`,
    );
  }
  return matches[0]!;
}

function summarizeText(text: string): string {
  const firstLine = text.trim().split("\n")[0] ?? "";
  return firstLine.length > 40 ? `${firstLine.slice(0, 40)}…` : firstLine;
}

function createNoteBlock(
  text: string,
  author: BlockAuthor,
): Record<string, unknown> {
  return {
    ...createBlock("note", author),
    text: markdownToDelta(text),
  };
}

function createChecklistBlock(
  items: string[],
  title: string,
  author: BlockAuthor,
): Record<string, unknown> {
  return {
    ...createBlock("checklist", author),
    title,
    items: items.map((text) => ({
      id: createMutationId(),
      checked: false,
      text: { ops: [{ insert: text.endsWith("\n") ? text : `${text}\n` }] },
    })),
  };
}

function findExpenseMatches(
  snapshot: unknown,
  filters: ListExpensesInput,
): Array<{ index: number; expense: Record<string, unknown> }> {
  const expenses = getRawExpenses(snapshot);
  const description = filters.description?.toLowerCase();
  const currency = filters.currency?.toUpperCase();

  return expenses.flatMap((expense, index) => {
    if (!isRecord(expense)) {
      return [];
    }
    if (description) {
      const expenseDescription = getExpenseDescription(expense).toLowerCase();
      if (!expenseDescription.includes(description)) {
        return [];
      }
    }
    if (filters.date && expense.date !== filters.date) {
      return [];
    }
    if (
      filters.amount !== undefined &&
      getExpenseAmount(expense) !== filters.amount
    ) {
      return [];
    }
    if (currency && getExpenseCurrency(expense) !== currency) {
      return [];
    }
    return [{ index, expense }];
  });
}

function findSingleExpenseMatch(
  snapshot: unknown,
  filters: RemoveExpenseInput,
): { index: number; expense: Record<string, unknown> } {
  const matches = findExpenseMatches(snapshot, filters);
  if (matches.length === 0) {
    throw new Error(
      `No expense matching "${filters.description}" found. Use wanderlog_list_expenses to see this trip's expenses.`,
    );
  }
  if (matches.length > 1) {
    const candidates = matches
      .map(({ expense }) => {
        const details = [
          typeof expense.date === "string" ? expense.date : null,
          `${getExpenseAmount(expense) ?? "?"} ${getExpenseCurrency(expense) ?? ""}`.trim(),
        ].filter(Boolean);
        return `${getExpenseDescription(expense)} (${details.join(", ")})`;
      })
      .join(", ");
    throw new Error(
      `Multiple expenses match "${filters.description}": ${candidates}. Add date, amount or currency to pick one.`,
    );
  }
  return matches[0]!;
}

function buildExpenseEditOps(
  index: number,
  expense: Record<string, unknown>,
  input: EditExpenseInput,
  newBlockId: number | undefined,
): Json0Op[] {
  const basePath = ["itinerary", "budget", "expenses", index];
  const ops: Json0Op[] = [];

  if (newBlockId !== undefined) {
    pushExpenseSetOp(
      ops,
      [...basePath, "blockId"],
      expense,
      "blockId",
      newBlockId,
    );
  }

  if (input.newDescription !== undefined) {
    pushExpenseSetOp(
      ops,
      [...basePath, "description"],
      expense,
      "description",
      input.newDescription,
    );
  }
  if (input.newCategory !== undefined) {
    pushExpenseSetOp(
      ops,
      [...basePath, "category"],
      expense,
      "category",
      input.newCategory,
    );
  }
  if (input.newAmount !== undefined) {
    const amount = getExpenseAmountRecord(expense);
    pushExpenseSetOp(
      ops,
      [...basePath, "amount", "amount"],
      amount,
      "amount",
      input.newAmount,
    );
  }
  if (input.newCurrency !== undefined) {
    const amount = getExpenseAmountRecord(expense);
    pushExpenseSetOp(
      ops,
      [...basePath, "amount", "currencyCode"],
      amount,
      "currencyCode",
      input.newCurrency.toUpperCase(),
    );
  }
  if (input.newDate !== undefined) {
    pushExpenseSetOp(
      ops,
      [...basePath, "date"],
      expense,
      "date",
      input.newDate,
    );
    pushExpenseSetOp(
      ops,
      [...basePath, "associatedDate"],
      expense,
      "associatedDate",
      input.newDate,
    );
  }

  return ops;
}

function pushExpenseSetOp(
  ops: Json0Op[],
  path: Array<string | number>,
  source: Record<string, unknown>,
  key: string,
  value: string | number,
): void {
  if (source[key] === value) {
    return;
  }
  ops.push(createObjectSetOp(path, source, key, value));
}

function getRawExpenses(snapshot: unknown): unknown[] {
  if (!isRecord(snapshot) || !isRecord(snapshot.itinerary)) {
    return [];
  }
  const budget = snapshot.itinerary.budget;
  if (!isRecord(budget) || !Array.isArray(budget.expenses)) {
    return [];
  }
  return budget.expenses;
}

function getPlaceNamesByBlockId(snapshot: unknown): Map<number, string> {
  const names = new Map<number, string>();
  forEachBlock(snapshot, (block) => {
    if (
      isRecord(block) &&
      typeof block.id === "number" &&
      isRecord(block.place) &&
      typeof block.place.name === "string"
    ) {
      names.set(block.id, block.place.name);
    }
  });
  return names;
}

function totalByCategory(
  expenses: TripExpense[],
): ExpenseReport["totalsByCategory"] {
  const totals = new Map<string, ExpenseReport["totalsByCategory"][number]>();
  for (const expense of expenses) {
    if (expense.amount === null || expense.currency === null) {
      continue;
    }
    const category = expense.category ?? "other";
    const key = `${category}|${expense.currency}`;
    const total = totals.get(key) ?? {
      category,
      currency: expense.currency,
      amount: 0,
    };
    total.amount += expense.amount;
    totals.set(key, total);
  }
  return [...totals.values()];
}

function summarizeBudget(snapshot: unknown): ExpenseReport["budget"] {
  const budget =
    isRecord(snapshot) &&
    isRecord(snapshot.itinerary) &&
    isRecord(snapshot.itinerary.budget)
      ? snapshot.itinerary.budget
      : null;
  const amount = isRecord(budget?.amount) ? budget.amount : null;
  if (
    typeof amount?.amount !== "number" ||
    amount.amount <= 0 ||
    typeof amount.currencyCode !== "string"
  ) {
    return null;
  }
  const currency = amount.currencyCode.toUpperCase();
  const spent = getRawExpenses(snapshot)
    .filter(isRecord)
    .filter((expense) => getExpenseCurrency(expense) === currency)
    .reduce((sum, expense) => sum + (getExpenseAmount(expense) ?? 0), 0);
  return {
    amount: amount.amount,
    currency,
    spent,
    remaining: amount.amount - spent,
  };
}

function mapTripExpense(
  index: number,
  expense: Record<string, unknown>,
  placeNames: Map<number, string>,
  userId: number,
): TripExpense {
  return {
    index,
    id:
      typeof expense.id === "string" || typeof expense.id === "number"
        ? expense.id
        : null,
    amount: getExpenseAmount(expense),
    currency: getExpenseCurrency(expense),
    category: typeof expense.category === "string" ? expense.category : null,
    description: getExpenseDescription(expense),
    date: typeof expense.date === "string" ? expense.date : null,
    place:
      typeof expense.blockId === "number"
        ? (placeNames.get(expense.blockId) ?? null)
        : null,
    paidByYou: expense.paidByUserId === userId,
  };
}

function formatExpenseLabel(expense: Record<string, unknown>): string {
  const currency = getExpenseCurrency(expense) ?? "?";
  const amount = getExpenseAmount(expense) ?? "?";
  return `${currency} ${amount} - ${getExpenseDescription(expense)}`;
}

function getExpenseDescription(expense: Record<string, unknown>): string {
  return typeof expense.description === "string" ? expense.description : "";
}

function getExpenseAmount(expense: Record<string, unknown>): number | null {
  const amount = getExpenseAmountRecord(expense).amount;
  return typeof amount === "number" ? amount : null;
}

function getExpenseCurrency(expense: Record<string, unknown>): string | null {
  const currency = getExpenseAmountRecord(expense).currencyCode;
  return typeof currency === "string" ? currency.toUpperCase() : null;
}

function getExpenseAmountRecord(
  expense: Record<string, unknown>,
): Record<string, unknown> {
  return isRecord(expense.amount) ? expense.amount : {};
}

function buildUpdateTripDateOps(
  snapshot: unknown,
  input: UpdateTripDatesInput,
): Json0Op[] {
  const sections = getItinerarySections(snapshot);
  const currentDaysByDate = new Map<
    string,
    { index: number; section: Record<string, unknown> }
  >();

  sections.forEach((section, index) => {
    if (
      isRecord(section) &&
      section.mode === "dayPlan" &&
      typeof section.date === "string"
    ) {
      currentDaysByDate.set(section.date, { index, section });
    }
  });

  const targetDates = enumerateDates(input.startDate, input.endDate);
  const targetDateSet = new Set(targetDates);
  const removedDays = Array.from(currentDaysByDate.entries())
    .filter(([date]) => !targetDateSet.has(date))
    .map(([date, day]) => ({ date, ...day }));

  if (!input.force) {
    const nonEmptyRemovedDays = removedDays.filter(
      ({ section }) => getSectionBlocks(section).length > 0,
    );
    if (nonEmptyRemovedDays.length > 0) {
      throw new Error(
        `Updating trip dates would delete content from ${nonEmptyRemovedDays.length} day(s). Pass force to remove them.`,
      );
    }
  }

  const ops: Json0Op[] = [];
  const removedSections = new Set(removedDays.map((day) => day.section));
  const simulatedSections = sections.filter(
    (section) => !removedSections.has(section as Record<string, unknown>),
  );

  for (const day of removedDays.sort((a, b) => b.index - a.index)) {
    ops.push({
      p: ["itinerary", "sections", day.index],
      ld: day.section,
    });
  }

  for (const date of targetDates) {
    if (currentDaysByDate.has(date)) {
      continue;
    }
    const newSection = createEmptyDaySection(date);
    const insertIndex = findDayInsertIndex(simulatedSections, date);
    ops.push({
      p: ["itinerary", "sections", insertIndex],
      li: newSection,
    });
    simulatedSections.splice(insertIndex, 0, newSection);
  }

  if (isRecord(snapshot)) {
    if (snapshot.startDate !== input.startDate) {
      ops.push(
        createObjectSetOp(
          ["startDate"],
          snapshot,
          "startDate",
          input.startDate,
        ),
      );
    }
    if (snapshot.endDate !== input.endDate) {
      ops.push(
        createObjectSetOp(["endDate"], snapshot, "endDate", input.endDate),
      );
    }
    if (snapshot.days !== targetDates.length) {
      ops.push(
        createObjectSetOp(["days"], snapshot, "days", targetDates.length),
      );
    }
  }

  return ops;
}

function enumerateDates(startDate: string, endDate: string): string[] {
  const start = parseIsoDateUtc(startDate);
  const end = parseIsoDateUtc(endDate);
  const dayMs = 24 * 60 * 60 * 1000;
  const dates: string[] = [];

  for (let time = start; time <= end; time += dayMs) {
    dates.push(new Date(time).toISOString().slice(0, 10));
  }

  return dates;
}

function parseIsoDateUtc(date: string): number {
  return Date.UTC(
    Number.parseInt(date.slice(0, 4), 10),
    Number.parseInt(date.slice(5, 7), 10) - 1,
    Number.parseInt(date.slice(8, 10), 10),
  );
}

function createEmptyDaySection(date: string): Record<string, unknown> {
  return {
    id: createMutationId(),
    type: "normal",
    mode: "dayPlan",
    heading: "",
    text: { ops: [{ insert: "\n" }] },
    date,
    blocks: [],
    placeMarkerColor: "#3498db",
    placeMarkerIcon: "map-marker",
  };
}

function createCustomSection(heading: string): Record<string, unknown> {
  return {
    id: createMutationId(),
    type: "normal",
    mode: "placeList",
    heading,
    text: { ops: [{ insert: "\n" }] },
    date: null,
    blocks: [],
    placeMarkerColor: "#3498db",
    placeMarkerIcon: "map-marker",
  };
}

const PROTECTED_SECTION_HINTS = {
  renamed: {
    day: "Use wanderlog_rename_day to change a day's heading instead.",
    other: " Use wanderlog_get_trip to see your custom sections.",
  },
  deleted: {
    day: "Use wanderlog_update_trip_dates to change the trip's date range instead.",
    other: "",
  },
  moved: {
    day: "Days follow the trip dates; change them with wanderlog_update_trip_dates.",
    other: "",
  },
} as const;

function getStartTime(block: unknown): string | null {
  return isRecord(block) &&
    typeof block.startTime === "string" &&
    /^\d{2}:\d{2}$/.test(block.startTime)
    ? block.startTime
    : null;
}

function isCustomList(section: unknown): boolean {
  if (!isRecord(section) || section.mode !== "placeList") {
    return false;
  }
  const heading = normalizeSearchText(getHeading(section));
  return (
    section.type !== "textOnly" &&
    !(typeof section.type === "string" && SYSTEM_SECTION_TYPES.has(section.type)) &&
    heading !== "places to visit" &&
    heading !== "places"
  );
}

function assertCustomSection(
  section: Record<string, unknown>,
  verb: keyof typeof PROTECTED_SECTION_HINTS,
): void {
  const hints = PROTECTED_SECTION_HINTS[verb];

  if (section.mode === "dayPlan") {
    throw new Error(`Day sections cannot be ${verb} here. ${hints.day}`);
  }

  const heading = typeof section.heading === "string" ? section.heading : "";
  const normalizedHeading = normalizeSearchText(heading);
  if (
    section.mode === "placeList" &&
    (normalizedHeading === "places to visit" || normalizedHeading === "places")
  ) {
    throw new Error(
      `The "Places to visit" section cannot be ${verb} — it is the trip's default place list.${hints.other}`,
    );
  }

  if (
    typeof section.type === "string" &&
    SYSTEM_SECTION_TYPES.has(section.type)
  ) {
    throw new Error(
      `The "${heading || section.type}" section is a system section and cannot be ${verb}.${hints.other}`,
    );
  }
}

function findSectionByNormalizedHeading(
  sections: unknown[],
  query: string,
): number {
  const normalizedQuery = normalizeSearchText(query);
  const matches: number[] = [];

  sections.forEach((section, index) => {
    if (!isRecord(section)) {
      return;
    }
    const heading = typeof section.heading === "string" ? section.heading : "";
    if (normalizeSearchText(heading) === normalizedQuery) {
      matches.push(index);
    }
  });

  if (matches.length === 0) {
    throw new Error(
      `Section "${query}" not found. Use wanderlog_get_trip to see available sections.`,
    );
  }
  if (matches.length > 1) {
    throw new Error(
      `Multiple sections matching "${query}" found. Use a more specific heading.`,
    );
  }
  return matches[0]!;
}

// Matches the 9-digit ids Wanderlog itself assigns to sections and blocks.
function createMutationId(): number {
  return Math.floor(Math.random() * 1_000_000_000);
}

function findDayInsertIndex(sections: unknown[], date: string): number {
  for (let index = 0; index < sections.length; index += 1) {
    const section = sections[index];
    if (
      isRecord(section) &&
      section.mode === "dayPlan" &&
      typeof section.date === "string" &&
      section.date > date
    ) {
      return index;
    }
  }
  return sections.length;
}

function findDaySection(
  snapshot: unknown,
  query: string,
): { index: number; section: Record<string, unknown>; date: string } {
  const matches = findDaySections(getItinerarySections(snapshot), query);

  if (matches.length === 0) {
    throw new Error(
      `No day matching "${query}" found. Use wanderlog_get_trip to see this trip's days.`,
    );
  }
  if (matches.length > 1) {
    const dates = matches.map((match) => match.date).join(", ");
    throw new Error(
      `Multiple days match "${query}": ${dates}. Use "day N" or the date instead.`,
    );
  }
  return matches[0]!;
}

function findFirstDaySection(snapshot: unknown): {
  index: number;
  section: Record<string, unknown>;
  date: string;
} {
  const [first] = listDaySections(getItinerarySections(snapshot));
  if (!first) {
    throw new Error("No day sections exist for this trip.");
  }
  return first;
}

function findBlockTarget(
  snapshot: unknown,
  input: { day?: string; section?: string },
): { index: number; section: Record<string, unknown>; label: string } {
  if (input.day !== undefined && input.section !== undefined) {
    throw new Error("Pass either day or section, not both.");
  }
  if (input.section === undefined) {
    const day = input.day
      ? findDaySection(snapshot, input.day)
      : findFirstDaySection(snapshot);
    return { ...day, label: `day ${day.date}` };
  }

  const sections = getItinerarySections(snapshot);
  const index = findSectionByNormalizedHeading(sections, input.section);
  const section = sections[index] as Record<string, unknown>;
  const heading = typeof section.heading === "string" ? section.heading : "";
  if (section.type === "textOnly") {
    throw new Error(
      `The "${heading}" section holds free text only. Add to a day or another list instead.`,
    );
  }
  return { index, section, label: `"${heading || "(untitled)"}"` };
}

function getSectionBlocks(section: Record<string, unknown>): unknown[] {
  return Array.isArray(section.blocks) ? section.blocks : [];
}

function forEachBlock(
  snapshot: unknown,
  visitor: (block: unknown, sectionIndex: number, blockIndex: number) => void,
): void {
  getItinerarySections(snapshot).forEach((section, sectionIndex) => {
    if (!isRecord(section) || !Array.isArray(section.blocks)) {
      return;
    }
    section.blocks.forEach((block, blockIndex) => {
      visitor(block, sectionIndex, blockIndex);
    });
  });
}

function extractDeltaText(delta: unknown): string {
  if (!isRecord(delta) || !Array.isArray(delta.ops)) {
    return "";
  }
  return delta.ops
    .map((op) => {
      if (!isRecord(op) || typeof op.insert !== "string") {
        return "";
      }
      return op.insert;
    })
    .join("");
}

function getSnapshotTitle(snapshot: unknown): string {
  if (isRecord(snapshot) && typeof snapshot.title === "string") {
    return `"${snapshot.title}"`;
  }
  return "the trip";
}

const TRIP_LIST_KEYS = [
  "trips",
  "ownTripPlans",
  "friendsPrivateSharedTripPlans",
  "friendsTripPlans",
] as const;

function isTripListResponse(raw: unknown): raw is WanderlogTripListResponse {
  return isRecord(raw) && TRIP_LIST_KEYS.some((key) => Array.isArray(raw[key]));
}

function isTripDetailResponse(
  raw: unknown,
): raw is WanderlogTripDetailResponse {
  return isRecord(raw) && isRecord(raw.tripPlan);
}
