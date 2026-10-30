// A short buzz and a soft two-note chime when a check-in lands, so the student knows without reading the screen.
// Vibration works on Android only (iPhones ignore it). The chime is synthesised, so there's no audio file to load; it
// plays only after the student has tapped on the page, which every check-in path involves. Both fail silently.

let context: AudioContext | null = null;

function chime(notes: number[]) {
  const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Audio) return;
  context ??= new Audio();
  const audio = context;
  void audio.resume().catch(() => undefined);
  const start = audio.currentTime + 0.02;
  notes.forEach((frequency, index) => {
    const at = start + index * 0.12;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    // Quick fade in and a gentle tail, kept quiet: a confirmation, not an alarm.
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.12, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.4);
  });
}

export function checkInFeedback(result: "present" | "review") {
  try {
    navigator.vibrate?.(result === "present" ? [40, 60, 40] : [60]);
  } catch {}
  try {
    // Rising for "you're present"; a single lower note when the check-in went to the teacher's review.
    chime(result === "present" ? [784, 1175] : [587]);
  } catch {}
}
