#!/usr/bin/env python3
"""공매도 · 공모주 일정 · 시장 과열 지표 (12/16) — 한국투자증권 Open API → feeds/extra.json

- short : 시총 상위(update_flow.UNIVERSE, 외국인·기관·연기금과 같은 범위) 종목별 공매도 일별추이(FHPST04830000).
          기준일 = 공매도 수치가 대부분 종목에 올라온 가장 최근 거래일. 비중 상위·금액 상위·직전 5일 평균 대비 급증.
- ipo   : 공모주 청약 일정(HHKDB669108C0) — 7일 전 ~ 45일 뒤.
- funds : 증시자금 종합(FHKST649100C0) — 고객예탁금·신용융자잔고·미수금 (억원), 최근 60거래일.
- credit: 신용잔고율 상위(FHKST17010000) — 빚으로 산 비중이 높은 종목.
- margin: (12/16) 금융투자협회 FreeSIS '증시자금추이' — 위탁매매 미수금·실제 반대매매 금액(억원)·비중(%). 키 불필요, 세션 쿠키만.
비밀값(KIS_APPKEY·KIS_APPSECRET)이 없거나 실패하면 기존 파일을 그대로 두고 0 으로 끝낸다.
공매도는 기준일이 바뀔 때만, 나머지는 3시간에 한 번만 다시 받는다.
"""
import json
import os
import sys
import time
import http.cookiejar
import urllib.request
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update_flow as uf  # noqa: E402
import update_pension as up  # noqa: E402

KST = timezone(timedelta(hours=9))
OUT = os.path.join(os.path.dirname(uf.OUT), "extra.json")


def kis(tok, key, sec, path, tr, q):
    url = up.KIS + path + "?" + "&".join(f"{k}={v}" for k, v in q.items())
    req = urllib.request.Request(url, headers={
        "content-type": "application/json; charset=utf-8", "authorization": "Bearer " + tok,
        "appkey": key, "appsecret": sec, "tr_id": tr, "custtype": "P"})
    for i in range(3):
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                j = json.loads(r.read().decode())
            if j.get("rt_cd") == "0":
                return j
            if "초과" in str(j.get("msg1")):
                time.sleep(1)
                continue
            print("  응답 오류", tr, j.get("msg_cd"), j.get("msg1"))
            return None
        except Exception as e:  # noqa
            print("  호출 실패", tr, type(e).__name__)
            time.sleep(1 + i)
    return None


def n(v):
    try:
        return float(str(v).strip() or 0)
    except ValueError:
        return 0.0


def fetch_short(tok, key, sec, now):
    d0 = (now - timedelta(days=14)).strftime("%Y%m%d")
    d1 = now.strftime("%Y%m%d")
    per = []  # (name, code, {date: row})
    for code, name in up.universe():
        j = kis(tok, key, sec, "/uapi/domestic-stock/v1/quotations/daily-short-sale", "FHPST04830000",
                dict(FID_COND_MRKT_DIV_CODE="J", FID_INPUT_ISCD=code, FID_INPUT_DATE_1=d0, FID_INPUT_DATE_2=d1))
        rows = (j or {}).get("output2") or []
        if rows:
            per.append((name, code, {r.get("stck_bsop_date"): r for r in rows}))
        time.sleep(0.08)
    if len(per) < 50:
        print("공매도: 조회된 종목 부족", len(per))
        return None
    # 기준일: 공매도 체결이 절반 넘는 종목에 올라온 가장 최근 날짜 (장중·장 직후엔 당일 값이 0)
    dates = sorted({d for _, _, m in per for d in m if d}, reverse=True)
    base = None
    for d in dates:
        filled = sum(1 for _, _, m in per if d in m and n(m[d].get("ssts_cntg_qty")) > 0)
        if filled >= len(per) * 0.5:
            base = d
            break
    if not base:
        print("공매도: 기준일을 정하지 못함")
        return None
    items = []
    for name, code, m in per:
        r = m.get(base)
        if not r:
            continue
        prev = [m[d] for d in dates if d < base and d in m][:5]
        avg5 = sum(n(x.get("ssts_vol_rlim")) for x in prev) / len(prev) if prev else None
        items.append({"n": name, "c": code, "r": round(n(r.get("ssts_vol_rlim")), 2),
                      "a": round(n(r.get("ssts_tr_pbmn")) / 1e8, 1), "ch": round(n(r.get("prdy_ctrt")), 2),
                      "avg5": None if avg5 is None else round(avg5, 2)})
    ratio = sorted(items, key=lambda x: -x["r"])[:10]
    amount = sorted(items, key=lambda x: -x["a"])[:10]
    surge = sorted([x for x in items if x["avg5"] is not None and x["r"] >= 3 and x["r"] >= x["avg5"] * 2],
                   key=lambda x: -(x["r"] - x["avg5"]))[:10]
    avg_all = round(sum(x["r"] for x in items) / len(items), 2)
    return {"date": base, "n": len(items), "avg": avg_all, "ratio": ratio, "amount": amount, "surge": surge}


def fetch_ipo(tok, key, sec, now):
    j = kis(tok, key, sec, "/uapi/domestic-stock/v1/ksdinfo/pub-offer", "HHKDB669108C0",
            dict(SHT_CD="", CTS="", F_DT=(now - timedelta(days=7)).strftime("%Y%m%d"),
                 T_DT=(now + timedelta(days=45)).strftime("%Y%m%d")))
    if j is None:
        return None
    out = []
    for r in j.get("output1") or []:
        sub = str(r.get("subscr_dt") or "").replace("/", "-").split("~")
        s0 = sub[0].strip() if sub else ""
        s1 = sub[1].strip() if len(sub) > 1 else s0
        lst = str(r.get("list_dt") or "").strip().replace("/", "-")
        out.append({"n": str(r.get("isin_name") or "").strip(), "c": str(r.get("sht_cd") or "").strip(),
                    "px": int(n(r.get("fix_subscr_pri"))), "s0": s0, "s1": s1,
                    "pay": str(r.get("pay_dt") or "").strip().replace("/", "-"), "list": lst,
                    "mgr": str(r.get("lead_mgr") or "").strip()})
    out.sort(key=lambda x: (x["s0"], x["n"]))
    return out


def fetch_funds(tok, key, sec, now):
    j = kis(tok, key, sec, "/uapi/domestic-stock/v1/quotations/mktfunds", "FHKST649100C0",
            dict(FID_INPUT_DATE_1=now.strftime("%Y%m%d")))
    rows = (j or {}).get("output") or []
    if not rows:
        return None
    rows = sorted(rows, key=lambda r: r.get("bsop_date") or "")[-60:]
    # [날짜, 고객예탁금, 신용융자잔고, 미수금, 코스피] — 금액 단위 억원
    return [[r.get("bsop_date"), int(n(r.get("cust_dpmn_amt"))), int(n(r.get("crdt_loan_rmnd"))),
             int(n(r.get("uncl_amt"))), round(n(r.get("bstp_nmix_prpr")), 2)] for r in rows]


FREESIS = "https://freesis.kofia.or.kr"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


MARGIN_RELAY = "https://vantor-scheduler.wlsghman1.workers.dev/margin"


def fetch_margin(now):
    """(12/16) 깃허브 서버(미국)는 금융투자협회에 접속이 막혀 있어 클라우드플레어 예약기(/margin)를 거쳐 받는다. 실패하면 직접 한 번."""
    try:
        req = urllib.request.Request(MARGIN_RELAY, headers={"User-Agent": "vantor-flow"})
        with urllib.request.urlopen(req, timeout=40) as r:
            j = json.loads(r.read().decode())
        if j.get("ok") and j.get("data"):
            return j["data"]
        print("  반대매매 중계: 실패", j.get("error"), j.get("colo"))
    except Exception as e:  # noqa
        print("  반대매매 중계: 호출 실패", type(e).__name__)
    return fetch_margin_direct(now)


def fetch_margin_direct(now):
    """금융투자협회 증시자금추이 — 첫 화면으로 세션 쿠키를 받은 뒤 같은 세션으로 자료 요청 (쿠키 없으면 빈 응답)."""
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.addheaders = [("User-Agent", UA)]
    body = json.dumps({"dmSearch": {"tmpV40": "1000000", "tmpV41": "1", "tmpV1": "D",
                                    "tmpV45": (now - timedelta(days=100)).strftime("%Y%m%d"),
                                    "tmpV46": now.strftime("%Y%m%d"), "OBJ_NM": "STATSCU0100000060BO"}}).encode()
    for i in range(1):
        try:
            op.open(FREESIS + "/stat/main.do", timeout=20).read()
            req = urllib.request.Request(FREESIS + "/meta/getMetaDataList.do", data=body, headers={
                "Content-Type": "application/json; charset=UTF-8", "Origin": FREESIS, "X-Requested-With": "XMLHttpRequest",
                "Referer": FREESIS + "/stat/FreeSIS.do?parentDivId=MSIS10000000000000&serviceId=STATSCU0100000060"})
            raw = op.open(req, timeout=20).read().decode()
            rows = json.loads(raw).get("ds1") or [] if raw.strip() else []
            if rows:
                rows = sorted(rows, key=lambda r: r.get("TMPV1") or "")[-60:]
                # [날짜, 투자자예탁금(억), 위탁매매 미수금(억), 실제 반대매매(억), 미수금 대비 반대매매 비중(%)] — 원자료 단위 백만원
                return [[r["TMPV1"], round(n(r.get("TMPV2")) / 100), round(n(r.get("TMPV5")) / 100),
                         round(n(r.get("TMPV6")) / 100, 1), n(r.get("TMPV7"))] for r in rows]
            print("  금융투자협회: 빈 응답", i + 1)
        except Exception as e:  # noqa
            print("  금융투자협회: 호출 실패", type(e).__name__)
        time.sleep(3 + i * 3)
    return None


def fetch_credit(tok, key, sec):
    j = kis(tok, key, sec, "/uapi/domestic-stock/v1/ranking/credit-balance", "FHKST17010000",
            dict(FID_COND_SCR_DIV_CODE="11701", FID_INPUT_ISCD="0000", FID_OPTION="2",
                 FID_COND_MRKT_DIV_CODE="J", FID_RANK_SORT_CLS_CODE="0"))
    if j is None:
        return None
    head = j.get("output1") or {}
    if isinstance(head, list):
        head = head[0] if head else {}
    top = [{"n": str(r.get("hts_kor_isnm") or "").strip(), "c": r.get("mksc_shrn_iscd"),
            "rate": round(n(r.get("whol_loan_rmnd_rate")), 2), "inc": round(n(r.get("nday_vrss_loan_rmnd_inrt")), 2),
            "ch": round(n(r.get("prdy_ctrt")), 2)} for r in (j.get("output2") or [])[:10]]
    return {"date": head.get("stnd_date2") or head.get("stnd_date1"), "top": top}


def main():
    key, sec = os.getenv("KIS_APPKEY"), os.getenv("KIS_APPSECRET")
    if not (key and sec):
        print("추가 자료: KIS_APPKEY·KIS_APPSECRET 비밀값 없음 — 건너뜀")
        return 0
    try:
        old = json.load(open(OUT, encoding="utf-8"))
    except Exception:  # noqa
        old = {}
    try:
        flow = json.load(open(uf.OUT, encoding="utf-8"))
    except Exception:  # noqa
        flow = {}
    now = datetime.now(KST)
    smart_day = ((flow.get("smart") or {}).get("date") or "").replace("-", "")
    need_short = bool(smart_day) and (old.get("short") or {}).get("date") != smart_day
    try:
        last = datetime.strptime(old.get("checked", ""), "%Y-%m-%d %H:%M").replace(tzinfo=KST)
    except ValueError:
        last = None
    need_rest = last is None or now - last >= timedelta(hours=3)
    if os.getenv("EXTRA_FORCE") == "1":
        need_short = need_rest = True
    if not (need_short or need_rest):
        print("추가 자료: 이미 최신")
        return 0
    try:
        tok = up.token(key, sec)
    except Exception as e:  # noqa
        print("추가 자료: 토큰 발급 실패", type(e).__name__, file=sys.stderr)
        return 0
    new = dict(old)
    msg = []
    if need_rest:
        margin = fetch_margin(now)
        if margin:
            new["margin"] = margin
            msg.append(f"반대매매 {margin[-1][0]}")
        ipo = fetch_ipo(tok, key, sec, now)
        if ipo is not None:
            new["ipo"] = ipo
            msg.append(f"공모주 {len(ipo)}")
        funds = fetch_funds(tok, key, sec, now)
        if funds:
            new["funds"] = funds
            msg.append(f"증시자금 {funds[-1][0]}")
        credit = fetch_credit(tok, key, sec)
        if credit and credit["top"]:
            new["credit"] = credit
            msg.append(f"신용잔고 {credit['date']}")
        new["checked"] = now.strftime("%Y-%m-%d %H:%M")
    if need_short:
        short = fetch_short(tok, key, sec, now)
        if short:
            new["short"] = short
            msg.append(f"공매도 {short['date']} {short['n']}종목")
    data_keys = ("ipo", "funds", "credit", "short", "margin")
    same = bool(old) and all(new.get(k) == old.get(k) for k in data_keys)
    new["updated"] = old.get("updated") if same else now.strftime("%Y-%m-%d %H:%M")
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(new, f, ensure_ascii=False, indent=1)
    print("추가 자료 갱신:", " · ".join(msg) or "변경 없음")
    return 0


if __name__ == "__main__":
    sys.exit(main())
