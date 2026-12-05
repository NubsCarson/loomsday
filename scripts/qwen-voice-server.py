#!/usr/bin/env python3
"""Optional local GPU Qwen3-TTS voice server on 127.0.0.1:4199.

Run via `npm run voice:gpu` for 100% offline CUDA/GPU narration.
When running, packages/core/tts.mjs automatically routes POST /api/tts here first.

Endpoints:
  GET  /health -> 200 JSON { ok: true, engine: "qwen3", model, device }
  POST /tts    -> 200 audio/wav (PCM 16-bit) for { text, voice, speaker, rate }
"""

import argparse
import io
import json
import os
import sys
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DEFAULT_MODEL = os.environ.get("QWEN_TTS_MODEL", "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice")
MAX_CHARS = 600

VOICE_SPEAKER_MAP = {
    "andrew": ("Ryan", "Speak calmly and crisply like a senior engineer giving a clear demo."),
    "brian": ("Ryan", "Speak with clean broadcast studio authority and brisk pacing."),
    "emma": ("Vivian", "Speak warmly and clearly like an engaging technical educator."),
    "guy": ("Ryan", "Speak naturally with concise conversational cadence."),
    "steffan": ("Aiden", "Speak with sharp deadpan wit and crisp enunciation."),
}


def pcm_float_to_wav_bytes(samples, sample_rate: int) -> bytes:
    """Convert a 1D float32/float64 waveform [-1, 1] into 16-bit mono PCM WAV bytes."""
    import numpy as np

    arr = np.asarray(samples, dtype=np.float32).reshape(-1)
    peak = float(np.max(np.abs(arr))) if arr.size else 0.0
    if peak > 0.98:
        arr = arr * (0.95 / peak)
    pcm16 = np.clip(arr * 32767.0, -32768.0, 32767.0).astype(np.int16)

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm16.tobytes())
    return buf.getvalue()


class QwenVoiceEngine:
    def __init__(self, model_id: str) -> None:
        self.model_id = model_id
        self.device = "cpu"
        self.model = None
        self._lock = threading.Lock()

    def load(self) -> None:
        try:
            import torch
            from qwen_tts import Qwen3TTSModel
        except ImportError as exc:
            raise RuntimeError(
                "Missing dependencies for local GPU Qwen3-TTS. "
                "Install with: pip install torch qwen-tts numpy"
            ) from exc

        has_cuda = bool(torch.cuda.is_available())
        self.device = "cuda:0" if has_cuda else "cpu"
        dtype = torch.bfloat16 if has_cuda else torch.float32
        print(f"[voice:gpu] Loading {self.model_id} on {self.device} ({dtype})...", flush=True)
        self.model = Qwen3TTSModel.from_pretrained(
            self.model_id,
            device_map=self.device,
            dtype=dtype,
        )
        print(f"[voice:gpu] Ready on {self.device}.", flush=True)

    def synthesize(self, text: str, voice: str = "andrew", speaker_override: str = "") -> bytes:
        default_speaker, instruct = VOICE_SPEAKER_MAP.get(
            (voice or "andrew").strip().lower(),
            VOICE_SPEAKER_MAP["andrew"],
        )
        speaker = (speaker_override or "").strip() or default_speaker

        with self._lock:
            wavs, sample_rate = self.model.generate_custom_voice(
                text=text,
                language="English",
                speaker=speaker,
                instruct=instruct,
            )
            audio = wavs[0] if isinstance(wavs, (list, tuple)) else wavs
            return pcm_float_to_wav_bytes(audio, int(sample_rate))


def make_handler(engine: QwenVoiceEngine):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args) -> None:
            sys.stdout.write(f"[voice:gpu] {self.address_string()} - {fmt % args}\n")
            sys.stdout.flush()

        def _send_json(self, status: int, payload: dict) -> None:
            raw = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self) -> None:
            if self.path == "/health":
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "engine": "qwen3",
                        "model": engine.model_id,
                        "device": engine.device,
                        "voices": list(VOICE_SPEAKER_MAP.keys()),
                    },
                )
                return
            self._send_json(404, {"error": "Not found"})

        def do_POST(self) -> None:
            if self.path != "/tts":
                self._send_json(404, {"error": "Not found"})
                return

            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self._send_json(400, {"error": "Invalid Content-Length"})
                return

            if length <= 0 or length > 16384:
                self._send_json(400, {"error": "Request body size invalid"})
                return

            try:
                body = json.loads(self.rfile.read(length).decode("utf-8"))
            except Exception:
                self._send_json(400, {"error": "Invalid JSON body"})
                return

            text = " ".join(str(body.get("text") or "").split()).strip()
            if not text or len(text) > MAX_CHARS:
                self._send_json(400, {"error": f"Text must be 1-{MAX_CHARS} characters"})
                return

            voice = str(body.get("voice") or "andrew")
            speaker = str(body.get("speaker") or "")

            try:
                wav_bytes = engine.synthesize(text=text, voice=voice, speaker_override=speaker)
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
                return

            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(wav_bytes)))
            self.send_header("Cache-Control", "public, max-age=86400")
            self.send_header("X-TTS-Engine", "qwen3")
            self.end_headers()
            self.wfile.write(wav_bytes)

    return Handler


def main() -> None:
    ap = argparse.ArgumentParser(description="Optional local GPU Qwen3-TTS server (127.0.0.1:4199)")
    ap.add_argument("--host", default=os.environ.get("QWEN_TTS_HOST", "127.0.0.1"))
    ap.add_argument("--port", type=int, default=int(os.environ.get("QWEN_TTS_PORT", "4199")))
    ap.add_argument("--model", default=DEFAULT_MODEL)
    args = ap.parse_args()

    engine = QwenVoiceEngine(args.model)
    try:
        engine.load()
    except Exception as exc:
        print(f"[voice:gpu] Startup error: {exc}", file=sys.stderr)
        sys.exit(1)

    server = ThreadingHTTPServer((args.host, args.port), make_handler(engine))
    print(f"[voice:gpu] Listening on http://{args.host}:{args.port} (/health, /tts)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[voice:gpu] Shutting down...", flush=True)
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
