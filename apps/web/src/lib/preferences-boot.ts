export const LOCALE_KEY = 'whsto.locale';
export const THEME_KEY = 'whsto.theme';

/** Runs before first paint, so the page never flashes the wrong theme or direction. */
export const bootScript = `(()=>{try{var d=document.documentElement,l=localStorage.getItem('${LOCALE_KEY}')||(navigator.languages||[]).map(x=>x.slice(0,2)).find(x=>/^(ar|en|fr)$/.test(x))||'en',t=localStorage.getItem('${THEME_KEY}')||'dark';d.lang=l;d.dir=l==='ar'?'rtl':'ltr';d.dataset.theme=t==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):t}catch(e){}})()`;
