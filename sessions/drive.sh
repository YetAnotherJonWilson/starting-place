#!/bin/zsh
# ans <expected-templateId> <expected-target-or-"-"> <payload-json>
# Checks the floor before answering; aborts on mismatch.
S=sessions/22-if-you-like.json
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
  if [[ "$ok" != "True" ]]; then echo "REJECTED at $tid/$tgt:"; echo "$r"; return 1; fi
  echo "ok $tid/$tgt"
}
