export const WANDERLOG_SERVER_INSTRUCTIONS = `Use Wanderlog tools to build complete, practical trip plans.

When creating a trip, call wanderlog_create_trip first. Then use
wanderlog_search_places for real candidates and pass the chosen placeId to
wanderlog_add_place. Check opening hours with wanderlog_get_place_details.
Use wanderlog_search_guides and wanderlog_get_guide for public Wanderlog guide
inspiration before drafting an itinerary, or to inspect one guide day.
Interleave wanderlog_add_place and wanderlog_add_note calls for day-by-day
places, transit, booking details, timing, and local context. Use
wanderlog_annotate_place, wanderlog_edit_note,
wanderlog_remove_item, wanderlog_move_place, wanderlog_add_section,
wanderlog_update_section, wanderlog_reorder_section,
wanderlog_delete_section,
wanderlog_add_expense,
wanderlog_list_expenses, wanderlog_edit_expense, wanderlog_remove_expense,
wanderlog_set_budget,
wanderlog_update_trip_dates, wanderlog_rename_day, and wanderlog_sort_day
only when the user asks
to change an existing live Wanderlog trip. Add lodging with wanderlog_add_hotel
and bookings with wanderlog_add_flight, wanderlog_add_transit, or
wanderlog_add_rental_car when requested. Add a pre-trip checklist or day
checklist with wanderlog_add_checklist for documents, tickets, currency,
offline maps, reservations, and day-specific tasks; tick or edit it with
wanderlog_update_checklist. Record places the user has visited in
the trip journal with wanderlog_add_journal_stop; wanderlog_list_journal,
wanderlog_edit_journal_stop, and wanderlog_remove_journal_stop manage it.

Organize itineraries by day. Interleave places with practical notes instead of
returning a flat list of pins. Ask for clarification before deleting or editing
when a natural-language reference matches multiple items.`;
