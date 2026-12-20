#!/bin/bash
# 排队渲染：最多 2 个章节并行，其余排队；已有成片的章节自动跳过。
# 用法：
#   ./render-pending.sh            # 渲染本目录下所有未出片的 chNN
#   ./render-pending.sh ch13 ch18  # 只渲染指定章节
# 每章日志写到 <chNN>/build/queue.log，整批日志写到本目录 render-pending.log（由调用方重定向）。
set -u
cd "$(dirname "$0")" || exit 1

declare -a CHS
if [ "$#" -gt 0 ]; then
  CHS=("$@")
else
  for d in ch*/; do
    d="${d%/}"
    [ -d "$d" ] || continue
    # 已有成片则跳过
    if find "$d/out" -maxdepth 1 -name '*.mp4' 2>/dev/null | grep -q .; then continue; fi
    CHS+=("$d")
  done
fi

if [ "${#CHS[@]}" -eq 0 ]; then
  echo "没有待渲染的章节。"
  exit 0
fi

echo "▶ 排队渲染 ${#CHS[@]} 章（最多 2 路并行）：${CHS[*]}"
printf '%s\n' "${CHS[@]}" | xargs -P 2 -I{} bash -c '
  ch="$1"
  if find "$ch/out" -maxdepth 1 -name "*.mp4" 2>/dev/null | grep -q .; then
    echo "[$(date +%H:%M:%S)] ○ 跳过 $ch（已有成片）"
    exit 0
  fi
  echo "[$(date +%H:%M:%S)] ▶ 开始 $ch"
  ./run.sh make "$ch" > "$ch/build/queue.log" 2>&1
  rc=$?
  echo "[$(date +%H:%M:%S)] ■ $ch 结束 (exit=$rc)"
  exit $rc
' _ {}
rc=$?
echo "=== 全部结束 (exit=$rc) ==="
