import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

const single = !!process.env.SINGLE;

/** Emits a service worker listing every built file, so the installed game works offline. */
function offline(): Plugin {
  return {
    // Vite emits the combined stylesheet and HTML late in the build.
    name: 'offline', apply: 'build', enforce: 'post',
    generateBundle(_, bundle) {
      const assets = new Map<string, string | Uint8Array>();
      for (const entry of readdirSync('public', { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const file = join(entry.parentPath, entry.name);
        assets.set(relative('public', file).split(sep).join('/'), readFileSync(file));
      }
      for (const item of Object.values(bundle)) assets.set(item.fileName, item.type === 'chunk' ? item.code : item.source);
      const names = [...assets.keys()].sort();
      const files = names.map(name => name === 'index.html' ? './' : name);
      if (!files.includes('./') || !files.some(name => name.endsWith('.css'))) this.error('Offline build is missing the page or stylesheet');
      const hash = createHash('sha256');
      for (const name of names) hash.update(name).update('\0').update(assets.get(name)!);
      const v = hash.digest('hex').slice(0, 16);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V='cinderwake-${v}',F=${JSON.stringify(files)};
const root=self.registration.scope, assets=new Set(F.map(name=>new URL(name,root).href));
// The host varies responses by user agent. Only the game's static files are identical across devices.
const read=r=>caches.open(V).then(c=>c.match(r,{ignoreVary:true}));
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('cinderwake-')&&n!==V).map(n=>caches.delete(n)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET')return;
  if(r.mode==='navigate'){
    const page=new URL(r.url);page.search='';page.hash='';
    if(page.href===root||page.href===root+'index.html')e.respondWith(fetch(r).catch(()=>read(root)));
    return;
  }
  if(assets.has(r.url))e.respondWith(read(r).then(hit=>hit||fetch(r)));
});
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
