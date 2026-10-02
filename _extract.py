# -*- coding: utf-8 -*-
s = open('_patch_set_ui.py', encoding='utf-8').read()
tmpl = s.split('new_template = """', 1)[1].split('"""', 1)[0]
sty = s.split('new_style = """', 1)[1].split('"""', 1)[0]
open('_ui_template.txt', 'w', encoding='utf-8').write(tmpl)
open('_ui_style.txt', 'w', encoding='utf-8').write(sty)
print('extracted', len(tmpl), len(sty))
