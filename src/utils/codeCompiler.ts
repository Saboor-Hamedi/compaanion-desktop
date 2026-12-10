/**
 * @file src/utils/codeCompiler.ts
 * Lightweight client-side HTML/CSS/JS compiler & extractor for Code Studio.
 * Merges 3 separate source files into one sandbox-ready HTML5 bundle and
 * reverses legacy single-file bundles back into editable tabs.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import type { StudioProjectFiles } from '../types/index.ts';
import { EMPTY_STUDIO_FILES } from './codeTemplates.ts';

export {
  DEFAULT_FREE_PREVIEW_SECONDS,
  EMPTY_STUDIO_FILES,
  STARTER_TEMPLATES,
  type StudioFileKey,
} from './codeTemplates.ts';

/** Returns true when at least one of the 3 Code Studio source files has content. */
export function hasStudioCode(files: StudioProjectFiles): boolean {
  return Boolean(files.html.trim() || files.css.trim() || files.js.trim());
}

/**
 * Sandbox-safe runtime shim injected into compiled studio previews so games
 * using localStorage, sessionStorage, or Web Audio never throw inside opaque
 * blob/sandboxed iframes on macOS WKWebView, Linux WebKitGTK, or Windows WebView2.
 */
const SANDBOX_RUNTIME_SHIM = `<script>(function(){try{void window.localStorage}catch(_){var m={};var s={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}}};try{Object.defineProperty(window,'localStorage',{value:s});Object.defineProperty(window,'sessionStorage',{value:s})}catch(__){}}var NativeAC=window.AudioContext||window.webkitAudioContext;if(NativeAC){var ctxs=[];var WrappedAC=function(){var inst=arguments.length?new NativeAC(arguments[0]):new NativeAC();ctxs.push(inst);return inst;};WrappedAC.prototype=NativeAC.prototype;try{window.AudioContext=WrappedAC;window.webkitAudioContext=WrappedAC;}catch(__){}var unlockAudio=function(){for(var i=0;i<ctxs.length;i++){try{if(ctxs[i]&&ctxs[i].state==='suspended')ctxs[i].resume();}catch(__){}}};window.addEventListener('pointerdown',unlockAudio,{capture:true,passive:true});window.addEventListener('keydown',unlockAudio,{capture:true,passive:true});}})();</script>`;

/**
 * Injected into local studio previews so console.log/warn/error and uncaught
 * runtime errors stream cleanly to the Code Studio console panel.
 */
const CONSOLE_BRIDGE_SCRIPT = `<script>(function(){
  function send(level, args){
    try{
      var text = Array.prototype.slice.call(args).map(function(a){
        if (typeof a === 'string') return a;
        try { return JSON.stringify(a); } catch(_) { return String(a); }
      }).join(' ');
      window.parent.postMessage({ type: 'companion:studio-console', level: level, message: text }, '*');
    }catch(_){}
  }
  ['log','warn','error'].forEach(function(lvl){
    var orig = console[lvl];
    console[lvl] = function(){
      send(lvl, arguments);
      if (orig) return orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function(e){
    send('error', [e.message || 'Script error', e.lineno ? '(line ' + e.lineno + ')' : '']);
  });
  window.addEventListener('unhandledrejection', function(e){
    send('error', ['Unhandled promise rejection:', e.reason ? String(e.reason) : 'unknown']);
  });
})();</script>`;

/**
 * Injected into local studio previews so the user can snapshot either an HTML5
 * <canvas> or DOM layout as the post's cover thumbnail.
 */
const CAPTURE_BRIDGE_SCRIPT = `<script>(function(){function drawFit(src,sw,sh){var ow=960,oh=540;var c=document.createElement('canvas');c.width=ow;c.height=oh;var ctx=c.getContext('2d');var bg=getComputedStyle(document.body).backgroundColor||'#0f172a';ctx.fillStyle=(bg==='rgba(0, 0, 0, 0)'||bg==='transparent')?'#0f172a':bg;ctx.fillRect(0,0,ow,oh);var scale=Math.min(ow/sw,oh/sh);var dw=Math.round(sw*scale),dh=Math.round(sh*scale);var dx=Math.round((ow-dw)/2),dy=Math.round((oh-dh)/2);ctx.drawImage(src,0,0,sw,sh,dx,dy,dw,dh);var url=c.toDataURL('image/webp',0.88);return(!url||url==='data:,')?c.toDataURL('image/png'):url;}function captureDom(onDone,onErr){try{var sw=Math.max(document.documentElement.scrollWidth||0,document.documentElement.clientWidth||0,800);var sh=Math.max(document.documentElement.scrollHeight||0,document.documentElement.clientHeight||0,450);sw=Math.min(sw,1600);sh=Math.min(sh,1600);var clone=document.documentElement.cloneNode(true);var scripts=clone.querySelectorAll('script');for(var i=0;i<scripts.length;i++)scripts[i].remove();var serialized=new XMLSerializer().serializeToString(clone);var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+sw+'" height="'+sh+'"><foreignObject width="100%" height="100%">'+serialized+'</foreignObject></svg>';var img=new Image();img.onload=function(){try{onDone(drawFit(img,sw,sh));}catch(e){onErr(e);}};img.onerror=function(e){onErr(e);};img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);}catch(e){onErr(e);}}function snap(auto){var list=Array.prototype.slice.call(document.querySelectorAll('canvas')).filter(function(c){return c.width>0&&c.height>0;});if(list.length){list.sort(function(a,b){return(b.width*b.height)-(a.width*a.height);});try{var c0=list[0];var url=drawFit(c0,c0.width,c0.height);if(url&&url.length>120){window.parent.postMessage({type:auto?'companion:canvas-auto':'companion:canvas-captured',dataUrl:url},'*');return;}}catch(_){}}captureDom(function(url){if(url&&url.length>120){window.parent.postMessage({type:auto?'companion:canvas-auto':'companion:canvas-captured',dataUrl:url},'*');}},function(err){if(!auto)window.parent.postMessage({type:'companion:canvas-error',message:String(err)},'*');});}window.addEventListener('message',function(e){if(e.data&&e.data.type==='companion:capture-canvas')snap(false);});window.addEventListener('load',function(){setTimeout(function(){snap(true);},1200);});})();</script>`;

/**
 * Compiles separate HTML, CSS, and JavaScript source files into a single
 * self-contained HTML5 document ready for sandboxed iframe execution or
 * publishing as an `interactive_html` asset.
 */
export function compileProjectToHtml(
  files: StudioProjectFiles,
  options: {
    title?: string;
    withConsoleBridge?: boolean;
    withCaptureScript?: boolean;
  } = {}
): string {
  const html = files.html.trim();
  const css = files.css.trim();
  const js = files.js.trim();
  if (!html && !css && !js) return '';

  const safeTitle = (options.title || 'Companion Interactive')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const styleBlock = css ? `<style>\n${css}\n</style>` : '';
  // Escape closing script tags inside user JS so they never prematurely close the script block.
  const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
  const scriptBlock = safeJs ? `<script>\n${safeJs}\n</script>` : '';
  const headExtras = [
    options.withConsoleBridge ? SANDBOX_RUNTIME_SHIM : '',
    options.withConsoleBridge ? CONSOLE_BRIDGE_SCRIPT : '',
    styleBlock,
  ]
    .filter(Boolean)
    .join('\n');
  const bodyExtras = [
    scriptBlock,
    options.withCaptureScript ? CAPTURE_BRIDGE_SCRIPT : '',
  ]
    .filter(Boolean)
    .join('\n');

  // If the user pasted a full <!DOCTYPE html> or <html> document, inject CSS/JS cleanly.
  if (/<html[\s>]/i.test(html) || /<!doctype\s+html/i.test(html)) {
    let doc = html;
    if (headExtras) {
      if (/<\/head>/i.test(doc)) {
        doc = doc.replace(/<\/head>/i, `${headExtras}\n</head>`);
      } else if (/<body[\s>]/i.test(doc)) {
        doc = doc.replace(/<body([^>]*)>/i, `<head>${headExtras}</head><body$1>`);
      } else {
        doc = `${headExtras}\n${doc}`;
      }
    }
    if (bodyExtras) {
      if (/<\/body>/i.test(doc)) {
        doc = doc.replace(/<\/body>/i, `${bodyExtras}\n</body>`);
      } else {
        doc = `${doc}\n${bodyExtras}`;
      }
    }
    return doc;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  ${headExtras}
</head>
<body>
${html}
${bodyExtras}
</body>
</html>`;
}

/**
 * Splits an existing single-file HTML bundle back into separate HTML, CSS, and
 * JS tabs when editing legacy posts that didn't store `metadata.studioFiles`.
 */
export function extractProjectFromHtml(rawHtml: string): StudioProjectFiles {
  const trimmed = rawHtml.trim();
  if (!trimmed) return { ...EMPTY_STUDIO_FILES };

  const cssParts: string[] = [];
  const jsParts: string[] = [];

  let stripped = trimmed.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_m, inner: string) => {
    const clean = inner.trim();
    if (clean) cssParts.push(clean);
    return '';
  });

  stripped = stripped.replace(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi, (_m, inner: string) => {
    const clean = inner.trim();
    if (clean) jsParts.push(clean);
    return '';
  });

  const bodyMatch = stripped.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const htmlBody = bodyMatch ? bodyMatch[1].trim() : stripped.trim();

  return {
    html: htmlBody,
    css: cssParts.join('\n\n'),
    js: jsParts.join('\n\n'),
  };
}
