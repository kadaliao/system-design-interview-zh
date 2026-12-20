# 架构课 · 制作规范

样片是 `ch12/`（幂等与重试，用户已认可讲法和观感）：**先看它的成片、`script.json` 和 `scenes.js`，再动手**。

本系列沿用 `../闯关动画/GUIDE.md` 的全部规范（世界观、角色、HUD、版面、纯函数、`K.say`、质检清单、并行须知、英文版、竖屏版、已知的坑）。**先读那份，再读这份**。这里只写不同之处。

## 定位：讲架构，不讲面试

- 观众是想弄懂系统架构的工程师。每一课讲清楚一个架构主题：**它解决什么问题、怎么做、为什么这样做有效、代价是什么、什么时候不该用**。
- 文案（旁白、卡片、标签、事件文字、meta）里不出现：面试、面试官、考题、答题、白板、四十五分钟、「这样回答」之类。出片前检查：

  ```sh
  grep -nE '面试|考官|考题|答题|白板|interview|interviewer' chNN/script*.json chNN/scenes*.js
  ```

  除注释外应为空。
- 游戏包装保留：关卡卡片、任务、XP、首领、三星结算都照旧，领航员口吻照旧（「第十二关，幂等与重试……」「小心，首领来了……」「关卡完成！带走三颗星……」）。片头英文副标题由 `meta.series` 给出，本系列统一写 `series: 'SYSTEM ARCHITECTURE'`。

## 每课怎么组织

一课 = 一个概念。主线按「问题 → 朴素做法 → 首领（这个做法的典型坑）→ 正确做法 → 代价与适用范围」走，10–12 个场景，3–4 分钟（上限 4.5 分钟）。

- **例子跨章节挑**：同一个概念在旧系列的好几章里出现过（幂等在通知、酒店、支付里都有），挑最能说明问题的一两个，不必拘泥于原来的系统。换了例子要交代一句场景（「拿支付来说……」），不要让观众以为还在上一个系统里。
- **讲为什么**：旧系列偏「这个系统怎么搭」，本系列要多讲一层原理。比如不只说「用幂等键」，还要说清「超时后你不知道对方做没做，所以重试必须对重复无害」。
- **至少一个场景讲取舍**：什么情况下选 A、什么情况下选 B，或者这个方案的代价。三颗星是本课三条最该带走的原则，不是三个名词。
- **课与课之间可以互相引用**（「第七课讲过的一致性哈希」），但每课要能单独看懂。
- 事实、数字、术语以仓库里各章 `Readme.md`（含批注）和 `29. 自测题详解/` 为准，不编造；自己举的示意数字在画面上标「示意」。大纲 `README.md` 列了每课可用的原文章节。

## 复用旧场景

`README.md` 大纲的「素材」列出了可以拆来用的旧场景（`../闯关动画/chNN/scenes.js` 里的场景 id）。复用的做法：

1. 读旧场景的 `build` / `update` / `hud` / `cues`，连同它依赖的本章私有辅助函数一起复制到本课的 `scenes.js`。
2. 旁白是重写的，所以场景里所有 `K.say('短语')` 和 `meta.events` 里的短语都要换成新旁白里逐字存在的片段；`peek` / `make` 打印的 `[say missing]` 必须清零。
3. 卡片、标签里带着旧系统语境的文字（「本题」「书里的例子」「考察」）改成本课的说法。
4. 旧场景的构图是为原来那一关设计的，拼到一起时统一岛屿、配色和镜头节奏，别让一课看起来像几章的剪辑。

旧场景里没有的，按 `闯关动画/GUIDE.md` 的写法新做。

### 公共道具库 `lib/props.js`

从第 12 课抽出来的、各课都可能用到的道具和小工具，直接导入：

```js
import { worker, belt, phone, slab, chip, packet, orb, txBox, gauge, kiosk, vault, keyProp, fogBank, coinStack, orderBox, bracket,
  tag, restyle, ST, camK, route, arc, mix, inn, fadeOut } from '../lib/props.js';
```

- 道具：`worker()` 机器人、`belt(len)` 队列传送带、`phone()` 手机（通知横幅）、`slab()` 发光平台、`chip(text)` 带字的记录卡、`packet()`（`at([x,y,z])`）/`orb()`（`at(Vector3)`）数据包、`txBox()` 事务框、`gauge()` 库存量规、`kiosk()` 终端、`vault()` 金库、`keyProp()` 钥匙、`fogBank()` 雾、`coinStack()` 硬币堆、`orderBox()` 订单箱、`bracket()` 地面括号。用法看 `ch12/scenes.js`。
- 小工具：`tag(root, 文字, 样式, size, x, y, z)` 按 `ST` 样式（info/name/ok/bad/warn/ext）放标签，`restyle()` 换样式；`camK(lt, [[t, pos, tgt], …])` 镜头关键帧；`route()` / `arc()` 多段跳跃；`inn()` / `fadeOut()` 淡入淡出。
- **这个文件不要改**：多课共用，改了会让已出片的课变样。要改造就复制到自己的 `scenes.js` 里，换个名字。
- 从多个旧章节复制私有辅助函数时，同名函数（各章都有自己的 `packet`、`slab`……）参数可能不同，要改名，别互相覆盖。
- 某个新道具你觉得值得进公共库，写进最终报告，由主会话统一收进来。

## 文件与命令

```
架构课/chNN/script.json   旁白，第一项 id 必须是 title
架构课/chNN/scenes.js     meta 里 no = 课号，series: 'SYSTEM ARCHITECTURE'
```

`scenes.js` 从引擎导入要写到 `闯关动画/engine/`（这样和播放器用的是同一份模块）：

```js
import { THREE, PAL, island, tower, gate, bit, label, place } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
```

不要写成 `../engine/...` 或做软链接：那样会加载第二份模块实例，状态对不上。

命令在 `架构课/` 下用 `./run.sh`，它会切到 `../闯关动画/` 并把章节参数换成 `../架构课/chNN`：

```sh
./run.sh tts ch12 && ./run.sh dump ch12      # 合成旁白、看时长
./run.sh peek ch12 why:3,9 token:-2          # 取静帧（看 chNN/build/peek.jpg）
./run.sh make ch12                           # 出片 → chNN/out/chNN-标题.mp4
./run.sh render ch12 --portrait              # 竖屏版 → chNN/out/9x16/
```

注意：

- `peek` 的 `--out` 是相对本课目录的路径（如 `build/peek-a.jpg`），不要传绝对路径。
- `scenes.js` 有语法错误时，`peek` 会干等 120 秒才超时，而且不说原因：每次大改后先跑 `node --check chNN/scenes.js`。
- 同一课不要同时跑两个 `peek`：它们共用 `build/stills/`，静帧会互相覆盖。
- 三颗星的标题不会自动缩字，`stars[].word` 控制在 8 个汉字以内，否则溢出卡片；旁白可以说完整版。
- `P(t, Infinity, Infinity)` 得到 NaN，对象会直接消失且不报错：「永不发生」的时刻用一个很大的有限数（如 `1e6`）。
- 旁白每次合成的语速会有几秒出入，按 4 分钟左右写稿，别贴着 4.5 分钟上限。
- 成就、警告提示固定出现在右侧 y 200–300，首领击败横幅会盖住画面中上部约 2 秒：这些时刻别在那里放关键标签或卡片。

需要直接调用时，等价于在 `../闯关动画/` 下执行 `node tools/make.mjs ../架构课/ch12`。

## 边界

- 只改本系列自己的 `chNN/`。`../闯关动画/` 的引擎、工具、章节一律不改；需要共用能力，写进最终报告。
- 全局锁（配音、取帧、渲染）和旧系列共用，两个系列同时在做时照样排队。

## 渲染并发（2026-12-20 起）

- 整片渲染要排队，**同时最多 2 章**。多章一起跑会吃满 16GB 内存，把桌面卡死。批量出片用 `./render-pending.sh chNN chNN …`，不要各自在后台起 `make`。
- 不带参数时，`out/` 里有 mp4 的课会被跳过，不管是不是残片。被中断过的课要先核对时长。
- `run.sh` 用最低优先级启动，桌面优先。
- 成片出来后只改几秒画面，不必整片重渲：`./run.sh render chNN --from 秒 --to 秒` 只补那几帧，再按关键帧分段拼回，拼完核对帧数和时间戳。
