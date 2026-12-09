#!/usr/bin/env python3
"""연기금 순매수·순매도 TOP5 (억원) — 한국거래소(KRX) 확정 자료.

(12/09) 네이버·다음은 기관 안의 연기금을 따로 주지 않고, KRX 정보데이터시스템은 로그인이 필요하다.
GitHub 비밀값 KRX_ID·KRX_PW(KRX 회원 아이디·비밀번호)로 pykrx 가 로그인해 받는다.
- 결과는 feeds/flow.json 의 "pension" 키에 넣는다(update_flow.py 는 기존 키를 보존한다).
- 비밀값이 없거나 로그인·조회가 실패하면 아무것도 바꾸지 않고 0 으로 끝낸다(수급 갱신을 막지 않음).
- 이미 같은 날짜가 들어 있으면 다시 받지 않는다.
"""
import contextlib
import io
import json
import os
import sys
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "feeds", "flow.json")


def quiet(fn, *a):
    # pykrx 는 로그인 아이디 등을 print 한다 → 공개 로그에 남지 않게 삼킨다
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        return fn(*a)


def fetch(day):
    from pykrx import stock
    rows = []
    for mkt in ("KOSPI", "KOSDAQ"):
        df = quiet(stock.get_market_net_purchases_of_equities, day, day, mkt, "연기금")
        if df is None or df.empty:
            continue
        for _, r in df.iterrows():
            v = float(r["순매수거래대금"]) / 1e8
            if abs(v) >= 1:
                rows.append((str(r["종목명"]), v))
    return rows


def main():
    if not (os.getenv("KRX_ID") and os.getenv("KRX_PW")):
        print("연기금: KRX_ID·KRX_PW 비밀값 없음 — 건너뜀")
        return 0
    try:
        old = json.load(open(OUT, encoding="utf-8"))
    except Exception:  # noqa
        print("연기금: flow.json 없음 — 건너뜀")
        return 0
    have = (old.get("pension") or {}).get("date")
    now = datetime.now(KST)
    # 오늘 자료는 장 마감 확정(대략 16시) 뒤에만 의미가 있다 → 그 전에는 직전 거래일부터 본다
    start = now if now.hour >= 16 else now - timedelta(days=1)
    for back in range(0, 8):
        d = start - timedelta(days=back)
        if d.weekday() >= 5:
            continue
        day = d.strftime("%Y%m%d")
        if day == have:
            print("연기금: 이미 최신", day)
            return 0
        try:
            rows = fetch(day)
        except Exception as e:  # noqa
            print("연기금 조회 실패:", type(e).__name__, str(e)[:200], file=sys.stderr)
            return 0
        if len(rows) < 10:  # 휴장일이거나 아직 집계 전
            continue
        buy = sorted([r for r in rows if r[1] > 0], key=lambda r: -r[1])[:5]
        sell = sorted([r for r in rows if r[1] < 0], key=lambda r: r[1])[:5]
        old["pension"] = {"date": day,
                          "buy": [[n, int(round(v))] for n, v in buy],
                          "sell": [[n, int(round(-v))] for n, v in sell]}
        old["updated"] = now.strftime("%Y-%m-%d %H:%M")
        with open(OUT, "w", encoding="utf-8") as f:
            json.dump(old, f, ensure_ascii=False, indent=1)
        print("연기금 갱신:", day, "순매수", len(buy), "순매도", len(sell))
        return 0
    print("연기금: 최근 거래일 자료 없음(로그인 실패 가능)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
