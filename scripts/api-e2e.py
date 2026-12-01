#!/usr/bin/env python3
"""
API end-to-end suite for the INARA 360° Performance Appraisal platform —
authentication, roles, employee directory management and the full 360° cycle.

Covers:
  1.  Login: wrong password rejected, all three roles sign in, session restore
  2.  AuthZ: every data endpoint requires a session; /api/hr is HR-only
  3.  Employee directory: CSV export (HR/admin only), CSV import, add/edit,
      password reset, delete protection for employees with appraisal history
  4.  First-time activation: public name lookup, activate with password,
      duplicate activation rejected
  5.  Full 360° cycle: Maya drafts & submits → routed to supervisor +
      colleague + direct report simultaneously → all three reviews completed
      (incl. manager part) → finalized with weighted score + 1–5% raise
  6.  Self-service limits: employee edits own profile but not others'

Usage: python3 scripts/api-e2e.py [baseUrl]   (default http://localhost:3000)
"""
import json
import sys
import urllib.request
import urllib.error

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
PASS = 0
FAIL = 0

def check(name, cond, detail=''):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f'  ok  {name}')
    else:
        FAIL += 1
        print(f'FAIL  {name} {detail}')

def req(path, data=None, token=None, method=None, raw=False):
    r = urllib.request.Request(BASE + path, method=method or ('POST' if data is not None else 'GET'))
    if token:
        r.add_header('Authorization', 'Bearer ' + token)
    body = None
    if data is not None:
        r.add_header('Content-Type', 'application/json')
        body = json.dumps(data).encode()
    try:
        with urllib.request.urlopen(r, body, timeout=120) as resp:
            payload = resp.read().decode()
            headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, (payload if raw else (json.loads(payload or '{}'))), headers
    except urllib.error.HTTPError as e:
        payload = e.read().decode()
        try:
            return e.code, json.loads(payload or '{}'), {k.lower(): v for k, v in e.headers.items()}
        except Exception:
            return e.code, payload, {}

# The complete 27-item ratings (all 3s baseline, can be tweaked per person)
def full_ratings(base=3):
    out = {}
    for k in ['q1','q2','q3','c1','c2','c3','t1','t2','t3',
              'l1','l2','l3','l4','l5','l6','l7','l8','l9','l10','l11','l12',
              'i1','i2','i3','n1','n2','n3']:
        out[k] = base
    return out

def full_comments():
    return {s: 'Automated e2e comment for section ' + s for s in
            ['quality','communication','teamwork','leadership','initiative','innovation']}

print('== 1. Authentication ==')
st, r, _ = req('/api/auth/login', {'email': 'maya.tannous@inara-demo.org', 'password': 'nope'})
check('wrong password rejected (401)', st == 401, r)

st, maya, _ = req('/api/auth/login', {'email': 'maya.tannous@inara-demo.org', 'password': 'inara2024'})
check('employee login', st == 200 and maya['session']['role'] == 'EMPLOYEE', maya)
MAYA = maya['token']
MAYA_ID = maya['session']['employee']['id']

st, omar, _ = req('/api/auth/login', {'email': 'omar.faris@inara-demo.org', 'password': 'inara2024'})
check('HR login', st == 200 and omar['session']['role'] == 'HR', omar)
HR = omar['token']

st, adm, _ = req('/api/auth/login', {'email': 'admin@inara-demo.org', 'password': 'admin2024'})
check('admin login', st == 200 and adm['session']['role'] == 'ADMIN', adm)
ADMIN = adm['token']

st, r, _ = req('/api/auth/me', token=MAYA)
check('session restored from token', st == 200 and r['session']['employee']['fullName'] == 'Maya Tannous', r)

print('== 2. Authorization ==')
for path in ['/api/employees', '/api/appraisals', '/api/reviews', '/api/history', '/api/hr']:
    st, r, _ = req(path)
    check(f'{path} without token -> 401', st == 401, r)

st, r, _ = req('/api/hr', token=MAYA)
check('employee blocked from HR dashboard (403)', st == 403, r)
st, r, _ = req('/api/hr', token=ADMIN)
check('admin blocked from HR dashboard (403)', st == 403, r)
st, r, _ = req('/api/hr', token=HR)
check('HR opens dashboard', st == 200 and 'appraisals' in r, r)

print('== 3. Employee directory ==')
st, d, _ = req('/api/employees', token=ADMIN)
emps = d['employees']
check('directory lists employees with account + appraisal status',
      st == 200 and all(('hasAccount' in e and 'appraisalStatus' in e) for e in emps), len(emps))
unactivated = [e for e in emps if not e['hasAccount']]
check('one directory employee is not yet activated (Rana Haddad)',
      len(unactivated) == 1 and unactivated[0]['fullName'] == 'Rana Haddad', [e['fullName'] for e in unactivated])
rana_id = unactivated[0]['id']

st, r, _ = req('/api/employees/export', token=MAYA)
check('employee cannot export directory (403)', st == 403, r)
st, csv, hdr = req('/api/employees/export', token=HR, raw=True)
check('HR exports directory CSV', st == 200 and 'text/csv' in hdr.get('content-type', '') and 'Full Name' in csv,
      hdr.get('content-disposition'))
st, csv2, hdr2 = req('/api/employees/export', token=ADMIN, raw=True)
check('admin exports directory CSV', st == 200 and 'Employee Code' in csv2 and 'attachment' in hdr2.get('content-disposition', ''))

# admin adds an employee
st, r, _ = req('/api/employees', token=ADMIN, data={
    'fullName': 'Karim Nasser', 'email': 'karim.nasser@inara-demo.org',
    'position': 'Finance Officer', 'department': 'Finance & Administration',
    'supervisorId': emps[0]['id']})
check('admin adds employee', st == 200 and r['employee']['code'].startswith('EMP-'), r)
karim_id = r['employee']['id']

st, r, _ = req('/api/employees', token=MAYA, data={
    'fullName': 'Sneaky Person', 'email': 'sneaky@inara-demo.org',
    'position': 'Officer', 'department': 'Programs', 'supervisorId': emps[0]['id']})
check('employee cannot add employees (403)', st == 403, r)

# supervisor is mandatory
st, r, _ = req('/api/employees', token=ADMIN, data={
    'fullName': 'No Sup', 'email': 'no.sup@inara-demo.org', 'position': 'Officer',
    'department': 'Programs', 'supervisorId': ''})
check('supervisor required (400)', st == 400, r)

# import CSV rows
st, r, _ = req('/api/employees/import', token=ADMIN, data={'rows': [
    {'fullName': 'Lina Geara', 'email': 'lina.geara@inara-demo.org', 'position': 'Grants Officer',
     'department': 'Finance & Administration', 'supervisorEmail': 'amina.rahman@inara-demo.org'},
    {'fullName': 'Karim Nasser', 'email': 'karim.nasser@inara-demo.org', 'position': 'Finance Officer',
     'department': 'Finance & Administration'},
    {'fullName': 'Bad Row', 'email': 'not-an-email', 'position': 'X', 'department': 'Programs'},
]})
check('CSV import: 1 added, duplicate + invalid skipped',
      st == 200 and r['added'] == 1 and len(r['skipped']) == 2, r)

# edit employee (admin)
st, r, _ = req('/api/employees', token=ADMIN, method='PATCH', data={
    'id': karim_id, 'fullName': 'Karim Nasser', 'email': 'karim.nasser@inara-demo.org',
    'position': 'Senior Finance Officer', 'department': 'Finance & Administration',
    'supervisorId': emps[0]['id'], 'phone': '+961 1 000 000', 'hireDate': '2026-01-05', 'isHR': False})
check('admin edits employee (position)', st == 200 and r['employee']['position'] == 'Senior Finance Officer', r)

# employee edits own profile (allowed fields only)
st, r, _ = req('/api/employees', token=MAYA, method='PATCH', data={
    'id': MAYA_ID, 'phone': '+961 3 111 222', 'supervisorId': maya['session']['employee']['supervisorId']})
check('employee edits own profile (phone saved)', st == 200 and r['employee']['phone'] == '+961 3 111 222', r)
st, r, _ = req('/api/employees', token=MAYA, method='PATCH', data={'id': karim_id, 'phone': 'hacked'})
check('employee cannot edit someone else (403)', st == 403, r)

# reset password (employee has account)
st, r, _ = req('/api/employees/reset-password', token=ADMIN, data={'employeeId': MAYA_ID})
check('admin resets employee password', st == 200, r)
st, r, _ = req('/api/auth/login', {'email': 'maya.tannous@inara-demo.org', 'password': 'inara2024'})
check('login works with default password after reset', st == 200, r)
MAYA = r['token']

# delete: employee with history is protected, fresh one is removable
st, r, _ = req('/api/employees?id=' + MAYA_ID, token=ADMIN, method='DELETE')
check('employee with appraisal history cannot be deleted (409)', st == 409, r)
st, r, _ = req('/api/employees?id=' + karim_id, token=ADMIN, method='DELETE')
check('fresh employee deleted', st == 200, r)

print('== 4. First-time activation (search your name) ==')
st, lk, _ = req('/api/auth/lookup?q=rana')
check('public lookup finds Rana', st == 200 and len(lk['matches']) == 1, lk)
sup = lk['supervisors']
rana = lk['matches'][0]

st, r, _ = req('/api/auth/activate', data={'employeeId': rana['id'], 'email': rana['email'],
                                           'password': 'rana2026', 'supervisorId': rana['supervisorId'] or sup[0]['id']})
check('activation creates account + session', st == 200 and r['session']['employee']['fullName'] == 'Rana Haddad', r)
RANA = r['token']

st, r, _ = req('/api/auth/activate', data={'employeeId': rana['id'], 'email': rana['email'],
                                           'password': 'x2y3z4', 'supervisorId': sup[0]['id']})
check('duplicate activation rejected (409)', st == 409, r)

st, r, _ = req('/api/auth/login', {'email': 'rana.haddad@inara-demo.org', 'password': 'rana2026'})
check('Rana signs in with the password she set', st == 200, r)

st, r, _ = req('/api/auth/me', token=RANA)
check('Rana has a linked profile now', st == 200 and r['session']['employee']['supervisorId'], r)

print('== 5. Full 360° cycle (Maya) ==')
st, r, _ = req('/api/appraisals', token=MAYA)
check('empty appraisal for the current period', st == 200 and r['appraisal'] is None, r)

st, r, _ = req('/api/appraisals', token=MAYA, data={'employeeId': MAYA_ID, 'selfRatings': full_ratings()})
check('draft saved', st == 200 and r['appraisal']['status'] == 'DRAFT', r)

st, r, _ = req('/api/appraisals/submit', token=MAYA, data={'employeeId': MAYA_ID})
check('incomplete submit rejected (400)', st == 400, r)

st, r, _ = req('/api/appraisals/submit', token=MAYA, data={
    'employeeId': MAYA_ID,
    'selfRatings': full_ratings(4),
    'selfComments': full_comments(),
    'goals': [{'id': 'g1', 'description': 'Complete all assigned case files on schedule with full documentation',
               'measurement': 'Monthly completion rate from the case system, target 95%', 'selfRating': 2}],
    'employeeSummary': 'Automated e2e summary.',
    'signature': 'Maya Tannous',
})
check('complete submit routed to supervisor + colleague + report',
      st == 200 and {x['relationship'] for x in r['routedTo']} == {'SUPERVISOR', 'PEER', 'SUPERVISEE'}, r)
check('routing names Hala (supervisor)', any(x['reviewerName'] == 'Hala Saab' for x in r['routedTo']), r['routedTo'])

st, revs, _ = req('/api/reviews', token=MAYA)
peer_task = next((x for x in revs['reviews'] if x['relationship'] == 'PEER' and x['subject']['id'] != MAYA_ID), None)
sup_task = next((x for x in revs['reviews'] if x['relationship'] == 'SUPERVISOR'), None)
check('Maya received a peer review task (Youssef)', peer_task is not None, revs)

# Youssef completes his peer review of Maya
st, r, _ = req('/api/auth/login', {'email': 'youssef.amin@inara-demo.org', 'password': 'inara2024'})
YOU = r['token']
st, revs, _ = req('/api/reviews', token=YOU)
task = next((x for x in revs['reviews'] if x['subject']['id'] == MAYA_ID and x['status'] == 'PENDING'), None)
check('Youssef has a pending review task for Maya', task is not None, revs)
st, r, _ = req(f"/api/reviews/{task['id']}", token=YOU, data={'timeSpent': 'EVERY_DAY'})
check('review without ratings rejected (400)', st == 400, r)
st, r, _ = req(f"/api/reviews/{task['id']}", token=YOU, data={
    'timeSpent': 'EVERY_DAY', 'ratings': full_ratings(3), 'comments': full_comments()})
check('peer review completed', st == 200 and r['review']['status'] == 'COMPLETED', r)

# Nour completes the upward review
st, r, _ = req('/api/auth/login', {'email': 'nour.farah@inara-demo.org', 'password': 'inara2024'})
NOUR = r['token']
st, revs, _ = req('/api/reviews', token=NOUR)
task = next((x for x in revs['reviews'] if x['subject']['id'] == MAYA_ID and x['status'] == 'PENDING'), None)
check('Nour has the upward review task', task is not None, revs)
st, r, _ = req(f"/api/reviews/{task['id']}", token=NOUR, data={
    'timeSpent': 'FEW_TIMES_A_WEEK', 'ratings': full_ratings(5), 'comments': full_comments()})
check('upward review completed', st == 200 and r['review']['status'] == 'COMPLETED', r)

# Hala completes the supervisor review with the manager part
st, r, _ = req('/api/auth/login', {'email': 'hala.saab@inara-demo.org', 'password': 'inara2024'})
HALA = r['token']
st, revs, _ = req('/api/reviews', token=HALA)
task = next((x for x in revs['reviews'] if x['subject']['id'] == MAYA_ID and x['status'] == 'PENDING'), None)
check('Hala has the supervisor review task', task is not None, revs)
st, r, _ = req(f"/api/reviews/{task['id']}", token=HALA, data={
    'timeSpent': 'EVERY_DAY', 'ratings': full_ratings(4), 'comments': full_comments()})
check('supervisor review without manager part rejected (400)', st == 400, r)
st, r, _ = req(f"/api/reviews/{task['id']}", token=HALA, data={
    'timeSpent': 'EVERY_DAY', 'ratings': full_ratings(4), 'comments': full_comments(),
    'managerGoalRatings': {'g1': 2}, 'overallRating': 2,
    'managerSummary': 'Solid performance with strong ownership.', 'managerSignature': 'Hala Saab'})
check('final review completes the appraisal automatically',
      st == 200 and r['appraisalCompleted'] is True and r['finalScore'] is not None, r)
check('proposed raise within 1–5%', 1 <= r['proposedRaise'] <= 5, r['proposedRaise'])
final_score = r['finalScore']
final_raise = r['proposedRaise']

st, r, _ = req('/api/history', token=MAYA)
current = next((a for a in r['appraisals']), None)
check('History shows the finalized appraisal', current is not None and current['finalScore'] == final_score, r)
check('reviewer identities stay confidential in employee history',
      all('reviewerName' not in x and 'reviewerId' not in x for a in r['appraisals'] for x in a['reviews']), r)

st, dash, _ = req('/api/hr', token=HR)
row = next((a for a in dash['appraisals'] if a['employee']['id'] == MAYA_ID), None)
check('HR dashboard shows Maya completed with raise',
      row is not None and row['status'] == 'COMPLETED' and row['proposedRaise'] == final_raise, row)
check('HR dashboard exposes reviewer identities (HR-only)',
      all(x['reviewerName'] for x in row['reviews'] if x['status'] == 'COMPLETED'), row['reviews'])

print('== 6. Self-service password change ==')
st, r, _ = req('/api/auth/password', token=RANA, data={'currentPassword': 'wrong', 'newPassword': 'rana2027x'})
check('password change rejects wrong current password', st == 400, r)
st, r, _ = req('/api/auth/password', token=RANA, data={'currentPassword': 'rana2026', 'newPassword': 'rana2027x'})
check('password changed', st == 200, r)
st, r, _ = req('/api/auth/login', {'email': 'rana.haddad@inara-demo.org', 'password': 'rana2027x'})
check('login with the new password', st == 200, r)

print()
print(f'Passed: {PASS}  Failed: {FAIL}')
sys.exit(1 if FAIL else 0)
