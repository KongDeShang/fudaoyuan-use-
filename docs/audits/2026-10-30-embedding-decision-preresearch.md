# embedding 语义检索：上 / 不上 / 按需加载——决策预研（2026-10-30）

> 状态：预研（不落代码，等黄金集扩充到真实语料后按判据执行）
> 关联：ADR-0013（检索冻结 BM25）、tests/retrievalEval.test.js、scripts/retrieval-eval.mjs、tests/fixtures/retrievalGolden.mjs

## 现状

- 生产检索走 BM25（MiniSearch 实现，`utils/ai/policyIndex.js` → `rag.js`）；embedding 索引（约 25MB 模型 + 向量库）已随包但只有评测脚本调用（`semanticRetriever.js` / `hybridMerge.js`），生产未启用；
- 决策判据（ADR-0013 定）：embedding 需在 recall@3 / MRR 上**显著超过 BM25 基线（≥15–20 个百分点）**才启用——因为 25MB 是每个用户都要背的体积成本。

## 当前基线（黄金集 12 条，合成语料）

```
BM25 recall@3: 0.833   MRR: 0.833   (10/12)
misses:
  · 学生有自残倾向怎么办 → policy:p5（语义改写：危机干预，BM25 二元组重叠不足）
  · 请三天假要找谁批 → policy:p6（口语化+量词改写，与「请假管理办法」词面不重叠）
```

这两条正是 embedding 理论上的收益区；但要证明「值得 25MB」，需要真实语料上的统计显著性，而不是 2 个合成样例。

## 三条路

| 方案 | 做法 | 成本 | 判据 |
|---|---|---|---|
| A. 扩充黄金集后再决策（推荐） | 把老师/同学的真实问句（≥100 条，含口语化、错别字、缩写）注入 `tests/fixtures/retrievalGolden.mjs`，跑 `retrieval-eval.mjs` 记录 BM25 与 embedding 双线 recall/MRR | 一次性人日 | embedding 领先 ≥15–20pp → 启用；否则维持 BM25 |
| B. 按需下载（满血版才加载） | embedding 模型与向量库移出安装包，改为「满血档」在本地模型页按需下载；基础/标准版不背 25MB | S–M（发布配置 + 模型管线接线） | 若 A 判负或长期无真实语料，选 B 止损 |
| C. 直接启用 hybrid | 现在就把 hybridMerge 接进 rag.js | 体积成本即时生效 | 不满足 ADR-0013 判据，暂不做 |

## 建议

1. **先做 A**：真实语料是唯一能给出答案的证据；本仓库已备好注入点（fixture + 脚本 + 门禁），缺的是语料本身（请老师记录 1–2 周真实提问即可）。
2. **A 判负或 30 天内无语料 → 做 B**：把 25MB 从安装包挪到按需下载，同时把「语义检索」文案从设置页移除（避免暗示未启用能力）。
3. 维持 ADR-0013：判据满足前，生产检索不动。
