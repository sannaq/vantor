import importlib.util
import unittest
from datetime import datetime, timezone
from pathlib import Path
spec = importlib.util.spec_from_file_location('health', Path(__file__).resolve().parents[1] / 'scripts/automation_health.py')
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)

class HealthTest(unittest.TestCase):
    def test_stale_price_despite_recent_save(self):
        self.assertEqual(h.assess('US', {'valuationDate':'20261120','sourceDate':'20261123','updatedAt':'2026-11-24'}, {'date':'20261123'})['status'], 'delayed')
    def test_stale_signal_and_failed_update(self):
        for s in [{'valuationDate':'20261123','lastSignalDate':'20261120'}, {'valuationDate':'20261123','lastSignalDate':'20261123','status':'update_failed'}]:
            self.assertEqual(h.assess('US', s, {'date':'20261123'})['status'], 'delayed')
    def test_current_weekend_and_waiting_ai_are_not_delayed(self):
        self.assertEqual(h.assess('US', {'valuationDate':'20261120','sourceDate':'20261120','status':'waiting_evidence'}, {'date':'20261120'})['status'], 'current')
    def test_missing_source_is_unknown(self):
        self.assertEqual(h.assess('US', {}, {})['status'], 'unknown')
    def test_active_and_cooldown_block_duplicates(self):
        now = datetime(2026,11,24,8,tzinfo=timezone.utc)
        self.assertFalse(h.recovery_allowed([{'status':'queued'}],now)[0])
        self.assertFalse(h.recovery_allowed([{'status':'completed','created_at':'2026-11-24T07:30:00Z'}],now)[0])
        self.assertTrue(h.recovery_allowed([{'status':'completed','created_at':'2026-11-24T06:30:00Z'}],now)[0])

    def test_recovery_requests_once_for_shared_workflow(self):
        from unittest.mock import patch
        calls = []
        def fake(path, method='GET', body=None, **kw):
            calls.append((path, method))
            if '/contents/' in path:
                if '/news-all.json' in path: return {'updated':'2026-01-01 00:00'}
                value = {'date':'20261123'} if '/stock-' in path else {'valuationDate':'20261120','sourceDate':'20261120'}
                return value
            if '/runs?' in path: return {'workflow_runs':[]}
        with patch.dict(h.os.environ, {'GITHUB_REPOSITORY':'test/repo','ALERT_CONFIGURED':'false'}), patch.object(h,'api',side_effect=fake), patch.object(h.Path,'write_text') as write:
            h.main()
            report=h.json.loads(write.call_args.args[0])
        self.assertEqual(sum(method=='POST' and '/paper.yml/' in path for path,method in calls),1)
        self.assertEqual(sum(method=='POST' and '/formula-paper.yml/' in path for path,method in calls),1)
        self.assertEqual(sum(method=='POST' and '/news.yml/' in path for path,method in calls),1)
        self.assertEqual(sum(method=='POST' and '/events.yml/' in path for path,method in calls),1)
        self.assertFalse(report['failureAlertConfigured'])
        self.assertEqual(len(report['accounts']),3)
        self.assertTrue(all(row['recovery']=='갱신 재요청' for row in report['accounts']))

    def test_news_kst_threshold_and_future_timestamp(self):
        now = datetime.fromisoformat('2026-11-30T01:00:00+00:00')
        self.assertEqual(h.assess_news({'updated':'2026-11-30 08:30'},now)['status'],'current')
        self.assertEqual(h.assess_news({'updated':'2026-11-30 08:29'},now)['status'],'delayed')
        self.assertEqual(h.assess_news({'updated':'2026-11-30T08:30:00+09:00'},now)['status'],'current')
        for stamp in [None,'invalid','2026-11-30 10:05']:
            self.assertEqual(h.assess_news({'updated':stamp},now)['status'],'unknown')

    def test_calendar_week_rollover_grace_and_unchanged_content(self):
        events={'range':'11/23~11/27','updated':'2026-11-23','checkedAt':'2026-11-29T06:05:00+09:00'}
        calendar={'weeks':[{'from':'2026-11-23','to':'2026-11-29','days':{}}], 'checkedAt':events['checkedAt']}
        self.assertEqual(h.assess_calendar(events,calendar,datetime.fromisoformat('2026-11-30T06:59:00+09:00'))['status'],'current')
        self.assertEqual(h.assess_calendar(events,calendar,datetime.fromisoformat('2026-11-30T07:00:00+09:00'))['status'],'delayed')
        events.update(range='11/30~12/4',checkedAt='2026-11-30T06:05:00+09:00')
        calendar.update(weeks=[{'from':'2026-11-30','to':'2026-12-06','days':{}}],checkedAt=events['checkedAt'])
        now=datetime.fromisoformat('2026-11-30T10:00:00+09:00')
        self.assertEqual(h.assess_calendar(events,calendar,now)['status'],'current')
        calendar['weeks']=[]
        self.assertEqual(h.assess_calendar(events,calendar,now)['status'],'delayed')

    def test_calendar_year_boundary_and_missing_collection_stamp(self):
        now=datetime.fromisoformat('2027-01-01T10:00:00+09:00')
        events={'range':'12/28~1/1','checkedAt':'2027-01-01T06:05:00+09:00'}
        cal={'weeks':[{'from':'2026-12-28','to':'2027-01-03'}],'checkedAt':events['checkedAt']}
        self.assertEqual(h.assess_calendar(events,cal,now)['status'],'current')
        del cal['checkedAt']
        self.assertEqual(h.assess_calendar(events,cal,now)['status'],'delayed')

    def test_feed_recovery_active_cooldown_and_notifications(self):
        from unittest.mock import patch
        for blocked in [False, True]:
            calls=[]
            def fake(path, method='GET', body=None, **kw):
                calls.append((path,method,body))
                if '/contents/' in path:
                    if '/news-all.json' in path:return {'updated':'2026-01-01 00:00'}
                    if '/stock-' in path:return {'date':'20261127'}
                    return {'valuationDate':'20261127','sourceDate':'20261127'}
                if '/runs?' in path:return {'workflow_runs':[{'status':'in_progress'}] if blocked else []}
            with patch.dict(h.os.environ,{'GITHUB_REPOSITORY':'test/repo'}),patch.object(h,'api',side_effect=fake),patch.object(h.Path,'write_text'):
                h.main()
            dispatches=[(p,b) for p,m,b in calls if m=='POST']
            if blocked:self.assertEqual(dispatches,[])
            else:
                self.assertEqual(len(dispatches),2)
                self.assertEqual(next(b for p,b in dispatches if '/events.yml/' in p)['inputs'],{'notify':'false'})

    def test_read_error_is_public_unknown_without_sensitive_error(self):
        from unittest.mock import patch
        with patch.dict(h.os.environ, {'GITHUB_REPOSITORY':'test/repo','ALERT_CONFIGURED':'true'}), patch.object(h,'api',side_effect=RuntimeError('secret payload must not leak')), patch.object(h.Path,'write_text') as write:
            with self.assertRaises(SystemExit): h.main()
            report=write.call_args.args[0]
        self.assertNotIn('secret payload',report)
        self.assertTrue(all(row['status']=='unknown' for row in h.json.loads(report)['accounts']))
