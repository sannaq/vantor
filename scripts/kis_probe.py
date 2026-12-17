#!/usr/bin/env python3
"""(임시) 한국투자 배당 일정 연결 시험 — 공개 자료만 출력."""
import json, os, sys, time, urllib.request
from datetime import datetime, timedelta, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update_pension as up  # noqa
key, sec = os.environ["KIS_APPKEY"], os.environ["KIS_APPSECRET"]
tok = up.token(key, sec)
now = datetime.now(timezone(timedelta(hours=9)))
def call(q, tr_cont=""):
    url = up.KIS + "/uapi/domestic-stock/v1/ksdinfo/dividend?" + "&".join(f"{k}={v}" for k, v in q.items())
    req = urllib.request.Request(url, headers={"content-type": "application/json; charset=utf-8",
        "authorization": "Bearer " + tok, "appkey": key, "appsecret": sec, "tr_id": "HHKDB669102C0", "custtype": "P", "tr_cont": tr_cont})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode()), r.headers.get("tr_cont")
base = dict(CTS="", GB1="0", F_DT=(now - timedelta(days=380)).strftime("%Y%m%d"), T_DT=(now + timedelta(days=90)).strftime("%Y%m%d"), SHT_CD="", HIGH_GB="")
j, tc = call(base)
print("rt", j.get("rt_cd"), j.get("msg1"), "tr_cont", tc, "keys", list(j.keys()))
rows = j.get("output1") or []
print("rows", len(rows)); [print(json.dumps(r, ensure_ascii=False)[:500]) for r in rows[:3]]
print("dates", rows[0].get("record_date") if rows else None, rows[-1].get("record_date") if rows else None)
tot = len(rows); page = 1
while tc in ("M", "F") and page < 40:
    time.sleep(0.5)
    j, tc = call(base, "N"); r2 = j.get("output1") or []; tot += len(r2); page += 1
    if page in (2, 3): print("page", page, len(r2), r2[0].get("record_date") if r2 else None, r2[-1].get("record_date") if r2 else None, j.get("msg1"))
print("pages", page, "total", tot, "last tr_cont", tc)
for code in ("005930", "105560", "033780"):
    time.sleep(0.5); q = dict(base); q["SHT_CD"] = code
    j, _ = call(q); rr = j.get("output1") or []
    print(code, len(rr), [(r.get("record_date"), r.get("divi_kind"), r.get("per_sto_divi_amt"), r.get("divi_pay_dt")) for r in rr[:8]])
