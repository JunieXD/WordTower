import { Icon } from "./icon.tsx";
import { toast } from "./toast.tsx";

// Browsers inside other apps often have no voices.
const speaks = "speechSynthesis" in globalThis;

function say(word: string) {
  const { speechSynthesis } = window;
  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(word);
  speech.lang = "en-US";
  speech.rate = 0.85;
  speech.addEventListener("error", ({ error }) => {
    // Those are when the next word cuts it short.
    if (error !== "canceled" && error !== "interrupted") toast("当前设备不支持英语朗读", "bad");
  });
  speechSynthesis.speak(speech);
}

// Reads a word out with the device's own English voice.
export function Say({ word }: { word: string }) {
  if (!speaks) return null;
  return (
    <button
      type="button"
      aria-label={`朗读 ${word}`}
      onClick={() => say(word)}
      className="relative -my-2 inline-grid size-10 place-items-center align-middle text-soft hover:text-link active:translate-y-(--u)"
    >
      <Icon name="sound" />
    </button>
  );
}
