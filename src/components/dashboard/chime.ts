// Two soft notes, made on the spot instead of loading a sound file.
let audio: AudioContext | undefined;

function context() {
  audio ??= new AudioContext();
  // Browsers keep sound off until the page has been touched once.
  if (audio.state === "suspended") void audio.resume();
  return audio;
}

/** Call from a click or key press, so that later chimes are allowed to play. */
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
