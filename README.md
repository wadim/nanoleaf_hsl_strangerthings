# Nanoleaf Holiday String Lights – Stranger Things (Dynamic Theme)

Dynamic **Stranger Things–inspired** theme for **Nanoleaf Holiday String Lights** using Nanoleaf’s `extControl` (UDP frame streaming).

## What it does

- Multicolor “Stranger Things lights” base with subtle per-LED movement
- A single moving **Presence** that wanders between random spots on a chosen tree level
- A strong “halo” (local dimming) around Presence for contrast
- Lightning strikes at random intervals (configurable)

## Requirements

- Node.js 18+ (uses built-in `fetch`)
- Nanoleaf Holiday String Lights on the same network
- Nanoleaf auth token for the device

## Configure

Configuration is done via environment variables.

Start by copying the example file:

```bash
cp .env.example .env
```

Then fill in your Nanoleaf token.

The script reads these variables:

- `NANOLEAF_AUTH_TOKEN` (required): Nanoleaf auth token
- `NANOLEAF_HOST` (optional): Nanoleaf device IP
- `NANOLEAF_HTTP_PORT` (optional): typically `16021`
- `NANOLEAF_UDP_PORT` (optional): typically `60222`
- `NANOLEAF_LED_COUNT` (optional): number of LEDs on your string

Theme knobs:

- `BASE_LEVEL` (optional): overall base brightness
- `LIGHTNING_MIN_MS` / `LIGHTNING_MAX_MS` (optional): shortest and longest time between lightning strikes (default 5 to 10 minutes)

## Run

```bash
pnpm start
```

To run on a server/CI where environment variables are provided by the process manager (and you do not want to load a local `.env` file):

```bash
NANOLEAF_AUTH_TOKEN=your_token_here pnpm run start:cli
```

Stop with `Ctrl+C`.

## Useful knobs

In `index.mjs`:

- `LIGHTNING_MIN_MS` / `LIGHTNING_MAX_MS`: lightning cadence
- `BASE_LEVEL`: overall base brightness
- `PRESENCE_LEVEL`: selects which `LEVELS` segment Presence uses

---
