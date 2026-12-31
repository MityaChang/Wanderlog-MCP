import { describe, expect, it } from "vitest";

import { mapTripDetail } from "../../src/wanderlog/client.js";

const place = (name: string) => ({ name, place_id: `place:${name}` });
const blank = { ops: [{ insert: "\n" }] };

const sections = [
  {
    type: "flights",
    mode: "placeList",
    heading: "Flights",
    text: blank,
    blocks: [
      {
        type: "flight",
        flightInfo: {
          airline: { iata: "CZ", name: "China Southern" },
          number: 3871,
        },
        depart: {
          date: "2027-01-11",
          time: "21:10",
          airport: { iata: "CAN", name: "Guangzhou Baiyun" },
        },
        arrive: {
          date: "2027-01-11",
          time: "23:35",
          airport: { iata: "NKG", name: "Nanjing Lukou" },
        },
        text: { ops: [{ insert: "Seat 32A\n" }] },
      },
    ],
  },
  {
    type: "rentalCars",
    mode: "placeList",
    heading: "Rental cars",
    text: blank,
    blocks: [
      {
        type: "rentalCar",
        pickUp: {
          place: place("Hertz CSX"),
          time: "09:00",
          date: "2027-01-13",
        },
        dropOff: { place: place("Hertz CSX"), time: null, date: "2027-01-16" },
        text: blank,
      },
    ],
  },
  {
    type: "transit",
    mode: "placeList",
    heading: "公共交通",
    text: blank,
    blocks: [
      {
        type: "train",
        carrier: "G1234",
        depart: { place: place("Changsha"), time: null, date: "2027-01-15" },
        arrive: { place: place("Zhangjiajie"), time: null, date: "2027-01-15" },
        text: blank,
      },
    ],
  },
];

describe("reservations in get_trip", () => {
  it("describes flights, rental cars and trains instead of their type", () => {
    const trip = mapTripDetail({
      tripPlan: { key: "trip-key", title: "Changsha", itinerary: { sections } },
    });

    expect(trip?.lists).toEqual([
      {
        title: "Flights",
        items: [
          {
            type: "flight",
            title: "CZ 3871 CAN → NKG",
            note: "China Southern. Departs 2027-01-11 21:10, arrives 2027-01-11 23:35. Seat 32A",
            startTime: "21:10",
            endTime: "23:35",
          },
        ],
      },
      {
        title: "Rental cars",
        items: [
          {
            type: "rentalCar",
            title: "Rental car at Hertz CSX",
            note: "Pick up 2027-01-13 09:00 at Hertz CSX, drop off 2027-01-16 at Hertz CSX.",
            startTime: "09:00",
            endTime: null,
          },
        ],
      },
      {
        title: "公共交通",
        items: [
          {
            type: "train",
            title: "Train Changsha → Zhangjiajie",
            note: "G1234. Departs 2027-01-15, arrives 2027-01-15.",
            startTime: null,
            endTime: null,
          },
        ],
      },
    ]);
  });
});
