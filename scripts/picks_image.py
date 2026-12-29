#!/usr/bin/env python3
"""종합 평점 추천 → 디스코드 (장마감 후 1회).

feeds/stock-picks.json(scripts/score_all.mjs 결과)을 한 장짜리 이미지로 그려 웹후크에 올린다.
환경변수: DISCORD_RECO_WEBHOOK (없으면 PNG 만 만들고 끝), OUT_DIR (기본 /tmp/brief-img)
         MKT=US → 미장(feeds/stock-picks-us.json, 미국 장마감 뒤 아침 7시 KST)
"""
import html
import json
import os
import sys
import urllib.request
import uuid

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UP, DN, FLAT = "#2ebd85", "#f6465d", "#9aa4b2"
VIEWC = {"추천": UP, "중립": "#f0b90b", "매수 금지": DN}
US = os.environ.get("MKT") == "US"
PARTS = [("모멘텀", 67), ("흑자", 33)] if US else [("안정성", 60), ("고점 근접", 40)]  # score-core.js (미장은 W_US)
SFX = "-us" if US else ""
E = lambda s: html.escape(str(s if s is not None else ""))


def sgn(v, d=2):
    return "—" if v is None else f"{v:+.{d}f}%"


def col(v):
    return FLAT if v is None or abs(v) < 0.005 else (UP if v > 0 else DN)


def bars(parts):
    out = []
    for (lab, mx), v in zip(PARTS, parts):
        w = max(0, min(100, v / mx * 100))
        out.append(f'<div class="pb"><span>{lab}</span><div class="pt"><div style="width:{w:.0f}%"></div></div><b>{v:g}</b></div>')
    return "".join(out)


def chg(x, i, weak):
    """직전 거래일 대비 — 상위 10은 NEW/▲▼, 매수 금지는 NEW 만. 비교 기준이 없으면 빈칸."""
    if weak:
        return '<i class="cg nw">NEW</i>' if x.get("isNew") else ""
    if "was" not in x:
        return ""
    w = x["was"]
    if w is None:
        return '<i class="cg nw">NEW</i>'
    if w == i:
        return '<i class="cg">–</i>'
    return f'<i class="cg" style="color:{UP}">▲{w - i}</i>' if w > i else f'<i class="cg" style="color:{DN}">▼{i - w}</i>'


def dropped(p):
    ds = p.get("dropped") or []
    if not ds:
        return ""
    def one(d):
        now = f'지금 {d["pos"]}위' if d.get("pos") else "거래대금 기준 밖"
        sc = f' · {d["total"]}점 {E(d["view"])}' if d.get("total") is not None else ""
        return f'<b>{E(d["n"])}</b> {d["was"]}위 → {now}{sc}'
    return f'<div class="drop">빠진 종목: {" · ".join(one(d) for d in ds)}</div>'


def row(x, i, weak=False):
    hot = ' <span style="font-size:11px;color:#f0b90b;border:1px solid #f0b90b;border-radius:6px;padding:0 5px">⚠ 과열</span>' if (not weak and any(str(b).startswith("⚠ 과열") for b in x.get("bad") or [])) else ""
    why = x["bad"] if weak else x["good"]
    why = why or (x["good"] if weak else x["bad"]) or ["뚜렷한 특징 없음"]
    per = f'PER {x["per"]:.1f}' if x.get("per") else "PER —"
    if US:
        mom = "—" if x.get("mom") is None else f'{x["mom"] * 100:+.0f}%'
        mid = (f'${x["px"]:,.2f} <span style="color:{col(x.get("day"))}">{sgn(x.get("day"))}</span> · 20일 <span style="color:{col(x.get("ret20"))}">{sgn(x.get("ret20"), 1)}</span>'
               f' · 1년 모멘텀 {mom} · {per} · 거래대금 ${x["tv20"] * 100:,.0f}M')
    else:
        mid = (f'{x["px"]:,.0f}원 <span style="color:{col(x.get("day"))}">{sgn(x.get("day"))}</span> · 20일 <span style="color:{col(x.get("ret20"))}">{sgn(x.get("ret20"), 1)}</span>'
               f' · 변동 ±{x["vol"] * 100:.1f}% · 고점 대비 {x["hiGap"] * 100:.0f}% · {per} · 거래대금 {x["tv20"]:,}억')
    return f"""<div class="rw">
 <div class="rk">{i}{chg(x, i, weak)}</div>
 <div class="sc" style="--g:{VIEWC[x["view"]]}"><b>{x["total"]}</b><span>{"금지" if x["view"] == "매수 금지" else x["view"]}</span></div>
 <div class="nm"><div class="n1">{E(x["n"])} <small>{E(x["c"])} · {E(x["mk"])}</small>{hot}</div>
  <div class="n2">{mid}</div>
  <div class="why">{" · ".join(E(w) for w in why[:3])}</div></div>
 <div class="pbs">{bars(x["parts"])}</div>
</div>"""


def brow(x, i, weak=False):
    """책 한 줄 — 순위·점수·이름·이유 1개·등락률·거래대금."""
    why = (x["bad"] if weak else x["good"]) or (x["good"] if weak else x["bad"]) or ["—"]
    hot = ' <i class="hot">⚠과열</i>' if (not weak and any(str(b).startswith("⚠ 과열") for b in x.get("bad") or [])) else ""
    tv = f'${x["tv20"] * 100:,.0f}M' if US else f'{x["tv20"]:,}억'
    px = f'${x["px"]:,.2f}' if US else f'{x["px"]:,.0f}원'
    lvl = ""
    if not weak and x.get("lv"):
        L, ex = x["lv"], x.get("ex") or {}
        M = (lambda v: "—" if v is None else f"${v:,.2f}") if US else (lambda v: "—" if v is None else f"{v:,.0f}")
        exs = f' · <b style="color:{col(ex.get("ret"))}">예상 {ex["ret"] * 100:+.1f}%</b>' if ex.get("ret") is not None else ""
        # 1차·2차 매수 / 1차·2차 매도 (2026-10-19 사용자 결정)
        sell = (f' · <span style="color:#4a9eff">매도 1차 {M(L["tg1"])} · 2차 {M(L["tg"])}</span>' if L.get("tg1") is not None and L.get("tg") is not None
                else (f' · <span style="color:#4a9eff">목표 {M(L["tg"])}</span>' if L.get("tg") is not None else ""))
        lvl = (f'<div class="b3"><span style="color:{UP}">매수 1차 {M(L["b1"])} · 2차 {M(L["b2"])}</span>' + sell
               + f' · <span style="color:{DN}">손절 {M(L["st"])}</span>' + exs + "</div>")
    return f"""<div class="br{' tall' if lvl else ''}"><div class="rk">{i}{chg(x, i, weak)}</div><b class="bs" style="color:{DN if weak else UP}">{x["total"]}</b>
 <div class="bn"><div class="b1">{E(x["n"])}{hot}</div><div class="b2">{E(why[0])}</div>{lvl}</div>
 <div class="bp"><div>{px} <span style="color:{col(x.get("day"))}">{sgn(x.get("day"))}</span></div><small>20일 <span style="color:{col(x.get("ret20"))}">{sgn(x.get("ret20"), 1)}</span> · {tv}</small></div></div>"""


CSS = """
*{margin:0;padding:0;box-sizing:border-box}
body{background:#0b0f16;font-family:'Noto Sans CJK KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#e8ecf3}
#card{width:1320px;padding:26px 28px 18px;background:#0f141c}
.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1px solid #222b38;padding-bottom:14px}
.hd h1{font-size:27px;font-weight:800;letter-spacing:-.5px}.hd .src{color:#7d8796;font-size:12.5px;font-weight:700;text-align:right;line-height:1.55}
.dist{display:flex;gap:10px;margin-top:14px}.dist div{flex:1;background:#151c27;border:1px solid #222b38;border-radius:12px;padding:10px 14px;font-size:12.5px;color:#9aa4b2}
.dist b{display:block;font-size:22px;margin-top:2px}
.sec{margin-top:16px;font-size:15px;font-weight:800;color:#c6cfdb;display:flex;justify-content:space-between;align-items:baseline}
.sec small{font-size:11.5px;color:#6f7a89;font-weight:600}
.rw{display:flex;gap:12px;align-items:center;background:#151c27;border:1px solid #222b38;border-radius:12px;padding:10px 14px;margin-top:8px}
.rk{width:34px;font-size:14px;font-weight:800;color:#6f7a89;text-align:center;flex:none}
.cg{display:block;font-style:normal;font-size:10.5px;font-weight:800;margin-top:2px;color:#6f7a89}.cg.nw{color:#0b0f16;background:#f0b90b;border-radius:4px;padding:0 2px}
.drop{margin-top:8px;font-size:12px;color:#9aa4b2;background:#151c27;border:1px dashed #2a3444;border-radius:10px;padding:8px 12px;line-height:1.6}.drop b{color:#d6dce5}
.sc{width:56px;height:56px;border-radius:12px;border:2px solid var(--g);display:flex;flex-direction:column;align-items:center;justify-content:center;flex:none}
.sc b{font-size:21px;line-height:1}.sc span{font-size:11px;font-weight:800;color:var(--g);margin-top:2px}
.nm{flex:1;min-width:0}.n1{font-size:16px;font-weight:800}.n1 small{font-size:11.5px;color:#6f7a89;font-weight:600}
.n2{font-size:12px;color:#9aa4b2;margin-top:2px}.why{font-size:12.5px;color:#d6dce5;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pbs{width:178px;flex:none}.pb{display:flex;align-items:center;gap:6px;font-size:11px;color:#9aa4b2;height:15px}
.pb span{width:50px}.pb b{width:20px;text-align:right;color:#d6dce5}
.pt{flex:1;height:6px;background:#1c2431;border-radius:3px;overflow:hidden}.pt div{height:100%;background:#4a9eff;border-radius:3px}
.trk{margin-top:12px;font-size:12px;color:#9aa4b2;background:#151c27;border:1px solid #222b38;border-radius:10px;padding:8px 12px;line-height:1.7}.trk div:first-child{font-weight:800;color:#c6cfdb}.trk small{color:#6f7a89}
.book{display:grid;grid-template-columns:1fr 1fr;margin-top:14px;background:#151c27;border:1px solid #222b38;border-radius:14px;overflow:hidden}
.pg{padding:12px 16px 10px}.pg+.pg{border-left:3px solid #0b0f16;box-shadow:inset 8px 0 12px -10px #000}
.pg h2{font-size:17px;font-weight:800;margin-bottom:4px;display:flex;justify-content:space-between;align-items:baseline}.pg h2 small{font-size:11.5px;color:#6f7a89;font-weight:600}
.br{display:flex;align-items:center;gap:10px;border-top:1px solid #222b38;padding:6px 0;height:52px}
.br.tall{height:70px}.b3{font-size:12px;color:#c6cfdb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.bs{width:30px;font-size:18px;text-align:center;flex:none}.bn{flex:1;min-width:0}.b1{font-size:15px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.b2{font-size:11.5px;color:#9aa4b2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bp{text-align:right;font-size:12.5px;font-weight:700;flex:none}.bp small{font-size:11px;color:#6f7a89;font-weight:600}
.hot{font-style:normal;font-size:10.5px;color:#f0b90b;border:1px solid #f0b90b;border-radius:5px;padding:0 4px;margin-left:4px}
.ft{margin-top:14px;font-size:11px;color:#5f6a79;text-align:center;line-height:1.6}
"""


def bt_line(p):
    """60거래일 보유 검증 한 줄 (feeds/backtest-60.json, 매달 갱신)."""
    try:
        with open(os.path.join(ROOT, f"feeds/backtest{SFX}-60.json"), encoding="utf-8") as f:
            b = json.load(f)
        g = b["all"]["groups"]
        return f'검증({b["all"]["from"][2:4]}.{int(b["all"]["from"][4:6])}~{b["all"]["to"][2:4]}.{int(b["all"]["to"][4:6])}, 60일 보유): 추천 {g["추천"]["x20"]:+.1f}%p · 매수 금지 {g["매수 금지"]["x20"]:+.1f}%p (시장 평균 대비)'
    except Exception:
        return "60일 보유 기준"


def track_line(p):
    """실제 성과 한 줄 (feeds/track-summary.json, scripts/track.mjs eval) — 그날 낸 추천이 1·5·20·60거래일 뒤 시장 평균보다 나았는지."""
    try:
        with open(os.path.join(ROOT, f"feeds/track-summary{SFX}.json"), encoding="utf-8") as f:
            t = json.load(f)
    except Exception:
        return ""
    pp = lambda v: "—" if v is None else f"{v * 100:+.1f}%p"
    pc = lambda v: "—" if v is None else f"{v * 100:.0f}%"
    parts, nxt = [], None
    for H in (1, 5, 20, 60):
        a = t["agg"].get(f"h{H}") or {}
        if a.get("n"):
            parts.append(f'{H}일 TOP10 <b style="color:{col(a.get("top"))}">{pp(a.get("top"))}</b>(적중 {pc(a.get("hitT"))}) · 추천 <b style="color:{col(a.get("buy"))}">{pp(a.get("buy"))}</b>({pc(a.get("hitB"))}) <small>{a["n"]}회</small>')
        elif not nxt and a.get("next"):
            nxt = f'{H}일 첫 결과 {int(a["next"][4:6])}/{int(a["next"][6:8])}경'
    if not parts and not nxt:
        return ""
    s0 = t.get("start", "")
    head = f'📈 실제 성과 ({int(s0[4:6])}/{int(s0[6:8])}부터 기록, 시장 평균 대비 · 적중 = 평균보다 나은 종목 비율)' if s0 else "📈 실제 성과"
    body = " &nbsp;|&nbsp; ".join(parts) if parts else "아직 결과 없음"
    return f'<div class="trk"><div>{head}</div><div>{body}{" · " + nxt if nxt else ""}</div></div>'


RULE_T = {"hold": "보유 끝 정리", "hi52": "52주 고점", "vp": "위쪽 최대 매물대"}


def rule_line(p):
    """매수·손절·목표 규칙과 예상 (feeds/levels-model*.json, 매달 스스로 고름) + 예상 경로 적중(실제 기록, 없으면 검증 구간)."""
    r = p.get("lvRule")
    if not r:
        return ""
    a = r["key"].split("|")
    t = RULE_T.get(a[2], "1차+" + a[2][3:] + "ATR")
    acc = ""
    try:
        with open(os.path.join(ROOT, f"feeds/track-summary{SFX}.json"), encoding="utf-8") as f:
            pa = [x for x in (json.load(f).get("path") or []) if x["n"] >= 20]
        if pa:
            x = pa[-1]
            acc = f' · 예상 경로 적중(실제 {x["d"]}거래일, {x["n"]}건): 가운데 범위 {x["in50"] * 100:.0f}% · 넓은 범위 {x["in80"] * 100:.0f}% <small>(목표 50%·80%)</small>'
    except Exception:
        pass
    if not acc:
        try:
            with open(os.path.join(ROOT, f"feeds/levels-model{SFX}.json"), encoding="utf-8") as f:
                cb = [x for x in json.load(f).get("calib") or [] if x["d"] == 20]
            if cb:
                acc = f' · 예상 경로 검증(과거 뒤 절반, 20거래일): 넓은 범위 적중 {cb[0]["in80"] * 100:.0f}% <small>(목표 80%, 실제 기록은 쌓이는 중)</small>'
        except Exception:
            pass
    chg = ' <b style="color:#f0b90b">· 이번 주 규칙 바뀜</b>' if r.get("changed") else ""
    return (f'<div class="trk"><div>🎯 매수·손절·목표 규칙 (매주 스스로 다시 고름){chg}</div>'
            f'<div>1차 {"20일선" if a[0] == "ma20" else "60일선"} 50% · 2차 그 아래 매물대 50% · 손절 2차−{a[1][1:]}ATR · 목표 {t} · 과거 검증: 예상 {r["ret"] * 100:+.1f}% · 이긴 비율 {r["win"] * 100:.0f}% · 목표 도달 {r["hit"] * 100:.0f}% · 손절 {r["stop"] * 100:.0f}% · 보통 {r["day"]}거래일{acc}</div></div>')


def spy_warn(p):
    s = p.get("spy") if US else None
    if not s or not s.get("below"):
        return ""
    return (f'<div style="margin-top:12px;padding:10px 14px;border:1px solid {DN};border-radius:12px;background:rgba(246,70,93,.10);font-size:13px">'
            f'⚠ <b>하락장 주의</b> — S&amp;P500(SPY ${s["px"]:,.2f})이 200일선(${s["ma200"]:,.2f})보다 {abs(s["gap"])}% 아래 · 모멘텀 종목 급반전 주의 (점수는 그대로)</div>')


def _kr_regime():
    """시장 국면 (feeds/breadth.json rows: [날짜, 60일선 위 %, 오른 종목 %, 신고가, 신저가, 표본, 동일가중 지수]) — 사이트 app.js _regimeOf 와 같은 기준"""
    try:
        with open(os.path.join(ROOT, "feeds/breadth.json"), encoding="utf-8") as f:
            r = json.load(f)["rows"]
        r20, a60 = r[-1][6] / r[-21][6] - 1, r[-1][1]
    except Exception:
        return None
    return {"k": "up" if r20 >= 0.04 and a60 >= 50 else "down" if (r20 <= -0.04 or a60 <= 35) else "side", "r20": r20, "a60": a60}


def regime_warn(p):
    """(2026-12-29 사용자 결정) 국내 이미지 맨 위 — 시장 국면 한 줄 + 성적 부진 경고 (feeds/track-summary.json warn)"""
    if US:
        return ""
    out = ""
    g = _kr_regime()
    if g:
        lab, c, msg = {"up": ("📈 상승장", UP, "이 추천은 덜 오를 수 있어요 — 덜 흔들리는 종목을 고르는 공식이라 오르는 장에선 뒤처지는 편"),
                       "down": ("📉 하락장", DN, "이 공식이 잘 버티는 구간 — 덜 빠지는 편이지만 손절 가격은 지키기"),
                       "side": ("➡️ 횡보장", "#c6cfdb", "방향이 뚜렷하지 않아요 — 추천과 시장 차이가 작게 나는 구간")}[g["k"]]
        out += (f'<div style="margin-top:12px;padding:10px 14px;border:1px solid {c};border-radius:12px;font-size:13px">'
                f'시장 국면 <b style="color:{c}">{lab}</b> (거래 활발 종목 지수 20일 {g["r20"] * 100:+.1f}% · 60일선 위 {round(g["a60"])}%) · {msg}</div>')
    try:
        with open(os.path.join(ROOT, "feeds/track-summary.json"), encoding="utf-8") as f:
            w = json.load(f).get("warn")
    except Exception:
        w = None
    if w and w.get("on"):
        fr, to = w["from"], w["to"]
        out += (f'<div style="margin-top:8px;padding:10px 14px;border:1px solid #f0b90b;border-radius:12px;background:rgba(240,185,11,.10);font-size:13px">'
                f'⚠ <b>추천 성적 부진</b> — 20일 결과가 나온 최근 추천 {w["n"]}번({int(fr[4:6])}/{int(fr[6:8])}~{int(to[4:6])}/{int(to[6:8])})이 평균 <b style="color:{DN}">{w["avg"] * 100:.1f}%p</b> 시장보다 낮았고 {w["lose"]}번 시장에 졌어요 · 추천만 보고 사지 말기</div>')
    return out


def weak_note():
    """매수 금지 칸 설명 — 국면별 (2026-12-29: 상승장에선 매수 금지 종목이 오히려 더 오른 기록)"""
    g = None if US else _kr_regime()
    if g and g["k"] == "up":
        return "상승장이라 참고만 · 하락장에서 피할 목록"
    if g and g["k"] == "down":
        return '<b style="color:#f6465d">하락장 · 지금 특히 피하기</b>'
    return "점수 낮은 순 · 약한 이유"


def fear_line(p):
    """시장 심리 한 줄 (feeds/fear-study.json, scripts/fear_study.py 매일 아침) — 공포탐욕지수 + 과거 같은 구간 추천 60일 성적 (2026-10-18)"""
    try:
        with open(os.path.join(ROOT, "feeds/fear-study.json"), encoding="utf-8") as f:
            j = json.load(f)
        n = j["now"]
        v = n["fg"]
        k = 0 if v < 25 else 1 if v < 45 else 2 if v < 55 else 3
        g = (j.get("picks") or {}).get("us60" if US else "kr60", {}).get("fg", [None] * 4)[k]
    except Exception:
        return ""
    c = DN if v < 25 else "#f0b90b" if v < 45 else "#c6cfdb" if v < 55 else UP
    tip = " · 과거엔 대체로 기회였지만 더 빠진 적도 있어 <b>나눠 사기</b>" if v < 25 else " · 과열 구간 → 새로 사는 크기 줄이기" if v >= 75 else ""
    past = f' · 과거 3년 같은 구간 추천 60일 뒤 평균 <b>{g["pick"]:+.1f}%</b> (시장 {g["mkt"]:+.1f}%, {g["n"]}주)' if g and g.get("n") else ""
    hy = f' · 하이일드 스프레드 {n["hy"]:.2f}%' if n.get("hy") is not None else ""
    return (f'<div style="margin-top:12px;padding:10px 14px;border:1px solid {c};border-radius:12px;font-size:13px">'
            f'😱 시장 심리 — 공포탐욕지수 <b style="color:{c}">{round(v)} {n["zone"]}</b> (지난주 {round(n["fgPrev1w"])}) · VIX {n["vix"]:.1f}{hy}{past}{tip}</div>')


def cmp_note(p):
    d = (p.get("prev") or {}).get("date")
    return f"순위 변화는 {int(d[4:6])}/{int(d[6:8])} 대비 · " if d else ""


def build(p):
    d = p["date"]
    day = f"{int(d[4:6])}월 {int(d[6:8])}일"
    dist = p["dist"]
    title = "미장 종목 추천" if US else "종목 추천"
    uni = f'나스닥·NYSE·AMEX {p["n"]:,}종목 채점' if US else f'코스피·코스닥 {p["n"]:,}종목 채점'
    src = "VANTOR · 미국 장마감 기준" if US else "VANTOR · 장마감 기준"
    rule = "1년 모멘텀 67<br>흑자 33" if US else "안정성 60<br>고점 근접 40"
    liq = f'20일 평균 거래대금 ${p["minTv"] * 100:,.0f}M 이상' if US else f'20일 평균 거래대금 {p["minTv"]}억 이상' + (' · 하락 추세 제외' if p.get("noDown") else '')
    return f"""<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>{CSS}</style></head><body><div id="card">
<div class="hd"><h1>🧭 {day} {title}</h1><div class="src">{src}<br>{uni}</div></div>
<div class="dist"><div>추천 ({p["cut"]["buy"]}점↑)<b style="color:{UP}">{dist["추천"]:,}</b></div><div>중립<b style="color:#f0b90b">{dist["중립"]:,}</b></div>
<div>매수 금지 ({p["cut"]["ban"]}점 미만)<b style="color:{DN}">{dist["매수 금지"]:,}</b></div><div>평점 기준 (백테스트로 고름)<b style="font-size:13px;line-height:1.5;color:#c6cfdb">{rule}</b></div></div>
{spy_warn(p)}{regime_warn(p)}{fear_line(p)}<div class="book">
<div class="pg"><h2><span style="color:{UP}">📈 추천 상위 {len(p["top"])}</span><small>{cmp_note(p)}{liq} {p["liquidN"]:,}종목 중</small></h2>
{"".join(brow(x, i + 1) for i, x in enumerate(p["top"]))}</div>
<div class="pg"><h2><span style="color:{DN}">📉 매수 금지 하위 {len(p["weak"])}</span><small>{weak_note()}</small></h2>
{"".join(brow(x, i + 1, True) for i, x in enumerate(p["weak"]))}</div></div>
{dropped(p)}
{track_line(p)}
{rule_line(p)}
<div class="ft">추천 = 그날 상위 20% · 매수 금지 = 하위 20% · {bt_line(p)}<br>
교육용 참고 지표이며 매매 신호가 아닙니다 · 투자 판단과 책임은 본인에게 있습니다 · 갱신 {E(p["updated"])}</div>
</div></body></html>"""


def post(webhook, png, p):
    d = p["date"]
    top = p["top"][:3]
    head = f"🇺🇸 **{int(d[4:6])}월 {int(d[6:8])}일(미국) 미장 종목 추천** — 나스닥·NYSE·AMEX {p['n']:,}종목 (미국 장마감 기준)" if US else f"🧭 **{int(d[4:6])}월 {int(d[6:8])}일 종목 추천** — 코스피·코스닥 {p['n']:,}종목 (장마감 기준)"
    lines = [f"{head} · 추천 {p['dist']['추천']} · 매수 금지 {p['dist']['매수 금지']}"]
    lines += [f"{i + 1}. **{x['n']}** {x['total']}점 · {', '.join(x['good'][:2]) or '—'}" for i, x in enumerate(top)]
    lines.append("상세 → https://sannaq.github.io/vantor/  ※ 교육용 참고, 매매 신호 아님")
    boundary = uuid.uuid4().hex
    with open(png, "rb") as f:
        img = f.read()
    body = (
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"payload_json\"\r\nContent-Type: application/json\r\n\r\n"
        + json.dumps({"content": "\n".join(lines), "username": "VANTOR 미장 추천" if US else "VANTOR 종목 추천"}, ensure_ascii=False)
        + f"\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"files[0]\"; filename=\"picks{SFX}-{d}.png\"\r\nContent-Type: image/png\r\n\r\n"
    ).encode() + img + f"\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(webhook, data=body, method="POST",
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}", "User-Agent": "vantor-picks"})
    with urllib.request.urlopen(req, timeout=60) as r:
        print(f"  디스코드 전송 {r.status}")


def main():
    with open(os.path.join(ROOT, f"feeds/stock-picks{SFX}.json"), encoding="utf-8") as f:
        p = json.load(f)
    out_dir = os.environ.get("OUT_DIR", "/tmp/brief-img")
    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, f"picks{SFX}-{p['date']}.png")
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        pg = b.new_page(viewport={"width": 1320, "height": 2200}, device_scale_factor=2, locale="ko-KR")
        pg.set_content(build(p), wait_until="load")
        pg.evaluate("document.fonts.ready")
        pg.locator("#card").screenshot(path=out)
        b.close()
    print(f"{out} ({os.path.getsize(out) // 1024}KB)")
    webhook = os.environ.get("DISCORD_RECO_WEBHOOK", "").strip()
    if webhook:
        post(webhook, out, p)
    else:
        print("DISCORD_RECO_WEBHOOK 비어 있음 → 전송 안 함")


if __name__ == "__main__":
    main()
