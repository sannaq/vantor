#!/usr/bin/env python3
"""(임시) 한국투자 API 신규 자료 연결 시험 — 공개 시세 자료만 출력, 키·토큰은 출력하지 않는다."""
import json, os, sys, time, urllib.request
from datetime import datetime, timedelta, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update_pension as up  # noqa

KST = timezone(timedelta(hours=9))
key, sec = os.environ["KIS_APPKEY"], os.environ["KIS_APPSECRET"]
tok = up.token(key, sec)
today = datetime.now(KST)
d0 = (today - timedelta(days=10)).strftime("%Y%m%d")
d1 = today.strftime("%Y%m%d")
d2 = (today + timedelta(days=30)).strftime("%Y%m%d")

def call(name, path, tr, q):
    url = up.KIS + path + "?" + "&".join(f"{k}={v}" for k, v in q.items())
    req = urllib.request.Request(url, headers={"content-type": "application/json; charset=utf-8",
        "authorization": "Bearer " + tok, "appkey": key, "appsecret": sec, "tr_id": tr, "custtype": "P"})
    print("=====", name, tr)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            j = json.loads(r.read().decode())
    except Exception as e:
        print("ERR", type(e).__name__, str(e)[:200]); return
    print("rt_cd", j.get("rt_cd"), j.get("msg_cd"), j.get("msg1"))
    for k, v in j.items():
        if k.startswith("output"):
            rows = v if isinstance(v, list) else [v]
            print(k, "rows", len(rows))
            for row in rows[:3]:
                print(json.dumps(row, ensure_ascii=False)[:900])
    time.sleep(0.5)

call("공매도 일별(삼성전자)", "/uapi/domestic-stock/v1/quotations/daily-short-sale", "FHPST04830000",
     dict(FID_COND_MRKT_DIV_CODE="J", FID_INPUT_ISCD="005930", FID_INPUT_DATE_1=d0, FID_INPUT_DATE_2=d1))
call("공매도 상위", "/uapi/domestic-stock/v1/ranking/short-sale", "FHPST04820000",
     dict(FID_APLY_RANG_VOL="", FID_COND_MRKT_DIV_CODE="J", FID_COND_SCR_DIV_CODE="20482", FID_INPUT_ISCD="0000",
          FID_PERIOD_DIV_CODE="D", FID_INPUT_CNT_1="0", FID_TRGT_EXLS_CLS_CODE="", FID_TRGT_CLS_CODE="",
          FID_APLY_RANG_PRC_1="", FID_APLY_RANG_PRC_2=""))
call("공모주 청약일정", "/uapi/domestic-stock/v1/ksdinfo/pub-offer", "HHKDB669108C0",
     dict(SHT_CD="", CTS="", F_DT=d0, T_DT=d2))
call("증시자금 종합", "/uapi/domestic-stock/v1/quotations/mktfunds", "FHKST649100C0",
     dict(FID_INPUT_DATE_1=d1))
call("신용잔고 상위", "/uapi/domestic-stock/v1/ranking/credit-balance", "FHKST17010000",
     dict(FID_COND_SCR_DIV_CODE="11701", FID_INPUT_ISCD="0000", FID_OPTION="2", FID_COND_MRKT_DIV_CODE="J",
          FID_RANK_SORT_CLS_CODE="0"))
