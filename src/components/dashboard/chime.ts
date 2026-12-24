// Two soft notes, made on the spot instead of loading a sound file.
let audio: AudioContext | undefined;

function context() {
  audio ??= new AudioContext();
  // Browsers keep sound off until the page has been touched once, and an iPhone again after every lock.
  if (audio.state !== "running") audio.resume().catch(() => {});
  return audio;
}

/** Call on every touch or key press, so that later chimes may play. A phone takes the permission back when it was locked. */
export function allowSound() {
  try {
    context();
  } catch {}
}

export function chime() {
  try {
    const a = context();
    [784, 1175].forEach((frequency, i) => {
      const at = a.currentTime + 0.02 + i * 0.16;
      const tone = a.createOscillator();
      const volume = a.createGain();
      tone.type = "triangle";
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.35, at + 0.015);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.7);
      tone.connect(volume).connect(a.destination);
      tone.start(at);
      tone.stop(at + 0.75);
    });
  } catch {}
}
