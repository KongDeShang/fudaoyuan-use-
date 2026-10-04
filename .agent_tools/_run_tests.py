# -*- coding: utf-8 -*-
import re, subprocess, sys, os

BASE = re.search(r'"([^"]*新版[\\/])node_modules', open(r'D:\\辅导员工作平台-最新版本\\新版\\.agent_tools\\_root_probe.txt', encoding='utf-8').read()).group(1).rstrip('\\/')
print('ROOT:', BASE)

spec = sys.argv[1] if len(sys.argv) > 1 else ''
cmd = 'npm run test:run'
if spec:
    cmd += ' -- ' + spec
r = subprocess.run(cmd, shell=True, cwd=BASE)
sys.exit(r.returncode)
