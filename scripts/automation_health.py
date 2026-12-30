"""Compare published signal/valuation dates; request bounded recovery, never edit accounts."""
import json
import os
import subprocess
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

KST = ZoneInfo('Asia/Seoul')


def parse_stamp(value):
    try:
        stamp = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        return stamp if stamp.tzinfo else stamp.replace(tzinfo=KST)
    except (ValueError, TypeError):
        return None


def assess_news(doc, now):
    stamp = parse_stamp(doc.get('updated'))
    status = 'unknown'
    if stamp and stamp <= now + timedelta(minutes=1):
        status = 'delayed' if now - stamp > timedelta(minutes=90) else 'current'
    return dict(id='news', label='뉴스', status=status, updatedAt=stamp.isoformat() if stamp else None,
                validUntil=(stamp + timedelta(minutes=90)).isoformat() if stamp else None,
                reason='30분 수집 주기 · 마지막 수집 후 90분 초과 시 재요청')


def assess_calendar(events, calendar, now):
    # Daily 06:00 KST job gets one hour of grace; before 07:00 keep yesterday's requirement.
    required_day = (now.astimezone(KST) - timedelta(hours=7)).date()
    deadline = datetime.combine(required_day, datetime.min.time(), KST) + timedelta(hours=6)
    monday = required_day - timedelta(days=required_day.weekday())
    friday = monday + timedelta(days=4)
    expected_range = f'{monday.month}/{monday.day}~{friday.month}/{friday.day}'
    week = any(w.get('from') == monday.isoformat() and
               w.get('to') == (monday + timedelta(days=6)).isoformat()
               for w in calendar.get('weeks', []))
    stamps = [parse_stamp(events.get('checkedAt')), parse_stamp(calendar.get('checkedAt'))]
    valid = all(s and deadline <= s <= now + timedelta(minutes=1) for s in stamps)
    current = valid and week and events.get('range') == expected_range
    oldest = min(stamps) if all(stamps) else None
    return dict(id='calendar', label='일정', status='current' if current else 'delayed',
                updatedAt=oldest.isoformat() if oldest else None, expectedWeek=monday.isoformat(),
                validUntil=(deadline + timedelta(days=1, hours=1)).isoformat(),
                reason='매일 06시 갱신 · 07시부터 수집 시각과 주간 범위 확인')

ACTIVE = {'queued', 'in_progress', 'waiting', 'pending', 'requested'}
TARGETS = [('국내 모의계좌', 'paper-kr', 'stock-picks', 'paper.yml'),
           ('미국 모의계좌', 'paper-us', 'stock-picks-us', 'paper.yml'),
           ('미국 공식 비교', 'formula-paper-us', 'stock-scores-us', 'formula-paper.yml')]


def assess(label, state, source):
    target = str(source.get('date') or '')
    actual = str(state.get('valuationDate') or '')
    signal = str(state.get('sourceDate') or state.get('lastSignalDate') or '')
    valid = lambda x: len(x) == 8 and x.isdigit()
    status = 'unknown'
    if valid(target) and valid(actual):
        status = 'delayed' if actual < target or not valid(signal) or signal < target or state.get('status') in {'update_failed', 'feed_stale', 'formula_feed_stale', 'error'} else 'current'
    return dict(label=label, status=status, sourceDate=target, valuationDate=actual,
                signalDate=signal, updatedAt=state.get('updatedAt'), accountStatus=state.get('status'))


def recovery_allowed(runs, now):
    if any(r.get('status') in ACTIVE for r in runs):
        return False, '실행 중이거나 대기 중'
    # Limit retries even when prices are unavailable. Completed runs count too.
    for run in runs:
        stamp = run.get('created_at')
        if stamp and (now - datetime.fromisoformat(stamp.replace('Z', '+00:00'))).total_seconds() < 3600:
            return False, '최근 1시간 안에 실행됨'
    return True, '갱신 재요청'


def api(path, method='GET', body=None, timeout=45):
    cmd = ['gh', 'api', path, '--method', method]
    if '/contents/' in path:
        cmd += ['-H', 'Accept: application/vnd.github.raw+json']
    if body is not None:
        cmd += ['--input', '-']
    r = subprocess.run(cmd, input=json.dumps(body) if body is not None else None,
                       capture_output=True, text=True, check=True, timeout=timeout)
    return json.loads(r.stdout) if r.stdout.strip() else None


def main():
    repo = os.environ['GITHUB_REPOSITORY']
    now = datetime.now(timezone.utc)
    def feed(name):
        # paper-kr.json 은 5MB 라 GitHub 응답이 가끔 45초를 넘는다 (2026-12-30 00:19 TimeoutExpired 1회 → 실패 알림).
        # 읽기만 하는 요청이라 90초로 늘리고 3번까지 다시 읽는다. 3번 다 실패해야 '확인 불가'.
        for i in range(3):
            try:
                return api(f'repos/{repo}/contents/feeds/{name}.json?ref=main', timeout=90)
            except (subprocess.TimeoutExpired, subprocess.CalledProcessError):
                if i == 2:
                    raise
                time.sleep(10 * (i + 1))
    rows, requests = [], {}
    def recover(workflow, inputs=None):
        if workflow not in requests:
            runs = api(f'repos/{repo}/actions/workflows/{workflow}/runs?per_page=10')['workflow_runs']
            allowed, reason = recovery_allowed(runs, now)
            if allowed:
                body = {'ref': 'main'}
                if inputs:
                    body['inputs'] = inputs
                api(f'repos/{repo}/actions/workflows/{workflow}/dispatches', 'POST', body)
            requests[workflow] = reason
        return requests[workflow]
    for label, name, source, workflow in TARGETS:
        try:
            row = assess(label, feed(name), feed(source))
            if row['status'] == 'delayed':
                row['recovery'] = recover(workflow)
            rows.append(row)
        except Exception as exc:
            # Public output contains no credentials, command output or private API payload.
            rows.append(dict(label=label, status='unknown', error=type(exc).__name__))
    sources = []
    for key, label, workflow in [('news', '뉴스', 'news.yml'), ('calendar', '일정', 'events.yml')]:
        try:
            row = assess_news(feed('news-all'), now) if key == 'news' else assess_calendar(
                api(f'repos/{repo}/contents/events.json?ref=main'), feed('calendar'), now)
            if row['status'] != 'current':
                row['recovery'] = recover(workflow, {'notify': 'false'} if key == 'calendar' else None)
            sources.append(row)
        except Exception as exc:
            sources.append(dict(id=key, label=label, status='unknown', error=type(exc).__name__))
    report = dict(checkedAt=now.isoformat(), accounts=rows, sources=sources,
                  failureAlertConfigured=os.environ.get('ALERT_CONFIGURED') == 'true')
    Path('feeds/automation-health.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
    for row in rows + sources:
        print(row['label'], row['status'], row.get('valuationDate') or row.get('updatedAt'), row.get('recovery', ''))
    print('실패 알림 설정:', '연결됨(전송 검증 별도)' if report['failureAlertConfigured'] else '미연결')
    if any(row['status'] == 'unknown' for row in rows + sources):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
