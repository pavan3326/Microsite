"""Compare two replay captures call by call. Usage: python compare.py before.json after.json

Ignored: values the clock or a generated id decides (keys ending in "At", and problem instance or trace ids).
Object key order is compared too and reported separately, because JSON readers do not depend on it.
"""
import json
import sys

IGNORE = {"instance", "traceId", "correlationId", "timestamp", "eventId"}


def norm(v, key=""):
    if isinstance(v, dict):
        return {k: ("<clock>" if (k.endswith("At") or k in IGNORE) else norm(x, k)) for k, x in v.items()}
    if isinstance(v, list):
        return [norm(x) for x in v]
    return v


def order(v, path, out):
    if isinstance(v[0], dict) and isinstance(v[1], dict):
        if list(v[0].keys()) != list(v[1].keys()) and set(v[0]) == set(v[1]):
            out.append(path)
        for k in v[0]:
            if k in v[1]:
                order((v[0][k], v[1][k]), path + "." + k, out)
    elif isinstance(v[0], list) and isinstance(v[1], list):
        for i, pair in enumerate(zip(v[0], v[1])):
            order(pair, f"{path}[{i}]", out)


before = json.load(open(sys.argv[1], encoding="utf-8"))
after = json.load(open(sys.argv[2], encoding="utf-8"))
diffs = 0
for b, a in zip(before, after):
    same = b["status"] == a["status"] and norm(b["body"]) == norm(a["body"])
    keys = []
    order((b["body"], a["body"]), b["step"], keys)
    if not same:
        diffs += 1
        print(f"DIFF {b['step']}: status {b['status']} -> {a['status']}")
        print("  before:", json.dumps(norm(b["body"]), ensure_ascii=False)[:1500])
        print("  after: ", json.dumps(norm(a["body"]), ensure_ascii=False)[:1500])
    for k in keys:
        print(f"KEY ORDER {k}")
print(f"{len(before)} calls, {diffs} differences")
