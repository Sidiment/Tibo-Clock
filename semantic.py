"""Score public posts on CPU. Read a JSON list on stdin and write scores by ID.

Scores are uncalibrated model signals. They do not establish a reset or its time.
Model: Xenova/mobilebert-uncased-mnli (typeform/mobilebert-uncased-mnli).
"""

import hashlib
import json
import os
from pathlib import Path
import re
import signal
import sys
import tempfile
from urllib.request import urlopen

REVISION = "8b0ea66ab7b190bba77418ba03b67d69cfc9a1ee"
BASE = f"https://huggingface.co/Xenova/mobilebert-uncased-mnli/resolve/{REVISION}/"
CACHE = Path.home() / ".cache" / "tibo" / REVISION
SHA256 = "1dc36bc1f41b1d1da9e8f28f69f8dc6fa316410b2cde057756ddfb7083a48021"


def asset(name, digest=None):
    path = CACHE / Path(name).name
    if path.is_file() and (not digest or hashlib.sha256(path.read_bytes()).hexdigest() == digest):
        return path
    CACHE.mkdir(parents=True, exist_ok=True)
    with urlopen(BASE + name, timeout=25) as response:
        data = response.read(32_000_001)
    if len(data) > 32_000_000 or (digest and hashlib.sha256(data).hexdigest() != digest):
        raise ValueError(f"Invalid model artifact: {name}")
    if name.endswith(".json"):
        json.loads(data)
    with tempfile.NamedTemporaryFile(dir=CACHE, delete=False) as f:
        f.write(data)
    os.replace(f.name, path)
    return path


def clean(text, limit):
    text = re.sub(r"https?://\S+|@\w+", " ", str(text or ""))
    text = " ".join(text.split())
    if len(text) > limit:
        return text[:limit // 2] + " ... " + text[-limit // 2:]
    return text


def pairs(post):
    # A request in a parent post can establish the topic, never a promise by Tibo.
    body = clean(post["text"], 400)
    context = []
    for field in ("root", "parent"):
        item = post.get(field) or {}
        line = clean(item.get("text"), 130)
        if line and line != body and line not in context:
            context.append(line)
    thread = " ".join(context + ["Tibo said: " + body])
    return [
        (thread, "The discussion is about resetting usage limits for users."),
        ("Tibo said: " + body, "Tibo has announced a reset of usage limits."),
    ]


def score(posts):
    if not posts:
        return {}
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    import numpy as np
    import onnxruntime as ort
    from tokenizers import Tokenizer

    tokenizer = Tokenizer.from_file(str(asset("tokenizer.json")))
    tokenizer.enable_truncation(max_length=192, strategy="only_first")
    tokenizer.enable_padding(pad_id=0, pad_token="[PAD]")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    options.log_severity_level = 3
    session = ort.InferenceSession(str(asset("onnx/model_quantized.onnx", SHA256)),
                                   sess_options=options, providers=["CPUExecutionProvider"])
    fields = {"input_ids": "ids", "attention_mask": "attention_mask", "token_type_ids": "type_ids"}
    result = {}
    for start in range(0, len(posts), 4):
        batch = posts[start:start + 4]
        encodings = tokenizer.encode_batch([pair for post in batch for pair in pairs(post)])
        inputs = {arg.name: np.asarray([getattr(e, fields[arg.name]) for e in encodings],
                                       dtype=np.int64) for arg in session.get_inputs()}
        logits = session.run(None, inputs)[0]
        # This checkpoint orders labels as entailment, neutral, contradiction.
        # Keep the neutral class to avoid strong scores on unrelated statements.
        if logits.shape != (len(batch) * 2, 3) or not np.isfinite(logits).all():
            raise ValueError("Unexpected NLI output")
        exp = np.exp(logits.astype(np.float64) - logits.max(axis=1, keepdims=True))
        scores = (exp[:, 0] / exp.sum(axis=1)).reshape(-1, 2)
        for post, (topic, action) in zip(batch, scores):
            result[str(post["id"])] = {"relevance": round(float(topic), 5),
                                       "announced": round(float(action), 5)}
    return result


if __name__ == "__main__":
    # Hard wall-clock bound for Linux runners, including cold model download.
    signal.alarm(90)
    print(json.dumps(score(json.load(sys.stdin)), allow_nan=False))
