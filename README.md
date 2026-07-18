# Shellshock Roulette

A free, dark multiplayer browser game of luck, strategy, and betrayal for **2–5 players**, inspired by Russian roulette and Buckshot Roulette. One shotgun, a hidden mix of live and blank shells, ten item cards, a grudge system that punishes mindless revenge — and friends you shouldn't trust.

Installable as a PWA. No accounts, no downloads for your friends: share a 4-letter room code and play.

## How it plays

- Each magazine's live/blank count is revealed **once** in a big load-in animation, then hidden — count the shells in your head.
- On your turn: use item cards, trade, then **shoot yourself or anyone else**.
  - Shoot yourself + blank → **you go again**.
  - Shoot someone else + blank → **the gun passes to them**.
  - Live shell → target loses a life; gun moves to the next seat.
- Shooting someone marks a **grudge**. If they reflex-shoot you straight back, their shot is *flat* (no bonuses, weaker next draw). If they hold their nerve, they bank a **grudge token** — bank **4** to redeem any card of your choice, and they're tradeable.
- You draw **3 cards** each round, hold up to **6**, and every hand is face-up — tap any card to read what it does.
- 10 items: Magnifying Glass, Bandage, Ejector, Handcuffs, Saw, Steal, Phone, Shell Swap, Double Barrel, and **Don't Do That** — a reaction card that cancels any other card, live at the table. Every hand is **face-up** (Buckshot-style): you always see what everyone is holding.
- Last one standing wins. One tap to rematch.

## Repository layout

```
packages/
  shared/   types, constants, zod socket contracts
  engine/   pure deterministic game rules (48 unit tests + balance simulator)
  server/   Node.js + Socket.IO authoritative server (rooms, timers, reconnect)
  client/   Vite + React + GSAP PWA client (WebAudio synth SFX, no assets)
```

The server is authoritative: clients only ever receive per-player **redacted views**, so hidden information (shell order, private peeks) cannot leak, and no client can act out of turn. Hands are deliberately public.

## Run locally

```bash
npm install
npm run dev:server   # game server on :8080
npm run dev:client   # client on http://localhost:5173
```

Open two browser windows (one normal, one incognito for a second player), create a table, join with the code, play.

## Tests & balance

```bash
npm test             # engine unit tests + server socket integration tests
npm run simulate     # balance simulator: 2000 matches per player count
npm run simulate -- 6000   # bigger sample
```

The simulator plays heuristic agents that only see their own redacted view and asserts: seat win-rate skew ≤ 5pp, sane match lengths, and clean termination.

## Deploy (free)

**One service on Render**: the `Dockerfile` builds the client and the server serves it, so the whole game lives at a single URL. The repo has a `render.yaml` blueprint — on Render: New → Blueprint → point at this repo (or use a `https://render.com/deploy?repo=<repo-url>` link). Free instances sleep when idle; the first visitor waits ~a minute while it wakes.

The client connects to its own origin by default, so no env vars are required.

**Optional split deploy** (faster static loads): deploy `packages/client` to Netlify (`netlify.toml` included) with `VITE_SERVER_URL=https://<your-render-service>.onrender.com` in the site settings, and lock CORS with `CLIENT_ORIGIN=https://<your-netlify-site>` on the server.

## Configuration

| Env var | Where | Default | Purpose |
|---|---|---|---|
| `PORT` | server | `8080` | HTTP/WebSocket port |
| `CLIENT_ORIGIN` | server | `*` | Allowed CORS origin(s), comma-separated |
| `TURN_TIMEOUT_MS` | server | `30000` | Turn timer (timeout = forced self-shot) |
| `REACTION_WINDOW_MS` | server | `4000` | "Don't Do That" reaction window |
| `VITE_SERVER_URL` | client | `http://localhost:8080` | Server URL baked at build time |
