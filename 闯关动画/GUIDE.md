# 闯关动画 · 制作规范（游戏化 3D 版）

《系统设计面试》28 章动画讲解的游戏化重制版。样片是 `ch04/`（限流器「守住城门」）：**先看成片，再读 `ch04/scenes.js`，再动手**。

成片规格：1920×1080、30fps、H.264；旁白（Gemini 3.8 Flash TTS，音色 Puck）+ 代码合成的安静底乐与少量柔和提示音；字幕以游戏对话框的形式烧录。

## 世界观与美术设定（全系列统一）

- **《架构之城》**：夜空下漂浮在云海上的微缩岛屿。每章一关，每个场景是一座岛（或一组岛 / 一条时间之路）。
- **画面质感**：微缩模型（圆角体块、清漆塑料），移轴景深、泛光、轻微色差与颗粒，蓝紫色夜景，暖色窗灯。这些由 `engine/world.js` 统一提供，章节里只用 `K.fx.dof / bloom / mood / flash` 微调。
- **角色**（`engine/kit.js`，同一种角色在全系列长相一致）：
  - 请求 / 消息 / 用户 = `bit()` 发光小精灵（带眼睛）。青色 = 普通请求，青柠 = 放行/成功，红 = 拒绝/失败，粉 = 可疑（脚本、攻击）。
  - 服务器 = `tower()` 亮窗塔楼；数据库 / 缓存 / 存储 = `silo()` 分层储罐（`fill` 表示满度）；闸门 / 网关 / 负载均衡 = `gate()`；令牌 = `coin()`；容器 = `tank()`；数据流 = `beam()` 流动光路；地面区域 = `ring()`；爆裂 = `burst()`。
  - 颜色语义与原版一致：`PAL.red` 只表示失败/告警/过载，`PAL.lime` 表示成功/新增。
- **游戏化元素**（`engine/hud.js`，由 `meta` 驱动，不用自己画）：
  - 片头关卡卡片：`LEVEL NN · 章名 · quest（关卡名）`，然后「任务开始」。
  - 左上：关卡标签 + 任务清单（`meta.objectives`，2–3 条），完成时打勾、+150 XP。
  - 右上：XP 计数 + 阶段进度。每个场景开头有阶段横幅（`stage`）。
  - 事件（`meta.events`）：`objective` 完成任务，`achieve` 成就/装备提示（+50 XP），`boss` 首领警报横幅，`defeat` 首领击败（+100 XP），`warn` 警告提示。
  - **首领（BOSS）= 本章最典型的坑 / 失败模式**（边界突发、竞态、热点、脑裂、重复扣款……）。先演示它造成的破坏，再用正确方案击败它。场景 `mood: 'boss'` 配合 `K.fx.mood(0xff2244, 0.5)` 把天空染红。
  - 末场景 `clear: true`：通关结算，三颗星 = 本章三个关键词（`meta.stars`，在 build 里把每颗星的 `at` 对到旁白念到该词的时刻）。
  - 字幕 = 底部对话框（名牌「领航员」+ 小精灵头像 + 打字机效果），播放器自动处理。

## 产出（只动自己的 `chNN/`）

```
chNN/script.json      旁白 [{id, text}]，每项一个场景；第一项 id 必须是 title
chNN/scenes.js        export const meta = {...}; export const scenes = { id: { mood, stage, build, update, hud?, cues? } }
chNN/out/chNN-标题.mp4   成片（build/、out/ 不进 git）
```

不要改 `engine/`、`tools/`、别的章节。需要新道具就写在自己的 scenes.js 里；觉得某个道具值得全系列共用，写进最终报告。

## 流程

1. 读章节 `../NN. 章名/Readme.md`（含批注）和 `../29. 自测题详解/` 里的 `QNN-*` 题。选**一条最适合用动画讲透的主线**，再想清楚：这一关的任务是什么、首领是哪个坑、玩家最后拿到哪三颗星。
2. 写 `script.json`：10–12 个场景，总长 3–4 分钟（上限 4.5 分钟）。口吻是游戏领航员在对「你」说话（「第一个任务……」「小心，首领来了……」「关卡完成！」），但**事实、术语、数字以原文为准**，不编造。自己举的示意数字在画面上标「示意」。每个场景 60–160 字，口语，不写符号（%、→、≥ 念成文字）。
3. 合成旁白、看时长：`node tools/tts.mjs chNN && node tools/dump.mjs chNN`（默认走 aihubmix 的 Gemini 3.8 Flash TTS，最多 3 路并行；`TTS_PROVIDER=openrouter` 切回 OpenRouter 并串行。改了文本只重合成变化的段）。
4. 写 `scenes.js`，用静帧迭代：`node tools/peek.mjs chNN why:3,9 token:-2`（场景:场景内秒，负数从结尾倒数），然后用 Read **看图**。
5. 出片：`node tools/make.mjs chNN`（旁白 → 时间轴 → 音效事件 → 配乐混音 → GPU 逐帧渲染，约 4–6 分钟）。渲染有全局锁，同时只跑一个，会自动排队；不要 kill 别人的渲染。
6. 抽帧复查成片，写最终报告（成片路径/时长、场景列表、示意与简化之处、发现的问题）。

## scenes.js 写法

```js
import { THREE, PAL, island, tower, gate, bit, label, place, ... } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';

export const meta = { no: 4, title: '限流器', en: 'Rate Limiter', quest: '守住城门',
  objectives: ['把闸门修在对的位置', ...], stars: [{ word: '桶', sub: '管突发和速率' }, ...],
  events: [{ type: 'objective', idx: 0, at: ['where', '这才是真正的城门', 1.6] }, { type: 'boss', text: '首领：窗口边界', at: ['boundary', 0.5] }, ...] };

export const scenes = {
  token: {
    mood: 'action', stage: '装备一 · 令牌桶',        // mood: title | calm | action | boss | victory
    build(K) {                                        // 只调用一次：搭场景，预先算好所有时刻
      place(K.root, island({ r: 13, seed: 6, tiles: true }), 0, 0, 0);
      const b = place(K.root, bit({ color: PAL.cyan }));
      return { b, t0: K.say('一次冲来七个') };        // K.say(短语, 偏移) = 旁白念到该短语的场景内秒
    },
    update(s, lt, d, K) {                             // 每帧调用：一切状态都由 lt 算出（纯函数！）
      K.cam.set([x, y, z], [tx, ty, tz], fov);       // 每帧都要设镜头
      s.b.at(...).tint(...).show(eBack(P(lt, s.t0, s.t0 + 0.3)));
    },
    hud(s, lt, d, H, K) { H.card(1330, 300, 530, { tag: 'CAPACITY', title: '能突发多少', lines: [...], a }); },
  },
};
scenes.token.cues = (K, s) => [[s.t0, 'pass', 0.5]];  // 音效节拍：[场景内秒, 音效名, 音量]
```

- **纯函数是铁律**：渲染时多个页面交错渲染不同帧，`update` 必须把每个会动的对象的位置、可见性、颜色在**每一帧**都重新设一遍；不能依赖上一帧的状态；不能用 `Math.random()` / `Date.now()`，随机用 `rnd(i)`。
- **对旁白节拍用 `K.say('短语')`**，不要手写秒数。它按字数和标点估算，误差约 ±0.5 秒；关键动作可以提前 0.2–0.5 秒。事件的 `at` 也可以写短语：`['场景id', '短语', 偏移]`；`'vEnd'` 表示旁白结束。
- **文字**：世界里的标签用 `label()`（3D 锚点、2D 清晰绘制，不受景深影响）；说明性文字放 HUD 卡片 `H.card / H.panel / H.txt / H.statBar`。字号：卡片正文 ≥ 22px，标签 `size ≥ 0.55`。
- 可用音效：whoosh stage chime objective achieve coin clink pass deny pop tick drop reset rain impact boss defeat fanfare star firework rise jump shield ff packet rewind lock select。事件和场景切换的音效由播放器自动加。混音（`tools/audio_lesson.py`）只挑重要的、隔得够开的响，音色统一成柔和的木质音，做法见 `../架构课/GUIDE.md`「配乐与提示音」。只改声音时跑 `tools/remix.sh chNN`，不用重渲；`make --game-audio` 可换回原来的游戏配乐（`tools/audio.py`）。

## 版面（HUD 安全区）

- 左上 x<600、y<320：关卡标签和任务清单。右上 x>1620、y<170：XP 和进度。顶部居中 y 110–220：阶段横幅（每场景开头 2.6 秒）、首领横幅（y 225–375）。右侧 y 200–300：成就提示。**底部 y>900：对话框**。
- 3D 主体放在画面中部（x 300–1600、y 180–880）。说明卡片放右侧 x≈1330–1860，避开成就提示的时段。
- 每个场景至少有一个有因果关系的核心动作（请求被放行/拒绝、数据迁移、计数变化、东西坏掉又被修好），同时在动的主体不超过 2–3 组。

## 质检清单

- [ ] 每个场景都看过入场、中段、结束前三个时刻：文字不重叠、不越界、不压对话框，主体在画面里。
- [ ] 画面动作和旁白对得上；首领出场、击败、任务打勾的时机都对。
- [ ] 数字、术语、结论和原文一致，示意数据有标注。
- [ ] `make.mjs` 没有 `[pageerror]`、`[scene missing]`、`[say missing]`；成片时长正常，有音轨。
- [ ] 抽 4 帧看成片；用 `~/.agents/skills/tts/scripts/listen.py` 听验一段（旁白清楚、配乐不盖过人声、没有杂音）。

## 并行制作须知（多个 agent 同时做不同章节）

- 工具已加全局锁：配音请求全机最多 3 路（aihubmix；走 OpenRouter 时串行），取帧最多 2 个浏览器，渲染同时 1 个。等锁是正常的，不要绕过，也不要 kill 别人的进程、删 `/Volumes/Data-External/MacCache/tmp/sd-quest-*.lock`。
- 只改自己的 `chNN/`。不改 `engine/`、`tools/`、`GUIDE.md`、别的章节；不 git commit。发现引擎缺陷或需要新的共用能力，写进最终报告，在自己的 scenes.js 里先绕过。
- `ch04/scenes.js` 里的 `city()`、`slab()`、`winFrame()`、`crystal()`、`crate()`、`packet()` 是本章私有的辅助函数，需要就复制到自己的文件里改。
- 每章的关卡名（`quest`）、首领、三颗星都要贴合本章内容，不要照搬第 4 章；场景构图也要为本章的机制重新设计（环、分片、队列、地图、时间轴……），别把每章都做成“城门 + 塔楼”。
- 静帧检查在前，整片渲染只在最后跑一次（排队时间长）；渲染完成后会自动删除中间帧。

## 英文版（`--lang en`）

样片：`ch04/script.en.json`、`ch04/scenes.en.js`、`ch04/out/en/`。中文版是定稿，做英文版时不改中文版的任何文件。

```
chNN/script.en.json   英文旁白：场景 id、顺序、数量与中文版完全一致
chNN/scenes.en.js     从 scenes.js 复制后翻译所有给人看的字符串（meta、标签、卡片、横幅、事件文字）
命令都加 --lang en：tts.mjs / dump.mjs / peek.mjs / make.mjs，产物在 build/en/、out/en/
```

- **旁白不是逐句直译**：按每个场景要表达的意思，重写成自然口语化的英语（短句、主动语态，像一位清晰的游戏向导）。术语用业内标准说法；数字写成念得出的形式（"one hundred per minute"），不写符号。英语约 2.5 词/秒，每个场景 50–100 词，总长不超过 4.5 分钟，主动精简。事实与数字必须和中文版一致；「示意」写成 "illustrative"。
- **`K.say('短语')` 的短语必须换成英文脚本里逐字存在的原句片段**（大小写、标点一致）。找不到时 peek / make 会打印 `[say missing]`，必须清零。同一个中文短语在不同场景里可能要换成不同的英文。
- 卡片标题与旁白短语共用一个字符串时，要拆成两个：标题写简短的英文，短语写旁白原句。
- 英文更宽：卡片宽 ≤ 530px 时，标题控制在约 24 个字符，正文约 40 个字符；名牌会自动避开左上任务区、右上 XP 区和底部对话框，但仍要看图确认没有互相重叠。
- 出片前 `grep -nP '[\x{4e00}-\x{9fff}]' chNN/scenes.en.js`，除注释外不应有汉字。

## 已知的坑（各章制作中踩到的）

- `group.add(mesh).position.y = …` 改的是 group 的位置：`add()` 返回的是父对象。
- 靠近镜头、失焦的发光体会糊成一大团白光；大面积的光亮平板会把月光反射成眩光。控制发光强度，大平面用哑光材质。
- `holo()` 在岛屿尺度的镜头下字太小，文字信息改用 HUD 卡片。
- 在 `build` 里建的 `label()` 默认是显示的，不需要的要手动 `show(0)`。
- `P(t, a, Infinity)` 会得到 NaN；渲染时相机出现 NaN 或 WebGL 上下文丢失会直接报错，不会悄悄出坏片。
- 首领横幅横跨全宽（y 225–375），出场那几秒左右两侧的卡片要让开它。场景开头 3 秒内有首领横幅时，不再画场景标题。
- 自定义着色器里 `pow(x, k)` 的底数可能为负时（如 `pow(1.0 - d, k)`）要写成 `pow(max(x, 0.0), k)`，否则得到 NaN，经过泛光后整帧变黑，而且不报错。
- 又长又亮的发光边框会被泛光晕成整片色块，大面积发光填充的透明度压到 0.05 以下。

## 竖屏版（9:16，`--portrait`）

- 出片：`node tools/render.mjs chNN [--lang en] --portrait`，复用横屏的混音，成片放 `out/9x16/`、`out/en/9x16/`。看图：`peek.mjs` / `still.mjs` 加 `--portrait`（记得给 peek 指定 `--out`，别覆盖横屏的 peek.jpg）。
- 场景代码不用改：同一机位重投影，横屏的整幅构图放进竖屏中上部（宽 1300、中心 (540, 660)），上下露出更多天空和近景；`hud()` 里的信息卡按全场景的覆盖范围整体缩放（最多 1.4 倍）搬到下方信息区（y 1000–1545）；常驻界面、字幕（最多两行）、片头、结算由引擎重排。
- 个别场景竖屏不好看时，在场景定义里加 `portrait: { view: { w, cx, cy }, hud: [x0, y0, x1, y1] | 'none' }`：`view` 调取景（w 越大越放大、cx/cy 是横屏构图中心在竖屏里的位置），`hud` 指定信息卡的设计坐标范围，避免先后出现的卡片把范围撑得太大、缩得太小。
- 竖屏渲染前，引擎会按 0.25 秒采样把每个场景的 `update` + `hud` 跑一遍来求信息卡范围（采样时出错会跳过并打 `[portrait sample]` 警告）。所以 `update` 必须对场景内任意时刻（包括 0 附近）都成立，例如取模要防负数：`((a % n) + n) % n`。

## 其他系列复用本引擎

- 工具的章节参数是**相对 `闯关动画/` 的路径**：本系列写 `ch04`，别的系列写 `../架构课/ch01`。本地服务从仓库根目录提供文件，引擎在 `/闯关动画/engine/`，成片文件名取路径最后一段。
- 别的系列的 `scenes.js` 从 `../../闯关动画/engine/kit.js` 导入（和播放器同一份模块），`meta.series` 可覆盖英文版片头的副标题（默认 `SYSTEM DESIGN INTERVIEW`）。
- 改引擎或工具时，两个系列都要取帧验证。
