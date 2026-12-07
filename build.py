import subprocess
subprocess.run('npx esbuild src/main.jsx --bundle --minify --format=iife --define:process.env.NODE_ENV=\'"production"\' --jsx=automatic --outfile=dist/app.js --log-level=error',shell=True,check=True)
subprocess.run('npx tailwindcss -i src/in.css -o dist/app.css --minify 2>/dev/null',shell=True,check=True)
css=open('dist/app.css').read(); js=open('dist/app.js').read().replace('</script','<\\/script')
html=f'''<!DOCTYPE html>
<html lang="ja" translate="no"><head><meta charset="utf-8">
<meta name="google" content="notranslate">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>妊娠ガイド 日韓</title>
<meta name="color-scheme" content="light">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&family=Noto+Sans+KR:wght@400;500;700&display=swap" rel="stylesheet">
<style>
/* VOICE: tender, calm | IDEA: a 母子手帳 page you carry | PICTURE: week ring + cards | COLOUR: ivory, sage, coral | TYPE: Noto Sans JP/KR | LAYOUT: 430px mobile column */
html,body{{margin:0;background:#FBF7F0;color-scheme:light}}*{{min-width:0}}
@media (prefers-reduced-motion: reduce){{*{{animation:none!important;transition:none!important;scroll-behavior:auto!important}}}}
{css}
</style></head><body>
<div id="root"><p style="font:16px sans-serif;padding:24px;color:#7A726A">読み込み中… / 불러오는 중…</p></div>
<script>{js}</script>
</body></html>'''
open('index.html','w').write(html); print(len(html))
