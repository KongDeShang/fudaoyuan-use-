#!/usr/bin/env node
import { writeConversationBaseline } from './ai-conversation-baseline-lib.mjs'

const baseline = writeConversationBaseline()
console.log(JSON.stringify(baseline, null, 2))
