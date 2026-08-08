from pathlib import Path
import re
root=Path(__file__).parent
html=(root/'standalone.template.html').read_text()
css=(root/'styles.css').read_text()
order=['src/game/seed.js','src/game/prng.js','src/game/regimes.js','src/game/events.js','src/game/liveAxis.js','src/game/result.js','src/game/market.js','src/game/renderer.js','src/app.js']
parts=[]
for rel in order:
    s=(root/rel).read_text()
    s=re.sub(r'^\s*import\s+.*$', '', s, flags=re.M)
    s=re.sub(r'^\s*export\s*\{[^\n]*\}\s*;?\s*$', '', s, flags=re.M)
    s=s.replace('export default ', '')
    s=re.sub(r'\bexport\s+', '', s)
    parts.append(f'// ---- {rel} ----\n{s}')
js='\n\n'.join(parts)
html=html.replace('<link rel="stylesheet" href="./styles.css" />', f'<style>\n{css}\n</style>')
html=html.replace('<script type="module" src="./src/app.js"></script>', f'<script>\n{js}\n</script>')
(root/'play.html').write_text(html)
(root/'bundle.js').write_text(js)
print(root/'play.html')
