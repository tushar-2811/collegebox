import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";

// Bluetooth proximity for attendance sessions started from the CollegeBox mobile app.
//
// When a teacher starts a Bluetooth session the server makes a random 32-byte key for it and gives it only to that
// teacher's phone. The phone broadcasts a 128-bit Bluetooth service UUID that changes every SLOT_SECONDS: a fixed
// 4-byte CollegeBox prefix (so student phones can pick it out among other devices) followed by the first 12 bytes of
// HMAC-SHA256(key, "collegebox-ble:<slot>"). Student phones scan, and send the CollegeBox UUIDs they heard. The server
// recomputes the UUIDs for the last few slots and accepts a match: the student was within Bluetooth range of the
// teacher's phone moments ago. A UUID copied from someone in the room stops being accepted within about 40 seconds.
//
// The mobile app implements the same calculation; the test vector in bluetooth-proximity.test.ts must match the app's.

export const BLE_SLOT_SECONDS = 10;
export const BLE_UUID_PREFIX = "c0b1e9e5";
// Slots accepted either side of now: a few back for scan time and slow networks, one ahead for clock drift.
const SLOTS_BACK = 3;
const SLOTS_AHEAD = 1;
// Weaker than this is almost certainly not in the same room (typical classroom readings are -55 to -85 dBm).
export const BLE_MIN_RSSI = -95;

export const bluetoothSightingsSchema = z.object({
  sightings: z.array(z.object({
    uuid: z.string().trim().max(40),
    rssi: z.number().int().min(-127).max(20),
  })).min(1).max(40),
});
export type BluetoothSightings = z.infer<typeof bluetoothSightingsSchema>;

export function newBluetoothKey() {
  return randomBytes(32).toString("base64");
}

export function bleSlot(atMs: number) {
  return Math.floor(atMs / (BLE_SLOT_SECONDS * 1000));
}

const compact = (uuid: string) => uuid.toLowerCase().replace(/-/g, "");

// The UUID the teacher's phone broadcasts during one slot, in the usual 8-4-4-4-12 form.
export function bleUuidForSlot(keyBase64: string, slot: number) {
  const token = createHmac("sha256", Buffer.from(keyBase64, "base64")).update(`collegebox-ble:${slot}`).digest("hex").slice(0, 24);
  const hex = BLE_UUID_PREFIX + token;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export type ProximityResult = { matched: true; rssi: number; slot: number } | { matched: false; reason: "no_collegebox_signal" | "wrong_or_old_signal" | "too_far" };

// Whether any of the student's sightings is this session's broadcast from the last few slots, close enough.
export function matchBluetoothSightings(keyBase64: string, input: BluetoothSightings, now = Date.now()): ProximityResult {
  const heard = input.sightings.map((sighting) => ({ uuid: compact(sighting.uuid), rssi: sighting.rssi })).filter((sighting) => /^[0-9a-f]{32}$/.test(sighting.uuid) && sighting.uuid.startsWith(BLE_UUID_PREFIX));
  if (!heard.length) return { matched: false, reason: "no_collegebox_signal" };
  const current = bleSlot(now);
  const expected = new Map<string, number>();
  for (let slot = current - SLOTS_BACK; slot <= current + SLOTS_AHEAD; slot += 1) expected.set(compact(bleUuidForSlot(keyBase64, slot)), slot);
  const matches = heard.filter((sighting) => expected.has(sighting.uuid));
  if (!matches.length) return { matched: false, reason: "wrong_or_old_signal" };
  const best = matches.reduce((strongest, sighting) => (sighting.rssi > strongest.rssi ? sighting : strongest));
  if (best.rssi < BLE_MIN_RSSI) return { matched: false, reason: "too_far" };
  return { matched: true, rssi: best.rssi, slot: expected.get(best.uuid)! };
}
