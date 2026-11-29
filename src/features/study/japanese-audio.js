import { useEffect, useRef, useState } from "react";

const upstream = "https://raw.githubusercontent.com/zenryokukikai/zen-tts/16b12ff6a3eec71ab0bcc7054b5901f5ff3b25cc";
let modelPromise;

function loadModel() {
  modelPromise ??= import("zen-tts").then(async ({ ZenTts, ztmUrl }) => {
    const options = {
      model: ztmUrl("marine"),
      modelsUrl: `${upstream}/models`,
      cpuWasmUrl: `${upstream}/cpu/tts-cpu.wasm`,
    };
    try {
      return await ZenTts.load(options);
    } catch (error) {
      if (!navigator.gpu) throw error;
      return ZenTts.load({ ...options, backend: "cpu" });
    }
  }).catch((error) => {
    modelPromise = undefined;
    throw error;
  });
  return modelPromise;
}

export function useJapaneseAudio(enabled) {
  const [model, setModel] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("loading");
  const [playbackError, setPlaybackError] = useState("");
  const [generating, setGenerating] = useState(false);
  const context = useRef(null);
  const playback = useRef(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loadModel().then((loaded) => {
      if (!active) return;
      setModel(loaded);
      setStatus("ready");
    }).catch((error) => {
      if (!active) return;
      console.warn("ZEN-TTS", error);
      setStatus("error");
    });
    return () => { active = false; };
  }, [enabled, attempt]);

  useEffect(() => () => {
    playback.current?.stop();
    playback.current = null;
    const audioContext = context.current;
    context.current = null;
    if (audioContext) void audioContext.close();
  }, []);

  async function play(word, reading) {
    if (!model || busy.current) return;
    busy.current = true;
    setGenerating(true);
    setPlaybackError("");
    playback.current?.stop();
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      const audioContext = context.current ??= new AudioContext();
      await audioContext.resume();
      const kana = reading?.normalize("NFKC").trim();
      const text = kana && /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(kana) ? kana : word;
      const { audio, sampleRate } = await model.speak(text);
      if (context.current !== audioContext) return;
      const buffer = audioContext.createBuffer(1, audio.length, sampleRate);
      buffer.copyToChannel(audio, 0);
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContext.destination);
      source.onended = () => {
        if (playback.current === source) playback.current = null;
        source.disconnect();
      };
      source.start();
      playback.current = source;
    } catch (error) {
      console.warn("ZEN-TTS", error);
      setPlaybackError("Não foi possível reproduzir a pronúncia.");
    } finally {
      busy.current = false;
      setGenerating(false);
    }
  }

  function retry() {
    setStatus("loading");
    setAttempt((value) => value + 1);
  }

  return { status, playbackError, generating, play, retry };
}

export function JapaneseAudioButton({ word, reading, audio }) {
  const label = `Ouvir pronúncia de ${word}`;
  return (
    <button
      type="button"
      className="gengo-pronunciation"
      aria-label={label}
      title={label}
      disabled={audio.status !== "ready" || audio.generating}
      onClick={() => void audio.play(word, reading)}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4V5Zm4 4a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12" />
      </svg>
    </button>
  );
}
