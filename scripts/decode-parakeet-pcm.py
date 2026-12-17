#!/usr/bin/env python3
"""Offline Parakeet TDT 0.6B v2 int8 decode: raw 16 kHz mono s16le PCM on stdin, text on stdout."""
import sys
from pathlib import Path

import numpy as np
import sherpa_onnx


def load_stdin() -> np.ndarray:
    pcm = sys.stdin.buffer.read()
    if not pcm:
        return np.array([], dtype=np.float32)
    return np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: decode-parakeet-pcm.py <model-dir>", file=sys.stderr)
        return 2
    model_dir = Path(sys.argv[1])
    rec = sherpa_onnx.OfflineRecognizer.from_transducer(
        encoder=str(model_dir / "encoder.int8.onnx"),
        decoder=str(model_dir / "decoder.int8.onnx"),
        joiner=str(model_dir / "joiner.int8.onnx"),
        tokens=str(model_dir / "tokens.txt"),
        num_threads=4,
        model_type="nemo_transducer",
    )
    samples = load_stdin()
    stream = rec.create_stream()
    stream.accept_waveform(16000, samples)
    rec.decode_stream(stream)
    text = (stream.result.text or "").strip()
    if text:
        sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())