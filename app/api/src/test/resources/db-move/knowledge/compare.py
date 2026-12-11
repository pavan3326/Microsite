"""Compare two replay outputs call by call. Values the clock or a generated id decides are masked.

Usage: python compare.py before.json after.json
"""
import json
import re
import sys

STAMP = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$")
SEEDED = re.compile(r"^2027-01-0\dT")
VOLATILE_KEYS = {"traceId", "correlationId", "eventId", "timestamp", "instance"}


def mask(v, key=None):
    if isinstance(v, dict):
        return {k: mask(x, k) for k, x in v.items()}
    if isinstance(v, list):
        return [mask(x) for x in v]
    if key in VOLATILE_KEYS:
        return "<volatile>"
    if isinstance(v, str) and STAMP.match(v) and not SEEDED.match(v):
        return "<now>"
    return v


a = json.load(open(sys.argv[1], encoding="utf-8"))
b = json.load(open(sys.argv[2], encoding="utf-8"))
diffs = 0
if len(a) != len(b):
    print("call count differs", len(a), len(b))
    diffs += 1
for x, y in zip(a, b):
    # Compare the serialised form so key order counts too.
    sx = json.dumps({"status": x["status"], "body": mask(x["body"])}, ensure_ascii=False)
    sy = json.dumps({"status": y["status"], "body": mask(y["body"])}, ensure_ascii=False)
    if x["label"] != y["label"] or sx != sy:
        diffs += 1
        print("DIFF", x["label"])
        print("  before:", sx[:600])
        print("  after: ", sy[:600])
print(len(a), "calls compared,", diffs, "differences")
