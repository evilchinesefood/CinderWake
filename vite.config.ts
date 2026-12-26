import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

const single = !!process.env.SINGLE;

/** Emits a service worker listing every built file, so the installed game works offline. */
function offline(): Plugin {
  return {
    name: 'offline', apply: 'build',
    generateBundle(_, bundle) {
      const files = ['./', ...Object.keys(bundle).filter(f => f !== 'index.html'), ...readdirSync('public').filter(f => !f.endsWith('.png'))];
      const hash = createHash('sha1');
      for (const f of Object.values(bundle)) hash.update('code' in f ? f.code : f.source);
      const v = hash.digest('hex').slice(0, 10);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V='cinderwake-${v}',F=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('cinderwake-')&&n!==V).map(n=>caches.delete(n)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
if(r.mode==='navigate'){e.respondWith(fetch(r).catch(()=>caches.match('./')));return}
e.respondWith(caches.match(r).then(h=>h||fetch(r)))});
` });
    },
  };
}
/** Folds the script and styles into index.html to make a single shareable file. */
function inline(): Plugin {
  return {
    name: 'inline', apply: 'build', enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html'];
      if (html?.type !== 'asset') return;
      let page = String(html.source), js = '';
      page = page.replace(/\s*<link rel="(manifest|apple-touch-icon|icon)"[^>]*>/g, '');
      for (const [name, f] of Object.entries(bundle)) {
        if (f.type === 'chunk') { js = f.code; page = page.replace(/\s*<script type="module"[^>]*src="[^"]*"[^>]*><\/script>/, ''); delete bundle[name]; }
        else if (name.endsWith('.css')) { const css = String(f.source); page = page.replace(/\s*<link rel="stylesheet"[^>]*>/, () => `\n<style>${css}</style>`); delete bundle[name]; }
      }
      html.source = page.replace('</body>', () => `<script type="module">${js.replace(/<\/script/g, '<\\/script')}</script>\n</body>`);
    },
  };
}
export default defineConfig({
  base: './',
  publicDir: single ? false : 'public',
  define: { __SINGLE__: JSON.stringify(single) },
  build: { target: 'es2022', assetsInlineLimit: single ? 1e8 : 4096, cssCodeSplit: false },
  plugins: [single ? inline() : offline()],
});
