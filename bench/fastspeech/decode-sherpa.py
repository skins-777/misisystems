#!/usr/bin/env python3
"""Sherpa-ONNX offline / streaming decode for 16 kHz mono s16le PCM. JSON array to stdout."""
import json
import sys
import time
from pathlib import Path

import numpy as np
import sherpa_onnx


def load_pcm(path: Path) -> np.ndarray:
    pcm = path.read_bytes()
    return np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0


def decode_offline(rec, samples: np.ndarray) -> tuple[str, int]:
    t0 = time.perf_counter()
    stream = rec.create_stream()
    stream.accept_waveform(16000, samples)
    rec.decode_stream(stream)
    ms = int((time.perf_counter() - t0) * 1000)
    return (stream.result.text or "").strip(), ms


def decode_online(rec, samples: np.ndarray) -> tuple[str, int]:
    t0 = time.perf_counter()
    stream = rec.create_stream()
    chunk = 1600
    for i in range(0, len(samples), chunk):
        stream.accept_waveform(16000, samples[i : i + chunk])
    stream.input_finished()
    while rec.is_ready(stream):
        rec.decode_stream(stream)
    text = (rec.get_result(stream) or "").strip()
    ms = int((time.perf_counter() - t0) * 1000)
    return text, ms


def build_recognizer(mode: str, model_dir: Path, threads: int):
    d = model_dir
    if mode == "nemo_ctc":
        model = d / "model.int8.onnx"
        if not model.is_file():
            model = d / "model.onnx"
        return sherpa_onnx.OfflineRecognizer.from_nemo_ctc(
            model=str(model), tokens=str(d / "tokens.txt"), num_threads=threads
        )
    if mode == "transducer":
        return sherpa_onnx.OfflineRecognizer.from_transducer(
            encoder=str(d / "encoder.int8.onnx"),
            decoder=str(d / "decoder.int8.onnx"),
            joiner=str(d / "joiner.int8.onnx"),
            tokens=str(d / "tokens.txt"),
            num_threads=threads,
            model_type="nemo_transducer",
        )
    if mode == "moonshine_v2":
        return sherpa_onnx.OfflineRecognizer.from_moonshine_v2(
            encoder=str(d / "encoder_model.ort"),
            decoder=str(d / "decoder_model_merged.ort"),
            tokens=str(d / "tokens.txt"),
            num_threads=threads,
        )
    if mode == "online_zipformer":
        return sherpa_onnx.OnlineRecognizer.from_transducer(
            tokens=str(d / "tokens.txt"),
            encoder=str(d / "encoder-epoch-99-avg-1.int8.onnx"),
            decoder=str(d / "decoder-epoch-99-avg-1.int8.onnx"),
            joiner=str(d / "joiner-epoch-99-avg-1.int8.onnx"),
            num_threads=threads,
            model_type="zipformer",
        )
    raise SystemExit(f"unknown mode {mode}")


def main() -> int:
    if len(sys.argv) < 4:
        print(
            "usage: decode-sherpa.py <mode> <model-dir> <file.pcm> [file2.pcm ...]",
            file=sys.stderr,
        )
        print("modes: nemo_ctc | transducer | moonshine_v2 | online_zipformer", file=sys.stderr)
        return 2
    mode = sys.argv[1]
    model_dir = Path(sys.argv[2])
    files = [Path(p) for p in sys.argv[3:]]
    threads = 4
    rec = build_recognizer(mode, model_dir, threads)
    online = mode == "online_zipformer"
    out = []
    for path in files:
        samples = load_pcm(path)
        if online:
            hyp, ms = decode_online(rec, samples)
        else:
            hyp, ms = decode_offline(rec, samples)
        line = f"speech {hyp}" if hyp else ""
        out.append({"path": str(path), "hypothesis": hyp, "resultLine": line, "latencyMs": ms})
    print(json.dumps(out))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())