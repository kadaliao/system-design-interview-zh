#!/bin/bash
# 只换音轨、不重渲画面：./remix.sh [chNN …]（默认全部）。每课中英各混一次音，装进横竖屏成片。
# 先写到临时文件，核对画面逐字节一致、时长一致后才替换原片。最多 3 课并行。
cd "$(dirname "$0")" || exit 1
E=$PWD/../闯关动画; [ $# -gt 0 ] || set -- ch??
vmd5() { ffmpeg -nostdin -v error -i "$1" -map 0:v -c copy -f md5 -; }
dur() { ffprobe -v error -select_streams "$2" -show_entries stream=duration -of csv=p=0 "$1"; }
one() {
  local c=$1 l o b f t
  for l in zh en; do
    b=$c/build; o=$c/out; [ $l = en ] && b=$c/build/en && o=$c/out/en
    (cd "$E" && nice -n 19 .venv/bin/python tools/audio_lesson.py "../架构课/$c" $l) > "$b/remix.log" 2>&1 || { echo "✕ $c $l 混音失败"; tail -2 "$b/remix.log"; continue; }
    for f in "$o/$c"-*.mp4 "$o/9x16/$c"-*.mp4; do
      [ -f "$f" ] || { echo "✕ 缺 $f"; continue; }
      t=$b/remix-$(basename "$(dirname "$f")").mp4
      ffmpeg -nostdin -v error -y -i "$f" -i "$b/audio/mix.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "$t" || { echo "✕ $f 封装失败"; continue; }
      if [ "$(vmd5 "$f")" = "$(vmd5 "$t")" ] && python3 -c "import sys;sys.exit(abs($(dur "$t" v)-$(dur "$t" a))>0.1)"; then mv "$t" "$f" && echo "✓ $f"; else echo "✕ $f 核对不符，原片未动"; fi
    done
  done
}
export -f one vmd5 dur; export E
printf '%s\n' "$@" | xargs -P 3 -I{} bash -c 'one {}'
