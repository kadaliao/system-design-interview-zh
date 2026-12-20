#!/bin/sh
# 用法：./run.sh <工具> <章> [参数…]
#   ./run.sh tts ch12            ./run.sh dump ch12
#   ./run.sh peek ch12 why:3,9   ./run.sh make ch12 [--lang en]
#   ./run.sh render ch12 --portrait
# 工具和引擎都复用 ../闯关动画/（tools/、engine/），这里只放本系列的章节。
set -e
cd "$(dirname "$0")/../闯关动画"
tool=$1; ch=$2; shift 2
# 最低优先级：整片渲染会吃满 CPU，先保证桌面能用
exec nice -n 19 node "tools/$tool.mjs" "../架构课/$ch" "$@"
