"""Merge P70 final runs: per (clip, rule) take the first ok row in file order (c, a, b); keep the earliest meta."""
import json,sys
out=sys.argv[1]; files=sys.argv[2:]
best={}; order=[]; metas=[]
for f in files:
    d=json.load(open(f)); metas.append({"file":f.split("/")[-1], **{k:d["meta"][k] for k in ("date","costUsd","calls")}})
    for r in d["rows"]:
        k=(r["clipId"],r["ruleId"])
        if k not in best: order.append(k); best[k]=r
        elif not best[k]["result"].get("ok") and r["result"].get("ok"): best[k]=r
first=json.load(open(files[0]))["meta"]
rows=[best[k] for k in order]
meta={**first,"merged":metas,"costUsd":sum(m["costUsd"] for m in metas),"calls":sum(m["calls"] for m in metas),
      "note":"P70 final: per clip and rule the first ok row from these runs; runs a and b overlapped and hit App Check 429s"}
json.dump({"meta":meta,"rows":rows},open(out,"w"),indent=1)
print("rows",len(rows),"ok",sum(1 for r in rows if r["result"].get("ok")))
