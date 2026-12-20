# 架构课 · 系统架构动画课

讲系统架构本身：一座城怎么从一台服务器长大，数据怎么放、怎么复制，怎么在并发、重试和故障下不出错，以及几种反复出现的架构模式。不讲面试，文案里不出现面试、面试官、考题、答题时间这类内容。

和 `../闯关动画/`（《系统设计面试》28 章逐章重制）的关系：

- **复用**：同一套引擎、工具、世界观（《架构之城》）、角色、同一个旁白音色。命令用 `./run.sh`，实际调用的是 `../闯关动画/tools/`。
- **纯教学**：不用旧系列的闯关包装，旁白和画面里没有关卡、任务、首领、XP 这类说法。界面用引擎的教学模式（`meta.mode: 'lesson'`，`../闯关动画/engine/lesson.js`）。
- **不同**：旧系列按书逐章讲「设计某个系统」；本系列按**概念**组织，每一课讲一个架构主题，例子从各个案例里挑最能说明问题的那个。旧章节里现成的 3D 场景，主题对得上就拆过来改，缺的再新做。
- 事实、数字和术语的出处仍然是仓库里的各章 `Readme.md`（含批注）。

制作规范见 [GUIDE.md](./GUIDE.md)。

## 大纲（22 课）

「素材」列的是可以拆来复用的旧场景（`../闯关动画/chNN/scenes.js` 里的场景 id）和对应的原文章节。

### 第一部分 · 一座城怎么长大

| 课 | 主题 | 主线 | 典型问题 | 素材 |
|---|---|---|---|---|
| 01 | 从一台服务器到一座城 | 分层、纵向与横向扩展、无状态、冗余 | 单点故障 | ch01 single/scale/stateless，ch10 naive/split |
| 02 | 用数字思考 | 二的幂、延迟数字、几个九、QPS 与存储估算、按峰值备容量 | 串联陷阱、平均值陷阱 | ch02 全章（去掉面试官那句） |
| 03 | 缓存 | 旁路缓存、过期与淘汰、CDN、提前算好答案、缓存只存 ID、缓存滞后 | 读到旧数据（幽灵帖） | ch01 cache/geo，ch08 read，ch13 cache，ch11 ghost，ch22 cache，ch14 cdn |
| 04 | 异步与消息队列 | 解耦、削峰、故障隔离、积压时先看原因 | 一个下游故障拖垮全部 | ch01 queue，ch10 split/isolate，ch19 why，ch23 backlog |
| 05 | 流量控制 | 限流放在哪、令牌桶与漏桶、窗口计数、分布式限流、指数退避与死信 | 窗口边界、多台网关超发 | ch04 全章，ch26 retry |

### 第二部分 · 数据怎么放

| 课 | 主题 | 主线 | 典型问题 | 素材 |
|---|---|---|---|---|
| 06 | 复制 | 主从、复制延迟与读己之写、Leader/Follower、ACK 与 ISR | 复制延迟、Leader 宕机 | ch01 replica/lag，ch19 replicate/acks |
| 07 | 分区 | 分片键、取余的代价、一致性哈希、虚拟节点、热点 key、迁移 | 取余大搬家、热点 | ch05 全章，ch01 shard/celeb |
| 08 | 一致性与法定人数 | CAP、N/W/R、读回退、向量时钟、默克尔树反熵 | 读回退 | ch06 cap/quorum/regress/vclock/merge/merkle |
| 09 | 存储引擎与持久性 | 只追加日志、LSM 与 SSTable、元数据和数据分离、纠删码与故障域 | 机架断电 | ch06 lsm，ch19 log，ch24 split/store/ec/rack/compare |
| 10 | 唯一 ID 与顺序 | 几种发号方案、雪花算法、时钟回拨、会话内序号、排序器 | 时钟回拨、乱序 | ch07 全章，ch12 order/seq，ch28 chaos/seq |

### 第三部分 · 不出错

| 课 | 主题 | 主线 | 典型问题 | 素材 |
|---|---|---|---|---|
| 11 | 并发控制 | 竞态、悲观锁、乐观锁、数据库约束、原子脚本 | 抢最后一间房 | ch22 race/pess/opt/constr，ch04 race |
| 12 | 幂等与重试 | 超时不等于失败、幂等键、去重要原子占用、退避与死信 | 重复扣款 | ch26 timeout/dup/idem/retry，ch10 dup/idem，ch22 idem |
| 13 | 分布式事务 | 两条腿同成同败、两阶段提交、TCC、Saga | 消失的一美元 | ch27 atomic/twopc/tcc/saga |
| 14 | 事件溯源 | 命令与事件、重放与快照、确定性状态机、用 Raft 保住事件 | 覆盖写 | ch27 crud/es/replay/raft，ch28 seq |
| 15 | 流处理 | 窗口、事件时间与处理时间、水位线、恰好一次、对账 | 迟到的点击、宕机重放 | ch21 全章，ch26 recon |
| 16 | 故障检测与切换 | 心跳、Gossip、宽松法定人数、热备、任期与防双主 | 双主 | ch06 heal，ch12 beat，ch28 ha/split，ch20 alert |

### 第四部分 · 常用架构模式

| 课 | 主题 | 主线 | 典型问题 | 素材 |
|---|---|---|---|---|
| 17 | 扇出：推、拉与混合 | 写扩散、读扩散、按粉丝数混合、积压与处理能力 | 百万粉丝 | ch11 全章，ch03 fanout/hybrid |
| 18 | 实时连接 | 轮询、长轮询、WebSocket、有状态连接层、发布订阅、游标补拉 | 断线 | ch12 poll/ws/arch/sync，ch17 channel/flow/shard |
| 19 | 大文件 | 分块、预签名直传、增量与去重、上传状态机、分段上传 | 半截文件 | ch14 upload/chunks，ch15 chunk/delta/dedup/halfway/publish，ch24 multipart |
| 20 | 为查询建索引 | 按查询方式组织数据：前缀树与预计算、Geohash 与九格、四叉树 | 格线边界 | ch13 trie/walk/cache/type，ch16 slow/encode/boundary/nine/quad |
| 21 | 可观测性 | 时间序列与标签、基数、拉与推、队列缓冲、持续条件告警、成功分层 | 基数爆炸、抖动误报 | ch20 全章，ch10 track，ch23 levels |
| 22 | 设计一个系统 | 先问清需求、写下假设、估算、画数据流、只深挖最痛的瓶颈、讲清取舍与演进 | 过早给方案 | ch03 改写（去掉面试场景），ch02 qps |

## 目录

```
架构课/
  README.md      本文件：大纲
  GUIDE.md       本系列的制作规范（在 ../闯关动画/GUIDE.md 之上的差异）
  run.sh         命令包装：./run.sh <tts|dump|peek|still|make|render> chNN [参数]
  chNN/          每课：script.json、scenes.js、durations.json（build/、out/ 不进 git）
```
