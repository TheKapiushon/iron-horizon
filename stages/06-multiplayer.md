# Stage 06 — Multiplayer

**Scope:** PeerJS WebRTC rooms, host authority, snapshot sync, client state application, disconnect handling.
**Status:** 🟡 partial (structure complete, one functional gap + unverified two-client path)

## What exists in the code

- **`src/net/networkManager.js` (≈430 L)** — `NetworkManager` with `createRoom(customCode)`, `joinRoom(code)`, `broadcast()`, `sendStateSnapshot()`, `dispatchAction()`, `destroy()`, event emitter (`room_created`, `lobby_update`, `connected_to_host`, `snapshot`, `player_disconnected`, `host_disconnected`, `error`). Peer ids are `iron-hz-<CODE>`; codes are **5 characters** from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (collision → automatic retry with a new code). Up to 4 client connections, with a "Room is full" rejection.
- **Host loop — `src/main.js:**` simulation only runs when `networkManager.mode === 'host' || 'offline'`; the host broadcasts `gameState.getSnapshot()` every **50 ms (20 Hz)** guarded by `isMatchRunning`; inbound `state_snapshot` on a client calls `gameState.applySnapshot(snapshot, 0.4)` (lerp blend factor 0.4).
- **Client input path:** `networkManager.dispatchAction('control_input', activeCommand)` when `mode === 'client'`; the host applies it through the same `player_action` event used offline.
- **Disconnect:** `player_disconnected` → AI takes over that slot's vehicles (`P# DROPPED • AI CONTROLLING N VEHICLES`); `host_disconnected` → alert + `quitToMenu()`.
- **UI:** `src/ui/menuManager.js` multiplayer modal (Create Room / Join Room tabs, room code label, lobby slots, offline warning when `navigator.onLine` is false); `uiOverlay.setNetworkInfo('ONLINE 20Hz • ROOM: …')`.
- **Verification:** `scripts/test_stage6_multiplayer.js`, `test_browser_stage5c2.js` (legacy), plus the live check done here.

## Known issues in this area

1. **No client-side prediction/reconciliation.** Documented in `PROGRESS.md` §3 as a known bug: a joining client piloting in direct control gets its transforms overwritten by host snapshots, producing position snaps. This is the main reason the stage is marked 🟡 rather than 🟢.
2. **Dead code:** `this.snapshotTimer` is declared and cleared in `destroy()` but never assigned; snapshot pacing is actually done by the 50 ms gate in the main loop. Harmless today, misleading when read.
3. **Room code format drift:** `PROGRESS.md` §7 claims codes look like `IH-XXXX`; the code generates 5 bare characters and prefixes the *peer id* with `iron-hz-`.
4. Signaling depends on the public PeerJS broker; with no network the modal shows the offline warning and there is no LAN/manual-signaling fallback.
5. Snapshots are whole-world (`getSnapshot()`), not delta-compressed — fine at 20 Hz with a handful of units, not proven under load.
6. **Not verified in this environment:** a host/client two-tab match, reconnect, room-full rejection and unauthorized-action handling were **not** exercised during onboarding; the claim "multiplayer works" rests on the stage history plus static reading of the code.
7. `src/net/.gitkeep` sits beside the only real network file — leftover from scaffolding.

## Running log

- **2026-12-01 — Onboarding.** Verified statically: room creation/join, 5-char codes, 20 Hz host snapshot gate in `src/main.js`, `applySnapshot(…, 0.4)` on clients, AI takeover on disconnect. Confirmed PeerJS initializes at boot ("Stage 6 Multiplayer (PeerJS WebRTC 20Hz) initialized successfully") with no console error. Two-client behaviour not tested here; left 🟡.
