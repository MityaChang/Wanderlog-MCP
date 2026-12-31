import { z } from "zod";

import { TRANSIT_MODES } from "../wanderlog/types.js";

import {
  clockTime,
  defineTool,
  isoDate,
  tripKey,
  writeHints,
} from "./define.js";
import { formatTripMutationResult } from "./format.js";

const note = z
  .string()
  .min(1)
  .optional()
  .describe("Optional note, e.g. a booking reference or seat.");

const placeName = (description: string) =>
  z
    .string()
    .min(1)
    .describe(
      `${description} The top Wanderlog match near the trip destination is used.`,
    );

export const transportTools = [
  defineTool({
    name: "wanderlog_add_flight",
    title: "Add Wanderlog flight",
    description:
      "Add a flight to the trip's Flights section. Wanderlog looks up the airports and scheduled times from the airline code, flight number and departure date.",
    input: {
      tripId: tripKey,
      airline: z
        .string()
        .regex(/^[A-Za-z0-9]{2}$/)
        .describe('Two-character IATA airline code, e.g. "SQ".'),
      airlineName: z
        .string()
        .min(1)
        .optional()
        .describe('Airline name shown in the app, e.g. "Singapore Airlines".'),
      flightNumber: z
        .number()
        .int()
        .positive()
        .describe("Flight number without the airline code, e.g. 634."),
      date: isoDate("Departure date, YYYY-MM-DD."),
      departAirport: z
        .string()
        .length(3)
        .optional()
        .describe(
          "IATA code of the departure airport. Needed only when the flight has several legs.",
        ),
      note,
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addFlight(input)),
  }),
  defineTool({
    name: "wanderlog_add_transit",
    title: "Add Wanderlog train, bus or ferry",
    description:
      "Add a train, bus or ferry journey between two places to the trip's transit section.",
    input: {
      tripId: tripKey,
      mode: z.enum(TRANSIT_MODES).describe("Kind of journey."),
      from: placeName("Departure station, port or city."),
      to: placeName("Arrival station, port or city."),
      date: isoDate("Departure date, YYYY-MM-DD."),
      departTime: clockTime("Optional departure time in HH:mm."),
      arriveDate: isoDate(
        "Arrival date if different from the departure date, YYYY-MM-DD.",
      ).optional(),
      arriveTime: clockTime("Optional arrival time in HH:mm."),
      carrier: z
        .string()
        .min(1)
        .optional()
        .describe('Optional operator, e.g. "JR Central".'),
      note,
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addTransit(input)),
  }),
  defineTool({
    name: "wanderlog_add_rental_car",
    title: "Add Wanderlog rental car",
    description:
      "Add a rental car with pick-up and drop-off locations and dates to the trip's Rental cars section.",
    input: {
      tripId: tripKey,
      pickUp: placeName("Pick-up location, e.g. a rental office or airport."),
      pickUpDate: isoDate("Pick-up date, YYYY-MM-DD."),
      pickUpTime: clockTime("Optional pick-up time in HH:mm."),
      dropOff: placeName(
        "Drop-off location. Defaults to the pick-up location.",
      ).optional(),
      dropOffDate: isoDate("Drop-off date, YYYY-MM-DD."),
      dropOffTime: clockTime("Optional drop-off time in HH:mm."),
      note,
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addRentalCar(input)),
  }),
];
