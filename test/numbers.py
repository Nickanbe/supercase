# /// script
# requires-python = ">=3.12"
# dependencies = ["pyarrow==25.0.0"]
# ///
"""Gets the public texts for test/numbers.ts ready. Run it once: uv run test/numbers.py <folder>

Put these files in the folder first. They are 700 MB together, so they are not in this repository.
  test.parquet                    https://huggingface.co/datasets/nvidia/Nemotron-PII (the test half; CC BY 4.0)
  human-chunk-2.parquet           https://huggingface.co/datasets/browndw/human-ai-parallel-corpus (MIT)
  gpt-4o-2024-08-06.parquet       the same
  llama-3-70B-Instruct.parquet    the same
"""
import ast, hashlib, json, pathlib, sys
import pyarrow.parquet as pq

FILES = {
    "test": "1a4b0512ecb5370f0992d29d0f9c07351e6de13f0d7ea33bb18cecb984780247", "human-chunk-2": "b7ed790d63636f75ff002eb4ed21c6ffa142847f372530960946b09ebd751ad7", "gpt-4o-2024-08-06": "b837daf6b0c976cfc7e118128265f838fd3c47e6081d1620b90f10be8aa5dc7b", "llama-3-70B-Instruct": "7f7b379c54c1e43f90b3e1321cb4cec9fa183b5f0260b9d6c6bb42d4b9275604",
}
folder = pathlib.Path(sys.argv[1])

for name, expected in FILES.items():
    source = folder / f"{name}.parquet"
    with open(source, "rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != expected: sys.exit(f"{source} is not the file these numbers were made with")
    seen, count = set(), 0
    with open(folder / f"{name}.jsonl", "w") as out:
        for batch in pq.ParquetFile(source).iter_batches(5000, columns=["text", "spans"] if name == "test" else ["text"]):
            for row in batch.to_pylist():
                text, spans = row["text"], []
                if text in seen: continue
                seen.add(text); count += 1
                if name == "test":
                    # Python counts characters and JavaScript counts UTF-16 units, so move the positions over.
                    at = [0]
                    for c in text: at.append(at[-1] + (2 if ord(c) > 0xFFFF else 1))
                    for s in ast.literal_eval(row["spans"]):
                        if text[s["start"]:s["end"]] == str(s["text"]): spans.append([at[s["start"]], at[s["end"]], s["label"]])
                out.write(json.dumps({"text": text, "spans": spans}, ensure_ascii=False) + "\n")
    print(f"{name}: {count:,} texts")
