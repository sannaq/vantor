#!/usr/bin/env python3
"""연기금 순매수·순매도 TOP5 (억원) — 한국투자증권 Open API.

(12/09) 네이버·다음은 기관 안의 연기금을 따로 주지 않고, KRX 는 로그인(카카오 가입은 자동화 불가)이 필요하다.
한국투자증권 '종목별 투자자매매동향(일별)'(FHPTJ04160001) 의 기금 순매수 수량(fund_ntby_qty)을
시총 상위 종목(update_flow.UNIVERSE, 외국인·기관 TOP5 와 같은 범위)마다 조회해 종가×수량으로 억원 환산한다.
- GitHub 비밀값 KIS_APPKEY·KIS_APPSECRET 필요. 없거나 실패하면 아무것도 바꾸지 않고 0 으로 끝낸다.
- 결과는 feeds/flow.json 의 "pension" 키(update_flow.py 는 기존 키를 보존한다).
- 이미 같은 날짜가 있으면 토큰도 받지 않는다(KIS 는 잦은 토큰 발급을 제한한다).
"""
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update_flow as uf  # noqa: E402

KST = timezone(timedelta(hours=9))
OUT = uf.OUT
KIS = "https://openapi.koreainvestment.com:9443"


def post_json(url, body):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode())


def token(key, sec):
    # (12/16) 같은 실행 안의 다른 단계(update_extra.py)와 토큰을 나눠 쓴다 — KIS 는 토큰 발급을 1분 1회로 제한한다.
    f = os.getenv("KIS_TOKEN_FILE")
    if f and os.path.exists(f):
        t = open(f).read().strip()
        if t:
            return t
    t = post_json(KIS + "/oauth2/tokenP", {"grant_type": "client_credentials", "appkey": key, "appsecret": sec})["access_token"]
    if f:
        with open(f, "w") as fh:
            fh.write(t)
        os.chmod(f, 0o600)
    return t


def investor_daily(tok, key, sec, code, day):
    q = f"FID_COND_MRKT_DIV_CODE=J&FID_INPUT_ISCD={code}&FID_INPUT_DATE_1={day}&FID_ORG_ADJ_PRC=&FID_ETC_CLS_CODE="
    req = urllib.request.Request(KIS + "/uapi/domestic-stock/v1/quotations/investor-trade-by-stock-daily?" + q, headers={
        "content-type": "application/json; charset=utf-8", "authorization": "Bearer " + tok,
        "appkey": key, "appsecret": sec, "tr_id": "FHPTJ04160001", "custtype": "P"})
    for i in range(3):
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                j = json.loads(r.read().decode())
            if j.get("rt_cd") == "0":
                return j.get("output2") or []
            if "초과" in str(j.get("msg1")):  # 초당 거래건수 초과
                time.sleep(1)
                continue
            return []
        except Exception:  # noqa
            time.sleep(1 + i)
    return []


def universe():
    out = []
    for mkt, size in uf.UNIVERSE.items():
        for page in range(1, size // 50 + 1):
            for s in uf.get(f"/stocks/marketValue/{mkt}?page={page}&pageSize=50").get("stocks", []):
                if s.get("stockEndType") == "stock":
                    out.append((s["itemCode"], s["stockName"]))
    return out


def main():
    key, sec = os.getenv("KIS_APPKEY"), os.getenv("KIS_APPSECRET")
    if not (key and sec):
        print("연기금: KIS_APPKEY·KIS_APPSECRET 비밀값 없음 — 건너뜀")
        return 0
    try:
        old = json.load(open(OUT, encoding="utf-8"))
    except Exception:  # noqa
        print("연기금: flow.json 없음 — 건너뜀")
        return 0
    # 기준일 = 외국인·기관 TOP5 와 같은 '직전 확정 거래일'
    day = ((old.get("smart") or {}).get("date") or "").replace("-", "")
    if not day:
        print("연기금: 기준 거래일 없음 — 건너뜀")
        return 0
    if (old.get("pension") or {}).get("date") == day and "map" in (old.get("pension") or {}):
        print("연기금: 이미 최신", day)
        return 0
    try:
        tok = token(key, sec)
    except Exception as e:  # noqa
        print("연기금: 토큰 발급 실패", type(e).__name__, file=sys.stderr)
        return 0
    rows, seen, pmap = [], 0, {}
    for code, name in universe():
        for r in investor_daily(tok, key, sec, code, day):
            if r.get("stck_bsop_date") == day:
                seen += 1
                v = uf.n(r.get("fund_ntby_qty")) * uf.n(r.get("stck_clpr")) / 1e8
                pmap[code] = round(v, 1)  # 조건 검색기용: 코드 → 연기금 순매수(억원)
                if abs(v) >= 1:
                    rows.append((name, v))
                break
        time.sleep(0.08)
    if seen < 50:
        print("연기금: 조회된 종목 부족", seen, "— 아직 집계 전이거나 키 문제")
        return 0
    buy = sorted([r for r in rows if r[1] > 0], key=lambda r: -r[1])[:5]
    sell = sorted([r for r in rows if r[1] < 0], key=lambda r: r[1])[:5]
    old["pension"] = {"date": day, "n": seen,
                      "buy": [[n, int(round(v))] for n, v in buy],
                      "sell": [[n, int(round(-v))] for n, v in sell], "map": pmap}
    old["updated"] = datetime.now(KST).strftime("%Y-%m-%d %H:%M")
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(old, f, ensure_ascii=False, indent=1)
    print("연기금 갱신:", day, seen, "종목 · 순매수", len(buy), "순매도", len(sell))
    return 0


if __name__ == "__main__":
    sys.exit(main())
