#!/bin/bash
# 只换音轨、不重渲画面：tools/remix.sh chNN … （也可写 ../架构课/chNN）。每章中英各混一次音，装进横竖屏成片。
# 原音轨无损备份到 build[/en]/audio-old/（已有备份不覆盖）；核对画面逐字节一致、时长一致后才替换原片。最多 2 章并行。
cd "$(dirname "$0")/.." || exit 1
vmd5() { ffmpeg -nostdin -v error -i "$1" -map 0:v -c copy -f md5 -; }
dur() { ffprobe -v error -select_streams "$2" -show_entries stream=duration -of csv=p=0 "$1"; }
one() {
  local c=$1 n l o b f t k
  n=$(basename "$c")
  for l in zh en; do
    b=$c/build; o=$c/out; [ $l = en ] && b=$c/build/en && o=$c/out/en
    nice -n 19 .venv/bin/python tools/audio_lesson.py "$c" $l > "$b/remix.log" 2>&1 || { echo "✕ $c $l 混音失败"; tail -2 "$b/remix.log"; continue; }
    for f in "$o/$n"-*.mp4 "$o/9x16/$n"-*.mp4; do
      [ -f "$f" ] || { echo "✕ 缺 $f"; continue; }
      k=16x9; case "$f" in */9x16/*) k=9x16;; esac
      t=$b/remix-$k.mp4; mkdir -p "$b/audio-old"
      [ -f "$b/audio-old/$k.m4a" ] || ffmpeg -nostdin -v error -i "$f" -map 0:a -c copy "$b/audio-old/$k.m4a" || { echo "✕ $f 备份失败"; continue; }
      ffmpeg -nostdin -v error -y -i "$f" -i "$b/audio/mix.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "$t" || { echo "✕ $f 封装失败"; continue; }
      if [ "$(vmd5 "$f")" = "$(vmd5 "$t")" ] && python3 -c "import sys;sys.exit(abs($(dur "$t" v)-$(dur "$t" a))>0.1)"; then mv "$t" "$f" && echo "✓ $f"; else echo "✕ $f 核对不符，原片未动"; fi
    done
  done
}
export -f one vmd5 dur
[ $# -gt 0 ] || set -- ch??
printf '%s\n' "$@" | xargs -P 2 -I{} bash -c 'one {}'
