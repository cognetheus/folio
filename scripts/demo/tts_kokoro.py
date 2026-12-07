"""Synthesizes one narration chapter with Kokoro (open-weight TTS, synthetic voice).

Usage: python tts_kokoro.py <voice> <text-file> <out.wav>
"""

import sys

import numpy as np
import soundfile as sf
from kokoro import KPipeline


def main() -> None:
    voice, text_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(text_path, encoding="utf-8") as f:
        text = f.read().strip()
    pipeline = KPipeline(lang_code=voice[0], repo_id="hexgrad/Kokoro-82M")
    chunks = [audio for _, _, audio in pipeline(text, voice=voice, speed=1.0)]
    pause = np.zeros(int(24000 * 0.25), dtype=np.float32)
    parts = []
    for chunk in chunks:
        parts.append(np.asarray(chunk, dtype=np.float32))
        parts.append(pause)
    sf.write(out_path, np.concatenate(parts[:-1]) if parts else pause, 24000)


if __name__ == "__main__":
    main()
