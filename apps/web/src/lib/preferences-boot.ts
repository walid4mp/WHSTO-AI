export const LOCALE_KEY = 'whsto.locale';
export const THEME_KEY = 'whsto.theme';
export const MASCOT_KEY = 'whsto.mascot';
export const REACTION_KEY = 'whsto.reaction-sound';

/** A static host cannot forbid framing with a header, so the page hides itself inside another site's frame. */
const unframe = process.env.NEXT_PUBLIC_BASE_PATH ? "if(top!==self)document.documentElement.style.display='none';" : '';

/** Runs before first paint, so the page never flashes the wrong theme or direction. */
export const bootScript = `${unframe}(()=>{try{var d=document.documentElement,l=localStorage.getItem('${LOCALE_KEY}')||(navigator.languages||[]).map(x=>x.slice(0,2)).find(x=>/^(ar|en|fr)$/.test(x))||'en',t=localStorage.getItem('${THEME_KEY}')||'dark';d.lang=l;d.dir=l==='ar'?'rtl':'ltr';d.dataset.theme=t==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):t}catch(e){}})()`;
export const MODE_KEY = 'whsto.mode';
