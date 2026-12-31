# wanderlog-itinerary-mcp

An MCP server that lets an AI assistant plan and edit your
[Wanderlog](https://wanderlog.com/) trips. Ask Claude, Cursor, VS Code or Codex
to build a day-by-day itinerary, look up opening hours, compare hotels or track
what you've spent, and the changes appear in Wanderlog as you talk.

It runs on your own computer and signs in to Wanderlog with your browser
session cookie.

> **Unofficial project.** This is not made by or affiliated with Wanderlog.
> Wanderlog has no public API, so the server uses the same private endpoints as
> the Wanderlog website, and it can break whenever Wanderlog changes them.
> Wanderlog's [Terms of Service](https://wanderlog.com/terms) restrict
> automated access to the service. Use it with your own account, at your own
> risk, and try write tools on a throwaway trip before pointing them at one you
> care about.

## What you need

- Node.js 22 or newer.
- A Wanderlog account.
- An MCP client such as Claude Code, Claude Desktop, Cursor, VS Code or Codex.
- Your Wanderlog `connect.sid` cookie (step 1).

## Step 1: Copy your Wanderlog cookie

The `connect.sid` cookie gives full access to your Wanderlog account, so treat
it like a password. Keep it out of git, issue reports and logs, and store it
only in your MCP client's config. The server sends it to wanderlog.com and
nowhere else.

In Chrome or Edge:

1. Sign in to [Wanderlog](https://wanderlog.com/).
2. Open DevTools with `F12` (`Option` + `Command` + `I` on macOS).
3. On the **Application** tab, open **Storage** > **Cookies** >
   `https://wanderlog.com`.
4. Copy the full value of `connect.sid`. It usually starts with `s%3A`.

In Firefox the cookie is under the **Storage** tab, in **Cookies** >
`https://wanderlog.com`.

You won't find it in `document.cookie`, because Wanderlog marks the cookie
`HttpOnly`. DevTools still shows it.

Copy a fresh value whenever you sign out of Wanderlog or change your password.

## Step 2: Build the server

The package isn't on npm yet, so build it from this repository:

```bash
git clone https://github.com/MityaChang/Wanderlog-MCP.git
cd Wanderlog-MCP
npm install
npm run build
```

The server is now at `dist/index.js`. In the configs below, replace
`/absolute/path/to/Wanderlog-MCP` with where you cloned it.

## Step 3: Add it to your MCP client

### Claude Code

```bash
claude mcp add wanderlog-itinerary-mcp node \
	/absolute/path/to/Wanderlog-MCP/dist/index.js \
	--env WANDERLOG_COOKIE="s%3A...your value here..."
```

### Claude Desktop

Edit `claude_desktop_config.json`. On macOS it's at:

```text
~/Library/Application Support/Claude/claude_desktop_config.json
```

```json
{
  "mcpServers": {
    "wanderlog": {
      "command": "node",
      "args": ["/absolute/path/to/Wanderlog-MCP/dist/index.js"],
      "env": {
        "WANDERLOG_COOKIE": "s%3A...your value here..."
      }
    }
  }
}
```

Restart Claude Desktop after saving.

### VS Code

Create or edit `.vscode/mcp.json` in your workspace:

```json
{
  "servers": {
    "wanderlog": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/Wanderlog-MCP/dist/index.js"],
      "env": {
        "WANDERLOG_COOKIE": "s%3A...your value here..."
      }
    }
  }
}
```

### Cursor

Edit `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "wanderlog": {
      "command": "node",
      "args": ["/absolute/path/to/Wanderlog-MCP/dist/index.js"],
      "env": {
        "WANDERLOG_COOKIE": "s%3A...your value here..."
      }
    }
  }
}
```

### Codex

Edit `~/.codex/config.toml`:

```toml
[mcp_servers.wanderlog]
command = "node"
args = ["/absolute/path/to/Wanderlog-MCP/dist/index.js"]

[mcp_servers.wanderlog.env]
WANDERLOG_COOKIE = "s%3A...your value here..."
```

## Step 4: Check it works

Ask your assistant:

```text
What Wanderlog trips do I have?
```

It should call `wanderlog_list_trips` and list your trips, or say you have
none.

## What you can ask

```text
Plan three days in Lisbon from 2027-06-01 and put it in a new Wanderlog trip.
```

```text
Add the Louvre to day 2 of my Paris trip, then sort day 2 by start time.
```

```text
Is the Musée d'Orsay open on Mondays?
```

```text
How long does it take to get between the stops on day 3?
```

```text
Find hotels in Kyoto for 12–15 April under 200 a night with free cancellation.
```

```text
I paid 45 for dinner at Ichiran. Add it to my Tokyo budget. How much is left?
```

```text
Move the ramen shop from day 1 to my "Food" list.
```

```text
I'm on SQ 634 on 1 April, then the shinkansen to Kyoto on the 3rd. Add both.
```

```text
Add Senso-ji to my Tokyo journal for 1 April at 7:30: "Went before the crowds."
```

## Tools

The assistant picks these for you. The table is here so you know what it can
do.

### Trips and days

| Tool | What it does |
| --- | --- |
| `wanderlog_list_trips` | Lists the trips in your account with their keys and dates. |
| `wanderlog_get_trip` | Reads a trip, or one day of it, with places, notes and lists. |
| `wanderlog_get_day_route` | Lists a day's stops with travel times and Google Maps directions. |
| `wanderlog_get_trip_url` | Gives you a shareable link to the trip. |
| `wanderlog_get_trip_forwarding_email` | Gives the address that imports forwarded booking emails into the trip. |
| `wanderlog_create_trip` | Creates an empty trip for a destination and dates. |
| `wanderlog_update_trip_dates` | Changes the trip dates, adding or removing days. |
| `wanderlog_rename_day` | Sets a day's heading. |
| `wanderlog_sort_day` | Sorts a day's stops by start time. |

### Finding places and hotels

| Tool | What it does |
| --- | --- |
| `wanderlog_search_places` | Finds real places near a point. |
| `wanderlog_get_place_details` | Address, rating, opening hours, website and phone for a place. |
| `wanderlog_search_hotels` | Compares hotel prices, ratings and free cancellation for your dates. |
| `wanderlog_search_guides` | Finds public Wanderlog guides for a destination. |
| `wanderlog_get_guide` | Reads one of those guides. |

### Editing the itinerary

| Tool | What it does |
| --- | --- |
| `wanderlog_add_place` | Adds a real place, with its map pin and photos, to a day or list. |
| `wanderlog_add_hotel` | Adds a hotel with check-in and check-out dates. |
| `wanderlog_add_note` | Adds a note to a day or list. Bold, italic, links and lists are kept. |
| `wanderlog_add_checklist` | Adds a checklist to a day or list. |
| `wanderlog_update_checklist` | Ticks, unticks, adds, removes or renames checklist items. |
| `wanderlog_annotate_place` | Sets a place's note or start and end times. |
| `wanderlog_edit_note` | Replaces text in a note. |
| `wanderlog_move_place` | Moves a place to another day or list, or to a new position. |
| `wanderlog_remove_item` | Removes a place, hotel, note or checklist. |
| `wanderlog_add_section` | Adds a custom list such as "Food" or "Rainy day". |
| `wanderlog_update_section` | Renames a custom list. |
| `wanderlog_reorder_section` | Moves a custom list up or down. |
| `wanderlog_delete_section` | Deletes a custom list and everything in it. |

### Flights, trains and rental cars

These go in the same reservation sections the Wanderlog app uses.

| Tool | What it does |
| --- | --- |
| `wanderlog_add_flight` | Adds a flight; Wanderlog fills in the airports and times from the flight number. |
| `wanderlog_add_transit` | Adds a train, bus or ferry between two places. |
| `wanderlog_add_rental_car` | Adds a rental car with pick-up and drop-off places and dates. |

### Budget

| Tool | What it does |
| --- | --- |
| `wanderlog_add_expense` | Records an expense you paid, optionally linked to a place. |
| `wanderlog_list_expenses` | Lists expenses with totals by category and how much budget is left. |
| `wanderlog_edit_expense` | Changes an expense's amount, category, date or linked place. |
| `wanderlog_remove_expense` | Deletes an expense. |
| `wanderlog_set_budget` | Sets the trip's total budget. |

### Journal

The journal is the trip's travelogue: places you actually visited, with dates
and notes. It is separate from the itinerary.

| Tool | What it does |
| --- | --- |
| `wanderlog_list_journal` | Lists the journal stops in date order. |
| `wanderlog_add_journal_stop` | Adds a visited place with a date, time and notes. |
| `wanderlog_edit_journal_stop` | Changes a stop's title, date, time or notes. |
| `wanderlog_remove_journal_stop` | Deletes a stop. |

When a reference such as "the Louvre" or "the note about tickets" matches more
than one thing, the tool lists the matches and changes nothing. You can then
say which one you mean, for example "the 2nd Louvre" or "the Louvre on day 2".

## How writes work

Write tools edit your trip live, through the same connection the Wanderlog
website uses, so the changes show up straight away in the app.

- Writes to one trip happen one at a time, each based on the latest version of
  the trip.
- Tools that delete or overwrite something are marked as destructive. Clients
  that ask before running such tools will ask you first.
- If Wanderlog doesn't confirm a change within 15 seconds, the tool tells you
  it may or may not have been saved. Check with `wanderlog_get_trip` before
  trying again.
- Expenses you add are paid by you. Splitting with other travellers isn't
  supported.

## Troubleshooting

### The server says `Set WANDERLOG_COOKIE`

Your MCP client didn't pass the cookie to the server. Check the `env` section
of your client config, then restart the client.

### The server says the cookie doesn't look like a `connect.sid` value

Copy the whole `connect.sid` value from DevTools. It usually starts with
`s%3A`. `document.cookie` won't have it.

### A tool says `Wanderlog rejected the session`

Your Wanderlog session has expired. Sign in again, copy a fresh `connect.sid`,
update your client config and restart the client. Other request failures can
mean Wanderlog changed its private API.

### Running `node dist/index.js` in a terminal seems to hang

That's expected. The server waits for an MCP client to talk to it over stdin.
Start it from your MCP client instead.

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
```

`npm test` runs the unit and fixture tests. They don't touch Wanderlog. GitHub Actions runs
typecheck, tests and build on Node 22, 24 and 26 for every pull request.

The integration tests do. They need a valid cookie and only run when you ask
for them:

```bash
RUN_WANDERLOG_INTEGRATION=1 WANDERLOG_COOKIE='s%3A...' npm run test:integration
```

The ShareDB smoke test renames a day heading, so run it only against a
throwaway trip:

```bash
RUN_WANDERLOG_INTEGRATION=1 \
WANDERLOG_COOKIE='s%3A...' \
WANDERLOG_TRIP_KEY='trip-key' \
npm run test:integration -- tests/integration/sharedb-smoke.test.ts
```

You can choose the day with `WANDERLOG_SMOKE_DAY` (for example `day 1` or
`2026-04-02`) and the new heading with `WANDERLOG_SMOKE_HEADING`.

Before publishing, check what goes into the package:

```bash
npm pack --dry-run
```

## License

MIT. See [LICENSE](LICENSE).
