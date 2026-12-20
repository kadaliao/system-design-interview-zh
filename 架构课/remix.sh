#!/bin/bash
# 只换音轨、不重渲画面：./remix.sh [chNN …]（默认全部）。实际由 ../闯关动画/tools/remix.sh 完成。
cd "$(dirname "$0")" || exit 1
[ $# -gt 0 ] || set -- ch??
exec ../闯关动画/tools/remix.sh "${@/#/../架构课/}"
