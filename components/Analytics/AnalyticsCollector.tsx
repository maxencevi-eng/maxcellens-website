'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '../../lib/supabase';
import {
  setTrackingAllowed,
  trackClick,
  trackHuman,
  trackLeave,
  trackPageview,
} from '../../lib/analyticsClient';
import { isPublicPath, isUsefulAction } from '../../lib/analyticsShared';

/** Page affichée, et temps pendant lequel elle est réellement visible. */
type Page = { path: string; visibleMs: number; shownAt: number | null; sentSeconds: number };

/** Met le compteur en pause et envoie le temps visible, s'il a augmenté. */
function sendTime(page: Page | null) {
  if (!page) return;
  if (page.shownAt !== null) {
    page.visibleMs += Date.now() - page.shownAt;
    page.shownAt = null;
  }
  const seconds = Math.floor(page.visibleMs / 1000);
  if (seconds <= page.sentSeconds) return;
  page.sentSeconds = seconds;
  trackLeave(page.path, seconds);
}

export default function AnalyticsCollector() {
  const pathname = usePathname();
  const pageRef = useRef<Page | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  // Rien n'est envoyé tant qu'on ne sait pas si le visiteur est l'admin
  useEffect(() => {
    let mounted = true;
    const ready = (connected: boolean) => {
      if (!mounted) return;
      clearTimeout(fallback);
      setTrackingAllowed(!connected);
      setAuthChecked(true);
    };
    const fallback = setTimeout(() => ready(false), 2000);
    supabase.auth.getSession()
      .then(({ data: { session } }) => ready(!!session?.user))
      .catch(() => ready(false));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setTrackingAllowed(!session?.user);
    });
    return () => {
      mounted = false;
      clearTimeout(fallback);
      try { (sub as any)?.subscription?.unsubscribe?.(); } catch (_) {}
    };
  }, []);

  // Page ouverte : on termine la précédente, puis on compte la nouvelle si elle est publique
  useEffect(() => {
    if (!authChecked) return;
    const path = pathname || window.location.pathname || '/';
    if (pageRef.current?.path === path) return;
    sendTime(pageRef.current);
    pageRef.current = null;
    if (!isPublicPath(path)) return;
    const visible = document.visibilityState === 'visible';
    pageRef.current = { path, visibleMs: 0, shownAt: visible ? Date.now() : null, sentSeconds: 0 };
    trackPageview(path);
  }, [pathname, authChecked]);

  useEffect(() => {
    // Le temps s'arrête quand l'onglet passe en arrière-plan et reprend à son retour
    function onVisibilityChange() {
      const page = pageRef.current;
      if (document.visibilityState === 'hidden') sendTime(page);
      else if (page && page.shownAt === null) page.shownAt = Date.now();
    }
    function onPageHide() {
      sendTime(pageRef.current);
    }
    // Page restaurée par le bouton « retour » du navigateur
    function onPageShow() {
      onVisibilityChange();
    }
    function onInteraction() {
      if (pageRef.current) trackHuman(pageRef.current.path);
    }
    const interactions = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown'];
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    interactions.forEach((name) => window.addEventListener(name, onInteraction, { capture: true, passive: true }));
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      interactions.forEach((name) => window.removeEventListener(name, onInteraction, { capture: true }));
    };
  }, []);

  useEffect(() => {
    if (!authChecked) return;
    function findClickableInPath(ev: MouseEvent): HTMLElement | null {
      const path = (ev as any).composedPath?.() as HTMLElement[] | undefined;
      if (Array.isArray(path)) {
        for (const node of path) {
          if (!node || typeof node.tagName !== 'string') continue;
          const tag = (node as HTMLElement).tagName?.toUpperCase();
          if (tag === 'A') return node as HTMLElement;
          if (tag === 'BUTTON') return node as HTMLElement;
          if ((node as HTMLElement).getAttribute?.('role') === 'button') return node as HTMLElement;
          if ((node as HTMLElement).getAttribute?.('data-analytics-id')) return node as HTMLElement;
          if (tag === 'IMG') return (node as HTMLElement).closest?.('a') || (node as HTMLElement);
        }
      }
      const target = ev.target as HTMLElement;
      if (!target) return null;
      const link = target.closest?.('a');
      if (link) return link as HTMLElement;
      const btn = target.closest?.('button') || target.closest?.('[role="button"]');
      if (btn) return btn as HTMLElement;
      return target;
    }
    function getElementTypeAndDetail(el: HTMLElement): string {
      const contactHref = (el.closest?.('a')?.getAttribute('href') ?? '').trim();
      if (/^mailto:/i.test(contactHref)) return 'contact|email';
      if (/^tel:/i.test(contactHref)) return 'contact|téléphone';
      const dataId = el.getAttribute?.('data-analytics-id') || el.closest?.('[data-analytics-id]')?.getAttribute?.('data-analytics-id');
      if (dataId) return `id|${dataId}`;
      const link = el.tagName === 'A' ? (el as HTMLAnchorElement) : el.closest?.('a');
      if (link) {
        const anchor = link as HTMLAnchorElement;
        const rawHref = (anchor.getAttribute?.('href') ?? '').trim();
        const resolvedHref = anchor.href || rawHref || '';
        const href = resolvedHref;
        const text = (link as HTMLElement).textContent?.trim().slice(0, 80) || (link as HTMLElement).innerText?.trim().slice(0, 80) || '';
        try {
          const base = typeof window !== 'undefined' ? window.location.origin : '';
          const url = href.startsWith('http') ? new URL(href) : new URL(href, base || 'http://localhost');
          const pathname = url.pathname?.replace(/\/+$/, '') || '/';
          const pageLabel = pathname === '/' ? 'Accueil' : pathname.slice(1).split('/')[0] || 'Lien';
          const inNav = link.closest?.('nav') || link.closest?.('[role="navigation"]');
          // Interne = attribut href relatif OU même site (host normalisé : www, localhost/127.0.0.1)
          const isRelativePath = !rawHref || rawHref.startsWith('#') || (rawHref.startsWith('/') && !rawHref.startsWith('//')) || rawHref.startsWith('.');
          const normalizeHost = (h: string) => {
            const s = (h ?? '').replace(/^www\./, '').toLowerCase();
            if (s === '127.0.0.1' || s === 'localhost' || s === '[::1]') return '__local';
            return s;
          };
          let isInternal = isRelativePath;
          if (!isInternal && typeof window !== 'undefined') {
            const linkHost = normalizeHost(url.hostname ?? '');
            const pageHost = normalizeHost(window.location.hostname ?? '');
            isInternal = linkHost === pageHost;
          }
          // Pour les liens externes : identifier les réseaux sociaux par domaine pour afficher Instagram, Facebook, etc.
          const host = (url.hostname ?? '').replace(/^www\./, '').toLowerCase();
          const socialLabel =
            /instagram\.com/i.test(host) ? 'Instagram' :
            /facebook\.com|fb\.com|fb\.me/i.test(host) ? 'Facebook' :
            /youtube\.com|youtu\.be/i.test(host) ? 'YouTube' :
            /tiktok\.com/i.test(host) ? 'TikTok' :
            /linkedin\.com/i.test(host) ? 'LinkedIn' :
            /twitter\.com|x\.com/i.test(host) ? 'Twitter / X' :
            /vimeo\.com/i.test(host) ? 'Vimeo' :
            /pinterest\.com/i.test(host) ? 'Pinterest' :
            /snapchat\.com/i.test(host) ? 'Snapchat' :
            null;
          const inGalleryLike = (link as HTMLElement).closest?.('[class*="Gallery"]') || (link as HTMLElement).closest?.('[class*="gallery"]') || (link as HTMLElement).closest?.('[class*="masonry"]');
          const linkHasImg = (link as HTMLElement).querySelector?.('img');
          const galleryLabel = (linkHasImg && inGalleryLike && isInternal) ? (text || (link as HTMLElement).querySelector?.('img') && ((link as HTMLElement).querySelector('img') as HTMLImageElement).alt?.trim().slice(0, 60) || pageLabel) : null;
          const label = galleryLabel ?? socialLabel ?? text ?? pageLabel;
          const linkType = isInternal ? 'lien interne' : 'lien externe';
          const inMobileDrawer = inNav && (link as HTMLElement).closest?.('nav[data-mobile-drawer="true"]');
          if (inMobileDrawer) return `menu mobile|${label}`;
          if (inNav) return `menu|${label}`;
          if (galleryLabel != null) return `photo galerie|${label}`;
          return `${linkType}|${label}`;
        } catch (_) {}
        return `lien externe|${text || 'Lien'}`;
      }
      const button = el.tagName === 'BUTTON' ? el : el.closest?.('button') || el.closest?.('[role="button"]');
      if (button) {
        const btnEl = button as HTMLElement;
        const ariaLabel = btnEl.getAttribute?.('aria-label')?.trim() || '';
        const ariaLabelLower = ariaLabel.toLowerCase();
        const btnClass = (typeof btnEl.className === 'string' ? btnEl.className : '') || '';
        const hasHamburger = btnEl.querySelector?.('[class*="hamburger"]') || /hamburger|menuButton|menu-button/i.test(btnClass);
        if (ariaLabelLower === 'menu' || (hasHamburger && !btnEl.textContent?.trim())) {
          return 'menu mobile|';
        }
        const isVideoGallery = ariaLabelLower === 'vidéo galerie' || ariaLabelLower.startsWith('vidéo galerie') || /cardButton|videoGallery|VideoGallery/i.test(btnClass) || (btnEl.closest?.('[class*="VideoGallery"]') != null) || (btnEl.closest?.('[class*="cadreurVideo"]') != null);
        if (isVideoGallery) {
          const videoLabel = ariaLabel && ariaLabel !== 'Vidéo galerie' && ariaLabel !== 'Vidéo projet' ? ariaLabel : null;
          const dataVideoName = btnEl.getAttribute?.('data-video-name');
          const label = dataVideoName || videoLabel || 'Vidéo';
          return `vidéo galerie|${label}`;
        }
        const hasImg = btnEl.querySelector?.('img');
        const inGalleryLike = btnEl.closest?.('[class*="Gallery"]') || btnEl.closest?.('[class*="gallery"]') || btnEl.closest?.('[class*="masonry"]');
        if (hasImg && inGalleryLike) {
          const detail = ariaLabel || (btnEl.querySelector('img') as HTMLImageElement)?.alt?.trim().slice(0, 60) || 'Photo galerie';
          return `photo galerie|${detail}`;
        }
        const text = btnEl.textContent?.trim().slice(0, 80) || (btnEl as HTMLButtonElement).innerText?.trim().slice(0, 80) || (button as HTMLButtonElement).value || ariaLabel || 'Bouton';
        const inNav = button.closest?.('nav') || button.closest?.('[role="navigation"]');
        const inMobileDrawer = inNav && (button as HTMLElement).closest?.('nav[data-mobile-drawer="true"]');
        return inMobileDrawer ? `menu mobile|${text}` : inNav ? `menu|${text}` : `bouton|${text}`;
      }
      const img = el.tagName === 'IMG' ? el : el.querySelector?.('img');
      if (img) {
        const alt = (img as HTMLImageElement).alt?.trim().slice(0, 60);
        const inGallery = el.closest?.('[class*="gallery"]') || el.closest?.('[class*="Gallery"]') || el.closest?.('[class*="masonry"]');
        const type = inGallery ? 'image galerie' : 'image';
        return `${type}|${alt || 'Image'}`;
      }
      const inNav = el.closest?.('nav') || el.closest?.('[role="navigation"]');
      if (inNav) {
        const text = (el as HTMLElement).textContent?.trim().slice(0, 60) || (el as HTMLElement).innerText?.trim().slice(0, 60) || 'Menu';
        const inMobileDrawer = (el as HTMLElement).closest?.('nav[data-mobile-drawer="true"]');
        return inMobileDrawer ? `menu mobile|${text}` : `menu|${text}`;
      }
      const cls = el.className && typeof el.className === 'string' ? el.className : '';
      if (/admin|bloc|edit|modifier|visibility|width|order/i.test(cls) || el.closest?.('[class*="BlockVisibility"]')) {
        const text = (el as HTMLElement).textContent?.trim().slice(0, 60) || (el as HTMLElement).innerText?.trim().slice(0, 60) || 'Bloc';
        return `bouton bloc|${text}`;
      }
      if (/btn|button/i.test(cls)) {
        const text = (el as HTMLElement).textContent?.trim().slice(0, 60) || (el as HTMLElement).innerText?.trim().slice(0, 60) || 'Bouton';
        return `bouton|${text}`;
      }
      const text = (el as HTMLElement).textContent?.trim().slice(0, 60) || (el as HTMLElement).innerText?.trim().slice(0, 60);
      return text ? `élément|${text}` : 'inconnu|';
    }
    function handleClick(e: MouseEvent) {
      const path = window.location.pathname || '/';
      const clickable = findClickableInPath(e);
      if (!clickable) return;
      const typeDetail = getElementTypeAndDetail(clickable);
      if (isUsefulAction(typeDetail)) trackClick(path, typeDetail);
    }
    document.addEventListener('click', handleClick, { capture: true, passive: true });
    return () => document.removeEventListener('click', handleClick, { capture: true });
  }, [authChecked]);

  return null;
}
