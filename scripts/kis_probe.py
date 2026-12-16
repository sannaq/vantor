#!/usr/bin/env python3
"""(임시) 한국투자 순위 API 연결 시험 — 공개 시세만 출력."""
import json, os, sys, time, urllib.request
from datetime import datetime, timedelta, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update_pension as up  # noqa
key, sec = os.environ["KIS_APPKEY"], os.environ["KIS_APPSECRET"]
tok = up.token(key, sec)
now = datetime.now(timezone(timedelta(hours=9)))
def call(name, path, tr, q):
    url = up.KIS + path + "?" + "&".join(f"{k}={v}" for k, v in q.items())
    req = urllib.request.Request(url, headers={"content-type": "application/json; charset=utf-8",
        "authorization": "Bearer " + tok, "appkey": key, "appsecret": sec, "tr_id": tr, "custtype": "P"})
    print("=====", name, tr)
    try:
        with urllib.request.urlopen(req, timeout=20) as r: j = json.loads(r.read().decode())
    except Exception as e:
        print("ERR", type(e).__name__, str(e)[:200]); return
    print("rt_cd", j.get("rt_cd"), j.get("msg_cd"), j.get("msg1"))
    for k, v in j.items():
        if k.startswith("output"):
            rows = v if isinstance(v, list) else [v]
            print(k, "rows", len(rows))
            for row in rows[:2]: print(json.dumps(row, ensure_ascii=False)[:700])
    time.sleep(0.6)
T = dict(FID_TRGT_CLS_CODE="0", FID_TRGT_EXLS_CLS_CODE="0")
call("거래증가율", "/uapi/domestic-stock/v1/quotations/volume-rank", "FHPST01710000",
     dict(FID_COND_MRKT_DIV_CODE="J", FID_COND_SCR_DIV_CODE="20171", FID_INPUT_ISCD="0000", FID_DIV_CLS_CODE="0",
          FID_BLNG_CLS_CODE="1", FID_TRGT_CLS_CODE="111111111", FID_TRGT_EXLS_CLS_CODE="0000000000",
          FID_INPUT_PRICE_1="", FID_INPUT_PRICE_2="", FID_VOL_CNT="", FID_INPUT_DATE_1=""))
call("시간외 등락 상승", "/uapi/domestic-stock/v1/ranking/overtime-fluctuation", "FHPST02340000",
     dict(FID_COND_MRKT_DIV_CODE="J", FID_MRKT_CLS_CODE="", FID_COND_SCR_DIV_CODE="20234", FID_INPUT_ISCD="0000",
          FID_DIV_CLS_CODE="2", FID_INPUT_PRICE_1="", FID_INPUT_PRICE_2="", FID_VOL_CNT="", **T))
call("신고가 근접", "/uapi/domestic-stock/v1/ranking/near-new-highlow", "FHPST01870000",
     dict(FID_APLY_RANG_VOL="0", FID_COND_MRKT_DIV_CODE="J", FID_COND_SCR_DIV_CODE="20187", FID_DIV_CLS_CODE="0",
          FID_INPUT_CNT_1="", FID_INPUT_CNT_2="", FID_PRC_CLS_CODE="0", FID_INPUT_ISCD="0000",
          FID_APLY_RANG_PRC_1="", FID_APLY_RANG_PRC_2="", **T))
call("배당률 상위", "/uapi/domestic-stock/v1/ranking/dividend-rate", "HHKDB13470100",
     dict(CTS_AREA="", GB1="0", UPJONG="0001", GB2="0", GB3="2", F_DT=(now - timedelta(days=400)).strftime("%Y%m%d"),
          T_DT=now.strftime("%Y%m%d"), GB4="0"))
call("관심종목 등록 상위", "/uapi/domestic-stock/v1/ranking/top-interest-stock", "FHPST01800000",
     dict(FID_INPUT_ISCD_2="000000", FID_COND_MRKT_DIV_CODE="J", FID_COND_SCR_DIV_CODE="20180", FID_INPUT_ISCD="0000",
          FID_TRGT_CLS_CODE="0", FID_TRGT_EXLS_CLS_CODE="0", FID_INPUT_PRICE_1="", FID_INPUT_PRICE_2="",
          FID_VOL_CNT="", FID_DIV_CLS_CODE="0", FID_INPUT_CNT_1="1"))
call("외국인 소진율 상위", "/uapi/domestic-stock/v1/ranking/foreign-institution-total", "FHPTJ04400000",
     dict(FID_COND_MRKT_DIV_CODE="V", FID_COND_SCR_DIV_CODE="16449", FID_INPUT_ISCD="0000", FID_DIV_CLS_CODE="0",
          FID_RANK_SORT_CLS_CODE="0", FID_ETC_CLS_CODE="0"))
call("등락률 상승", "/uapi/domestic-stock/v1/ranking/fluctuation", "FHPST01700000",
     dict(fid_cond_mrkt_div_code="J", fid_cond_scr_div_code="20170", fid_input_iscd="0000", fid_rank_sort_cls_code="0",
          fid_input_cnt_1="0", fid_prc_cls_code="0", fid_input_price_1="", fid_input_price_2="", fid_vol_cnt="",
          fid_trgt_cls_code="0", fid_trgt_exls_cls_code="0", fid_div_cls_code="0", fid_rsfl_rate1="", fid_rsfl_rate2=""))
