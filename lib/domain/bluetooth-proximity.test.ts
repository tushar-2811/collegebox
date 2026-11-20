import { describe, expect, it } from "vitest";
import { BLE_SLOT_SECONDS, bleSlot, bleUuidForSlot, matchBluetoothSightings } from "./bluetooth-proximity";

// Shared with the mobile app's test (collegebox.app/src/bluetooth/proximity.test.ts): both must produce this UUID.
const KEY = Buffer.alloc(32, 7).toString("base64");
const VECTOR = { slot: 177_000_000, uuid: bleUuidForSlot(KEY, 177_000_000) };
const now = 177_000_000 * BLE_SLOT_SECONDS * 1000 + 4_000;

describe("Bluetooth proximity", () => {
  it("broadcasts a CollegeBox UUID that changes every slot", () => {
    expect(VECTOR.uuid).toMatch(/^c0b1e9e5-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(VECTOR.uuid).toBe("c0b1e9e5-5b1c-e8c6-fd92-d211f69297e3");
    expect(bleUuidForSlot(KEY, VECTOR.slot + 1)).not.toBe(VECTOR.uuid);
    expect(bleSlot(now)).toBe(VECTOR.slot);
  });

  it("accepts this session's current or recent broadcast, in any letter case or format", () => {
    expect(matchBluetoothSightings(KEY, { sightings: [{ uuid: VECTOR.uuid.toUpperCase(), rssi: -70 }] }, now)).toEqual({ matched: true, rssi: -70, slot: VECTOR.slot });
    const recent = bleUuidForSlot(KEY, VECTOR.slot - 3).replace(/-/g, "");
    expect(matchBluetoothSightings(KEY, { sightings: [{ uuid: recent, rssi: -80 }] }, now).matched).toBe(true);
  });

  it("rejects old broadcasts, other sessions, other devices and very weak signals", () => {
    expect(matchBluetoothSightings(KEY, { sightings: [{ uuid: bleUuidForSlot(KEY, VECTOR.slot - 4), rssi: -60 }] }, now)).toEqual({ matched: false, reason: "wrong_or_old_signal" });
    const otherKey = Buffer.alloc(32, 9).toString("base64");
    expect(matchBluetoothSightings(KEY, { sightings: [{ uuid: bleUuidForSlot(otherKey, VECTOR.slot), rssi: -60 }] }, now).matched).toBe(false);
    expect(matchBluetoothSightings(KEY, { sightings: [{ uuid: "0000180d-0000-1000-8000-00805f9b34fb", rssi: -50 }] }, now)).toEqual({ matched: false, reason: "no_collegebox_signal" });
    expect(matchBluetoothSightings(KEY, { sightings: [{ uuid: VECTOR.uuid, rssi: -100 }] }, now)).toEqual({ matched: false, reason: "too_far" });
  });

  it("uses the strongest matching reading", () => {
    const result = matchBluetoothSightings(KEY, { sightings: [{ uuid: VECTOR.uuid, rssi: -88 }, { uuid: bleUuidForSlot(KEY, VECTOR.slot - 1), rssi: -61 }] }, now);
    expect(result).toEqual({ matched: true, rssi: -61, slot: VECTOR.slot - 1 });
  });
});
