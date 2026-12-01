/**
 * Mesure d'audience côté navigateur : envoie les événements à /api/analytics/collect.
 * Rien ne part pour un admin connecté, une page privée, un site local ou un
 * navigateur piloté par un programme.
 */
import { HUMAN_EVENT, LEAVE_EVENT, isPublicPath } from './analyticsShared';

const SESSION_KEY = 'analytics_session_id';
const ACTIVITY_KEY = 'analytics_last_activity';
/** Après ce temps sans activité, la page suivante ouvre une nouvelle visite. */
const VISIT_TIMEOUT_MS = 30 * 60 * 1000;

let allowed = false;
let sessionId = '';
let humanSentFor = '';

/** Appelé dès que l'état de connexion est connu ou change. */
export function setTrackingAllowed(value: boolean) {
  allowed = value;
}

function canTrack(path: string): boolean {
  if (!allowed || typeof window === 'undefined' || navigator.webdriver) return false;
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app')) return false;
  return isPublicPath(path);
}

const newId = () => `s_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

/** Seule une page ouverte peut commencer une nouvelle visite. */
function currentSession(opensPage: boolean): string {
  try {
    const now = Date.now();
    if (!sessionId) sessionId = sessionStorage.getItem(SESSION_KEY) || '';
    const last = Number(sessionStorage.getItem(ACTIVITY_KEY)) || 0;
    if (!sessionId || (opensPage && last > 0 && now - last > VISIT_TIMEOUT_MS)) sessionId = newId();
    sessionStorage.setItem(SESSION_KEY, sessionId);
    sessionStorage.setItem(ACTIVITY_KEY, String(now));
  } catch {
    // Stockage bloqué : la visite dure le temps de la page
    if (!sessionId) sessionId = newId();
  }
  return sessionId;
}

/** iPadOS se présente comme un Mac, mais un Mac n'a pas d'écran tactile. */
const isIpad = (ua: string) => /ipad/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);

function getDevice(ua: string): string {
  if (isIpad(ua) || /tablet/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) return 'tablet';
  return /mobile|iphone|ipod/i.test(ua) ? 'mobile' : 'desktop';
}

/** Android se dit aussi « Linux » et l'iPhone « like Mac OS X » : ils passent en premier. */
function getOs(ua: string): string {
  if (/android/i.test(ua)) return 'Android';
  if (/iphone|ipod/i.test(ua) || isIpad(ua)) return 'iOS';
  if (/windows/i.test(ua)) return 'Windows';
  if (/mac os|macintosh/i.test(ua)) return 'Mac';
  return /linux|cros/i.test(ua) ? 'Linux' : 'unknown';
}

function getBrowser(ua: string): string {
  if (/edg(e|a|ios)?\//i.test(ua)) return 'Edge';
  if (/samsungbrowser/i.test(ua)) return 'Samsung Internet';
  if (/firefox|fxios/i.test(ua)) return 'Firefox';
  if (/chrome|crios/i.test(ua)) return 'Chrome';
  return /safari/i.test(ua) ? 'Safari' : 'unknown';
}

type Details = { element_id?: string; duration?: number; referrer?: string };

function send(event_type: 'pageview' | 'click' | 'custom', path: string, details: Details = {}, beacon = false) {
  if (!canTrack(path)) return;
  const ua = navigator.userAgent;
  const body = JSON.stringify({
    session_id: currentSession(event_type === 'pageview'),
    session: { device: getDevice(ua), os: getOs(ua), browser: getBrowser(ua) },
    event_type,
    path,
    ...details,
  });
  const url = '/api/analytics/collect';
  // sendBeacon : l'envoi aboutit même si la page se ferme
  if (beacon && navigator.sendBeacon?.(url, new Blob([body], { type: 'application/json' }))) return;
  fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
}

/** Lien de campagne (`?utm_source=`), sinon site d'origine — jamais le site lui-même. */
function getSource(): string | undefined {
  try {
    const campaign = new URLSearchParams(window.location.search).get('utm_source')?.trim();
    if (campaign) return `utm:${campaign.slice(0, 60)}`;
    if (!document.referrer) return undefined;
    const bare = (host: string) => host.replace(/^www\./, '');
    const { hostname } = new URL(document.referrer);
    return bare(hostname) === bare(window.location.hostname) ? undefined : document.referrer;
  } catch {
    return undefined;
  }
}

export function trackPageview(path: string) {
  send('pageview', path, { referrer: getSource() });
}

export function trackClick(path: string, elementId: string) {
  send('click', path, { element_id: elementId }, true);
}

/** Temps visible cumulé sur la page : les statistiques gardent la plus grande valeur. */
export function trackLeave(path: string, seconds: number) {
  send('custom', path, { element_id: LEAVE_EVENT, duration: seconds }, true);
}

/** Première vraie interaction (souris, doigt, clavier), une fois par visite. */
export function trackHuman(path: string) {
  if ((sessionId && humanSentFor === sessionId) || !canTrack(path)) return;
  send('custom', path, { element_id: HUMAN_EVENT });
  humanSentFor = sessionId;
}

/** Formulaire de contact envoyé (rien du message n'est transmis ici). */
export function trackContactForm() {
  send('custom', window.location.pathname, { element_id: 'contact|formulaire' });
}
