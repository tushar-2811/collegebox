import { BLE_SLOT_SECONDS, BLE_UUID_PREFIX } from "@/lib/domain/bluetooth-proximity";
import { decryptSecret } from "@/lib/security/location";
import type { AttendanceSessionDocument } from "@/lib/db/models";

// What the teacher's phone needs to broadcast a Bluetooth session. Only ever sent to the teacher who started it.
export function bluetoothBroadcast(session: Pick<AttendanceSessionDocument, "locationMode" | "bluetoothKey">) {
  if (session.locationMode !== "BLUETOOTH" || !session.bluetoothKey) return undefined;
  return { key: decryptSecret(session.bluetoothKey), slotSeconds: BLE_SLOT_SECONDS, uuidPrefix: BLE_UUID_PREFIX };
}

// The session's broadcast key, for checking what students' phones heard.
export function bluetoothKeyOf(session: Pick<AttendanceSessionDocument, "locationMode" | "bluetoothKey">) {
  return session.locationMode === "BLUETOOTH" && session.bluetoothKey ? decryptSecret(session.bluetoothKey) : null;
}
