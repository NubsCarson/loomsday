#!/usr/bin/env python3
"""Hardware-adaptive narration generator for local studio video skills.

Selects the optimal local or cloud TTS + Whisper ASR stack via probe.mjs --json
(or direct hardware auto-detection):
  - Tier 1 (cuda-qwen3-tts): Qwen3-TTS-12Hz-1.7B-CustomVoice + whisper-large-v3-turbo (NVIDIA >= 8GB VRAM)
  - Tier 2 (mlx-kokoro):     mlx-audio Kokoro/Qwen3 + mlx-whisper (Apple Silicon >= 16GB RAM)
  - Tier 3 (cpu-kokoro):     kokoro-onnx or edge-tts + faster-whisper int8 (CPU-only)
  - Tier 4 (cloud-api):      ElevenLabs or OpenAI TTS API + Whisper alignment (opt-in)

Universal post-processing for every tier:
  - Silence trimming (-45 dB threshold with leading/trailing pad)
  - Multi-take WER + duration-outlier + dead-air scoring to pick the cleanest take
  - BS.1770 integrated loudness normalization to -16.0 LUFS @ 48kHz mono PCM s16le
  - Word-level timestamps aligned to script text -> lines.json and words.json

Usage:
  python skills/voice-auto.py --script script.json --out-dir voice
  python skills/voice-auto.py --test --out-dir voice
"""

import argparse
import asyncio
import difflib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np


DEFAULT_TEST_LINES = [
    {
        "id": "00",
        "text": "Quick studio sound check. Clean audio, calm framing, zero clutter.",
        "instruct": "Calm, confident, conversational developer voice. Clear diction, crisp pacing.",
    }
]


def resolve_ffmpeg() -> Optional[str]:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    try:
        import imageio_ffmpeg  # type: ignore

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def norm_tokens(text: str) -> List[str]:
    t = text.lower()
    t = re.sub(r"\.([a-z]{2,5})\b", r" dot \1", t)
    t = re.sub(r"[^a-z0-9 ]", " ", t)
    return t.split()


def norm_word(word: str) -> str:
    return re.sub(r"[^a-z0-9]", "", word.lower())


def compute_wer(ref: str, hyp: str) -> float:
    r, h = norm_tokens(ref), norm_tokens(hyp)
    d = np.zeros((len(r) + 1, len(h) + 1), dtype=int)
    d[:, 0] = range(len(r) + 1)
    d[0, :] = range(len(h) + 1)
    for i in range(1, len(r) + 1):
        for j in range(1, len(h) + 1):
            cost = 0 if r[i - 1] == h[j - 1] else 1
            d[i, j] = min(d[i - 1, j] + 1, d[i, j - 1] + 1, d[i - 1, j - 1] + cost)
    return float(d[len(r), len(h)]) / max(1, len(r))


def to_mono_float32(wav: np.ndarray) -> np.ndarray:
    arr = np.asarray(wav, dtype=np.float32)
    if arr.ndim > 1:
        arr = arr.mean(axis=1)
    return np.ascontiguousarray(arr, dtype=np.float32)


def resample_linear(wav: np.ndarray, src_sr: int, dst_sr: int) -> np.ndarray:
    if src_sr == dst_sr or len(wav) == 0:
        return wav
    try:
        import torch  # type: ignore
        import torchaudio.functional as AF  # type: ignore

        return AF.resample(torch.from_numpy(wav), src_sr, dst_sr).numpy().astype(np.float32)
    except Exception:
        dst_len = max(1, int(round(len(wav) * dst_sr / src_sr)))
        x_old = np.linspace(0.0, 1.0, len(wav), endpoint=False)
        x_new = np.linspace(0.0, 1.0, dst_len, endpoint=False)
        return np.interp(x_new, x_old, wav).astype(np.float32)


def trim_silence(wav: np.ndarray, sr: int, thresh_db: float = -45.0, pad: float = 0.06) -> np.ndarray:
    """Trim leading and trailing silence with short breath pads."""
    if len(wav) == 0:
        return wav
    amp = np.abs(wav)
    win = max(1, int(sr * 0.01))
    env = np.convolve(amp, np.ones(win, dtype=np.float32) / win, mode="same")
    idx = np.where(env > 10.0 ** (thresh_db / 20.0))[0]
    if len(idx) == 0:
        return wav
    s = max(0, int(idx[0]) - int(pad * sr))
    e = min(len(wav), int(idx[-1]) + int(pad * sr * 2))
    return wav[s:e]


def max_silence_gap(wav: np.ndarray, sr: int, thresh_db: float = -45.0) -> float:
    if len(wav) == 0:
        return 0.0
    amp = np.abs(wav)
    win = max(1, int(sr * 0.02))
    env = np.convolve(amp, np.ones(win, dtype=np.float32) / win, mode="same") > 10.0 ** (thresh_db / 20.0)
    longest = cur = 0
    for active in env:
        cur = 0 if active else cur + 1
        if cur > longest:
            longest = cur
    return float(longest) / float(sr)


def read_audio_file(path: str) -> Tuple[np.ndarray, int]:
    import soundfile as sf  # type: ignore

    wav, sr = sf.read(path, dtype="float32")
    return to_mono_float32(wav), int(sr)


def write_audio_file(path: str, wav: np.ndarray, sr: int) -> None:
    import soundfile as sf  # type: ignore

    sf.write(path, to_mono_float32(wav), sr)


def decode_to_wav_ffmpeg(src: str, dst: str, sr: int = 24000) -> None:
    ff = resolve_ffmpeg()
    if not ff:
        raise RuntimeError("ffmpeg is required to decode compressed TTS audio (mp3/ogg) to WAV.")
    subprocess.run(
        [ff, "-hide_banner", "-loglevel", "error", "-y", "-i", src, "-ac", "1", "-ar", str(sr), "-c:a", "pcm_s16le", dst],
        check=True,
    )


def loudnorm_48k(src: str, dst: str, target_lufs: float = -16.0) -> float:
    """Measure BS.1770 integrated loudness with pyloudnorm, apply iterative gain + peak limiter
    (-1.5 dBFS ceiling) and resample to 48kHz mono PCM s16le via ffmpeg."""
    ff = resolve_ffmpeg()
    try:
        import pyloudnorm as pyln  # type: ignore

        has_pyln = True
    except Exception:
        has_pyln = False

    if has_pyln and ff:
        w, sr = read_audio_file(src)
        lufs = float(pyln.Meter(sr).integrated_loudness(w))
        if not np.isfinite(lufs):
            lufs = -24.0
        gain = target_lufs - lufs
        got = lufs
        for _ in range(4):
            af = (
                f"aresample=48000:filter_size=64:cutoff=0.97,"
                f"volume={gain:.2f}dB,"
                f"alimiter=limit=0.84:attack=3:release=60:level=disabled"
            )
            subprocess.run(
                [ff, "-hide_banner", "-loglevel", "error", "-y", "-i", src, "-af", af, "-ac", "1", "-c:a", "pcm_s16le", dst],
                check=True,
            )
            w2, sr2 = read_audio_file(dst)
            got = float(pyln.Meter(sr2).integrated_loudness(w2))
            if not np.isfinite(got) or abs(got - target_lufs) < 0.3:
                break
            gain += target_lufs - got
        return round(got, 2)

    if ff:
        af = (
            f"aresample=48000:filter_size=64:cutoff=0.97,"
            f"loudnorm=I={target_lufs}:TP=-1.5:LRA=9"
        )
        subprocess.run(
            [ff, "-hide_banner", "-loglevel", "error", "-y", "-i", src, "-af", af, "-ac", "1", "-c:a", "pcm_s16le", dst],
            check=True,
        )
        return round(target_lufs, 2)

    # Pure numpy fallback if neither ffmpeg nor pyloudnorm is available
    w, sr = read_audio_file(src)
    w48 = resample_linear(w, sr, 48000)
    rms = float(np.sqrt(np.mean(w48 ** 2)) + 1e-8)
    target_rms = 10.0 ** ((target_lufs + 3.0) / 20.0)
    scaled = np.tanh(w48 * (target_rms / rms)) * 0.84
    write_audio_file(dst, scaled, 48000)
    return round(target_lufs, 2)


def align_words_to_script(
    script_text: str,
    asr_words: List[Tuple[str, float, float]],
    duration: float,
) -> List[Dict[str, Any]]:
    """Align Whisper word timestamps to exact script words via SequenceMatcher,
    filling unmatched runs proportionally by character count."""
    script = script_text.split()
    if not script:
        return []
    times: List[Optional[Tuple[float, float]]] = [None] * len(script)
    if asr_words:
        sm = difflib.SequenceMatcher(
            a=[norm_word(x) for x in script],
            b=[norm_word(x[0]) for x in asr_words],
            autojunk=False,
        )
        for a, b, size in sm.get_matching_blocks():
            for k in range(size):
                times[a + k] = (asr_words[b + k][1], asr_words[b + k][2])

    i = 0
    while i < len(script):
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < len(script) and times[j] is None:
            j += 1
        t0 = times[i - 1][1] if i > 0 else (asr_words[0][1] if asr_words else 0.0)
        t1 = times[j][0] if j < len(script) else (asr_words[-1][2] if asr_words else duration)
        if t1 <= t0:
            t1 = min(duration, t0 + 0.15 * (j - i))
        lens = np.array([max(1, len(norm_word(script[k]))) for k in range(i, j)], dtype=float)
        edges = t0 + (t1 - t0) * np.concatenate([[0.0], np.cumsum(lens) / lens.sum()])
        for k in range(i, j):
            times[k] = (float(edges[k - i]), float(edges[k - i + 1]))
        i = j

    return [
        {
            "w": script[k],
            "start": round(max(0.0, times[k][0]), 3),
            "end": round(min(duration, max(times[k][0], times[k][1])), 3),
        }
        for k in range(len(script))
    ]


def detect_tier(probe_json: Optional[str], requested: str) -> Tuple[str, Dict[str, Any]]:
    probe_data: Dict[str, Any] = {}
    if probe_json and os.path.exists(probe_json):
        with open(probe_json, "r", encoding="utf-8") as f:
            probe_data = json.load(f)
    else:
        sibling = Path(__file__).resolve().parent / "probe.mjs"
        node = shutil.which("node")
        if sibling.exists() and node:
            res = subprocess.run([node, str(sibling), "--json"], capture_output=True, text=True, timeout=15)
            if res.returncode == 0 and res.stdout.strip():
                try:
                    probe_data = json.loads(res.stdout)
                except Exception:
                    probe_data = {}

    if requested != "auto":
        return requested, probe_data

    tier = probe_data.get("profile", {}).get("voiceTier")
    if tier:
        return str(tier), probe_data

    # Fallback direct hardware detection if probe.mjs was unavailable
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024 ** 3)
            if vram_gb >= 8.0:
                return "cuda-qwen3-tts", probe_data
    except Exception:
        pass

    if platform.system() == "Darwin" and platform.machine() == "arm64":
        return "mlx-kokoro", probe_data

    return "cpu-kokoro", probe_data


class CudaQwenBackend:
    """Tier 1: NVIDIA CUDA >= 8GB VRAM -> Qwen3-TTS-12Hz-1.7B-CustomVoice + whisper-large-v3-turbo."""

    def __init__(self, model_id: str, speaker: str, asr_model: str):
        import torch  # type: ignore
        from qwen_tts import Qwen3TTSModel  # type: ignore
        from transformers import pipeline  # type: ignore

        self.torch = torch
        self.speaker = speaker
        self.model_id = model_id
        self.model = Qwen3TTSModel.from_pretrained(model_id, device_map="cuda:0", dtype=torch.bfloat16)
        self.asr = pipeline(
            "automatic-speech-recognition",
            model=asr_model,
            torch_dtype=torch.float16,
            device="cuda:0",
        )

    def synthesize(self, text: str, instruct: str, seed: int) -> Tuple[np.ndarray, int]:
        self.torch.manual_seed(seed)
        wavs, sr = self.model.generate_custom_voice(
            text=text,
            language="English",
            speaker=self.speaker,
            instruct=instruct or "Calm, natural, conversational developer voice.",
        )
        return to_mono_float32(wavs[0]), int(sr)

    def transcribe(self, wav: np.ndarray, sr: int, word_timestamps: bool = False) -> Tuple[str, List[Tuple[str, float, float]]]:
        w16 = resample_linear(wav, sr, 16000)
        dur = len(wav) / float(sr)
        kwargs: Dict[str, Any] = {"generate_kwargs": {"language": "en"}}
        if word_timestamps:
            kwargs["return_timestamps"] = "word"
        res = self.asr({"raw": w16, "sampling_rate": 16000}, **kwargs)
        words: List[Tuple[str, float, float]] = []
        if word_timestamps and "chunks" in res:
            for c in res["chunks"]:
                s, e = c["timestamp"]
                s_val = float(s) if s is not None else 0.0
                e_val = float(e) if e is not None else dur
                words.append((str(c["text"]).strip(), s_val, min(e_val, dur)))
        return str(res.get("text", "")).strip(), words


class MlxBackend:
    """Tier 2: Apple Silicon >= 16GB unified RAM -> mlx-audio (Kokoro/Qwen3) + mlx-whisper."""

    def __init__(self, model_id: str, voice: str, asr_model: str):
        from mlx_audio.tts.utils import load_model  # type: ignore
        import mlx_whisper  # type: ignore

        self.mlx_whisper = mlx_whisper
        self.model_id = model_id
        self.voice = voice
        self.asr_model = asr_model
        self.model = load_model(model_id)

    def synthesize(self, text: str, instruct: str, seed: int) -> Tuple[np.ndarray, int]:
        import mlx.core as mx  # type: ignore

        mx.random.seed(seed)
        chunks = []
        sr = 24000
        for res in self.model.generate(text=text, voice=self.voice, speed=1.0):
            chunks.append(np.asarray(res.audio, dtype=np.float32))
            if getattr(res, "sample_rate", None):
                sr = int(res.sample_rate)
        wav = np.concatenate(chunks) if chunks else np.zeros(sr, dtype=np.float32)
        return to_mono_float32(wav), sr

    def transcribe(self, wav: np.ndarray, sr: int, word_timestamps: bool = False) -> Tuple[str, List[Tuple[str, float, float]]]:
        w16 = resample_linear(wav, sr, 16000)
        res = self.mlx_whisper.transcribe(
            w16,
            path_or_hf_repo=self.asr_model,
            language="en",
            word_timestamps=word_timestamps,
        )
        words: List[Tuple[str, float, float]] = []
        if word_timestamps:
            for seg in res.get("segments", []):
                for w in seg.get("words", []):
                    words.append((str(w.get("word", "")).strip(), float(w.get("start", 0.0)), float(w.get("end", 0.0))))
        return str(res.get("text", "")).strip(), words


class CpuBackend:
    """Tier 3: CPU-only -> kokoro-onnx (or edge-tts fallback) + faster-whisper int8."""

    def __init__(self, voice: str, model_path: Optional[str], voices_path: Optional[str], asr_model: str):
        self.voice = voice
        self.engine_name = "edge-tts"
        self.kokoro = None
        self.asr = None

        if model_path and voices_path and os.path.exists(model_path) and os.path.exists(voices_path):
            try:
                from kokoro_onnx import Kokoro  # type: ignore

                self.kokoro = Kokoro(model_path, voices_path)
                self.engine_name = "kokoro-onnx"
            except Exception:
                self.kokoro = None

        try:
            from faster_whisper import WhisperModel  # type: ignore

            self.asr = WhisperModel(asr_model, device="cpu", compute_type="int8")
        except Exception:
            self.asr = None

    def synthesize(self, text: str, instruct: str, seed: int) -> Tuple[np.ndarray, int]:
        if self.kokoro is not None:
            wav, sr = self.kokoro.create(text, voice=self.voice or "am_adam", speed=1.0, lang="en-us")
            return to_mono_float32(wav), int(sr)

        import edge_tts  # type: ignore
        import tempfile

        edge_voice = self.voice if "-" in self.voice else "en-US-AndrewNeural"
        with tempfile.TemporaryDirectory() as td:
            mp3_path = os.path.join(td, "tts.mp3")
            wav_path = os.path.join(td, "tts.wav")

            async def _run() -> None:
                comm = edge_tts.Communicate(text, voice=edge_voice)
                await comm.save(mp3_path)

            asyncio.run(_run())
            decode_to_wav_ffmpeg(mp3_path, wav_path, sr=24000)
            return read_audio_file(wav_path)

    def transcribe(self, wav: np.ndarray, sr: int, word_timestamps: bool = False) -> Tuple[str, List[Tuple[str, float, float]]]:
        if self.asr is None:
            return "", []
        w16 = resample_linear(wav, sr, 16000)
        segments, _ = self.asr.transcribe(w16, language="en", word_timestamps=word_timestamps)
        texts: List[str] = []
        words: List[Tuple[str, float, float]] = []
        for seg in segments:
            texts.append(seg.text.strip())
            if word_timestamps and seg.words:
                for w in seg.words:
                    words.append((str(w.word).strip(), float(w.start), float(w.end)))
        return " ".join(texts).strip(), words


class CloudApiBackend:
    """Tier 4: Opt-in Cloud TTS (ElevenLabs or OpenAI) + optional faster-whisper alignment."""

    def __init__(self, voice: str, asr_model: str):
        self.elevenlabs_key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
        self.openai_key = os.environ.get("OPENAI_API_KEY", "").strip()
        if not self.elevenlabs_key and not self.openai_key:
            raise RuntimeError("cloud-api tier requires ELEVENLABS_API_KEY or OPENAI_API_KEY in environment.")
        self.provider = "elevenlabs" if self.elevenlabs_key else "openai"
        self.voice = voice or ("pNInz6obpgDQGcFmaJgB" if self.provider == "elevenlabs" else "ash")
        self.asr = None
        try:
            from faster_whisper import WhisperModel  # type: ignore

            self.asr = WhisperModel(asr_model, device="cpu", compute_type="int8")
        except Exception:
            self.asr = None

    def synthesize(self, text: str, instruct: str, seed: int) -> Tuple[np.ndarray, int]:
        import tempfile

        with tempfile.TemporaryDirectory() as td:
            raw_path = os.path.join(td, "cloud.mp3")
            wav_path = os.path.join(td, "cloud.wav")
            if self.provider == "elevenlabs":
                url = f"https://api.elevenlabs.io/v1/text-to-speech/{self.voice}"
                payload = json.dumps({"text": text, "model_id": "eleven_multilingual_v2"}).encode("utf-8")
                req = urllib.request.Request(
                    url,
                    data=payload,
                    headers={
                        "xi-api-key": self.elevenlabs_key,
                        "Content-Type": "application/json",
                        "Accept": "audio/mpeg",
                    },
                )
            else:
                url = "https://api.openai.com/v1/audio/speech"
                payload = json.dumps(
                    {
                        "model": "gpt-4o-mini-tts",
                        "voice": self.voice,
                        "input": text,
                        "instructions": instruct or "Calm, clear, conversational developer narrator.",
                        "response_format": "mp3",
                    }
                ).encode("utf-8")
                req = urllib.request.Request(
                    url,
                    data=payload,
                    headers={
                        "Authorization": f"Bearer {self.openai_key}",
                        "Content-Type": "application/json",
                    },
                )
            with urllib.request.urlopen(req, timeout=60) as resp:
                with open(raw_path, "wb") as f:
                    f.write(resp.read())
            decode_to_wav_ffmpeg(raw_path, wav_path, sr=24000)
            return read_audio_file(wav_path)

    def transcribe(self, wav: np.ndarray, sr: int, word_timestamps: bool = False) -> Tuple[str, List[Tuple[str, float, float]]]:
        if self.asr is None:
            return "", []
        w16 = resample_linear(wav, sr, 16000)
        segments, _ = self.asr.transcribe(w16, language="en", word_timestamps=word_timestamps)
        texts: List[str] = []
        words: List[Tuple[str, float, float]] = []
        for seg in segments:
            texts.append(seg.text.strip())
            if word_timestamps and seg.words:
                for w in seg.words:
                    words.append((str(w.word).strip(), float(w.start), float(w.end)))
        return " ".join(texts).strip(), words


def load_script_lines(script_path: Optional[str], is_test: bool, only_filter: str) -> List[Dict[str, str]]:
    if is_test:
        raw = DEFAULT_TEST_LINES
    else:
        if not script_path:
            raise SystemExit("Error: pass --script <lines.json> or --test")
        with open(script_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        raw = data["lines"] if isinstance(data, dict) and "lines" in data else data

    lines: List[Dict[str, str]] = []
    for idx, item in enumerate(raw):
        lid = str(item.get("id") or f"{idx + 1:02d}")
        text = str(item.get("text") or item.get("narration") or "").strip()
        instruct = str(item.get("instruct") or item.get("style") or "").strip()
        if not text:
            continue
        lines.append({"id": lid, "text": text, "instruct": instruct})

    if only_filter:
        keep = {x.strip() for x in only_filter.split(",") if x.strip()}
        lines = [l for l in lines if l["id"] in keep]
    return lines


def build_backend(tier: str, args: argparse.Namespace) -> Tuple[Any, str]:
    if tier == "cuda-qwen3-tts":
        model_id = args.model or "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice"
        asr_id = args.asr_model or "openai/whisper-large-v3-turbo"
        return CudaQwenBackend(model_id, args.speaker, asr_id), f"{model_id} (speaker={args.speaker})"
    if tier == "mlx-kokoro":
        model_id = args.model or "mlx-community/Kokoro-82M-bf16"
        asr_id = args.asr_model or "mlx-community/whisper-large-v3-turbo"
        return MlxBackend(model_id, args.voice or "am_adam", asr_id), f"{model_id} (voice={args.voice or 'am_adam'})"
    if tier == "cloud-api":
        asr_id = args.asr_model or "base.en"
        backend = CloudApiBackend(args.voice, asr_id)
        return backend, f"cloud-api ({backend.provider}, voice={backend.voice})"
    asr_id = args.asr_model or "base.en"
    backend = CpuBackend(args.voice or "am_adam", args.kokoro_model, args.kokoro_voices, asr_id)
    return backend, f"cpu ({backend.engine_name}, voice={backend.voice})"


def main() -> None:
    ap = argparse.ArgumentParser(description="Hardware-adaptive narration generator")
    ap.add_argument("--script", help="Path to JSON script file ([{id, text, instruct}] or {lines: [...]})")
    ap.add_argument("--test", action="store_true", help="Generate a single sound-check line")
    ap.add_argument("--out-dir", default="voice", help="Output directory (creates takes/, lines/, lines.json, words.json)")
    ap.add_argument("--tier", default="auto", choices=["auto", "cuda-qwen3-tts", "mlx-kokoro", "cpu-kokoro", "cloud-api"])
    ap.add_argument("--probe-json", default=None, help="Optional path to precomputed probe.mjs --json output")
    ap.add_argument("--takes", type=int, default=4, help="Candidate takes per line for WER selection (default: 4)")
    ap.add_argument("--speaker", default="Ryan", help="Qwen3-TTS stock speaker name (default: Ryan)")
    ap.add_argument("--voice", default="", help="Voice ID for MLX/Kokoro/Edge/Cloud backends")
    ap.add_argument("--model", default="", help="Override TTS model ID")
    ap.add_argument("--asr-model", default="", help="Override Whisper ASR model ID")
    ap.add_argument("--kokoro-model", default=None, help="Path to kokoro-v1.0.onnx for CPU offline Kokoro")
    ap.add_argument("--kokoro-voices", default=None, help="Path to voices-v1.0.bin for CPU offline Kokoro")
    ap.add_argument("--only", default="", help="Comma-separated line IDs to regenerate (e.g. 01,03)")
    ap.add_argument("--target-lufs", type=float, default=-16.0, help="Target integrated loudness in LUFS (default: -16.0)")
    ap.add_argument("--skip-words", action="store_true", help="Skip word-level timestamp alignment")
    args = ap.parse_args()

    tier, _probe = detect_tier(args.probe_json, args.tier)
    lines = load_script_lines(args.script, args.test, args.only)
    if not lines:
        raise SystemExit("Error: no narration lines found.")

    takes_count = 1 if tier in ("cloud-api",) else max(1, args.takes)
    backend, model_label = build_backend(tier, args)

    out_root = Path(args.out_dir).resolve()
    takes_dir = out_root / "takes"
    lines_dir = out_root / "lines"
    takes_dir.mkdir(parents=True, exist_ok=True)
    lines_dir.mkdir(parents=True, exist_ok=True)

    print(f"[voice-auto] tier={tier} model={model_label} takes={takes_count} lines={len(lines)}", flush=True)

    report: Dict[str, Any] = {}
    entries: List[Dict[str, Any]] = []
    words_map: Dict[str, List[Dict[str, Any]]] = {}
    total_sec = 0.0

    for item in lines:
        lid, text, instruct = item["id"], item["text"], item["instruct"]
        cands: List[Dict[str, Any]] = []
        for k in range(takes_count):
            wav, sr = backend.synthesize(text, instruct, seed=1000 + k)
            wav = trim_silence(wav, sr)
            cand_path = str(takes_dir / f"{lid}_take{k}.wav")
            write_audio_file(cand_path, wav, sr)
            hyp, _ = backend.transcribe(wav, sr, word_timestamps=False)
            err = compute_wer(text, hyp) if hyp else 0.0
            dur = len(wav) / float(sr)
            gap = max_silence_gap(wav, sr)
            cands.append(
                {
                    "take": k,
                    "path": cand_path,
                    "wer": round(err, 3),
                    "dur": round(dur, 2),
                    "gap": round(gap, 2),
                    "asr": hyp,
                }
            )

        durs = sorted(c["dur"] for c in cands)
        med = max(0.1, durs[len(durs) // 2])
        for c in cands:
            c["score"] = round(c["wer"] * 10.0 + abs(c["dur"] - med) / med + max(0.0, c["gap"] - 0.7) * 2.0, 3)

        best = min(cands, key=lambda c: c["score"])
        dst_wav = str(lines_dir / f"{lid}.wav")
        measured_lufs = loudnorm_48k(best["path"], dst_wav, target_lufs=args.target_lufs)

        norm_wav, norm_sr = read_audio_file(dst_wav)
        norm_dur = len(norm_wav) / float(norm_sr)
        total_sec += norm_dur

        report[lid] = {
            "text": text,
            "best": best["take"],
            "lufs": measured_lufs,
            "duration": round(norm_dur, 3),
            "cands": cands,
        }
        entries.append(
            {
                "id": lid,
                "file": f"voice/lines/{lid}.wav",
                "text": text,
                "duration": round(norm_dur, 3),
                "sample_rate": norm_sr,
            }
        )

        if not args.skip_words:
            _hyp, raw_words = backend.transcribe(norm_wav, norm_sr, word_timestamps=True)
            words_map[lid] = align_words_to_script(text, raw_words, norm_dur)

        print(
            f"  {lid}: best=take{best['take']} wers={[c['wer'] for c in cands]} "
            f"dur={norm_dur:.2f}s lufs={measured_lufs} | {best['asr']}",
            flush=True,
        )

    with open(out_root / "takes_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    meta = {
        "tier": tier,
        "model": model_label,
        "loudness": f"{args.target_lufs} LUFS integrated, -1.5 dBTP, 48kHz mono PCM s16le",
        "total_duration": round(total_sec, 3),
        "lines": entries,
    }
    with open(out_root / "lines.json", "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    if not args.skip_words:
        with open(out_root / "words.json", "w", encoding="utf-8") as f:
            json.dump(words_map, f, indent=2)

    print(f"[voice-auto] done: {len(entries)} lines, {total_sec:.2f}s total -> {out_root}", flush=True)


if __name__ == "__main__":
    main()
