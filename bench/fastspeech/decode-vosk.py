#!/usr/bin/env python3
"""Open-recognizer Vosk decode for offline PCM (16 kHz mono s16le). Matches BACKLOG's Vosk-small open-recognizer baseline."""
import json
import sys
import time
from pathlib import Path

from vosk import KaldiRecognizer, Model


def format_natural(result: dict) -> tuple[str, str]:
    text = (result.get("text") or "").strip()
    words = result.get("result") or []
    if not text or not words:
        return "", ""
    conf = sum(w.get("conf", 0) for w in words) / len(words)
    line = ("unclear " if conf < 0.60 else "speech ") + text
    return text, line


def main() -> int:
    if len(sys.argv) < 3:
        print("usage: decode-vosk.py <model-dir> <file.pcm> [file2.pcm ...]", file=sys.stderr)
        return 2
    model_path = Path(sys.argv[1])
    files = sys.argv[2:]
    model = Model(str(model_path))
    out = []
    for path in files:
        pcm = Path(path).read_bytes()
        rec = KaldiRecognizer(model, 16000)
        rec.SetWords(True)
        t0 = time.perf_counter()
        rec.AcceptWaveform(pcm)
        raw = json.loads(rec.FinalResult())
        ms = int((time.perf_counter() - t0) * 1000)
        hyp, line = format_natural(raw)
        out.append({"path": path, "hypothesis": hyp, "resultLine": line, "latencyMs": ms})
    print(json.dumps(out))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())