import { join } from 'node:path'

process.env.EDU_MODEL_PATH = process.env.EDU_MODEL_PATH || join(
  process.env.APPDATA || '',
  'edu-workbench',
  'models',
  'strong',
  'Qwen3-8B-Q4_K_M.gguf'
)
process.env.EDU_MODEL_OUT = process.env.EDU_MODEL_OUT || 'tests/fixtures/aiModelFull8B.json'
process.env.EDU_MODEL_SCHEMA = process.env.EDU_MODEL_SCHEMA || 'ai-model-full8b-v1'
process.env.EDU_MODEL_LABEL = process.env.EDU_MODEL_LABEL || 'Qwen3-8B-Q4_K_M'
process.env.EDU_MODEL_TIER = process.env.EDU_MODEL_TIER || 'strong'
process.env.EDU_MODEL_LIMIT = process.env.EDU_MODEL_LIMIT || '1000'
process.env.EDU_MODEL_NO_THINK = process.env.EDU_MODEL_NO_THINK || '1'
process.env.EDU_MODEL_MAX_TOKENS = process.env.EDU_MODEL_MAX_TOKENS || '160'

await import('./ai-model-full4b.mjs')
