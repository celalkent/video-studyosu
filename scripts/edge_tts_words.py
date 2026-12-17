"""Synthesize one narration with rany2/edge-tts and collect WordBoundary timings.

Usage: python -P edge_tts_words.py <voice> <rate> <text_file> <out_media> <out_words_json>
Text is read from a UTF-8 file (never from the command line), so no text reaches a shell.
Output JSON: {"words": [{"text": str, "start": sec, "end": sec}, ...]}
"""
import asyncio
import json
import sys

import edge_tts


async def main(voice, rate, text_file, out_media, out_words):
    with open(text_file, encoding="utf-8") as f:
        text = f.read()
    comm = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
    words = []
    with open(out_media, "wb") as media:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                media.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7  # 100 ns units
                words.append({"text": chunk["text"], "start": round(start, 3), "end": round(start + chunk["duration"] / 1e7, 3)})
    with open(out_words, "w", encoding="utf-8") as f:
        json.dump({"words": words}, f, ensure_ascii=False)


if __name__ == "__main__":
    if len(sys.argv) != 6:
        sys.stderr.write("usage: edge_tts_words.py voice rate text_file out_media out_words\n")
        sys.exit(2)
    asyncio.run(main(*sys.argv[1:]))
