"use client";

import { useEffect } from "react";
import { warmUpLocation } from "@/lib/location/warm-up";

// On the teacher's home screen: reads the location in the background (only if already allowed), so "Start
// attendance" opens with the classroom location ready.
export function LocationWarmUp() {
  useEffect(() => { void warmUpLocation(); }, []);
  return null;
}
