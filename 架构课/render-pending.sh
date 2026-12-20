#!/bin/bash
# 排队渲染：最多 2 课并行，同一课的几个版本依次做；已有成片的版本自动跳过。
# 用法：
#   ./render-pending.sh                      # 所有课、所有版本里还没出片的
#   ./render-pending.sh ch13 ch18            # 只做指定的课
#   ./render-pending.sh -v zh-9x16,en ch13   # 只做指定版本：zh、zh-9x16、en、en-9x16（默认全部）
# 旁白和混音横竖屏共用：先跑一遍 tts / dump / cues / audio（有缓存），再渲染。
# 日志写到 <chNN>/build/queue-<版本>.log。
set -u
cd "$(dirname "$0")" || exit 1
VARS=zh,zh-9x16,en,en-9x16
[ "${1:-}" = "-v" ] && { VARS=$2; shift 2; }
[ "$#" -gt 0 ] || set -- ch*/
export VARS
one() {
  ch=${1%/}; fail=0
  for v in ${VARS//,/ }; do
    lang=${v%%-*}; pt=; out="$ch/out"; L=()
    [ "$lang" = zh ] || { out="$out/$lang"; L=(--lang "$lang"); [ -f "$ch/scenes.$lang.js" ] || { echo "○ 跳过 $ch $v（没有 scenes.$lang.js）"; continue; }; }
    case $v in *-9x16) pt=--portrait; out="$out/9x16";; esac
    if find "$out" -maxdepth 1 -name "$ch-*.mp4" 2>/dev/null | grep -q .; then echo "○ 跳过 $ch $v（已有成片）"; continue; fi
    t=$(date +%s); mkdir -p "$ch/build"
    { ./run.sh tts "$ch" "${L[@]}" && ./run.sh dump "$ch" "${L[@]}" && ./run.sh cues "$ch" "${L[@]}" &&
      (cd ../闯关动画 && nice -n 19 .venv/bin/python tools/audio.py "../架构课/$ch" "$lang") &&
      ./run.sh render "$ch" "${L[@]}" $pt; } > "$ch/build/queue-$v.log" 2>&1
    rc=$?; [ $rc = 0 ] || fail=1
    bad=$(grep -cE 'say missing|pageerror|context lost' "$ch/build/queue-$v.log")
    echo "[$(date +%H:%M:%S)] ■ $ch $v exit=$rc 问题行=$bad 用时 $(( $(date +%s) - t ))s"
  done
  return $fail
}
export -f one
printf '%s\n' "$@" | xargs -P 2 -I{} /bin/bash -c 'one "$1"' _ {}
echo "=== 全部结束 (exit=$?) ==="
