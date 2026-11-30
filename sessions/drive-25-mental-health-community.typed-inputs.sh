#!/bin/zsh
# #25 re-drive on the typed-inputs landing (DQ-69 + DQ-70, 2026-09-04) — drive.sh's discipline.
# ans <expected-templateId> <expected-target-or-"-"> <payload-json>: checks the floor, then answers; aborts on mismatch or refusal.
# ev <event-json>: fires a user event. q: prints the floor verbatim. Source this file, then call the helpers.
S=sessions/25-mental-health-community.typed-inputs.json
ans() {
  local exp_tid=$1 exp_tgt=$2 payload=$3
  local q=$(npm run wizard --silent -- question "$S" 2>/dev/null)
  local tid=$(echo "$q" | python3 -c "import sys,json;q=json.load(sys.stdin).get('question') or {};print(q.get('templateId','QUIESCENT'))")
  local tgt=$(echo "$q" | python3 -c "import sys,json;q=json.load(sys.stdin).get('question') or {};print(q.get('target','-'))")
  if [[ "$tid" != "$exp_tid" || ( "$exp_tgt" != "-" && "$tgt" != "$exp_tgt" ) ]]; then
    echo "FLOOR MISMATCH: expected $exp_tid/$exp_tgt got $tid/$tgt"; echo "$q" | head -30; return 1
  fi
  local r=$(npm run wizard --silent -- answer "$S" "$payload" 2>/dev/null)
  local ok=$(echo "$r" | python3 -c "import sys,json;print(json.load(sys.stdin).get('accepted'))")
  if [[ "$ok" != "True" ]]; then echo "REJECTED at $tid/$tgt:"; echo "$r" | python3 -c "import sys,json;print(json.load(sys.stdin).get('error'))"; return 1; fi
  echo "ok $tid/$tgt"
}
ev() { npm run wizard --silent -- event "$S" "$1" 2>/dev/null | python3 -c "import sys,json;r=json.load(sys.stdin);print('event', r.get('accepted'), r.get('error',''))"; }
q() { npm run wizard --silent -- question "$S" 2>/dev/null | python3 -c "
import sys,json;r=json.load(sys.stdin);q=r.get('question')
if q is None: print('QUIESCENT', json.dumps({k:r[k] for k in r if k in ('readyToFinish','holes')}))
else:
  print(q['templateId'], q.get('target'), '|', q['title']); print('PROMPT:', q['prompt']); print('GUIDANCE:', q.get('guidance')); print('CHOICES:', q.get('choices')); print('GROUPS:', json.dumps(q.get('groups'), ensure_ascii=False)); print('PROPOSAL:', json.dumps(q.get('proposal')))
print('PENDING:', json.dumps(r.get('pending')))"; }
