import dgram from "node:dgram";

/* =========================
 * CONFIG
 * ========================= */

const HOST = process.env.NANOLEAF_HOST ?? "10.0.0.134";
const HTTP_PORT = Number(process.env.NANOLEAF_HTTP_PORT ?? 16021);
const UDP_PORT = Number(process.env.NANOLEAF_UDP_PORT ?? 60222);
const AUTH_TOKEN = process.env.NANOLEAF_AUTH_TOKEN;

if (!AUTH_TOKEN) {
  console.error("NANOLEAF_AUTH_TOKEN environment variable is required");
  console.error(
    "Please set it like: NANOLEAF_AUTH_TOKEN=your_token_here pnpm start",
  );
  process.exit(1);
}

const LED_COUNT = Number(process.env.NANOLEAF_LED_COUNT ?? 250);

// timing
const FPS_MS = 100; // 10 fps
const TRANSITION_DS = 1; // 100ms
const LIGHTNING_MIN_MS = Number(process.env.LIGHTNING_MIN_MS ?? 5 * 60 * 1000); // 5 minutes
const LIGHTNING_MAX_MS = Number(process.env.LIGHTNING_MAX_MS ?? 10 * 60 * 1000); // 10 minutes
const BASE_LEVEL = Number(process.env.BASE_LEVEL ?? 1);

// Get random lightning interval between min and max
function getRandomLightningInterval() {
  return LIGHTNING_MIN_MS + Math.random() * (LIGHTNING_MAX_MS - LIGHTNING_MIN_MS);
}

const PRESENCE_LEVEL = 2;
const LEVELS = [
  [0, 67], // red
  [68, 122], // green
  [123, 174], // blue
  [195, 224], // yellow
  [225, 249], // purple
];

// physical orientation
const FLIPPED = true;

/* =========================
 * HELPERS
 * ========================= */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

function log(...a) {
  console.log(new Date().toISOString(), "-", ...a);
}

/* =========================
 * HTTP
 * ========================= */

const BASE = `http://${HOST}:${HTTP_PORT}/api/v1/${AUTH_TOKEN}`;

async function put(path, payload) {
  const res = await fetch(`${BASE}${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${t}`);
  }
}

/* =========================
 * UDP FRAME
 * ========================= */

function buildFrame(entries) {
  const buf = Buffer.alloc(2 + entries.length * 8);
  let o = 0;

  buf.writeUInt16BE(entries.length, o);
  o += 2;

  for (const e of entries) {
    buf.writeUInt16BE(e.id, o);
    o += 2;
    buf.writeUInt8(e.r, o++);
    buf.writeUInt8(e.g, o++);
    buf.writeUInt8(e.b, o++);
    buf.writeUInt8(e.w ?? 0, o++);
    buf.writeUInt16BE(TRANSITION_DS, o);
    o += 2;
  }
  return buf;
}

/* =========================
 * COLOR PALETTES
 * ========================= */

function baseStrangerColor(i, intensity) {
  const palette = [
    { r: 255, g: 20, b: 20 },
    { r: 255, g: 140, b: 10 },
    { r: 40, g: 255, b: 60 },
    { r: 30, g: 140, b: 255 },
    { r: 220, g: 40, b: 255 },
  ];
  const idx = Math.floor(noise(i, 0) * palette.length);
  const c = palette[idx];
  const k = Math.pow(intensity, 0.7) * 1.15;
  return {
    r: clamp(c.r * k),
    g: clamp(c.g * k),
    b: clamp(c.b * k),
    w: 0,
  };
}

function presenceColor(intensity) {
  return {
    r: clamp(200 + 55 * intensity),
    g: clamp(170 + 85 * intensity),
    b: clamp(80 + 175 * intensity),
    w: 0,
  };
}

/* =========================
 * NOISE
 * ========================= */

function noise(i, t) {
  const x = Math.sin(i * 12.9898 + t * 1.7) * 43758.5453;
  return x - Math.floor(x);
}

/* =========================
 * MAIN ENGINE
 * ========================= */

async function main() {
  log("Stranger Things – Cinematic Tree starting");

  await put("/effects", {
    write: {
      command: "display",
      animType: "extControl",
      extControlVersion: "v2",
    },
  });

  const sock = dgram.createSocket("udp4");
  await new Promise((r) => sock.bind(0, r));

  let frame = 0;

  let presence = {
    frac: Math.random(),
    targetFrac: Math.random(),
    speed: 0.01 + Math.random() * 0.02, // random speed for variety
  };

  // GLOBAL LIGHTNING STATE
  let lightning = null;
  // lightning = { phase, flashes[], burn }

  let lastLightningAt = Date.now();
  let nextLightningInterval = getRandomLightningInterval();

  while (true) {
    frame++;
    const t = frame / 10;

    const base = new Array(LED_COUNT);

    /* ===== Base Upside Down breathing ===== */
    for (let i = 0; i < LED_COUNT; i++) {
      let y = i / (LED_COUNT - 1);
      if (FLIPPED) y = 1 - y;

      const phase = noise(i, 0) * Math.PI * 2;
      const speed = 0.05 + 0.18 * noise(i, 1000);
      const pulse = 0.75 + 0.25 * Math.sin(t * speed + phase);
      const delicate = 0.92 + 0.08 * noise(i, t * 1.3);

      const phase2 = noise(i, 2000) * Math.PI * 2;
      const speed2 = 0.015 + 0.05 * noise(i, 3000);
      const drift = 0.65 + 0.35 * Math.sin(t * speed2 + phase2);

      const depth = 0.88 + 0.12 * (1 - y);
      base[i] = baseStrangerColor(
        i,
        BASE_LEVEL * depth * pulse * delicate * drift,
      );
    }

    /* ===== Presence ===== */
    if (presence) {
      // Move toward random target position
      const diff = presence.targetFrac - presence.frac;
      if (Math.abs(diff) < 0.02) {
        // Reached target, pick a new random target
        presence.targetFrac = Math.random();
        presence.speed = 0.01 + Math.random() * 0.02; // vary speed each time
      } else {
        // Move toward target
        presence.frac += Math.sign(diff) * presence.speed;
        presence.frac = Math.max(0, Math.min(1, presence.frac));
      }

      const coreRadius = 8;
      const haloRadius = 34;

      const li = Math.max(0, Math.min(LEVELS.length - 1, PRESENCE_LEVEL | 0));
      const weight = 1.0;
      if (weight > 0.05) {
        const [start, end] = LEVELS[li];
        const len = Math.max(1, (end - start + 1) | 0);
        const center = start + Math.round(presence.frac * (len - 1));

        for (let i = start; i <= end; i++) {
          const d = Math.abs(i - center);

          if (d < haloRadius) {
            const halo = Math.exp(-d * 0.11) * weight;
            const dim = Math.pow(Math.max(0, 1 - 0.995 * halo), 4);
            base[i] = {
              r: clamp(base[i].r * dim),
              g: clamp(base[i].g * dim),
              b: clamp(base[i].b * dim),
              w: 0,
            };
          }

          if (d < coreRadius) {
            const strength = Math.min(1, Math.exp(-d * 0.35) * 1.2) * weight;
            base[i] = presenceColor(strength);
          }
        }
      }
    }

    /* ===== Demogorgon spike ===== */

    /* ===== Gate ===== */

    /* ===== GLOBAL LIGHTNING ===== */
    const now = Date.now();
    if (!lightning && now - lastLightningAt >= nextLightningInterval) {
      lightning = {
        phase: 0,
        flashes: [
          0,
          1 + Math.floor(Math.random() * 2),
          4 + Math.floor(Math.random() * 3),
        ],
        burn: 1.0,
      };
      lastLightningAt = now;
      nextLightningInterval = getRandomLightningInterval();
      log(`⚡ GLOBAL LIGHTNING STRIKE (next in ${(nextLightningInterval / 60000).toFixed(1)} min)`);
    }

    if (lightning) {
      const isFlash = lightning.flashes.includes(lightning.phase);

      for (let i = 0; i < LED_COUNT; i++) {
        if (isFlash) {
          base[i] = {
            r: 255,
            g: clamp(10 + Math.random() * 25),
            b: clamp(0 + Math.random() * 10),
            w: 0,
          };
        } else {
          base[i] = {
            r: clamp(140 * lightning.burn),
            g: 0,
            b: clamp(40 * lightning.burn),
            w: 0,
          };
        }
      }

      lightning.burn *= 0.65;
      lightning.phase++;

      if (lightning.phase > 10) lightning = null;
    }

    /* ===== SEND FRAME ===== */
    const entries = base.map((c, i) => ({
      id: i,
      r: c.r,
      g: c.g,
      b: c.b,
      w: 0,
    }));

    const buf = buildFrame(entries);

    await new Promise((res, rej) =>
      sock.send(buf, UDP_PORT, HOST, (err) => (err ? rej(err) : res())),
    );

    await sleep(FPS_MS);
  }
}

main().catch((e) => {
  log("FATAL", e);
  process.exit(1);
});
