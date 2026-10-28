import { appIcon } from "@/lib/brand/app-icon";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// The icon iPhones use when CollegeBox is added to the Home Screen.
export default function AppleIcon() {
  return appIcon(180);
}
