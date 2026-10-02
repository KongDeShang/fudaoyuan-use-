# -*- coding: utf-8 -*-
p = r'src\renderer\src\views\Settings.vue'
s = open(p, encoding='utf-8').read()

# 检查是否残留两个 template
n = s.count('<template>')
print('template count before:', n)

# 重建：只保留新 template + script + 新 style
start = s.index('<template>')
end = s.index('</template>') + len('</template>')
script_start = s.index('<script setup>')
style_end_marker = '</style>'
style_end = s.rindex(style_end_marker) + len(style_end_marker)

# 提取 script（从 <script setup> 到 </script>）
script_end = s.index('</script>', script_start) + len('</script>')
script_block = s[script_start:script_end]

new_template = open('_ui_template.txt', encoding='utf-8').read()
new_style = open('_ui_style.txt', encoding='utf-8').read()

out = new_template + '\n' + script_block + '\n' + new_style
open(p, 'w', encoding='utf-8').write(out)
print('rewritten, template count after:', out.count('<template>'))
