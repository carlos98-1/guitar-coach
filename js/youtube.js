// The official YouTube player (IFrame Player API): free, no account.
import { lang } from './i18n.js';
let apiReady = null;

function loadAPI() {
  if (apiReady) return apiReady;
  apiReady = new Promise(res => {
    if (window.YT?.Player) return res();
    window.onYouTubeIframeAPIReady = () => res();
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(s);
  });
  return apiReady;
}

export function videoId(url = '') {
  url = url.trim();
  if (/^[\w-]{11}$/.test(url)) return url;
  const m = url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}

export async function createPlayer(el, id, onError) {
  await loadAPI();
  return new Promise(res => {
    const p = new YT.Player(el, {
      videoId: id,
      playerVars: { playsinline: 1, rel: 0, modestbranding: 1, hl: lang }, // hl: the video's buttons in the app's language
      // 101/150: the owner doesn't allow it outside YouTube; 100: it no longer exists
      events: { onReady: () => res(p), onError: e => onError?.(e.data) },
    });
  });
}
