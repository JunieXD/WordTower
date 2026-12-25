import { keep, kept } from "./kept.ts";

// The sounds of the fight, made on the spot as the machines of the time did: plain waves that
// slide from one pitch to another, and noise. Off until someone turns them on: many learn where
// others are quiet.
const KEY = "sound";

type Note = {
  wave: "square" | "triangle" | "sawtooth" | "noise";
  // Pitches, in hertz; those of noise, of what is let through of it.
  from: number;
  to: number;
  // Seconds after the start, and how many it lasts.
  at: number;
  lasts: number;
  loud: number;
};

const tune = (wave: Note["wave"], pitches: number[], step: number, loud: number): Note[] =>
  pitches.map((pitch, i) => ({
    wave,
    from: pitch,
    to: pitch,
    at: i * step,
    lasts: i === pitches.length - 1 ? step * 3 : step,
    loud,
  }));

const SOUNDS = {
  hit: [
    { wave: "noise", from: 2400, to: 500, at: 0, lasts: 0.09, loud: 0.5 },
    { wave: "square", from: 300, to: 110, at: 0, lasts: 0.1, loud: 0.16 },
  ],
  crit: [
    { wave: "noise", from: 5000, to: 400, at: 0, lasts: 0.2, loud: 0.6 },
    { wave: "square", from: 880, to: 110, at: 0, lasts: 0.22, loud: 0.2 },
  ],
  hurt: [
    { wave: "sawtooth", from: 200, to: 70, at: 0, lasts: 0.2, loud: 0.22 },
    { wave: "noise", from: 900, to: 200, at: 0, lasts: 0.14, loud: 0.4 },
  ],
  harm: [
    { wave: "noise", from: 700, to: 150, at: 0, lasts: 0.25, loud: 0.3 },
    { wave: "triangle", from: 260, to: 90, at: 0, lasts: 0.25, loud: 0.3 },
  ],
  skill: tune("square", [392, 587, 784], 0.05, 0.12),
  heal: tune("triangle", [523, 784], 0.08, 0.3),
  guard: tune("sawtooth", [131, 123, 131, 98], 0.12, 0.14),
  coin: tune("square", [880, 1175], 0.07, 0.12),
  climb: tune("square", [262, 330, 392, 523, 659], 0.09, 0.12),
  level: tune("square", [523, 659, 784, 1047], 0.08, 0.12),
  fall: tune("triangle", [392, 370, 349, 262], 0.16, 0.35),
} satisfies Record<string, Note[]>;

let on = kept(KEY) === "on";
let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

export const soundIsOn = () => on;

export function turnSound(value: boolean) {
  on = value;
  keep(KEY, value ? "on" : "off");
  if (value) sound("coin");
}

function noiseOf(audio: AudioContext) {
  if (noise) return noise;
  noise = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return noise;
}

export function sound(name: keyof typeof SOUNDS) {
  if (!on) return;
  context ??= new AudioContext();
  const audio = context;
  // Browsers keep it asleep until the first press.
  void audio.resume();
  for (const { wave, from, to, at, lasts, loud } of SOUNDS[name]) {
    const start = audio.currentTime + at;
    const end = start + lasts;
    const volume = new GainNode(audio, { gain: loud });
    volume.gain.setValueAtTime(loud, start);
    volume.gain.exponentialRampToValueAtTime(0.001, end);
    volume.connect(audio.destination);
    if (wave === "noise") {
      const source = new AudioBufferSourceNode(audio, { buffer: noiseOf(audio) });
      const filter = new BiquadFilterNode(audio, { type: "lowpass" });
      filter.frequency.setValueAtTime(from, start);
      filter.frequency.exponentialRampToValueAtTime(to, end);
      source.connect(filter).connect(volume);
      source.start(start);
      source.stop(end);
    } else {
      const source = new OscillatorNode(audio, { type: wave });
      source.frequency.setValueAtTime(from, start);
      source.frequency.exponentialRampToValueAtTime(to, end);
      source.connect(volume);
      source.start(start);
      source.stop(end);
    }
  }
}
