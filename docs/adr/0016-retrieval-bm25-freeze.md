# ADR-0016：检索路线冻结为 BM25（A-3）

- 日期：2026-10-28
- 状态：已接受
- 关联：2026Q4 双端优化总计划 A-3

## 背景

`ai-core` 里 embedding 能力（`semanticRetriever` / `hybridMerge` / `llmEmbedding`）已就绪但**没有任何调用方**；
实测 hybrid recall@3 ≈ BM25（0.8），启用半成品只会增加维护面与误导性文案。

## 决定

1. 检索路线冻结为 **BM25（关键词 + 实体）**，政策/制度检索回答带出处；
2. 删除对外文案里「语义检索」的暗示，统一为「关键词检索」；
3. `semanticRetriever` / `hybridMerge` / `llmEmbedding` 保留为纯函数库，
   不删除、不接线；后续若有大评测证据证明收益，再单独提 ADR 解冻。

## 影响

- 无运行时行为变化；只有 featureFlags 描述与文档口径变化。
