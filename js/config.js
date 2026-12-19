// Address of your online search server ("bridge": bridge/worker.js published on Cloudflare Workers).
// It lets the published app (GitHub Pages) search YouTube videos and Ultimate Guitar chord sheets.
// Empty = no bridge: you paste chord sheets by hand (lyrics, video title and tempo still work).
// You can also set it in the app: ⚙️ Settings → Search server (saved on that device).
export const BRIDGE = '';
const KEY = 'gc-bridge';
export const bridgeURL = () => (localStorage.getItem(KEY) || BRIDGE).trim().replace(/\/$/, '');
export const setBridgeURL = url => { if (url) localStorage.setItem(KEY, url.trim()); else localStorage.removeItem(KEY); };
