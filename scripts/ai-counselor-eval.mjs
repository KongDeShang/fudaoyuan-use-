import { writeCounselorEval1000 } from './ai-counselor-eval-lib.mjs'

const report = writeCounselorEval1000()
console.log(`已写入 ${report.meta.questions} 条单轮问题和 ${report.meta.scripts} 段多轮脚本的测评报告`)
