import { appIcon } from "@/lib/brand/app-icon";

// Favicon (32) and the install icons the web app manifest points to (192, 512).
export function generateImageMetadata() {
  return [32, 192, 512].map((size) => ({ id: String(size), size: { width: size, height: size }, contentType: "image/png" }));
}

export default async function Icon({ id }: { id: Promise<string> }) {
  const size = Number(await id);
  return appIcon(size, size <= 32);
}
