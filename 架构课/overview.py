#!/usr/bin/env python3
"""每课取帧总览，出片前看图用。旁白短语对不上会打印 [say missing]。

用法：./overview.py ch12 [--lang en] [--portrait] [--events]
  默认：每个场景取 3 帧（28% / 58% / 88%）→ build[/en]/ov[-9x16]-1.jpg、-2.jpg
  --events：每个「要点 / 注意 / 问题 / 解决」出现后 1.2 秒各一帧 → ev[-9x16]-1.jpg、-2.jpg，看提示框有没有压住别的东西
"""
import json, os, subprocess, sys

os.chdir(os.path.dirname(os.path.abspath(__file__)))
ch, args = sys.argv[1], sys.argv[2:]
events = '--events' in args
args = [a for a in args if a != '--events']
en, pt = 'en' in args, '--portrait' in args
build = 'build/en' if en else 'build'
lang = ['--lang', 'en'] if en else []

for tool in ['dump'] + (['cues'] if events else []):
    subprocess.run(['./run.sh', tool, ch, *lang], check=True, stdout=subprocess.DEVNULL)
scenes = json.load(open(f'{ch}/{build}/timeline.json'))['scenes']
if events:
    # 时刻直接问播放器要：cues.json 里教学模式的音效名已经换过，point / warn 等统一在 EVENT 里认
    cues = json.load(open(f'{ch}/{build}/cues.json'))['cues']
    specs = []
    for c in cues:
        if c['name'] not in ('chime', 'warn'):
            continue
        t = c['t'] + 1.2
        for s in scenes:
            if s['start'] <= t < s['start'] + s['dur']:
                specs.append(f"{s['id']}:{t - s['start']:.2f}")
    specs = list(dict.fromkeys(specs))
else:
    specs = [f"{s['id']}:" + ','.join(f"{s['dur'] * k:.2f}" for k in (.28, .58, .88)) for s in scenes]

mid = -(-len(specs) // 2)
name = ('ev' if events else 'ov') + ('-9x16' if pt else '')
jobs = [subprocess.Popen(['./run.sh', 'peek', ch, *args, *part, '--cols', '6' if pt else '3', '--out', f'{build}/{name}-{i}.jpg'])
        for i, part in enumerate((specs[:mid], specs[mid:]), 1) if part]
sys.exit(max(j.wait() for j in jobs))
