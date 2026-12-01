"use no memo";
"use client";

import { TITLE_STYLE_OPTIONS as SHARED_TITLE_STYLE_OPTIONS } from '../../lib/typography';
import { hasRichTextContent } from "../../lib/hasRichTextContent";

import { editorialPresentation, HOME_DESIGN_VERSION } from "./editorialPresentation";

import { confirmDialog } from '../admin/dialog';
import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { compressImageClient } from "@/lib/compressImageClient";
import ModalTabs from "../ui/ModalTabs";
import type {
  HomeIntroData,
  HomeServicesData,
  HomeBannerData,
  HomeStatsData,
  HomePortraitBlockData,
  HomeCadreurBlockData,
  HomeAnimationBlockData,
  HomeQuoteData,
  HomeCtaData,
  TitleStyleKey,
  CadreurVideoItem,
  CadreurVideoSettings,
  AnimationImageRatio,
} from "./homeDefaults";
import { DEFAULT_CADREUR_FEATURES, type CadreurFeature, TITLE_FONT_SIZE_MIN, TITLE_FONT_SIZE_MAX } from "./homeDefaults";

/** Pages du site pour le lien interne (path + libellé) - Copié depuis LexicalEditor */
const SITE_PAGES: { path: string; label: string; group?: string }[] = [
  { path: '/', label: 'Accueil' },
  { path: '/contact', label: 'Contact' },
  { path: '/realisation', label: 'Réalisation (Film & Photo)', group: 'Réalisation' },
  { path: '/realisation?tab=film', label: 'Réalisation - Film', group: 'Réalisation' },
  { path: '/realisation?tab=photo', label: 'Réalisation - Photo', group: 'Réalisation' },
  { path: '/production', label: 'Production' },
  { path: '/portrait', label: 'Portrait (toutes les galeries)', group: 'Portrait' },
  { path: '/portrait?tab=lifestyle', label: 'Lifestyle', group: 'Portrait' },
  { path: '/portrait?tab=studio', label: 'Studio', group: 'Portrait' },
  { path: '/portrait?tab=couple', label: 'Couple', group: 'Portrait' },
  { path: '/portrait?tab=corporate', label: 'Portrait - Corporate', group: 'Portrait' },
  { path: '/corporate', label: 'Corporate (Film & Photo)', group: 'Corporate' },
  { path: '/corporate?tab=film', label: 'Corporate - Film', group: 'Corporate' },
  { path: '/corporate?tab=photo', label: 'Corporate - Photo', group: 'Corporate' },
  { path: '/evenement', label: 'Événement (Film & Photo)', group: 'Événement' },
  { path: '/evenement?tab=film', label: 'Événement - Film', group: 'Événement' },
  { path: '/evenement?tab=photo', label: 'Événement - Photo', group: 'Événement' },
  { path: '/animation', label: 'Animation' },
  { path: '/galeries', label: 'Galeries' },
  { path: '/projects', label: 'Projets' },
];

const clampTitleFontSize = (n: number) => Math.min(TITLE_FONT_SIZE_MAX, Math.max(TITLE_FONT_SIZE_MIN, Number(n) || 16));

const getValidTitleStyle = (s: any, def: TitleStyleKey = "h2"): TitleStyleKey => {
  return ["h1", "h2", "h3", "h4", "h5", "p"].includes(s) ? s : def;
};

const parseFontSize = (v: string): number | "" => (v === "" ? "" : clampTitleFontSize(Number(v)));

function FontSizeInput({ value, onChange }: { value: number | ""; onChange: (v: number | "") => void }) {
  const [raw, setRaw] = React.useState(value === "" ? "" : String(value));
  React.useEffect(() => { setRaw(value === "" ? "" : String(value)); }, [value]);
  return (
    <input
      type="number"
      min={TITLE_FONT_SIZE_MIN}
      max={TITLE_FONT_SIZE_MAX}
      value={raw}
      onChange={(e) => setRaw(e.target.value)}
      onBlur={(e) => {
        const parsed = parseFontSize(e.target.value);
        onChange(parsed);
        setRaw(parsed === "" ? "" : String(parsed));
      }}
      placeholder="px"
      style={{ width: 64, padding: "8px 12px", border: "1px solid #e6e6e6", borderRadius: 6, fontSize: 14, boxSizing: "border-box" }}
      title={`Taille (${TITLE_FONT_SIZE_MIN}–${TITLE_FONT_SIZE_MAX} px)`}
    />
  );
}

const DEFAULT_PORTRAIT_TITLES = ["Lifestyle", "Studio", "Entreprise", "Couple"];

const TITLE_STYLE_OPTIONS = SHARED_TITLE_STYLE_OPTIONS as { value: TitleStyleKey; label: string }[];

const RichTextModal = dynamic(() => import("../RichTextModal/RichTextModal"), { ssr: false });

/** Sur-titres affichés par défaut par le design de l'accueil. */
const EYEBROW_DEFAULTS: Partial<Record<string, string>> = {
  home_services: "Services",
  home_portrait: "Séances photo",
  home_cadreur: "Tournage & production",
  home_animation: "Activité d’équipe",
  home_cta: "Disponible pour de nouveaux projets",
};

function EyebrowField({ value, onChange, hidden, onHiddenChange, placeholder }: {
  value: string; onChange: (v: string) => void; hidden: boolean; onHiddenChange: (v: boolean) => void; placeholder: string;
}) {
  return (
    <div style={{ marginBottom: 16, paddingBottom: 14, borderBottom: "1px solid #eee" }}>
      <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Sur-titre (petit texte au-dessus du titre)</label>
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} disabled={hidden} style={{ ...inputStyle, opacity: hidden ? 0.5 : 1 }} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>Laissez vide pour le texte par défaut. Style : Titre 5 — sur-titre.</span>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
          <input type="checkbox" checked={hidden} onChange={(e) => onHiddenChange(e.target.checked)} />
          Masquer le sur-titre
        </label>
      </div>
    </div>
  );
}

export type HomeBlockKey =
  | "home_intro"
  | "home_services"
  | "home_banner"
  | "home_stats"
  | "home_portrait"
  | "home_cadreur"
  | "home_animation"
  | "home_quote"
  | "home_cta";

type BlockData =
  | HomeIntroData
  | HomeServicesData
  | HomeBannerData
  | HomeStatsData
  | HomePortraitBlockData
  | HomeCadreurBlockData
  | HomeAnimationBlockData
  | HomeQuoteData
  | HomeCtaData;

type Props = {
  blockKey: HomeBlockKey;
  initialData: BlockData;
  onSaveData?: (data: any) => Promise<boolean> | boolean;
  onClose: () => void;
  onSaved: (key: string, value: string) => void;
};

const LABELS: Record<HomeBlockKey, string> = {
  home_intro: "Bloc Intro",
  home_services: "Bloc Services",
  home_banner: "Bloc Bannière",
  home_stats: "Bloc Chiffres",
  home_portrait: "Bloc Portrait",
  home_cadreur: "Bloc Cadreur",
  home_animation: "Bloc Animation",
  home_quote: "Citation / Témoignage",
  home_cta: "Bloc CTA",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "8px 12px",
  border: "1px solid #e6e6e6",
  borderRadius: 6,
  fontSize: 14,
  boxSizing: "border-box",
};

export default function HomeBlockModal({ blockKey, initialData, onClose, onSaved, onSaveData }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  function defaultTab(key: string) {
    switch (key) {
      case 'home_banner':   return 'texte';
      case 'home_stats':    return 'chiffres';
      case 'home_portrait': return 'bloc';
      case 'home_quote':    return 'titre';
      default:              return 'contenu';
    }
  }
  const [tab, setTab] = useState(() => defaultTab(blockKey));
  React.useEffect(() => { setTab(defaultTab(blockKey)); }, [blockKey]);
  const [editingHtml, setEditingHtml] = useState(false);
  const [editingCadreurHtml, setEditingCadreurHtml] = useState(false);
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const [deletingServiceIndex, setDeletingServiceIndex] = useState<number | null>(null);

  // Intro
  const [introEyebrow, setIntroEyebrow] = useState("");
  const [introEyebrowFontSize, setIntroEyebrowFontSize] = useState<number | "">("");
  const [introEyebrowColor, setIntroEyebrowColor] = useState("");
  const [introEyebrowAlign, setIntroEyebrowAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [introTitle, setIntroTitle] = useState("");
  const [introTitleHtml, setIntroTitleHtml] = useState("");
  const [editingIntroTitleHtml, setEditingIntroTitleHtml] = useState(false);
  const [introTitleStyle, setIntroTitleStyle] = useState<TitleStyleKey>("h1");
  const [introTitleFontSize, setIntroTitleFontSize] = useState<number | "">("");
  const [introTitleColor, setIntroTitleColor] = useState("");
  const [introTitleAlign, setIntroTitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [introImage, setIntroImage] = useState<{ url: string; path?: string } | null>(null);
  const [introImageFocus, setIntroImageFocus] = useState<{ x: number; y: number } | null>(null);
  const [introImageTilted, setIntroImageTilted] = useState(false);
  /** Sur-titre des blocs Services, Portrait, Cadreur, Bureau à la carte et Contact. */
  const [eyebrowText, setEyebrowText] = useState("");
  const [eyebrowHidden, setEyebrowHidden] = useState(false);
  const [introReel, setIntroReel] = useState<{ url: string; path?: string }[]>([]);
  const [introReelAuto, setIntroReelAuto] = useState(true);
  const [introReelSpeed, setIntroReelSpeed] = useState(100);
  const [uploadingIntroReel, setUploadingIntroReel] = useState(false);
  const [introReelProgress, setIntroReelProgress] = useState({ done: 0, total: 0 });
  const [uploadingIntroImage, setUploadingIntroImage] = useState(false);
  const [introHtml, setIntroHtml] = useState("");
  const [introServicesHtml, setIntroServicesHtml] = useState("");
  const [editingIntroServicesHtml, setEditingIntroServicesHtml] = useState(false);
  const [introBackgroundColor, setIntroBackgroundColor] = useState("");
  const [introRadiusTop, setIntroRadiusTop] = useState<number | "">("");
  const [introRadiusBottom, setIntroRadiusBottom] = useState<number | "">("");
  const [introPaddingTop, setIntroPaddingTop] = useState<number | "">("");
  const [introPaddingBottom, setIntroPaddingBottom] = useState<number | "">("");

  // Services (block title/subtitle + items with optional image)
  const [servicesBlockTitle, setServicesBlockTitle] = useState("");
  const [servicesBlockSubtitle, setServicesBlockSubtitle] = useState("");
  const [servicesBlockTitleStyle, setServicesBlockTitleStyle] = useState<TitleStyleKey>("h2");
  const [servicesBlockSubtitleStyle, setServicesBlockSubtitleStyle] = useState<TitleStyleKey>("p");
  const [servicesBlockTitleFontSize, setServicesBlockTitleFontSize] = useState<number | "">(22);
  const [servicesBlockTitleColor, setServicesBlockTitleColor] = useState("");
  const [servicesBlockSubtitleColor, setServicesBlockSubtitleColor] = useState("");
  const [servicesBlockTitleAlign, setServicesBlockTitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [servicesBlockSubtitleAlign, setServicesBlockSubtitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [servicesBackgroundColor, setServicesBackgroundColor] = useState("");
  const [servicesRadiusTop, setServicesRadiusTop] = useState<number | "">("");
  const [servicesRadiusBottom, setServicesRadiusBottom] = useState<number | "">("");
  const [servicesPaddingTop, setServicesPaddingTop] = useState<number | "">("");
  const [servicesPaddingBottom, setServicesPaddingBottom] = useState<number | "">("");

  // Banner
  const [bannerImage, setBannerImage] = useState<{ url: string; path?: string } | null>(null);
  const [bannerImageFocus, setBannerImageFocus] = useState<{ x: number; y: number } | null>(null);
  const [uploadingBannerImage, setUploadingBannerImage] = useState(false);
  const [bannerImageRatio, setBannerImageRatio] = useState<AnimationImageRatio>("21:9");
  const [bannerBackgroundColor, setBannerBackgroundColor] = useState("");
  const [bannerRadiusTop, setBannerRadiusTop] = useState<number | "">("");
  const [bannerRadiusBottom, setBannerRadiusBottom] = useState<number | "">("");
  const [bannerPaddingTop, setBannerPaddingTop] = useState<number | "">("");
  const [bannerPaddingBottom, setBannerPaddingBottom] = useState<number | "">("");
  const [bannerTextMode, setBannerTextMode] = useState<'none' | 'text'>('none');
  const [bannerHtml, setBannerHtml] = useState("");
  const [bannerTextImagePosition, setBannerTextImagePosition] = useState<'left' | 'right'>('right');
  const [editingBannerHtml, setEditingBannerHtml] = useState(false);
  const [bannerEyebrow, setBannerEyebrow] = useState("");
  const [bannerBlockTitle, setBannerBlockTitle] = useState("");
  const [bannerBlockTitleStyle, setBannerBlockTitleStyle] = useState<TitleStyleKey>("h2");
  const [bannerBlockTitleFontSize, setBannerBlockTitleFontSize] = useState<number | "">("");
  const [bannerBlockTitleColor, setBannerBlockTitleColor] = useState("");
  const [bannerBlockTitleAlign, setBannerBlockTitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [bannerBlockSubtitle, setBannerBlockSubtitle] = useState("");
  const [bannerBlockSubtitleStyle, setBannerBlockSubtitleStyle] = useState<TitleStyleKey>("p");
  const [bannerBlockSubtitleFontSize, setBannerBlockSubtitleFontSize] = useState<number | "">("");
  const [bannerBlockSubtitleColor, setBannerBlockSubtitleColor] = useState("");
  const [bannerBlockSubtitleAlign, setBannerBlockSubtitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [bannerCtaLabel, setBannerCtaLabel] = useState("");
  const [bannerCtaHref, setBannerCtaHref] = useState("");
  const [bannerCtaButtonStyle, setBannerCtaButtonStyle] = useState<'1' | '2'>('1');
  const [servicesBlockSubtitleFontSize, setServicesBlockSubtitleFontSize] = useState<number | "">(16);
  const [serviceItems, setServiceItems] = useState<{ title: string; description: string; href: string; image?: { url: string; path?: string } | null; titleStyle?: TitleStyleKey; descriptionStyle?: TitleStyleKey; titleFontSize?: number; descriptionFontSize?: number }[]>([]);

  // Stats
  const [statItems, setStatItems] = useState<{ value: string; label: string }[]>([]);
  const [statTextColor, setStatTextColor] = useState("");
  const [statBackgroundColor, setStatBackgroundColor] = useState("");
  const [statsRadiusTop, setStatsRadiusTop] = useState<number | "">("");
  const [statsRadiusBottom, setStatsRadiusBottom] = useState<number | "">("");
  const [statsPaddingTop, setStatsPaddingTop] = useState<number | "">("");
  const [statsPaddingBottom, setStatsPaddingBottom] = useState<number | "">("");

  // Portrait block (carousel: 4 slides)
  const [portraitBlockTitle, setPortraitBlockTitle] = useState("");
  const [portraitBlockTitleStyle, setPortraitBlockTitleStyle] = useState<TitleStyleKey>("h2");
  const [portraitBlockTitleFontSize, setPortraitBlockTitleFontSize] = useState<number | "">(22);
  const [portraitBlockTitleColor, setPortraitBlockTitleColor] = useState("");
  const [portraitBlockTitleAlign, setPortraitBlockTitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [portraitCtaLabel, setPortraitCtaLabel] = useState("");
  const [portraitCtaHref, setPortraitCtaHref] = useState("");
  const [portraitSlides, setPortraitSlides] = useState<{ title: string; text: string; image?: { url: string; path?: string; focus?: { x: number; y: number } } | null; image2?: { url: string; path?: string; focus?: { x: number; y: number } } | null; titleStyle?: TitleStyleKey; titleFontSize?: number; href?: string; linkExternal?: boolean }[]>([]);
  const [portraitCarouselSpeed, setPortraitCarouselSpeed] = useState(5000);
  const [portraitBackgroundColor, setPortraitBackgroundColor] = useState("");
  const [portraitRadiusTop, setPortraitRadiusTop] = useState<number | "">("");
  const [portraitRadiusBottom, setPortraitRadiusBottom] = useState<number | "">("");
  const [portraitPaddingTop, setPortraitPaddingTop] = useState<number | "">("");
  const [portraitPaddingBottom, setPortraitPaddingBottom] = useState<number | "">("");
  const [editingSlideIndex, setEditingSlideIndex] = useState<number | null>(null);
  const [uploadingPortraitIndex, setUploadingPortraitIndex] = useState<number | null>(null);
  const [uploadingPortrait2Index, setUploadingPortrait2Index] = useState<number | null>(null);

  // Cadreur block
  const [cadreurTitle, setCadreurTitle] = useState("");
  const [cadreurTitleStyle, setCadreurTitleStyle] = useState<TitleStyleKey>("h2");
  const [cadreurTitleFontSize, setCadreurTitleFontSize] = useState<number | "">(28);
  const [cadreurTitleColor, setCadreurTitleColor] = useState("");
  const [cadreurTitleAlign, setCadreurTitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [cadreurFeatures, setCadreurFeatures] = useState<CadreurFeature[]>([]);
  const [cadreurHtml, setCadreurHtml] = useState("");
  const [cadreurImage, setCadreurImage] = useState<{ url: string; path?: string; focus?: { x: number; y: number } } | null>(null);
  const [cadreurImageRatio, setCadreurImageRatio] = useState<AnimationImageRatio>("4:3" as any); // Using "4:3" or undefined as default if not set, but AnimationImageRatio doesn't obey "4:3". Let's check AnimationImageRatio values.
  const [cadreurBackgroundColor, setCadreurBackgroundColor] = useState("");
  const [cadreurRadiusTop, setCadreurRadiusTop] = useState<number | "">("");
  const [cadreurRadiusBottom, setCadreurRadiusBottom] = useState<number | "">("");
  const [cadreurPaddingTop, setCadreurPaddingTop] = useState<number | "">("");
  const [cadreurPaddingBottom, setCadreurPaddingBottom] = useState<number | "">("");
  // Cadreur videos
  const [cadreurVideos, setCadreurVideos] = useState<CadreurVideoItem[]>([
    { url: "", title: "", description: "", visible: false },
    { url: "", title: "", description: "", visible: false },
    { url: "", title: "", description: "", visible: false },
  ]);
  const [cadreurVideoSettings, setCadreurVideoSettings] = useState<CadreurVideoSettings>({
    borderRadius: 12,
    shadow: 'medium',
    glossy: false,
  });
  const [cadreurVideosSectionTitle, setCadreurVideosSectionTitle] = useState("");
  const [cadreurVideosSectionTitleAlign, setCadreurVideosSectionTitleAlign] = useState<'left' | 'center' | 'right'>('left');
  const [cadreurVideosSectionTitleStyle, setCadreurVideosSectionTitleStyle] = useState<TitleStyleKey>('h5');

  // Quote (liste de citations + vitesse)
  const [quoteBlockTitle, setQuoteBlockTitle] = useState("Témoignages");
  const [quoteBlockTitleStyle, setQuoteBlockTitleStyle] = useState<TitleStyleKey>("h2");
  const [quoteBlockTitleFontSize, setQuoteBlockTitleFontSize] = useState<number | "">(22);
  const [quoteBlockTitleColor, setQuoteBlockTitleColor] = useState("");
  const [quoteTitleAlign, setQuoteTitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [quoteBlockSubtitle, setQuoteBlockSubtitle] = useState('');
  const [quoteBlockSubtitleStyle, setQuoteBlockSubtitleStyle] = useState<TitleStyleKey>('p');
  const [quoteBlockSubtitleFontSize, setQuoteBlockSubtitleFontSize] = useState<number | ''>('');
  const [quoteBlockSubtitleColor, setQuoteBlockSubtitleColor] = useState('');
  const [quoteSubtitleAlign, setQuoteSubtitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [quoteItems, setQuoteItems] = useState<{ text: string; author: string; role?: string; authorStyle?: TitleStyleKey; roleStyle?: TitleStyleKey }[]>([]);
  const [quoteCarouselSpeed, setQuoteCarouselSpeed] = useState(5000);
  const [quoteBackgroundColor, setQuoteBackgroundColor] = useState("");
  const [quoteCardBackground, setQuoteCardBackground] = useState("");
  const [quoteCardBorderColor, setQuoteCardBorderColor] = useState("");
  const [quoteCardTextColor, setQuoteCardTextColor] = useState("");
  const [quoteRadiusTop, setQuoteRadiusTop] = useState<number | "">("");
  const [quoteRadiusBottom, setQuoteRadiusBottom] = useState<number | "">("");
  const [quotePaddingTop, setQuotePaddingTop] = useState<number | "">("");
  const [quotePaddingBottom, setQuotePaddingBottom] = useState<number | "">("");

  // CTA
  const [ctaTitle, setCtaTitle] = useState("");
  const [ctaTitleStyle, setCtaTitleStyle] = useState<TitleStyleKey>("h2");
  const [ctaTitleFontSize, setCtaTitleFontSize] = useState<number | "">(22);
  const [ctaTitleColor, setCtaTitleColor] = useState("");
  const [ctaTitleAlign, setCtaTitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [ctaButtonLabel, setCtaButtonLabel] = useState("");
  const [ctaButtonHref, setCtaButtonHref] = useState("");
  const [ctaButtonStyle, setCtaButtonStyle] = useState<"1" | "2">("1");
  const [ctaBackgroundColor, setCtaBackgroundColor] = useState("");
  const [ctaRadiusTop, setCtaRadiusTop] = useState<number | "">("");
  const [ctaRadiusBottom, setCtaRadiusBottom] = useState<number | "">("");
  const [ctaPaddingTop, setCtaPaddingTop] = useState<number | "">("");
  const [ctaPaddingBottom, setCtaPaddingBottom] = useState<number | "">("");

  // Animation block (présentation page Animation)
  const [animationBlockTitle, setAnimationBlockTitle] = useState("");
  const [animationBlockSubtitle, setAnimationBlockSubtitle] = useState("");
  const [animationBlockTitleStyle, setAnimationBlockTitleStyle] = useState<TitleStyleKey>("h2");
  const [animationBlockSubtitleStyle, setAnimationBlockSubtitleStyle] = useState<TitleStyleKey>("p");
  const [animationBlockTitleFontSize, setAnimationBlockTitleFontSize] = useState<number | "">(22);
  const [animationBlockTitleColor, setAnimationBlockTitleColor] = useState("");
  const [animationBlockSubtitleColor, setAnimationBlockSubtitleColor] = useState("");
  const [animationBlockTitleAlign, setAnimationBlockTitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [animationBlockSubtitleAlign, setAnimationBlockSubtitleAlign] = useState<'left' | 'center' | 'right' | ''>('');
  const [animationContentBgColor, setAnimationContentBgColor] = useState("");
  const [animationBlockSubtitleFontSize, setAnimationBlockSubtitleFontSize] = useState<number | "">(16);
  const [animationImage, setAnimationImage] = useState<{ url: string; path?: string } | null>(null);
  const [uploadingAnimationImage, setUploadingAnimationImage] = useState(false);
  const [animationBackgroundColor, setAnimationBackgroundColor] = useState("");
  const [animationRadiusTop, setAnimationRadiusTop] = useState<number | "">("");
  const [animationRadiusBottom, setAnimationRadiusBottom] = useState<number | "">("");
  const [animationPaddingTop, setAnimationPaddingTop] = useState<number | "">("");
  const [animationPaddingBottom, setAnimationPaddingBottom] = useState<number | "">("");
  const [animationCtaButtonStyle, setAnimationCtaButtonStyle] = useState<"" | "1" | "2">("");
  const [animationHtml, setAnimationHtml] = useState("");
  const [editingAnimationHtml, setEditingAnimationHtml] = useState(false);
  const [animationImageRatio, setAnimationImageRatio] = useState<AnimationImageRatio>("21:9");

  // Portrait CTA button style
  const [portraitCtaButtonStyle, setPortraitCtaButtonStyle] = useState<"1" | "2">("1");

  const computeAnimationBgValue = () => {
    const r = animationBackgroundColor?.trim() || "";
    const ok = /^#?[0-9A-Fa-f]{6}$/.test(r);
    return ok ? (r.startsWith("#") ? r : "#" + r) : "#0f0f12";
  };

  useEffect(() => {
    const d = editorialPresentation(blockKey, initialData) as any;
    const isValidFontSize = (fs: any) => fs != null && fs >= TITLE_FONT_SIZE_MIN && fs <= TITLE_FONT_SIZE_MAX;
    const getFontSize = (fs: any) => isValidFontSize(fs) ? fs : "";

    if (EYEBROW_DEFAULTS[blockKey]) setEyebrowText(typeof d.eyebrow === "string" ? d.eyebrow : "");
    if (EYEBROW_DEFAULTS[blockKey] || blockKey === "home_quote") setEyebrowHidden(Boolean(d.eyebrowHidden));

    if (blockKey === "home_intro") {
      setIntroEyebrow(d.eyebrow ?? "");
      setIntroEyebrowFontSize(getFontSize(d.eyebrowFontSize));
      setIntroEyebrowColor(d.eyebrowColor ?? "");
      setIntroEyebrowAlign(d.eyebrowAlign ?? '');
      setIntroTitle(d.title ?? "");
      setIntroTitleHtml(d.titleHtml ?? "");
      setIntroTitleStyle(getValidTitleStyle(d.titleStyle, "h1"));
      setIntroTitleFontSize(getFontSize(d.titleFontSize));
      setIntroTitleColor(d.titleColor ?? "");
      setIntroTitleAlign(d.titleAlign ?? '');
      setIntroImage(d.image ?? null);
      setIntroImageFocus(d.image?.focus ?? null);
      setIntroImageTilted(d.imageTilted ?? false);
      setIntroReel(Array.isArray(d.reelImages) ? d.reelImages.filter((im: any) => im?.url) : []);
      setIntroReelAuto(d.reelAuto !== false);
      setIntroReelSpeed(Number(d.reelSpeed ?? 100));
      setIntroHtml(d.html ?? "");
      setIntroServicesHtml(d.servicesHtml ?? "");
      setIntroBackgroundColor(d.backgroundColor ?? "");
      setIntroRadiusTop(d.borderRadiusTop != null ? d.borderRadiusTop : "");
      setIntroRadiusBottom(d.borderRadiusBottom != null ? d.borderRadiusBottom : "");
      setIntroPaddingTop(d.paddingTop != null ? d.paddingTop : "");
      setIntroPaddingBottom(d.paddingBottom != null ? d.paddingBottom : "");
    }
    if (blockKey === "home_services") {
      setServicesBlockTitle(d.blockTitle ?? "Services");
      setServicesBlockSubtitle(d.blockSubtitle ?? "Réalisation, événementiel et corporate — des prestations sur mesure.");
      setServicesBlockTitleStyle(getValidTitleStyle(d.blockTitleStyle, "h2"));
      setServicesBlockSubtitleStyle(getValidTitleStyle(d.blockSubtitleStyle, "p"));
      setServicesBlockTitleFontSize(getFontSize(d.blockTitleFontSize));
      setServicesBlockTitleColor(d.blockTitleColor ?? "");
      setServicesBlockSubtitleColor(d.blockSubtitleColor ?? "");
      setServicesBlockTitleAlign(d.blockTitleAlign ?? '');
      setServicesBlockSubtitleAlign(d.blockSubtitleAlign ?? '');
      setServicesBlockSubtitleFontSize(getFontSize(d.blockSubtitleFontSize));
      if (d.items) {
        const items = d.items.map((it: any) => ({
          title: it.title ?? "",
          description: it.description ?? "",
          href: it.href ?? "",
          image: it.image ?? null,
          titleStyle: getValidTitleStyle(it.titleStyle, "h3"),
          descriptionStyle: getValidTitleStyle(it.descriptionStyle, "p"),
          titleFontSize: isValidFontSize(it.titleFontSize) ? it.titleFontSize : undefined,
          descriptionFontSize: isValidFontSize(it.descriptionFontSize) ? it.descriptionFontSize : undefined,
        }));
        setServiceItems(items.length ? items : [{ title: "", description: "", href: "", image: null, titleStyle: "h3", descriptionStyle: "p" }]);
      }
      setServicesBackgroundColor(d.backgroundColor ?? "");
      setServicesRadiusTop(d.borderRadiusTop != null ? d.borderRadiusTop : "");
      setServicesRadiusBottom(d.borderRadiusBottom != null ? d.borderRadiusBottom : "");
      setServicesPaddingTop(d.paddingTop != null ? d.paddingTop : "");
      setServicesPaddingBottom(d.paddingBottom != null ? d.paddingBottom : "");
    }
    if (blockKey === "home_banner") {
      setBannerImage(d.image ? { url: d.image.url, path: d.image.path } : null);
      setBannerImageFocus(d.image?.focus ? { x: d.image.focus.x, y: d.image.focus.y } : null);
      setBannerImageRatio(d.imageRatio ?? "21:9");
      setBannerBackgroundColor(d.backgroundColor ?? "");
      setBannerRadiusTop(d.borderRadiusTop != null ? d.borderRadiusTop : "");
      setBannerRadiusBottom(d.borderRadiusBottom != null ? d.borderRadiusBottom : "");
      setBannerPaddingTop(d.paddingTop != null ? d.paddingTop : "");
      setBannerPaddingBottom(d.paddingBottom != null ? d.paddingBottom : "");
      setBannerTextMode(d.textMode ?? 'none');
      setBannerHtml(d.html ?? "");
      setBannerTextImagePosition(d.textImagePosition ?? 'right');
      setBannerEyebrow(d.eyebrow ?? "");
      setBannerBlockTitle(d.blockTitle ?? "");
      setBannerBlockTitleStyle(getValidTitleStyle(d.blockTitleStyle, "h2"));
      setBannerBlockTitleFontSize(d.blockTitleFontSize != null ? d.blockTitleFontSize : "");
      setBannerBlockTitleColor(d.blockTitleColor ?? "");
      setBannerBlockTitleAlign(d.blockTitleAlign ?? "");
      setBannerBlockSubtitle(d.blockSubtitle ?? "");
      setBannerBlockSubtitleStyle(getValidTitleStyle(d.blockSubtitleStyle, "p"));
      setBannerBlockSubtitleFontSize(d.blockSubtitleFontSize != null ? d.blockSubtitleFontSize : "");
      setBannerBlockSubtitleColor(d.blockSubtitleColor ?? "");
      setBannerBlockSubtitleAlign(d.blockSubtitleAlign ?? "");
      setBannerCtaLabel(d.ctaLabel ?? "");
      setBannerCtaHref(d.ctaHref ?? "");
      setBannerCtaButtonStyle(d.ctaButtonStyle ?? '1');
    }
    if (blockKey === "home_stats" && d.items) {
      setStatItems(d.items);
      setStatTextColor(d.textColor ?? "");
      setStatBackgroundColor(d.backgroundColor ?? "");
      setStatsRadiusTop(d.borderRadiusTop != null ? d.borderRadiusTop : "");
      setStatsRadiusBottom(d.borderRadiusBottom != null ? d.borderRadiusBottom : "");
      setStatsPaddingTop(d.paddingTop != null ? d.paddingTop : "");
      setStatsPaddingBottom(d.paddingBottom != null ? d.paddingBottom : "");
    }
    if (blockKey === "home_portrait") {
      setPortraitBlockTitle(d.blockTitle ?? "Portrait");
      setPortraitBlockTitleStyle(getValidTitleStyle(d.blockTitleStyle, "h2"));
      setPortraitBlockTitleFontSize(getFontSize(d.blockTitleFontSize));
      setPortraitBlockTitleColor(d.blockTitleColor ?? "");
      setPortraitBlockTitleAlign(d.blockTitleAlign ?? '');
      setPortraitCtaLabel(d.ctaLabel ?? "Découvrir le portrait");
      setPortraitCtaHref(d.ctaHref ?? "/portrait");
      setPortraitCtaButtonStyle(d.ctaButtonStyle === "2" ? "2" : "1");
      setPortraitCarouselSpeed(typeof d.carouselSpeed === "number" && d.carouselSpeed >= 2000 ? d.carouselSpeed : 5000);
      setPortraitBackgroundColor(d.backgroundColor ?? "");
      setPortraitRadiusTop(d.borderRadiusTop != null ? d.borderRadiusTop : "");
      setPortraitRadiusBottom(d.borderRadiusBottom != null ? d.borderRadiusBottom : "");
      setPortraitPaddingTop(d.paddingTop != null ? d.paddingTop : "");
      setPortraitPaddingBottom(d.paddingBottom != null ? d.paddingBottom : "");
      if (Array.isArray(d.slides) && d.slides.length) {
        setPortraitSlides(d.slides.slice(0, 4).map((s: any) => ({
          title: s.title ?? "",
          text: s.text ?? "",
          image: s.image ? { ...s.image, focus: s.image.focus ?? { x: 50, y: 50 } } : null,
          image2: s.image2 ? { ...s.image2, focus: s.image2.focus ?? { x: 50, y: 50 } } : null,
          titleStyle: getValidTitleStyle(s.titleStyle, "h3"),
          titleFontSize: isValidFontSize(s.titleFontSize) ? s.titleFontSize : undefined,
          href: s.href ?? "",
        })));
      } else {
        setPortraitSlides([
          { title: "Lifestyle", text: "", image: null, image2: null, titleStyle: "h3", href: "/portrait?tab=lifestyle" },
          { title: "Studio", text: "", image: null, image2: null, titleStyle: "h3", href: "/portrait?tab=studio" },
          { title: "Entreprise", text: "", image: null, image2: null, titleStyle: "h3", href: "/portrait?tab=entreprise" },
          { title: "Couple", text: "", image: null, image2: null, titleStyle: "h3", href: "/portrait?tab=couple" },
        ]);
      }
    }
    if (blockKey === "home_cadreur") {
      setCadreurTitle(d.title ?? "");
      setCadreurTitleStyle(getValidTitleStyle(d.titleStyle, "h2"));
      setCadreurTitleFontSize(getFontSize(d.titleFontSize));
      setCadreurTitleColor(d.titleColor ?? "");
      setCadreurTitleAlign(d.titleAlign ?? '');
      setCadreurHtml(d.html ?? "");
      setCadreurFeatures((d.features ?? DEFAULT_CADREUR_FEATURES).map((feature: CadreurFeature) => ({ ...feature })));
      setCadreurImage(d.image ? { ...d.image, focus: (d.image as any).focus ?? { x: 50, y: 50 } } : null);
      setCadreurImageRatio(d.imageRatio ?? "4:3");
      setCadreurBackgroundColor(d.backgroundColor ?? "");
      setCadreurRadiusTop(d.borderRadiusTop != null ? d.borderRadiusTop : "");
      setCadreurRadiusBottom(d.borderRadiusBottom != null ? d.borderRadiusBottom : "");
      setCadreurPaddingTop(d.paddingTop != null ? d.paddingTop : "");
      setCadreurPaddingBottom(d.paddingBottom != null ? d.paddingBottom : "");
      // Videos
      if (Array.isArray(d.videos) && d.videos.length) {
        const vids = d.videos.slice(0, 3).map((v: any) => ({
          url: v?.url ?? "",
          title: v?.title ?? "",
          description: v?.description ?? "",
          visible: Boolean(v?.visible),
        }));
        while (vids.length < 3) vids.push({ url: "", title: "", description: "", visible: false });
        setCadreurVideos(vids);
      } else {
        setCadreurVideos([
          { url: "", title: "", description: "", visible: false },
          { url: "", title: "", description: "", visible: false },
          { url: "", title: "", description: "", visible: false },
        ]);
      }
      if (d.videoSettings) {
        setCadreurVideoSettings({
          borderRadius: d.videoSettings.borderRadius ?? 12,
          shadow: d.videoSettings.shadow ?? 'medium',
          glossy: d.videoSettings.glossy ?? false,
        });
      }
      setCadreurVideosSectionTitle(d.videosSectionTitle ?? "");
      setCadreurVideosSectionTitleAlign(d.videosSectionTitleAlign ?? "left");
      setCadreurVideosSectionTitleStyle(getValidTitleStyle(d.videosSectionTitleStyle, "h5"));
    }
    if (blockKey === "home_animation") {
      setAnimationBlockTitle(d.blockTitle ?? "Animation");
      setAnimationBlockSubtitle(d.blockSubtitle ?? "");
      setAnimationBlockTitleStyle(getValidTitleStyle(d.blockTitleStyle, "h2"));
      setAnimationBlockSubtitleStyle(getValidTitleStyle(d.blockSubtitleStyle, "p"));
      setAnimationBlockTitleFontSize(getFontSize(d.blockTitleFontSize));
      setAnimationBlockTitleColor(d.blockTitleColor ?? "");
      setAnimationBlockSubtitleColor(d.blockSubtitleColor ?? "");
      setAnimationBlockTitleAlign(d.blockTitleAlign ?? '');
      setAnimationBlockSubtitleAlign(d.blockSubtitleAlign ?? '');
      setAnimationContentBgColor(d.contentBgColor ?? "");
      setAnimationBlockSubtitleFontSize(getFontSize(d.blockSubtitleFontSize));
      setAnimationImage(d.image ?? null);
      setAnimationBackgroundColor(d.backgroundColor ?? "");
      setAnimationRadiusTop(d.borderRadiusTop != null ? d.borderRadiusTop : "");
      setAnimationRadiusBottom(d.borderRadiusBottom != null ? d.borderRadiusBottom : "");
      setAnimationPaddingTop(d.paddingTop != null ? d.paddingTop : "");
      setAnimationPaddingBottom(d.paddingBottom != null ? d.paddingBottom : "");
      setAnimationCtaButtonStyle(d.ctaButtonStyle === "1" || d.ctaButtonStyle === "2" ? d.ctaButtonStyle : "");
      setAnimationHtml(d.html ?? "");
      setAnimationImageRatio(d.imageRatio ?? "21:9");
    }
    if (blockKey === "home_quote") {
      setQuoteBlockTitle(d.blockTitle ?? "Témoignages");
      setQuoteBlockTitleStyle(getValidTitleStyle(d.blockTitleStyle, "h2"));
      setQuoteBlockTitleFontSize(getFontSize(d.blockTitleFontSize));
      setQuoteBlockTitleColor(d.blockTitleColor ?? "");
      setQuoteTitleAlign(d.blockTitleAlign ?? '');
      setQuoteBlockSubtitle(d.blockSubtitle ?? "");
      setQuoteBlockSubtitleStyle(getValidTitleStyle(d.blockSubtitleStyle, "p"));
      setQuoteBlockSubtitleFontSize(getFontSize(d.blockSubtitleFontSize));
      setQuoteBlockSubtitleColor(d.blockSubtitleColor ?? "");
      setQuoteSubtitleAlign(d.blockSubtitleAlign ?? '');
      if (Array.isArray(d.quotes) && d.quotes.length) {
        setQuoteItems(d.quotes.map((q: any) => ({
          text: q.text ?? "",
          author: q.author ?? "",
          role: q.role ?? "",
          authorStyle: getValidTitleStyle(q.authorStyle, "p"),
          roleStyle: getValidTitleStyle(q.roleStyle, "p"),
        })));
      } else if (d.text != null || d.author != null) {
        setQuoteItems([{
          text: d.text ?? "",
          author: d.author ?? "",
          role: d.role ?? "",
          authorStyle: getValidTitleStyle(d.authorStyle, "p"),
          roleStyle: getValidTitleStyle(d.roleStyle, "p"),
        }]);
      } else {
        setQuoteItems([
          { text: "Un professionnel à l'écoute, des images qui restent.", author: "Client", role: "Témoignage", authorStyle: "p", roleStyle: "p" },
          { text: "Une approche bienveillante et un rendu soigné. Je recommande.", author: "Client", role: "Portrait", authorStyle: "p", roleStyle: "p" },
          { text: "Des photos naturelles et des souvenirs précieux.", author: "Client", role: "Événement", authorStyle: "p", roleStyle: "p" },
        ]);
      }
      setQuoteCarouselSpeed(typeof d.carouselSpeed === "number" && d.carouselSpeed >= 1000 ? d.carouselSpeed : 5000);
      setQuoteBackgroundColor(d.backgroundColor ?? "");
      setQuoteCardBackground(d.cardBackground ?? "");
      setQuoteCardBorderColor(d.cardBorderColor ?? "");
      setQuoteCardTextColor(d.cardTextColor ?? "");
      setQuoteRadiusTop(d.borderRadiusTop != null ? d.borderRadiusTop : "");
      setQuoteRadiusBottom(d.borderRadiusBottom != null ? d.borderRadiusBottom : "");
      setQuotePaddingTop(d.paddingTop != null ? d.paddingTop : "");
      setQuotePaddingBottom(d.paddingBottom != null ? d.paddingBottom : "");
    }
    if (blockKey === "home_cta") {
      setCtaTitle(d.title ?? "");
      setCtaTitleStyle(getValidTitleStyle(d.titleStyle, "h2"));
      setCtaTitleFontSize(getFontSize(d.titleFontSize));
      setCtaTitleColor(d.titleColor ?? "");
      setCtaTitleAlign(d.titleAlign ?? '');
      setCtaButtonLabel(d.buttonLabel ?? "");
      setCtaButtonHref(d.buttonHref ?? "");
      setCtaButtonStyle(d.buttonStyle === "2" ? "2" : "1");
      setCtaBackgroundColor(d.backgroundColor ?? "");
      setCtaRadiusTop(d.borderRadiusTop != null ? d.borderRadiusTop : "");
      setCtaRadiusBottom(d.borderRadiusBottom != null ? d.borderRadiusBottom : "");
      setCtaPaddingTop(d.paddingTop != null ? d.paddingTop : "");
      setCtaPaddingBottom(d.paddingBottom != null ? d.paddingBottom : "");
    }
  }, [blockKey, initialData]);

  async function uploadServiceImage(file: File, index: number) {
    setUploadingIndex(index);
    setError(null);
    try {
      const compressed = await compressImageClient(file);
      const fd = new FormData();
      fd.append("file", compressed);
      fd.append("page", "home");
      fd.append("kind", "image");
      fd.append("folder", `home/services/${index + 1}`);
      const currentPath = serviceItems[index]?.image?.path;
      if (currentPath) fd.append("old_path", currentPath);
      const resp = await fetch("/api/admin/upload-hero-media", { method: "POST", body: fd });
      const j = await resp.json();
      if (!resp.ok) throw new Error(j?.error ?? "Erreur d'upload");
      if (j?.url) {
        setServiceItems((prev) => prev.map((p, i) => (i === index ? { ...p, image: { url: j.url, path: j.path ?? undefined } } : p)));
      } else throw new Error("Upload: pas d'URL retournée");
    } catch (e: any) {
      setError(e?.message ?? "Erreur upload");
    } finally {
      setUploadingIndex(null);
    }
  }

  async function removeService(index: number) {
    const item = serviceItems[index];
    if (!item) return;
    const ok = await confirmDialog({
      title: 'Supprimer ce service ?',
      message: onSaveData ? 'Ce service sera retiré du bloc après enregistrement.' : 'L’image associée sera également supprimée du stockage.',
      confirmLabel: 'Supprimer',
      tone: 'danger',
    });
    if (!ok) return;
    setDeletingServiceIndex(index);
    setError(null);
    try {
      if (item.image?.path && !onSaveData) {
        const resp = await fetch("/api/admin/delete-hero-media", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page: "home", paths: [item.image.path] }),
        });
        const j = await resp.json();
        if (!resp.ok) console.warn("delete-hero-media:", j?.error ?? resp.status);
      }
      setServiceItems((prev) => prev.filter((_, j) => j !== index));
    } catch (e: any) {
      setError(e?.message ?? "Erreur lors de la suppression");
    } finally {
      setDeletingServiceIndex(null);
    }
  }

  async function uploadAnimationBanner(file: File) {
    setUploadingAnimationImage(true);
    setError(null);
    try {
      const compressed = await compressImageClient(file);
      const fd = new FormData();
      fd.append("file", compressed);
      fd.append("page", "home");
      fd.append("kind", "image");
      fd.append("folder", "home/animation/banner");
      if (animationImage?.path) fd.append("old_path", animationImage.path);
      const resp = await fetch("/api/admin/upload-hero-media", { method: "POST", body: fd });
      const j = await resp.json();
      if (!resp.ok) throw new Error(j?.error ?? "Erreur d'upload");
      if (j?.url) {
        setAnimationImage({ url: j.url, path: j.path ?? undefined });
      } else throw new Error("Upload: pas d'URL retournée");
    } catch (e: any) {
      setError(e?.message ?? "Erreur upload");
    } finally {
      setUploadingAnimationImage(false);
    }
  }

  async function uploadIntroImage(file: File) {
    setUploadingIntroImage(true);
    setError(null);
    try {
      const compressed = await compressImageClient(file);
      const fd = new FormData();
      fd.append("file", compressed);
      fd.append("page", "home");
      fd.append("kind", "image");
      fd.append("folder", "home/intro");
      if (introImage?.path) fd.append("old_path", introImage.path);
      const resp = await fetch("/api/admin/upload-hero-media", { method: "POST", body: fd });
      const j = await resp.json();
      if (!resp.ok) throw new Error(j?.error ?? "Erreur d'upload");
      if (j?.url) {
        setIntroImage({ url: j.url, path: j.path ?? undefined });
      } else throw new Error("Upload: pas d'URL retournée");
    } catch (e: any) {
      setError(e?.message ?? "Erreur upload");
    } finally {
      setUploadingIntroImage(false);
    }
  }

  /**
   * Ajoute une ou plusieurs photos à la bobine de l'intro.
   * Même circuit que les galeries (compression WebP navigateur puis serveur),
   * mais en 1600 px — largeur ample pour une colonne de la bobine — et trois
   * envois en parallèle ; chaque photo apparaît dès qu'elle est prête.
   */
  async function uploadIntroReel(files: FileList) {
    const list = Array.from(files);
    setUploadingIntroReel(true);
    setIntroReelProgress({ done: 0, total: list.length });
    setError(null);
    const failures: string[] = [];
    let next = 0;
    async function worker() {
      while (next < list.length) {
        const file = list[next++];
        try {
          const compressed = await compressImageClient(file, 1600);
          const fd = new FormData();
          fd.append("file", compressed);
          fd.append("page", "home");
          fd.append("kind", "image");
          fd.append("folder", "home/intro-reel");
          const resp = await fetch("/api/admin/upload-hero-media", { method: "POST", body: fd });
          const j = await resp.json();
          if (!resp.ok || !j?.url) throw new Error(j?.error ?? "Erreur d'upload");
          setIntroReel((prev) => [...prev, { url: j.url, path: j.path ?? undefined }]);
        } catch (e: any) {
          failures.push(`${file.name} : ${e?.message ?? "erreur"}`);
        } finally {
          setIntroReelProgress((p) => ({ ...p, done: p.done + 1 }));
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, list.length) }, worker));
    if (failures.length) setError(`Échec de l'envoi — ${failures.join(" ; ")}`);
    setUploadingIntroReel(false);
  }

  function moveIntroReel(index: number, dir: -1 | 1) {
    setIntroReel((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function uploadBannerImage(file: File) {
    setUploadingBannerImage(true);
    setError(null);
    try {
      const compressed = await compressImageClient(file);
      const fd = new FormData();
      fd.append("file", compressed);
      fd.append("page", "home");
      fd.append("kind", "image");
      fd.append("folder", "home/banner");
      if (bannerImage?.path) fd.append("old_path", bannerImage.path);
      const resp = await fetch("/api/admin/upload-hero-media", { method: "POST", body: fd });
      const j = await resp.json();
      if (!resp.ok) throw new Error(j?.error ?? "Erreur d'upload");
      if (j?.url) {
        setBannerImage({ url: j.url, path: j.path ?? undefined });
      } else throw new Error("Upload: pas d'URL retournée");
    } catch (e: any) {
      setError(e?.message ?? "Erreur upload");
    } finally {
      setUploadingBannerImage(false);
    }
  }

  async function uploadPortraitSlideImage(file: File, slideIndex: number) {
    setUploadingPortraitIndex(slideIndex);
    setError(null);
    try {
      const compressed = await compressImageClient(file);
      const fd = new FormData();
      fd.append("file", compressed);
      fd.append("page", "home");
      fd.append("kind", "image");
      fd.append("folder", `home/portrait/slide-${slideIndex + 1}`);
      const currentPath = portraitSlides[slideIndex]?.image?.path;
      if (currentPath) fd.append("old_path", currentPath);
      const resp = await fetch("/api/admin/upload-hero-media", { method: "POST", body: fd });
      const j = await resp.json();
      if (!resp.ok) throw new Error(j?.error ?? "Erreur d'upload");
      if (j?.url) {
        setPortraitSlides((prev) => prev.map((s, i) => (i === slideIndex ? { ...s, image: { url: j.url, path: j.path ?? undefined, focus: { x: 50, y: 50 } } } : s)));
      } else throw new Error("Upload: pas d'URL retournée");
    } catch (e: any) {
      setError(e?.message ?? "Erreur upload");
    } finally {
      setUploadingPortraitIndex(null);
    }
  }

  async function uploadPortraitSlideImage2(file: File, slideIndex: number) {
    setUploadingPortrait2Index(slideIndex);
    setError(null);
    try {
      const compressed = await compressImageClient(file);
      const fd = new FormData();
      fd.append("file", compressed);
      fd.append("page", "home");
      fd.append("kind", "image");
      fd.append("folder", `home/portrait/slide-${slideIndex + 1}-2`);
      const currentPath = portraitSlides[slideIndex]?.image2?.path;
      if (currentPath) fd.append("old_path", currentPath);
      const resp = await fetch("/api/admin/upload-hero-media", { method: "POST", body: fd });
      const j = await resp.json();
      if (!resp.ok) throw new Error(j?.error ?? "Erreur d'upload");
      if (j?.url) {
        setPortraitSlides((prev) => prev.map((s, i) => (i === slideIndex ? { ...s, image2: { url: j.url, path: j.path ?? undefined, focus: { x: 50, y: 50 } } } : s)));
      } else throw new Error("Upload: pas d'URL retournée");
    } catch (e: any) {
      setError(e?.message ?? "Erreur upload");
    } finally {
      setUploadingPortrait2Index(null);
    }
  }

  async function uploadBlockImage(file: File, block: "cadreur") {
    setError(null);
    try {
      const compressed = await compressImageClient(file);
      const fd = new FormData();
      fd.append("file", compressed);
      fd.append("page", "home");
      fd.append("kind", "image");
      fd.append("folder", `home/${block}`);
      if (cadreurImage?.path) fd.append("old_path", cadreurImage.path);
      const resp = await fetch("/api/admin/upload-hero-media", { method: "POST", body: fd });
      const j = await resp.json();
      if (!resp.ok) throw new Error(j?.error ?? "Erreur d'upload");
      if (j?.url) setCadreurImage({ url: j.url, path: j.path ?? undefined, focus: { x: 50, y: 50 } });
      else throw new Error("Upload: pas d'URL retournée");
    } catch (e: any) {
      setError(e?.message ?? "Erreur upload");
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    let payload: BlockData;
    switch (blockKey) {
      case "home_intro":
        payload = {
          eyebrow: introEyebrow.trim() || undefined,
          eyebrowFontSize: introEyebrowFontSize !== "" ? clampTitleFontSize(introEyebrowFontSize as number) : undefined,
          eyebrowColor: introEyebrowColor?.trim() || undefined,
          eyebrowAlign: introEyebrowAlign || undefined,
          title: introTitle || undefined,
          titleHtml: introTitleHtml || undefined,
          titleStyle: introTitleStyle,
          titleFontSize: introTitleFontSize !== "" ? clampTitleFontSize(introTitleFontSize as number) : undefined,
          titleColor: introTitleColor?.trim() || undefined,
          titleAlign: introTitleAlign || undefined,
          image: introImage ? { ...introImage, focus: introImageFocus ?? undefined } : null,
          imageTilted: introImageTilted || undefined,
          reelImages: introReel,
          reelAuto: introReelAuto,
          reelSpeed: introReelSpeed,
          html: introHtml,
          servicesHtml: introServicesHtml || undefined,
          backgroundColor: introBackgroundColor?.trim() || undefined,
          borderRadiusTop: introRadiusTop !== "" ? Number(introRadiusTop) : undefined,
          borderRadiusBottom: introRadiusBottom !== "" ? Number(introRadiusBottom) : undefined,
          paddingTop: introPaddingTop !== "" ? Number(introPaddingTop) : undefined,
          paddingBottom: introPaddingBottom !== "" ? Number(introPaddingBottom) : undefined,
        };
        break;
      case "home_services":
        payload = { blockTitle: servicesBlockTitle, blockSubtitle: servicesBlockSubtitle, blockTitleStyle: servicesBlockTitleStyle, blockSubtitleStyle: servicesBlockSubtitleStyle, blockTitleFontSize: servicesBlockTitleFontSize !== "" ? clampTitleFontSize(servicesBlockTitleFontSize as number) : undefined, blockSubtitleFontSize: servicesBlockSubtitleFontSize !== "" ? clampTitleFontSize(servicesBlockSubtitleFontSize as number) : undefined, blockTitleColor: servicesBlockTitleColor?.trim() || undefined, blockSubtitleColor: servicesBlockSubtitleColor?.trim() || undefined, blockTitleAlign: servicesBlockTitleAlign || undefined, blockSubtitleAlign: servicesBlockSubtitleAlign || undefined, items: serviceItems.map((it) => ({ ...it, titleFontSize: it.titleFontSize != null && it.titleFontSize >= TITLE_FONT_SIZE_MIN && it.titleFontSize <= TITLE_FONT_SIZE_MAX ? it.titleFontSize : undefined, descriptionFontSize: it.descriptionFontSize != null && it.descriptionFontSize >= TITLE_FONT_SIZE_MIN && it.descriptionFontSize <= TITLE_FONT_SIZE_MAX ? it.descriptionFontSize : undefined })), backgroundColor: servicesBackgroundColor?.trim() || undefined, borderRadiusTop: servicesRadiusTop !== "" ? Number(servicesRadiusTop) : undefined, borderRadiusBottom: servicesRadiusBottom !== "" ? Number(servicesRadiusBottom) : undefined, paddingTop: servicesPaddingTop !== "" ? Number(servicesPaddingTop) : undefined, paddingBottom: servicesPaddingBottom !== "" ? Number(servicesPaddingBottom) : undefined };
        break;
      case "home_banner":
        payload = { image: bannerImage ? { ...bannerImage, focus: bannerImageFocus ?? undefined } : null, imageRatio: bannerImageRatio, backgroundColor: bannerBackgroundColor?.trim() || undefined, borderRadiusTop: bannerRadiusTop !== "" ? Number(bannerRadiusTop) : undefined, borderRadiusBottom: bannerRadiusBottom !== "" ? Number(bannerRadiusBottom) : undefined, paddingTop: bannerPaddingTop !== "" ? Number(bannerPaddingTop) : undefined, paddingBottom: bannerPaddingBottom !== "" ? Number(bannerPaddingBottom) : undefined, textMode: bannerTextMode, html: bannerTextMode === 'text' ? bannerHtml : undefined, textImagePosition: bannerTextMode === 'text' ? bannerTextImagePosition : undefined, eyebrow: bannerTextMode === 'text' ? (bannerEyebrow.trim() || undefined) : undefined, blockTitle: bannerTextMode === 'text' ? (bannerBlockTitle.trim() || undefined) : undefined, blockTitleStyle: bannerTextMode === 'text' ? bannerBlockTitleStyle : undefined, blockTitleFontSize: bannerTextMode === 'text' && bannerBlockTitleFontSize !== "" ? clampTitleFontSize(bannerBlockTitleFontSize as number) : undefined, blockTitleColor: bannerTextMode === 'text' ? (bannerBlockTitleColor.trim() || undefined) : undefined, blockTitleAlign: bannerTextMode === 'text' ? (bannerBlockTitleAlign || undefined) : undefined, blockSubtitle: bannerTextMode === 'text' ? (bannerBlockSubtitle.trim() || undefined) : undefined, blockSubtitleStyle: bannerTextMode === 'text' ? bannerBlockSubtitleStyle : undefined, blockSubtitleFontSize: bannerTextMode === 'text' && bannerBlockSubtitleFontSize !== "" ? clampTitleFontSize(bannerBlockSubtitleFontSize as number) : undefined, blockSubtitleColor: bannerTextMode === 'text' ? (bannerBlockSubtitleColor.trim() || undefined) : undefined, blockSubtitleAlign: bannerTextMode === 'text' ? (bannerBlockSubtitleAlign || undefined) : undefined, ctaLabel: bannerTextMode === 'text' ? (bannerCtaLabel.trim() || undefined) : undefined, ctaHref: bannerTextMode === 'text' ? (bannerCtaHref.trim() || undefined) : undefined, ctaButtonStyle: bannerTextMode === 'text' && bannerCtaLabel.trim() ? bannerCtaButtonStyle : undefined };
        break;
      case "home_stats":
        payload = { presentationVersion: 1, items: statItems, textColor: statTextColor.trim() || undefined, backgroundColor: statBackgroundColor?.trim() || undefined, borderRadiusTop: statsRadiusTop !== "" ? Number(statsRadiusTop) : undefined, borderRadiusBottom: statsRadiusBottom !== "" ? Number(statsRadiusBottom) : undefined, paddingTop: statsPaddingTop !== "" ? Number(statsPaddingTop) : undefined, paddingBottom: statsPaddingBottom !== "" ? Number(statsPaddingBottom) : undefined };
        break;
      case "home_portrait":
        payload = { blockTitle: portraitBlockTitle, blockTitleStyle: portraitBlockTitleStyle, blockTitleFontSize: portraitBlockTitleFontSize !== "" ? clampTitleFontSize(portraitBlockTitleFontSize as number) : undefined, blockTitleColor: portraitBlockTitleColor?.trim() || undefined, blockTitleAlign: portraitBlockTitleAlign || undefined, ctaLabel: portraitCtaLabel, ctaHref: portraitCtaHref, ctaButtonStyle: portraitCtaButtonStyle, carouselSpeed: portraitCarouselSpeed, slides: portraitSlides.map((s) => ({ ...s, titleFontSize: s.titleFontSize != null && s.titleFontSize >= TITLE_FONT_SIZE_MIN && s.titleFontSize <= TITLE_FONT_SIZE_MAX ? s.titleFontSize : undefined })), backgroundColor: portraitBackgroundColor?.trim() || undefined, borderRadiusTop: portraitRadiusTop !== "" ? Number(portraitRadiusTop) : undefined, borderRadiusBottom: portraitRadiusBottom !== "" ? Number(portraitRadiusBottom) : undefined, paddingTop: portraitPaddingTop !== "" ? Number(portraitPaddingTop) : undefined, paddingBottom: portraitPaddingBottom !== "" ? Number(portraitPaddingBottom) : undefined };
        break;
      case "home_cadreur":
        payload = { features: cadreurFeatures, title: cadreurTitle, titleStyle: cadreurTitleStyle, titleFontSize: cadreurTitleFontSize !== "" ? clampTitleFontSize(cadreurTitleFontSize as number) : undefined, titleColor: cadreurTitleColor?.trim() || undefined, titleAlign: cadreurTitleAlign || undefined, html: cadreurHtml, image: cadreurImage, imageRatio: cadreurImageRatio, backgroundColor: cadreurBackgroundColor?.trim() || undefined, videos: cadreurVideos, videoSettings: cadreurVideoSettings, videosSectionTitle: cadreurVideosSectionTitle.trim() || undefined, videosSectionTitleAlign: cadreurVideosSectionTitleAlign, videosSectionTitleStyle: cadreurVideosSectionTitleStyle, borderRadiusTop: cadreurRadiusTop !== "" ? Number(cadreurRadiusTop) : undefined, borderRadiusBottom: cadreurRadiusBottom !== "" ? Number(cadreurRadiusBottom) : undefined, paddingTop: cadreurPaddingTop !== "" ? Number(cadreurPaddingTop) : undefined, paddingBottom: cadreurPaddingBottom !== "" ? Number(cadreurPaddingBottom) : undefined };
        break;
      case "home_animation": {
        const rawBg = animationBackgroundColor?.trim() || "";
        const hexMatch = rawBg.replace(/^#/, "").match(/^([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/);
        const backgroundColor = hexMatch ? (hexMatch[1].length === 3 ? "#" + hexMatch[1].split("").map((c) => c + c).join("") : "#" + hexMatch[1]) : undefined;
        const contentBgColorVal = animationContentBgColor?.trim() || undefined;
        payload = { presentationVersion: 1, blockTitle: animationBlockTitle, blockSubtitle: animationBlockSubtitle, blockTitleStyle: animationBlockTitleStyle, blockSubtitleStyle: animationBlockSubtitleStyle, blockTitleFontSize: animationBlockTitleFontSize !== "" ? clampTitleFontSize(animationBlockTitleFontSize as number) : undefined, blockSubtitleFontSize: animationBlockSubtitleFontSize !== "" ? clampTitleFontSize(animationBlockSubtitleFontSize as number) : undefined, blockTitleColor: animationBlockTitleColor?.trim() || undefined, blockSubtitleColor: animationBlockSubtitleColor?.trim() || undefined, blockTitleAlign: animationBlockTitleAlign || undefined, blockSubtitleAlign: animationBlockSubtitleAlign || undefined, contentBgColor: contentBgColorVal, image: animationImage, imageRatio: animationImageRatio, html: hasRichTextContent(animationHtml) ? animationHtml : "", ctaButtonStyle: animationCtaButtonStyle || undefined, backgroundColor, borderRadiusTop: animationRadiusTop !== "" ? Number(animationRadiusTop) : undefined, borderRadiusBottom: animationRadiusBottom !== "" ? Number(animationRadiusBottom) : undefined, paddingTop: animationPaddingTop !== "" ? Number(animationPaddingTop) : undefined, paddingBottom: animationPaddingBottom !== "" ? Number(animationPaddingBottom) : undefined };
        break;
      }
      case "home_quote":
        payload = { presentationVersion: 1, blockTitle: quoteBlockTitle.trim() || "Témoignages", blockSubtitle: quoteBlockSubtitle?.trim() || undefined, blockTitleStyle: quoteBlockTitleStyle, blockSubtitleStyle: quoteBlockSubtitleStyle, blockTitleFontSize: quoteBlockTitleFontSize !== "" ? quoteBlockTitleFontSize : undefined, blockSubtitleFontSize: quoteBlockSubtitleFontSize !== "" ? quoteBlockSubtitleFontSize : undefined, blockTitleColor: quoteBlockTitleColor?.trim() || undefined, blockSubtitleColor: quoteBlockSubtitleColor?.trim() || undefined, blockTitleAlign: quoteTitleAlign || undefined, blockSubtitleAlign: quoteSubtitleAlign || undefined, quotes: quoteItems, carouselSpeed: quoteCarouselSpeed, backgroundColor: quoteBackgroundColor?.trim() || undefined, cardBackground: quoteCardBackground?.trim() || undefined, cardBorderColor: quoteCardBorderColor?.trim() || undefined, cardTextColor: quoteCardTextColor?.trim() || undefined, borderRadiusTop: quoteRadiusTop !== "" ? Number(quoteRadiusTop) : undefined, borderRadiusBottom: quoteRadiusBottom !== "" ? Number(quoteRadiusBottom) : undefined, paddingTop: quotePaddingTop !== "" ? Number(quotePaddingTop) : undefined, paddingBottom: quotePaddingBottom !== "" ? Number(quotePaddingBottom) : undefined };
        break;
      case "home_cta":
        payload = { title: ctaTitle, titleStyle: ctaTitleStyle, titleFontSize: ctaTitleFontSize !== "" ? clampTitleFontSize(ctaTitleFontSize as number) : undefined, titleColor: ctaTitleColor?.trim() || undefined, titleAlign: ctaTitleAlign || undefined, buttonLabel: ctaButtonLabel, buttonHref: ctaButtonHref, buttonStyle: ctaButtonStyle, backgroundColor: ctaBackgroundColor?.trim() || undefined, borderRadiusTop: ctaRadiusTop !== "" ? Number(ctaRadiusTop) : undefined, borderRadiusBottom: ctaRadiusBottom !== "" ? Number(ctaRadiusBottom) : undefined, paddingTop: ctaPaddingTop !== "" ? Number(ctaPaddingTop) : undefined, paddingBottom: ctaPaddingBottom !== "" ? Number(ctaPaddingBottom) : undefined };
        break;
      default:
        setSaving(false);
        return;
    }
    // Marque le bloc comme réglé pour le design Studio : ses couleurs, tailles
    // et alignements s'appliquent désormais (voir editorialPresentation).
    payload = { ...(payload as object), designVersion: HOME_DESIGN_VERSION } as BlockData;
    if (EYEBROW_DEFAULTS[blockKey]) {
      payload = { ...(payload as object), eyebrow: eyebrowText.trim() || undefined, eyebrowHidden: eyebrowHidden || undefined } as BlockData;
    }
    // Témoignages : le sur-titre est le « titre du bloc » historique.
    if (blockKey === "home_quote") payload = { ...(payload as object), eyebrowHidden: eyebrowHidden || undefined } as BlockData;
    try {
      if (onSaveData) {
        if (!await onSaveData(payload)) throw new Error("Enregistrement impossible");
        onClose();
        return;
      }
      const resp = await fetch("/api/admin/site-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: blockKey, value: JSON.stringify(payload) }),
      });
      if (!resp.ok) {
        const j = await resp.json().catch(() => ({}));
        throw new Error(j?.error ?? "Erreur sauvegarde");
      }
      window.dispatchEvent(new CustomEvent("site-settings-updated", { detail: { key: blockKey } }));
      onSaved(blockKey, JSON.stringify(payload));
      onClose();
    } catch (e: any) {
      setError(e?.message ?? "Erreur");
    } finally {
      setSaving(false);
    }
  }

  const introBgValue = introBackgroundColor || "#fafaf9";
  const servicesBgValue = servicesBackgroundColor || "#fafaf9";
  const statsBgValue = statBackgroundColor || "#f3f1ed";
  const portraitBgValue = portraitBackgroundColor || "#fafaf9";
  const cadreurBgValue = cadreurBackgroundColor || "#fafaf9";
  const quoteBgValue = quoteBackgroundColor || "#fafaf9";
  const ctaBgValue = ctaBackgroundColor || "#213431";
  const animationBgComputed = computeAnimationBgValue();

  const introHtmlContent = introHtml || "<p style='color:#999'>Aucun</p>";
  const bannerBgValue = bannerBackgroundColor || "#f8f9fa";

  function AlignmentButtons({ value, onChange }: { value: string; onChange: (v: string) => void }) {
    return (
      <div style={{ display: 'inline-flex', gap: 2, border: '1px solid #e6e6e6', borderRadius: 6, overflow: 'hidden' }}>
        {(['left', 'center', 'right'] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(value === v ? '' : v)}
            style={{ padding: '4px 8px', border: 'none', background: value === v ? '#111' : 'transparent', color: value === v ? '#fff' : '#555', cursor: 'pointer', fontSize: 13 }}
            title={v === 'left' ? 'Gauche' : v === 'center' ? 'Centre' : 'Droite'}
          >
            {v === 'left' ? '≡←' : v === 'center' ? '≡' : '≡→'}
          </button>
        ))}
      </div>
    );
  }

  /** Petit bloc UI "Arrondis" réutilisé dans chaque section de modal */
  function RadiusInputs({ top, setTop, bottom, setBottom }: { top: number | ""; setTop: (v: number | "") => void; bottom: number | ""; setBottom: (v: number | "") => void }) {
    return (
      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 6 }}>Arrondis de la section</label>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ fontSize: 11, color: "var(--muted)" }}>Haut (px)</label>
            <input type="number" min={0} max={120} value={top === "" ? "" : top} onChange={(e) => setTop(e.target.value === "" ? "" : Math.max(0, Math.min(120, Number(e.target.value))))} placeholder="défaut CSS" style={{ ...inputStyle, width: 96 }} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ fontSize: 11, color: "var(--muted)" }}>Bas (px)</label>
            <input type="number" min={0} max={120} value={bottom === "" ? "" : bottom} onChange={(e) => setBottom(e.target.value === "" ? "" : Math.max(0, Math.min(120, Number(e.target.value))))} placeholder="défaut CSS" style={{ ...inputStyle, width: 96 }} />
          </div>
          {(top !== "" || bottom !== "") ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => { setTop(""); setBottom(""); }}>↺ Réinitialiser</button> : null}
        </div>
      </div>
    );
  }

  /** Petit bloc UI "Espacement vertical" réutilisé dans chaque section de modal */
  function PaddingInputs({ top, setTop, bottom, setBottom }: { top: number | ""; setTop: (v: number | "") => void; bottom: number | ""; setBottom: (v: number | "") => void }) {
    return (
      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 6 }}>Espacement interne vertical (px)</label>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ fontSize: 11, color: "var(--muted)" }}>Haut (px)</label>
            <input type="number" min={0} max={300} value={top === "" ? "" : top} onChange={(e) => setTop(e.target.value === "" ? "" : Math.max(0, Math.min(300, Number(e.target.value))))} placeholder="défaut CSS" style={{ ...inputStyle, width: 96 }} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ fontSize: 11, color: "var(--muted)" }}>Bas (px)</label>
            <input type="number" min={0} max={300} value={bottom === "" ? "" : bottom} onChange={(e) => setBottom(e.target.value === "" ? "" : Math.max(0, Math.min(300, Number(e.target.value))))} placeholder="défaut CSS" style={{ ...inputStyle, width: 96 }} />
          </div>
          {(top !== "" || bottom !== "") ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => { setTop(""); setBottom(""); }}>↺ Réinitialiser</button> : null}
        </div>
      </div>
    );
  }
  const cadreurHtmlContent = cadreurHtml || "<p style='color:#999'>Aucun</p>";

  const overlayStyle: React.CSSProperties = {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.45)",
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "center",
    zIndex: 50000,
    padding: "70px 16px 16px",
    overflowY: "auto",
  };

  const boxStyle: React.CSSProperties = {
    background: "#fff",
    color: "#000",
    padding: 24,
    width: 560,
    maxWidth: "100%",
    borderRadius: 10,
    alignSelf: "flex-start",
  };

  return (
    <>
      <div style={overlayStyle} onClick={onClose}>
        <div style={boxStyle} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
            <h3 style={{ margin: 0 }}>{LABELS[blockKey]}</h3>
            <button type="button" onClick={onClose} aria-label="Fermer" style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer" }}>
              ✕
            </button>
          </div>

          {blockKey === "home_intro" && (
            <ModalTabs tabs={[{ id: 'contenu', label: 'Contenu' }, { id: 'image', label: 'Image' }, { id: 'style', label: 'Style' }]} active={tab} onChange={setTab} />
          )}
          {blockKey === "home_services" && (
            <ModalTabs tabs={[{ id: 'contenu', label: 'Contenu' }, { id: 'services', label: 'Services' }, { id: 'style', label: 'Style' }]} active={tab} onChange={setTab} />
          )}
          {blockKey === "home_banner" && (
            <ModalTabs tabs={[{ id: 'texte', label: 'Texte' }, { id: 'image', label: 'Image' }, { id: 'bouton', label: 'Bouton' }, { id: 'style', label: 'Style' }]} active={tab} onChange={setTab} />
          )}
          {blockKey === "home_stats" && (
            <ModalTabs tabs={[{ id: 'chiffres', label: 'Chiffres' }, { id: 'style', label: 'Style' }]} active={tab} onChange={setTab} />
          )}
          {blockKey === "home_portrait" && (
            <ModalTabs tabs={[{ id: 'bloc', label: 'Bloc' }, { id: 'diaporama', label: 'Diaporama' }, { id: 'style', label: 'Style' }]} active={tab} onChange={setTab} />
          )}
          {blockKey === "home_cadreur" && (
            <ModalTabs tabs={[{ id: 'contenu', label: 'Contenu' }, { id: 'points', label: 'Points forts' }, { id: 'image', label: 'Image' }, { id: 'videos', label: 'Vidéos' }, { id: 'style', label: 'Style' }]} active={tab} onChange={setTab} />
          )}
          {blockKey === "home_animation" && (
            <ModalTabs tabs={[{ id: 'contenu', label: 'Contenu' }, { id: 'image', label: 'Image' }, { id: 'style', label: 'Style' }]} active={tab} onChange={setTab} />
          )}
          {blockKey === "home_quote" && (
            <ModalTabs tabs={[{ id: 'titre', label: 'Titre' }, { id: 'citations', label: 'Citations' }, { id: 'style', label: 'Style' }]} active={tab} onChange={setTab} />
          )}
          {blockKey === "home_cta" && (
            <ModalTabs tabs={[{ id: 'contenu', label: 'Contenu' }, { id: 'style', label: 'Style' }]} active={tab} onChange={setTab} />
          )}

          {blockKey === "home_intro" && (
            <>
              {tab === 'contenu' && (<>
              {/* Sur-titre */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Sur-titre (eyebrow)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
                  <input type="text" value={introEyebrow} onChange={(e) => setIntroEyebrow(e.target.value)} placeholder="ex. Maxcellens — Vidéaste & Photographe" style={{ ...inputStyle, flex: 1, minWidth: 160 }} />
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <FontSizeInput value={introEyebrowFontSize} onChange={setIntroEyebrowFontSize} />
                  <input type="color" value={introEyebrowColor || "#F5F0E8"} onChange={(e) => setIntroEyebrowColor(e.target.value)} style={{ width: 40, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} title="Couleur du sur-titre" />
                  {introEyebrowColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setIntroEyebrowColor("")}>↺</button> : null}
                  <AlignmentButtons value={introEyebrowAlign} onChange={(v) => setIntroEyebrowAlign(v as any)} />
                </div>
              </div>
              {/* Grand titre (richtext) */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Grand titre</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
                  <select value={introTitleStyle} onChange={(e) => setIntroTitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 120 }}>
                    {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <FontSizeInput value={introTitleFontSize} onChange={setIntroTitleFontSize} />
                  <input type="color" value={introTitleColor || "#F5F0E8"} onChange={(e) => setIntroTitleColor(e.target.value)} style={{ width: 40, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} title="Couleur du titre" />
                  {introTitleColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setIntroTitleColor("")}>↺</button> : null}
                  <AlignmentButtons value={introTitleAlign} onChange={(v) => setIntroTitleAlign(v as any)} />
                </div>
                <div style={{ minHeight: 44, border: "1px solid #e6e6e6", borderRadius: 6, padding: 10, background: "#fff" }} dangerouslySetInnerHTML={{ __html: introTitleHtml || introTitle || "<p style='color:#999'>Aucun</p>" }} />
                <button type="button" className="btn-ghost" style={{ marginTop: 8 }} onClick={() => setEditingIntroTitleHtml(true)}>Éditer le titre</button>
              </div>
              {/* Description (colonne basse gauche) */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Description (colonne gauche)</label>
                <div style={{ minHeight: 44, border: "1px solid #e6e6e6", borderRadius: 6, padding: 10, background: "#fff" }} dangerouslySetInnerHTML={{ __html: introHtmlContent }} />
                <button type="button" className="btn-ghost" style={{ marginTop: 8 }} onClick={() => setEditingHtml(true)}>Éditer</button>
              </div>
              {/* Services (colonne basse droite) */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Services (colonne droite)</label>
                <div style={{ minHeight: 44, border: "1px solid #e6e6e6", borderRadius: 6, padding: 10, background: "#fff" }} dangerouslySetInnerHTML={{ __html: introServicesHtml || "<p style='color:#999'>Aucun</p>" }} />
                <button type="button" className="btn-ghost" style={{ marginTop: 8 }} onClick={() => setEditingIntroServicesHtml(true)}>Éditer</button>
              </div>
              </>)}

              {tab === 'image' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Image principale (première image du viseur)</label>
                {introImage?.url ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div
                      onClick={(e) => {
                        const el = e.currentTarget as HTMLDivElement;
                        const rect = el.getBoundingClientRect();
                        const x = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                        const y = Math.round(Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)));
                        setIntroImageFocus({ x, y });
                      }}
                      style={{ width: 320, maxWidth: '100%', height: 200, borderRadius: 6, backgroundImage: `url(${introImage.url})`, backgroundSize: 'cover', backgroundPosition: introImageFocus ? `${introImageFocus.x}% ${introImageFocus.y}%` : 'center', cursor: 'crosshair', position: 'relative' }}
                    >
                      {introImageFocus && (
                        <div style={{ position: 'absolute', left: `calc(${introImageFocus.x}% - 8px)`, top: `calc(${introImageFocus.y}% - 8px)`, width: 16, height: 16, borderRadius: 999, background: '#fff', border: '2px solid rgba(0,0,0,0.6)', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>Cliquez sur l'image pour définir le point focal{introImageFocus ? ` (${introImageFocus.x}%, ${introImageFocus.y}%)` : ''}</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {introImageFocus && <button type="button" className="btn-ghost" onClick={() => setIntroImageFocus(null)} style={{ fontSize: 12 }}>↺ Réinitialiser le point focal</button>}
                      <button type="button" className="btn-ghost" onClick={() => { setIntroImage(null); setIntroImageFocus(null); }} style={{ fontSize: 12, color: "#dc2626" }}>Supprimer l'image</button>
                    </div>
                    {/* Remplacer l'image */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <label style={{ fontSize: 12, color: 'var(--muted)' }}>Remplacer :</label>
                      <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadIntroImage(f); }} disabled={uploadingIntroImage} />
                      {uploadingIntroImage && <span style={{ fontSize: 12, color: "var(--muted)" }}>Upload…</span>}
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadIntroImage(f); }} disabled={uploadingIntroImage} />
                    {uploadingIntroImage ? <span style={{ fontSize: 12, color: "var(--muted)" }}>Upload…</span> : null}
                  </div>
                )}
              </div>
              {/* Bobine d'images (colonne de droite de l'intro) */}
              <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid #e6e6e6' }}>
                <label style={{ display: "block", fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Bobine d'images</label>
                <p style={{ fontSize: 12, color: 'var(--muted)', margin: '0 0 12px' }}>
                  Les photos défilent dans le viseur, à droite du titre, dans l'ordre ci-dessous (après l'image principale).
                  Il en faut au moins 4 pour les deux colonnes animées.
                </p>
                {introReel.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 8, marginBottom: 12 }}>
                    {introReel.map((im, i) => (
                      <div key={`${im.url}-${i}`} style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', border: '1px solid #e6e6e6', background: '#f4f4f2' }}>
                        <div style={{ aspectRatio: '4 / 5', backgroundImage: `url(${im.url})`, backgroundSize: 'cover', backgroundPosition: 'center' }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 4, gap: 2 }}>
                          <button type="button" className="btn-ghost" style={{ fontSize: 12, padding: '2px 6px' }} disabled={i === 0} onClick={() => moveIntroReel(i, -1)} aria-label="Avancer">←</button>
                          <span style={{ fontSize: 11, color: 'var(--muted)' }}>{i + 1}</span>
                          <button type="button" className="btn-ghost" style={{ fontSize: 12, padding: '2px 6px' }} disabled={i === introReel.length - 1} onClick={() => moveIntroReel(i, 1)} aria-label="Reculer">→</button>
                          <button type="button" className="btn-ghost" style={{ fontSize: 12, padding: '2px 6px', color: '#dc2626' }} onClick={() => setIntroReel((prev) => prev.filter((_, j) => j !== i))} aria-label="Retirer">✕</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <label style={{ fontSize: 12, color: 'var(--muted)' }}>Ajouter des photos :</label>
                  <input type="file" accept="image/*" multiple onChange={(e) => { const f = e.target.files; if (f && f.length) uploadIntroReel(f); e.target.value = ''; }} disabled={uploadingIntroReel} />
                  {uploadingIntroReel && <span style={{ fontSize: 12, color: 'var(--muted)' }}>Envoi {introReelProgress.done}/{introReelProgress.total}…</span>}
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={introReelAuto} onChange={(e) => setIntroReelAuto(e.target.checked)} />
                  Compléter avec les images des autres blocs (portraits, services, cadreur…)
                </label>
                <div style={{ marginTop: 16 }}>
                  <label htmlFor="intro-reel-speed" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
                    Vitesse de défilement
                    <span style={{ fontWeight: 400, color: 'var(--muted)' }}>
                      {introReelSpeed === 0 ? 'Immobile' : introReelSpeed === 100 ? 'Normale (100 %)' : `${introReelSpeed} %`}
                    </span>
                  </label>
                  <input
                    id="intro-reel-speed"
                    type="range"
                    min={0}
                    max={300}
                    step={25}
                    value={introReelSpeed}
                    onChange={(e) => setIntroReelSpeed(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)' }}>
                    <span>Immobile</span>
                    <span>3 fois plus rapide</span>
                  </div>
                </div>
              </div>
              </>)}

              {tab === 'style' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur de fond</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={introBgValue} onChange={(e) => setIntroBackgroundColor(e.target.value)} style={{ width: 48, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={introBackgroundColor} onChange={(e) => setIntroBackgroundColor(e.target.value)} placeholder="ex. #13100D" style={{ ...inputStyle, width: 120 }} />
                  {introBackgroundColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setIntroBackgroundColor("")}>Effacer</button> : null}
                </div>
              </div>
              <RadiusInputs top={introRadiusTop} setTop={setIntroRadiusTop} bottom={introRadiusBottom} setBottom={setIntroRadiusBottom} />
              <PaddingInputs top={introPaddingTop} setTop={setIntroPaddingTop} bottom={introPaddingBottom} setBottom={setIntroPaddingBottom} />
              </>)}
            </>
          )}

          {blockKey === "home_services" && (
            <>
              {tab === 'contenu' && (<>
              <EyebrowField value={eyebrowText} onChange={setEyebrowText} hidden={eyebrowHidden} onHiddenChange={setEyebrowHidden} placeholder={EYEBROW_DEFAULTS[blockKey] || ""} />
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Titre du bloc</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="text" value={servicesBlockTitle} onChange={(e) => setServicesBlockTitle(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 120 }} placeholder="Services" />
                  <select value={servicesBlockTitleStyle} onChange={(e) => setServicesBlockTitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 120 }}>
                    {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <FontSizeInput value={servicesBlockTitleFontSize} onChange={setServicesBlockTitleFontSize} />
                  <input type="color" value={servicesBlockTitleColor || "#1a1a18"} onChange={(e) => setServicesBlockTitleColor(e.target.value)} style={{ width: 40, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} title="Couleur du titre" />
                  {servicesBlockTitleColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setServicesBlockTitleColor("")}>↺</button> : null}
                  <AlignmentButtons value={servicesBlockTitleAlign} onChange={(v) => setServicesBlockTitleAlign(v as any)} />
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Sous-texte du bloc</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="text" value={servicesBlockSubtitle} onChange={(e) => setServicesBlockSubtitle(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 120 }} placeholder="Réalisation, événementiel et corporate — des prestations sur mesure." />
                  <select value={servicesBlockSubtitleStyle} onChange={(e) => setServicesBlockSubtitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 120 }}>
                    {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <FontSizeInput value={servicesBlockSubtitleFontSize} onChange={setServicesBlockSubtitleFontSize} />
                  <input type="color" value={servicesBlockSubtitleColor || "#1a1a18"} onChange={(e) => setServicesBlockSubtitleColor(e.target.value)} style={{ width: 40, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} title="Couleur du sous-titre" />
                  {servicesBlockSubtitleColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setServicesBlockSubtitleColor("")}>↺</button> : null}
                  <AlignmentButtons value={servicesBlockSubtitleAlign} onChange={(v) => setServicesBlockSubtitleAlign(v as any)} />
                </div>
              </div>
              </>)}
              {tab === 'services' && (<>
              {serviceItems.map((item, i) => {
                const itemTitleStyle = item.titleStyle ?? "h3";
                const itemTitleFontSize = item.titleFontSize ?? "";
                const itemDescriptionStyle = item.descriptionStyle ?? "p";
                const itemDescriptionFontSize = item.descriptionFontSize ?? "";
                return (
                <div key={i} style={{ marginBottom: 16, padding: 12, border: "1px solid #eee", borderRadius: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Service {i + 1}</span>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => removeService(i)}
                      disabled={deletingServiceIndex === i}
                      style={{ fontSize: 12, color: "#dc2626" }}
                      aria-label="Supprimer ce service"
                    >
                      {deletingServiceIndex === i ? "Suppression…" : "Supprimer ce service"}
                    </button>
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Photo (optionnel)</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4 }}>
                      {item.image?.url ? <img src={item.image.url} alt="" style={{ width: 80, height: 60, objectFit: "cover", borderRadius: 6 }} /> : null}
                      <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadServiceImage(f, i); }} disabled={uploadingIndex === i} />
                      {uploadingIndex === i ? <span style={{ fontSize: 12, color: "var(--muted)" }}>Upload…</span> : null}
                    </div>
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Titre</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
                      <input type="text" placeholder="Titre" value={item.title} onChange={(e) => setServiceItems((prev) => prev.map((p, j) => (j === i ? { ...p, title: e.target.value } : p)))} style={{ ...inputStyle, flex: 1, minWidth: 100 }} />
                      <select value={itemTitleStyle} onChange={(e) => setServiceItems((prev) => prev.map((p, j) => (j === i ? { ...p, titleStyle: e.target.value as TitleStyleKey } : p)))} style={{ ...inputStyle, width: 120 }}>
                        {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                      <FontSizeInput value={itemTitleFontSize} onChange={(v) => setServiceItems((prev) => prev.map((p, j) => (j === i ? { ...p, titleFontSize: v || undefined } : p)))} />
                    </div>
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Description</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
                      <input type="text" placeholder="Description courte" value={item.description} onChange={(e) => setServiceItems((prev) => prev.map((p, j) => (j === i ? { ...p, description: e.target.value } : p)))} style={{ ...inputStyle, flex: 1, minWidth: 100 }} />
                      <select value={itemDescriptionStyle} onChange={(e) => setServiceItems((prev) => prev.map((p, j) => (j === i ? { ...p, descriptionStyle: e.target.value as TitleStyleKey } : p)))} style={{ ...inputStyle, width: 120 }}>
                        {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                      <FontSizeInput value={itemDescriptionFontSize} onChange={(v) => setServiceItems((prev) => prev.map((p, j) => (j === i ? { ...p, descriptionFontSize: v || undefined } : p)))} />
                    </div>
                  </div>
                  <div>
                    <input type="text" placeholder="Lien (ex. /realisation)" value={item.href} onChange={(e) => setServiceItems((prev) => prev.map((p, j) => (j === i ? { ...p, href: e.target.value } : p)))} style={inputStyle} />
                  </div>
                </div>
                );
              })}
              <button type="button" className="btn-ghost" onClick={() => setServiceItems((prev) => [...prev, { title: "", description: "", href: "", image: null, titleStyle: "h3", descriptionStyle: "p", titleFontSize: undefined, descriptionFontSize: undefined }])}>+ Ajouter un service</button>
              </>)}
              {tab === 'style' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur de fond (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={servicesBgValue} onChange={(e) => setServicesBackgroundColor(e.target.value)} style={{ width: 48, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={servicesBackgroundColor} onChange={(e) => setServicesBackgroundColor(e.target.value)} placeholder="ou hex" style={{ ...inputStyle, width: 120 }} />
                  {servicesBackgroundColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setServicesBackgroundColor("")}>Effacer</button> : null}
                </div>
              </div>
              <RadiusInputs top={servicesRadiusTop} setTop={setServicesRadiusTop} bottom={servicesRadiusBottom} setBottom={setServicesRadiusBottom} />
              <PaddingInputs top={servicesPaddingTop} setTop={setServicesPaddingTop} bottom={servicesPaddingBottom} setBottom={setServicesPaddingBottom} />
              </>)}
            </>
          )}

          {blockKey === "home_banner" && (
            <>
              {tab === 'image' && (<>
              {/* Mode d'affichage */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 6 }}>Mode d'affichage</label>
                <div style={{ display: "flex", gap: 8 }}>
                  {(['none', 'text'] as const).map((mode) => (
                    <button key={mode} type="button"
                      onClick={() => setBannerTextMode(mode)}
                      style={{ padding: '6px 14px', borderRadius: 6, border: '1px solid #e6e6e6', fontSize: 13, cursor: 'pointer', background: bannerTextMode === mode ? 'var(--fg, #1a1a18)' : '#fff', color: bannerTextMode === mode ? '#fff' : 'inherit', fontWeight: bannerTextMode === mode ? 600 : 400 }}>
                      {mode === 'none' ? 'Image seule' : 'Texte + Image'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Image */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Image{bannerTextMode === 'none' ? ' de la bannière' : ''}</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  {bannerImage?.url ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <div
                        onClick={(e) => {
                          const el = e.currentTarget as HTMLDivElement;
                          const rect = el.getBoundingClientRect();
                          const x = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                          const y = Math.round(Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)));
                          setBannerImageFocus({ x, y });
                        }}
                        style={{ width: 320, maxWidth: '100%', height: 160, borderRadius: 6, backgroundImage: `url(${bannerImage.url})`, backgroundSize: 'cover', backgroundPosition: bannerImageFocus ? `${bannerImageFocus.x}% ${bannerImageFocus.y}%` : 'center', cursor: 'crosshair', position: 'relative' }}
                      >
                        {bannerImageFocus && (
                          <div style={{ position: 'absolute', left: `calc(${bannerImageFocus.x}% - 8px)`, top: `calc(${bannerImageFocus.y}% - 8px)`, width: 16, height: 16, borderRadius: 999, background: '#fff', border: '2px solid rgba(0,0,0,0.6)', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>Cliquez sur l'image pour définir le point focal{bannerImageFocus ? ` (${bannerImageFocus.x}%, ${bannerImageFocus.y}%)` : ''}</div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        {bannerImageFocus && <button type="button" className="btn-ghost" onClick={() => setBannerImageFocus(null)} style={{ fontSize: 12 }}>↺ Réinitialiser le point focal</button>}
                        <button type="button" className="btn-ghost" onClick={() => { setBannerImage(null); setBannerImageFocus(null); }} style={{ fontSize: 12, color: "#dc2626" }}>Supprimer l'image</button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadBannerImage(f); }} disabled={uploadingBannerImage} />
                      {uploadingBannerImage ? <span style={{ fontSize: 12, color: "var(--muted)" }}>Upload…</span> : null}
                    </div>
                  )}
                </div>
              </div>

              {/* Ratio (mode image seule uniquement) */}
              {bannerTextMode === 'none' && (
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Ratio de l'image</label>
                  <select value={bannerImageRatio} onChange={(e) => setBannerImageRatio(e.target.value as AnimationImageRatio)} style={inputStyle}>
                    <option value="4:1">4:1 (bande fine)</option>
                    <option value="21:9">21:9 (ultra large)</option>
                    <option value="16:9">16:9 (large)</option>
                    <option value="4:3">4:3 (standard)</option>
                    <option value="1:1">1:1 (carré)</option>
                  </select>
                </div>
              )}

              {/* Position de l'image (mode texte+image) */}
              {bannerTextMode === 'text' && (
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Position de l'image</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    {(['left', 'right'] as const).map((pos) => (
                      <button key={pos} type="button"
                        onClick={() => setBannerTextImagePosition(pos)}
                        style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid #e6e6e6', fontSize: 13, cursor: 'pointer', background: bannerTextImagePosition === pos ? 'var(--fg, #1a1a18)' : '#fff', color: bannerTextImagePosition === pos ? '#fff' : 'inherit' }}>
                        {pos === 'left' ? 'Image à gauche' : 'Image à droite'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              </>)}

              {tab === 'texte' && (<>
              {/* Eyebrow */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Texte d'accroche (eyebrow)</label>
                <input type="text" value={bannerEyebrow} onChange={(e) => setBannerEyebrow(e.target.value)} placeholder="ex. Nos services · Depuis 2015" style={inputStyle} />
              </div>

              {/* Titre */}
              <div style={{ marginBottom: 4 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Titre</label>
                <input type="text" value={bannerBlockTitle} onChange={(e) => setBannerBlockTitle(e.target.value)} placeholder="Titre principal" style={inputStyle} />
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                <select value={bannerBlockTitleStyle} onChange={(e) => setBannerBlockTitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 130 }}>
                  {SHARED_TITLE_STYLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <FontSizeInput value={bannerBlockTitleFontSize} onChange={setBannerBlockTitleFontSize} />
                <input type="color" value={bannerBlockTitleColor || "#1a1a18"} onChange={(e) => setBannerBlockTitleColor(e.target.value)} title="Couleur du titre" style={{ width: 40, height: 36, padding: 2, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} />
                {bannerBlockTitleColor && <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setBannerBlockTitleColor("")}>Effacer couleur</button>}
                {(['left', 'center', 'right'] as const).map(a => (
                  <button key={a} type="button" onClick={() => setBannerBlockTitleAlign(bannerBlockTitleAlign === a ? '' : a)} style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #e6e6e6', fontSize: 12, cursor: 'pointer', background: bannerBlockTitleAlign === a ? '#111' : '#fff', color: bannerBlockTitleAlign === a ? '#fff' : 'inherit' }}>{a === 'left' ? '←' : a === 'center' ? '↔' : '→'}</button>
                ))}
              </div>

              {/* Sous-titre */}
              <div style={{ marginBottom: 4 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Sous-titre</label>
                <input type="text" value={bannerBlockSubtitle} onChange={(e) => setBannerBlockSubtitle(e.target.value)} placeholder="Sous-titre descriptif" style={inputStyle} />
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                <select value={bannerBlockSubtitleStyle} onChange={(e) => setBannerBlockSubtitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 130 }}>
                  {[{ value: "p", label: "Paragraphe" }, { value: "h3", label: "Titre 3" }, { value: "h4", label: "Titre 4" }, { value: "h5", label: "Titre 5" }].map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <FontSizeInput value={bannerBlockSubtitleFontSize} onChange={setBannerBlockSubtitleFontSize} />
                <input type="color" value={bannerBlockSubtitleColor || "#6b7280"} onChange={(e) => setBannerBlockSubtitleColor(e.target.value)} title="Couleur du sous-titre" style={{ width: 40, height: 36, padding: 2, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} />
                {bannerBlockSubtitleColor && <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setBannerBlockSubtitleColor("")}>Effacer couleur</button>}
                {(['left', 'center', 'right'] as const).map(a => (
                  <button key={a} type="button" onClick={() => setBannerBlockSubtitleAlign(bannerBlockSubtitleAlign === a ? '' : a)} style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #e6e6e6', fontSize: 12, cursor: 'pointer', background: bannerBlockSubtitleAlign === a ? '#111' : '#fff', color: bannerBlockSubtitleAlign === a ? '#fff' : 'inherit' }}>{a === 'left' ? '←' : a === 'center' ? '↔' : '→'}</button>
                ))}
              </div>

              {/* Texte riche */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Texte riche (optionnel)</label>
                <div style={{ minHeight: 44, border: "1px solid #e6e6e6", borderRadius: 6, padding: 10, background: "#fff" }} dangerouslySetInnerHTML={{ __html: bannerHtml || "<p style='color:#999'>Aucun</p>" }} />
                <button type="button" className="btn-ghost" style={{ marginTop: 8 }} onClick={() => setEditingBannerHtml(true)}>Éditer le texte</button>
              </div>
              </>)}

              {tab === 'bouton' && (<>
              {/* CTA */}
              <div style={{ marginBottom: 4 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Bouton CTA (optionnel)</label>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input type="text" value={bannerCtaLabel} onChange={(e) => setBannerCtaLabel(e.target.value)} placeholder="Texte du bouton" style={{ ...inputStyle, flex: 1, minWidth: 120 }} />
                  <input type="text" value={bannerCtaHref} onChange={(e) => setBannerCtaHref(e.target.value)} placeholder="/lien ou https://…" style={{ ...inputStyle, flex: 1, minWidth: 120 }} />
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                {(['1', '2'] as const).map(s => (
                  <button key={s} type="button" onClick={() => setBannerCtaButtonStyle(s)} style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid #e6e6e6', fontSize: 13, cursor: 'pointer', background: bannerCtaButtonStyle === s ? '#111' : '#fff', color: bannerCtaButtonStyle === s ? '#fff' : 'inherit' }}>{s === '1' ? 'Style 1 (plein)' : 'Style 2 (contour)'}</button>
                ))}
              </div>
              </>)}

              {tab === 'style' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur de fond (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={bannerBgValue} onChange={(e) => setBannerBackgroundColor(e.target.value)} style={{ width: 48, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={bannerBackgroundColor} onChange={(e) => setBannerBackgroundColor(e.target.value)} placeholder="ou hex" style={{ ...inputStyle, width: 120 }} />
                  {bannerBackgroundColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setBannerBackgroundColor("")}>Effacer</button> : null}
                </div>
              </div>
              <RadiusInputs top={bannerRadiusTop} setTop={setBannerRadiusTop} bottom={bannerRadiusBottom} setBottom={setBannerRadiusBottom} />
              <PaddingInputs top={bannerPaddingTop} setTop={setBannerPaddingTop} bottom={bannerPaddingBottom} setBottom={setBannerPaddingBottom} />
              </>)}
            </>
          )}

          {blockKey === "home_stats" && (
            <>
              {tab === 'chiffres' && (<>
              {statItems.map((item, i) => {
                const statValue = item.value;
                const statLabel = item.label;
                return (
                <div key={i} style={{ marginBottom: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input type="text" placeholder="Valeur (ex. 10+)" value={statValue} onChange={(e) => setStatItems((prev) => prev.map((p, j) => (j === i ? { ...p, value: e.target.value } : p)))} style={{ ...inputStyle, width: 100 }} />
                  <input type="text" placeholder="Label (ex. ans d'expérience)" value={statLabel} onChange={(e) => setStatItems((prev) => prev.map((p, j) => (j === i ? { ...p, label: e.target.value } : p)))} style={{ ...inputStyle, flex: 1 }} />
                  <button type="button" className="btn-ghost" aria-label={`Supprimer le chiffre clé ${i + 1}`} onClick={() => setStatItems(prev => prev.filter((_, j) => j !== i))}>Supprimer</button>
                </div>
                );
              })}
              <button type="button" className="btn-ghost" onClick={() => setStatItems((prev) => [...prev, { value: "", label: "" }])}>+ Ajouter un chiffre</button>
              </>)}

              {tab === 'style' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur de fond (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={statsBgValue} onChange={(e) => setStatBackgroundColor(e.target.value)} style={{ width: 48, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={statBackgroundColor} onChange={(e) => setStatBackgroundColor(e.target.value)} placeholder="ou hex" style={{ ...inputStyle, width: 120 }} />
                  {statBackgroundColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setStatBackgroundColor("")}>Effacer</button> : null}
                </div>
              </div>
              <label style={{ display: "block", marginBottom: 12 }}>Couleur des textes <input aria-label="Couleur des textes des chiffres clés" type="color" value={/^#[0-9a-f]{6}$/i.test(statTextColor) ? statTextColor : "#202a2b"} onChange={e => setStatTextColor(e.target.value)} /> <button type="button" className="btn-ghost" onClick={() => setStatTextColor("")}>Réinitialiser</button></label>
              <RadiusInputs top={statsRadiusTop} setTop={setStatsRadiusTop} bottom={statsRadiusBottom} setBottom={setStatsRadiusBottom} />
              <PaddingInputs top={statsPaddingTop} setTop={setStatsPaddingTop} bottom={statsPaddingBottom} setBottom={setStatsPaddingBottom} />
              </>)}
            </>
          )}

          {blockKey === "home_portrait" && (
            <>
              {tab === 'bloc' && (<>
              <EyebrowField value={eyebrowText} onChange={setEyebrowText} hidden={eyebrowHidden} onHiddenChange={setEyebrowHidden} placeholder={EYEBROW_DEFAULTS[blockKey] || ""} />
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Titre du bloc</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="text" value={portraitBlockTitle} onChange={(e) => setPortraitBlockTitle(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 120 }} placeholder="Portrait" />
                  <select value={portraitBlockTitleStyle} onChange={(e) => setPortraitBlockTitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 120 }}>
                    {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <FontSizeInput value={portraitBlockTitleFontSize} onChange={setPortraitBlockTitleFontSize} />
                  <input type="color" value={portraitBlockTitleColor || "#1a1a18"} onChange={(e) => setPortraitBlockTitleColor(e.target.value)} style={{ width: 40, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} title="Couleur du titre" />
                  {portraitBlockTitleColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setPortraitBlockTitleColor("")}>↺</button> : null}
                  <AlignmentButtons value={portraitBlockTitleAlign} onChange={(v) => setPortraitBlockTitleAlign(v as any)} />
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Texte du bouton</label>
                <input type="text" value={portraitCtaLabel} onChange={(e) => setPortraitCtaLabel(e.target.value)} style={inputStyle} placeholder="Découvrir le portrait" />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Lien du bouton</label>
                <input type="text" value={portraitCtaHref} onChange={(e) => setPortraitCtaHref(e.target.value)} style={inputStyle} placeholder="/portrait" />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Style du bouton</label>
                <select value={portraitCtaButtonStyle} onChange={(e) => setPortraitCtaButtonStyle(e.target.value as "1" | "2")} style={inputStyle}>
                  <option value="1">Style 1</option>
                  <option value="2">Style 2</option>
                </select>
              </div>
              </>)}

              {tab === 'diaporama' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Vitesse de défilement</label>
                <input
                  type="number"
                  min={2}
                  max={30}
                  step={1}
                  value={Math.round(portraitCarouselSpeed / 1000)}
                  onChange={(e) => setPortraitCarouselSpeed(Math.max(2, Math.min(30, Number(e.target.value) || 5)) * 1000)}
                  style={{ ...inputStyle, width: 80 }}
                />
                <span style={{ fontSize: 12, color: "var(--muted)", marginLeft: 8 }}>secondes entre chaque slide</span>
              </div>
              <div style={{ marginBottom: 8, fontWeight: 600, fontSize: 14 }}>4 slides (Lifestyle, Studio, Entreprise, Couple)</div>
              {portraitSlides.map((slide, i) => {
                const slideTitleStyle = slide.titleStyle ?? "h3";
                const slideTitleFontSize = slide.titleFontSize ?? "";
                const slideHtmlContent = slide.text || "<p style='color:#999'>Aucun</p>";
                return (
                <div key={i} style={{ marginBottom: 20, padding: 12, border: "1px solid #eee", borderRadius: 8 }}>
                  <div style={{ marginBottom: 8 }}>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Slide {i + 1} — Titre</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
                      <input type="text" value={slide.title} onChange={(e) => setPortraitSlides((prev) => prev.map((s, j) => (j === i ? { ...s, title: e.target.value } : s)))} style={{ ...inputStyle, flex: 1, minWidth: 100 }} placeholder={DEFAULT_PORTRAIT_TITLES[i]} />
                      <select value={slideTitleStyle} onChange={(e) => setPortraitSlides((prev) => prev.map((s, j) => (j === i ? { ...s, titleStyle: e.target.value as TitleStyleKey } : s)))} style={{ ...inputStyle, width: 120 }}>
                        {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                      <FontSizeInput value={slideTitleFontSize} onChange={(v) => setPortraitSlides((prev) => prev.map((s, j) => (j === i ? { ...s, titleFontSize: v || undefined } : s)))} />
                    </div>
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Texte</label>
                    <div style={{ minHeight: 44, border: "1px solid #e6e6e6", borderRadius: 6, padding: 10, background: "#fff" }} dangerouslySetInnerHTML={{ __html: slideHtmlContent }} />
                    <button type="button" className="btn-ghost" style={{ marginTop: 4 }} onClick={() => setEditingSlideIndex(i)}>Éditer le texte</button>
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Lien du bouton "Découvrir les photos"</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
                      {(slide as any).linkExternal ? (
                        <input
                          type="url"
                          value={slide.href || ""}
                          onChange={(e) => setPortraitSlides((prev) => prev.map((s, j) => (j === i ? { ...s, href: e.target.value } : s)))}
                          placeholder="https://..."
                          style={{ ...inputStyle, flex: 1, minWidth: 200 }}
                        />
                      ) : (
                        <>
                          <select
                            value={(() => {
                              const normalized = (slide.href || "").replace(/\/$/, "");
                              const found = SITE_PAGES.find((page) => page.path === slide.href || (normalized && normalized === page.path));
                              return found?.path ?? "";
                            })()}
                            onChange={(e) => setPortraitSlides((prev) => prev.map((s, j) => (j === i ? { ...s, href: e.target.value } : s)))}
                            style={{ ...inputStyle, minWidth: 180 }}
                          >
                            <option value="">Choisir une page...</option>
                            {(Array.from(new Set(SITE_PAGES.map((page) => page.group).filter(Boolean))) as string[]).map((group) => (
                              <optgroup key={group} label={group}>
                                {SITE_PAGES.filter((page) => page.group === group).map((page) => (
                                  <option key={page.path} value={page.path}>{page.label}</option>
                                ))}
                              </optgroup>
                            ))}
                            {SITE_PAGES.filter((page) => !page.group).map((page) => (
                              <option key={page.path} value={page.path}>{page.label}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={slide.href || ""}
                            onChange={(e) => setPortraitSlides((prev) => prev.map((s, j) => (j === i ? { ...s, href: e.target.value } : s)))}
                            placeholder="ou saisir un chemin"
                            style={{ ...inputStyle, flex: 1, minWidth: 120 }}
                          />
                        </>
                      )}
                      <select
                        value={(slide as any).linkExternal ? "external" : "internal"}
                        onChange={(e) => setPortraitSlides((prev) => prev.map((s, j) => (j === i ? { ...s, linkExternal: e.target.value === "external" } : s)))}
                        style={{ ...inputStyle, width: 140, fontSize: 13 }}
                      >
                        <option value="internal">Interne</option>
                        <option value="external">Externe</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Photo principale</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
                      {slide.image?.url ? <img src={slide.image.url} alt="" style={{ width: 80, height: 60, objectFit: "cover", borderRadius: 6 }} /> : null}
                      <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPortraitSlideImage(f, i); }} disabled={uploadingPortraitIndex === i} />
                      {uploadingPortraitIndex === i ? <span style={{ fontSize: 12, color: "var(--muted)" }}>Upload…</span> : null}
                    </div>
                    {slide.image?.url ? (
                      <div style={{ marginTop: 6 }}>
                        <span style={{ fontSize: 11, color: "var(--muted)" }}>Point de focus : cliquer sur l'aperçu</span>
                        <div style={{ position: "relative", display: "inline-block", marginTop: 4 }}>
                          <img
                            src={slide.image.url}
                            alt=""
                            style={{ width: 160, height: 120, objectFit: "cover", objectPosition: slide.image.focus ? `${slide.image.focus.x}% ${slide.image.focus.y}%` : "50% 50%", borderRadius: 6, cursor: "crosshair" }}
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              const x = Math.min(100, Math.max(0, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
                              const y = Math.min(100, Math.max(0, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
                              setPortraitSlides((prev) => prev.map((s, j) => (j === i && s.image ? { ...s, image: { ...s.image, focus: { x, y } } } : s)));
                            }}
                          />
                          {slide.image.focus ? (
                            <div style={{ position: "absolute", left: `calc(${slide.image.focus.x}% - 6px)`, top: `calc(${slide.image.focus.y}% - 6px)`, width: 12, height: 12, background: "#fff", border: "2px solid #111", borderRadius: 999, pointerEvents: "none" }} />
                          ) : null}
                        </div>
                        {slide.image.focus ? <span style={{ fontSize: 11, color: "var(--muted)", marginLeft: 8 }}>x: {slide.image.focus.x} / y: {slide.image.focus.y}</span> : null}
                      </div>
                    ) : null}
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Photo 2 (secondaire, superposée)</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
                      {slide.image2?.url ? <img src={slide.image2.url} alt="" style={{ width: 80, height: 60, objectFit: "cover", borderRadius: 6 }} /> : null}
                      <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPortraitSlideImage2(f, i); }} disabled={uploadingPortrait2Index === i} />
                      {uploadingPortrait2Index === i ? <span style={{ fontSize: 12, color: "var(--muted)" }}>Upload…</span> : null}
                      {slide.image2?.url ? (
                        <button type="button" onClick={() => setPortraitSlides((prev) => prev.map((s, j) => (j === i ? { ...s, image2: null } : s)))} style={{ fontSize: 12, padding: "4px 8px" }}>
                          Suppr.
                        </button>
                      ) : null}
                    </div>
                    {slide.image2?.url ? (
                      <div style={{ marginTop: 6 }}>
                        <span style={{ fontSize: 11, color: "var(--muted)" }}>Point de focus : cliquer sur l'aperçu</span>
                        <div style={{ position: "relative", display: "inline-block", marginTop: 4 }}>
                          <img
                            src={slide.image2.url}
                            alt=""
                            style={{ width: 160, height: 120, objectFit: "cover", objectPosition: slide.image2.focus ? `${slide.image2.focus.x}% ${slide.image2.focus.y}%` : "50% 50%", borderRadius: 6, cursor: "crosshair" }}
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              const x = Math.min(100, Math.max(0, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
                              const y = Math.min(100, Math.max(0, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
                              setPortraitSlides((prev) => prev.map((s, j) => (j === i && s.image2 ? { ...s, image2: { ...s.image2, focus: { x, y } } } : s)));
                            }}
                          />
                          {slide.image2.focus ? (
                            <div style={{ position: "absolute", left: `calc(${slide.image2.focus.x}% - 6px)`, top: `calc(${slide.image2.focus.y}% - 6px)`, width: 12, height: 12, background: "#fff", border: "2px solid #111", borderRadius: 999, pointerEvents: "none" }} />
                          ) : null}
                        </div>
                        {slide.image2.focus ? <span style={{ fontSize: 11, color: "var(--muted)", marginLeft: 8 }}>x: {slide.image2.focus.x} / y: {slide.image2.focus.y}</span> : null}
                      </div>
                    ) : null}
                  </div>
                </div>
                );
              })}
              </>)}

              {tab === 'style' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur de fond (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={portraitBgValue} onChange={(e) => setPortraitBackgroundColor(e.target.value)} style={{ width: 48, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={portraitBackgroundColor} onChange={(e) => setPortraitBackgroundColor(e.target.value)} placeholder="ou hex" style={{ ...inputStyle, width: 120 }} />
                  {portraitBackgroundColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setPortraitBackgroundColor("")}>Effacer</button> : null}
                </div>
              </div>
              <RadiusInputs top={portraitRadiusTop} setTop={setPortraitRadiusTop} bottom={portraitRadiusBottom} setBottom={setPortraitRadiusBottom} />
              <PaddingInputs top={portraitPaddingTop} setTop={setPortraitPaddingTop} bottom={portraitPaddingBottom} setBottom={setPortraitPaddingBottom} />
              </>)}
            </>
          )}

          {blockKey === "home_cadreur" && (
            <>
              {tab === 'contenu' && (<>
              <EyebrowField value={eyebrowText} onChange={setEyebrowText} hidden={eyebrowHidden} onHiddenChange={setEyebrowHidden} placeholder={EYEBROW_DEFAULTS[blockKey] || ""} />
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Titre</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="text" value={cadreurTitle} onChange={(e) => setCadreurTitle(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 120 }} />
                  <select value={cadreurTitleStyle} onChange={(e) => setCadreurTitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 120 }}>
                    {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <FontSizeInput value={cadreurTitleFontSize} onChange={setCadreurTitleFontSize} />
                  <input type="color" value={cadreurTitleColor || "#1a1a18"} onChange={(e) => setCadreurTitleColor(e.target.value)} style={{ width: 40, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} title="Couleur du titre" />
                  {cadreurTitleColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setCadreurTitleColor("")}>↺</button> : null}
                  <AlignmentButtons value={cadreurTitleAlign} onChange={(v) => setCadreurTitleAlign(v as any)} />
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Texte</label>
                <div style={{ minHeight: 44, border: "1px solid #e6e6e6", borderRadius: 6, padding: 10, background: "#fff" }} dangerouslySetInnerHTML={{ __html: cadreurHtmlContent }} />
                <button type="button" className="btn-ghost" style={{ marginTop: 8 }} onClick={() => setEditingCadreurHtml(true)}>Éditer le texte</button>
              </div>
              
              </>)}

              {tab === 'points' && <>
                <p style={{ fontSize: 13, color: 'var(--muted)' }}>Points forts affich?s en colonnes sous l?introduction.</p>
                {cadreurFeatures.map((feature, index) => <fieldset key={index} style={{ border: '1px solid #ddd', padding: 16, marginBottom: 16 }}>
                  <legend>Point fort {index + 1}</legend>
                  <label style={{ display: 'block', marginBottom: 10 }}>Ic?ne
                    <select value={feature.icon} onChange={e => setCadreurFeatures(items => items.map((item, i) => i === index ? { ...item, icon: e.target.value as CadreurFeature['icon'] } : item))} style={inputStyle}>
                      <option value="film">Film / captation</option><option value="team">?quipe</option><option value="camera">Cam?ra / mat?riel</option>
                    </select>
                  </label>
                  <label style={{ display: 'block', marginBottom: 10 }}>Titre
                    <input value={feature.title} onChange={e => setCadreurFeatures(items => items.map((item, i) => i === index ? { ...item, title: e.target.value } : item))} style={{ ...inputStyle, width: '100%' }} />
                  </label>
                  <label style={{ display: 'block', marginBottom: 10 }}>Description
                    <textarea value={feature.text} onChange={e => setCadreurFeatures(items => items.map((item, i) => i === index ? { ...item, text: e.target.value } : item))} rows={3} style={{ ...inputStyle, width: '100%' }} />
                  </label>
                  <button type="button" className="btn-ghost" onClick={() => setCadreurFeatures(items => items.filter((_, i) => i !== index))}>Retirer ce point fort</button>
                </fieldset>)}
                <button type="button" className="btn-ghost" onClick={() => setCadreurFeatures(items => [...items, { icon: 'film', title: '', text: '' }])}>+ Ajouter un point fort</button>
              </>}

              {tab === 'image' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Image (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
                  {cadreurImage?.url ? <img src={cadreurImage.url} alt="" style={{ width: 120, height: 90, objectFit: "cover", borderRadius: 6 }} /> : null}
                  <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadBlockImage(f, "cadreur"); }} />
                </div>
                {cadreurImage?.url ? (
                  <div style={{ marginTop: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--muted)" }}>Point de focus : cliquer sur l'aperçu</span>
                    <div style={{ position: "relative", display: "inline-block", marginTop: 4 }}>
                      <img
                        src={cadreurImage.url}
                        alt=""
                        style={{ width: 200, height: 150, objectFit: "cover", objectPosition: cadreurImage.focus ? `${cadreurImage.focus.x}% ${cadreurImage.focus.y}%` : "50% 50%", borderRadius: 6, cursor: "crosshair" }}
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const x = Math.min(100, Math.max(0, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
                          const y = Math.min(100, Math.max(0, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
                          setCadreurImage((prev) => (prev ? { ...prev, focus: { x, y } } : null));
                        }}
                      />
                      {cadreurImage.focus ? (
                        <div style={{ position: "absolute", left: `calc(${cadreurImage.focus.x}% - 6px)`, top: `calc(${cadreurImage.focus.y}% - 6px)`, width: 12, height: 12, background: "#fff", border: "2px solid #111", borderRadius: 999, pointerEvents: "none" }} />
                      ) : null}
                    </div>
                    {cadreurImage.focus ? <span style={{ fontSize: 11, color: "var(--muted)", marginLeft: 8 }}>x: {cadreurImage.focus.x} / y: {cadreurImage.focus.y}</span> : null}
                  </div>
                ) : null}
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Ratio de l'image</label>
                <select value={cadreurImageRatio} onChange={(e) => setCadreurImageRatio(e.target.value as AnimationImageRatio)} style={{ ...inputStyle, width: 160 }}>
                  <option value="4:1">4:1 (panoramique)</option>
                  <option value="21:9">21:9 (cinéma)</option>
                  <option value="16:9">16:9 (standard)</option>
                  <option value="4:3">4:3 (photo)</option>
                  <option value="3:2">3:2</option>
                  <option value="4:5">4:5 (portrait)</option>
                  <option value="1:1">1:1 (carré)</option>
                </select>
              </div>
              </>)}

              {tab === 'videos' && (<>
              {/* ----- Projets vidéos mis en avant ----- */}
              <div style={{ marginBottom: 12, fontWeight: 600, fontSize: 14 }}>Vidéos projets mis en avant (jusqu'à 3)</div>

              {/* Titre de la section vidéos */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 4 }}>Titre au-dessus des vidéos</label>
                <input
                  type="text"
                  value={cadreurVideosSectionTitle}
                  onChange={(e) => setCadreurVideosSectionTitle(e.target.value)}
                  placeholder="Ex : Mes projets vidéo"
                  style={{ width: "100%", padding: "6px 10px", borderRadius: 6, border: "1px solid #ccc", fontSize: 14 }}
                />
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Style :</span>
                  <select value={cadreurVideosSectionTitleStyle} onChange={(e) => setCadreurVideosSectionTitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 220, marginTop: 0 }}>
                    {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Alignement :</span>
                  {(["left", "center", "right"] as const).map((al) => (
                    <label key={al} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, cursor: "pointer" }}>
                      <input type="radio" name="cadreur-vst-align" checked={cadreurVideosSectionTitleAlign === al} onChange={() => setCadreurVideosSectionTitleAlign(al)} />
                      {al === "left" ? "Gauche" : al === "center" ? "Centre" : "Droite"}
                    </label>
                  ))}
                </div>
              </div>

              {cadreurVideos.map((vid, i) => (
                <div key={i} style={{ marginBottom: 16, padding: 12, border: "1px solid #eee", borderRadius: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Vidéo {i + 1}</span>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={vid.visible ?? false}
                        onChange={(e) => setCadreurVideos((prev) => prev.map((v, j) => (j === i ? { ...v, visible: e.target.checked } : v)))}
                      />
                      Afficher
                    </label>
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Lien YouTube ou LinkedIn</label>
                    <input
                      type="text"
                      value={vid.url}
                      onChange={(e) => setCadreurVideos((prev) => prev.map((v, j) => (j === i ? { ...v, url: e.target.value } : v)))}
                      placeholder="https://www.youtube.com/watch?v=..."
                      style={{ ...inputStyle, marginTop: 4 }}
                    />
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Titre</label>
                    <input
                      type="text"
                      value={vid.title ?? ""}
                      onChange={(e) => setCadreurVideos((prev) => prev.map((v, j) => (j === i ? { ...v, title: e.target.value } : v)))}
                      placeholder="Nom du projet"
                      style={{ ...inputStyle, marginTop: 4 }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: "var(--muted)" }}>Description</label>
                    <textarea
                      value={vid.description ?? ""}
                      onChange={(e) => setCadreurVideos((prev) => prev.map((v, j) => (j === i ? { ...v, description: e.target.value } : v)))}
                      placeholder="Brève description du projet"
                      rows={2}
                      style={{ ...inputStyle, marginTop: 4, resize: "vertical" }}
                    />
                  </div>
                </div>
              ))}

              {/* ----- Style des vidéos ----- */}
              <div style={{ marginTop: 8, marginBottom: 12, fontWeight: 600, fontSize: 14, borderTop: "1px solid #eee", paddingTop: 16 }}>Style des vidéos</div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 12, color: "var(--muted)" }}>Arrondi (px)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={cadreurVideoSettings.borderRadius ?? 12}
                    onChange={(e) => setCadreurVideoSettings((prev) => ({ ...prev, borderRadius: Math.max(0, Math.min(50, Number(e.target.value) || 0)) }))}
                    style={{ ...inputStyle, width: 72, marginTop: 4 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "var(--muted)" }}>Ombre</label>
                  <select
                    value={cadreurVideoSettings.shadow ?? "medium"}
                    onChange={(e) => setCadreurVideoSettings((prev) => ({ ...prev, shadow: e.target.value as any }))}
                    style={{ ...inputStyle, width: 100, marginTop: 4 }}
                  >
                    <option value="none">Aucune</option>
                    <option value="light">Légère</option>
                    <option value="medium">Moyenne</option>
                    <option value="heavy">Forte</option>
                  </select>
                </div>
                <div style={{ display: "flex", alignItems: "end", paddingBottom: 2 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={cadreurVideoSettings.glossy ?? false}
                      onChange={(e) => setCadreurVideoSettings((prev) => ({ ...prev, glossy: e.target.checked }))}
                    />
                    Glossy
                  </label>
                </div>
              </div>
              </>)}

              {tab === 'style' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur de fond (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={cadreurBgValue} onChange={(e) => setCadreurBackgroundColor(e.target.value)} style={{ width: 48, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={cadreurBackgroundColor} onChange={(e) => setCadreurBackgroundColor(e.target.value)} placeholder="ou hex" style={{ ...inputStyle, width: 120 }} />
                  {cadreurBackgroundColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setCadreurBackgroundColor("")}>Effacer</button> : null}
                </div>
              </div>
              <RadiusInputs top={cadreurRadiusTop} setTop={setCadreurRadiusTop} bottom={cadreurRadiusBottom} setBottom={setCadreurRadiusBottom} />
              <PaddingInputs top={cadreurPaddingTop} setTop={setCadreurPaddingTop} bottom={cadreurPaddingBottom} setBottom={setCadreurPaddingBottom} />
              </>)}
            </>
          )}

          {blockKey === "home_animation" && (
            <>
              {tab === 'contenu' && (<>
              <EyebrowField value={eyebrowText} onChange={setEyebrowText} hidden={eyebrowHidden} onHiddenChange={setEyebrowHidden} placeholder={EYEBROW_DEFAULTS[blockKey] || ""} />
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Titre du bloc</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="text" value={animationBlockTitle} onChange={(e) => setAnimationBlockTitle(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 120 }} placeholder="Animation" />
                  <select value={animationBlockTitleStyle} onChange={(e) => setAnimationBlockTitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 120 }}>
                    {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <FontSizeInput value={animationBlockTitleFontSize} onChange={setAnimationBlockTitleFontSize} />
                  <input type="color" value={animationBlockTitleColor || "#1a1a18"} onChange={(e) => setAnimationBlockTitleColor(e.target.value)} style={{ width: 40, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} title="Couleur du titre" />
                  {animationBlockTitleColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setAnimationBlockTitleColor("")}>↺</button> : null}
                  <AlignmentButtons value={animationBlockTitleAlign} onChange={(v) => setAnimationBlockTitleAlign(v as any)} />
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Sous-texte du bloc</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="text" value={animationBlockSubtitle} onChange={(e) => setAnimationBlockSubtitle(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 120 }} placeholder="De l'idée au rendu final…" />
                  <select value={animationBlockSubtitleStyle} onChange={(e) => setAnimationBlockSubtitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 120 }}>
                    {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <FontSizeInput value={animationBlockSubtitleFontSize} onChange={setAnimationBlockSubtitleFontSize} />
                  <input type="color" value={animationBlockSubtitleColor || "#1a1a18"} onChange={(e) => setAnimationBlockSubtitleColor(e.target.value)} style={{ width: 40, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} title="Couleur du sous-titre" />
                  {animationBlockSubtitleColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setAnimationBlockSubtitleColor("")}>↺</button> : null}
                  <AlignmentButtons value={animationBlockSubtitleAlign} onChange={(v) => setAnimationBlockSubtitleAlign(v as any)} />
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Texte riche (sous le sous-titre)</label>
                <div style={{ minHeight: 44, border: "1px solid #e6e6e6", borderRadius: 6, padding: 10, background: "#fff" }} dangerouslySetInnerHTML={{ __html: animationHtml || "<p style='color:#999'>Aucun</p>" }} />
                <button type="button" className="btn-ghost" style={{ marginTop: 8 }} onClick={() => setEditingAnimationHtml(true)}>Éditer le texte</button>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Style des boutons de navigation</label>
                <select value={animationCtaButtonStyle} onChange={(e) => setAnimationCtaButtonStyle(e.target.value as "" | "1" | "2")} style={inputStyle}>
                  <option value="">Style 1 (défaut)</option>
                  <option value="1">Style 1</option>
                  <option value="2">Style 2</option>
                </select>
              </div>
              </>)}

              {tab === 'image' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Bannière / image d'accroche (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
                  {animationImage?.url ? <img src={animationImage.url} alt="" style={{ width: 200, height: 120, objectFit: "cover", borderRadius: 8 }} /> : null}
                  <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadAnimationBanner(f); }} disabled={uploadingAnimationImage} />
                  {uploadingAnimationImage ? <span style={{ fontSize: 12, color: "var(--muted)" }}>Upload…</span> : null}
                  {animationImage?.url ? <button type="button" className="btn-ghost" style={{ fontSize: 12, color: "#c00" }} onClick={() => setAnimationImage(null)}>Supprimer l'image</button> : null}
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Ratio de l'image</label>
                <select value={animationImageRatio} onChange={(e) => setAnimationImageRatio(e.target.value as AnimationImageRatio)} style={{ ...inputStyle, width: 160 }}>
                  <option value="4:1">4:1 (panoramique)</option>
                  <option value="21:9">21:9 (cinéma)</option>
                  <option value="16:9">16:9 (standard)</option>
                  <option value="4:3">4:3 (photo)</option>
                  <option value="3:2">3:2</option>
                  <option value="4:5">4:5 (portrait)</option>
                  <option value="1:1">1:1 (carré)</option>
                </select>
              </div>
              </>)}

              {tab === 'style' && (<>
              
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur de fond de la section (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    type="color"
                    value={animationBgComputed}
                    onChange={(e) => setAnimationBackgroundColor(e.target.value)}
                    style={{ width: 48, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6 }}
                  />
                  <input type="text" value={animationBackgroundColor} onChange={(e) => setAnimationBackgroundColor(e.target.value)} placeholder="hex 6 caractères (ex. #0f0f12)" style={{ ...inputStyle, width: 140 }} />
                  {animationBackgroundColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setAnimationBackgroundColor("")}>Effacer</button> : null}
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur de fond du bloc de contenu (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="color" value={animationContentBgColor || "#1c1c1a"} onChange={(e) => setAnimationContentBgColor(e.target.value)} style={{ width: 48, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={animationContentBgColor} onChange={(e) => setAnimationContentBgColor(e.target.value)} placeholder="hex (ex. #1c1c1a)" style={{ ...inputStyle, width: 140 }} />
                  {animationContentBgColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setAnimationContentBgColor("")}>Effacer</button> : null}
                </div>
              </div>
              <RadiusInputs top={animationRadiusTop} setTop={setAnimationRadiusTop} bottom={animationRadiusBottom} setBottom={setAnimationRadiusBottom} />
              <PaddingInputs top={animationPaddingTop} setTop={setAnimationPaddingTop} bottom={animationPaddingBottom} setBottom={setAnimationPaddingBottom} />
              </>)}
            </>
          )}

          {blockKey === "home_quote" && (
            <>
              {tab === 'citations' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Vitesse de défilement</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  value={Math.round(quoteCarouselSpeed / 1000)}
                  onChange={(e) => setQuoteCarouselSpeed(Math.max(1, Math.min(60, Number(e.target.value) || 5)) * 1000)}
                  style={{ ...inputStyle, width: 80 }}
                />
                <span style={{ fontSize: 12, color: "var(--muted)", marginLeft: 8 }}>s (plus petit = défilement plus rapide, durée d'un cycle)</span>
              </div>
              <div style={{ marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label style={{ fontSize: 13, color: "var(--muted)" }}>Citations (min. 3)</label>
                <button type="button" className="btn-ghost" onClick={() => setQuoteItems((prev) => [...prev, { text: "", author: "", role: "", authorStyle: "p", roleStyle: "p" }])}>+ Ajouter une citation</button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {quoteItems.map((q, i) => {
                  const qAuthorStyle = q.authorStyle ?? "p";
                  const qRoleStyle = q.roleStyle ?? "p";
                  const qText = q.text;
                  const qAuthor = q.author;
                  const qRole = q.role ?? "";
                  return (
                  <div key={i} style={{ border: "1px solid #e6e6e6", borderRadius: 8, padding: 12, background: "#fafafa" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>Citation {i + 1}</span>
                      {quoteItems.length > 3 && (
                        <button type="button" className="btn-ghost" style={{ fontSize: 12, color: "#c00" }} onClick={() => setQuoteItems((prev) => prev.filter((_, j) => j !== i))}>Supprimer</button>
                      )}
                    </div>
                    <div style={{ marginBottom: 8 }}>
                      <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>Texte</label>
                      <textarea value={qText} onChange={(e) => setQuoteItems((prev) => prev.map((item, j) => (j === i ? { ...item, text: e.target.value } : item)))} style={{ ...inputStyle, minHeight: 60, width: "100%" }} rows={2} />
                    </div>
                    <div style={{ marginBottom: 8 }}>
                      <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>Auteur</label>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <input type="text" value={qAuthor} onChange={(e) => setQuoteItems((prev) => prev.map((item, j) => (j === i ? { ...item, author: e.target.value } : item)))} style={{ ...inputStyle, flex: 1 }} />
                        <select value={qAuthorStyle} onChange={(e) => setQuoteItems((prev) => prev.map((item, j) => (j === i ? { ...item, authorStyle: e.target.value as TitleStyleKey } : item)))} style={{ ...inputStyle, width: 100 }}>
                          {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>Rôle (optionnel)</label>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <input type="text" value={qRole} onChange={(e) => setQuoteItems((prev) => prev.map((item, j) => (j === i ? { ...item, role: e.target.value } : item)))} style={{ ...inputStyle, flex: 1 }} />
                        <select value={qRoleStyle} onChange={(e) => setQuoteItems((prev) => prev.map((item, j) => (j === i ? { ...item, roleStyle: e.target.value as TitleStyleKey } : item)))} style={{ ...inputStyle, width: 100 }}>
                          {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
              </>)}

              {tab === 'titre' && (<>
              <EyebrowField value={quoteBlockTitle} onChange={setQuoteBlockTitle} hidden={eyebrowHidden} onHiddenChange={setEyebrowHidden} placeholder="Témoignages" />
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Sous-titre (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="text" value={quoteBlockSubtitle} onChange={(e) => setQuoteBlockSubtitle(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 120 }} placeholder="Sous-titre (optionnel)" />
                  <select value={quoteBlockSubtitleStyle} onChange={(e) => setQuoteBlockSubtitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 120 }}>
                    {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <FontSizeInput value={quoteBlockSubtitleFontSize} onChange={setQuoteBlockSubtitleFontSize} />
                  <input type="color" value={quoteBlockSubtitleColor || "#6b7280"} onChange={(e) => setQuoteBlockSubtitleColor(e.target.value)} style={{ width: 40, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} title="Couleur du sous-titre" />
                  {quoteBlockSubtitleColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setQuoteBlockSubtitleColor("")}>↺</button> : null}
                  <AlignmentButtons value={quoteSubtitleAlign} onChange={(v) => setQuoteSubtitleAlign(v as any)} />
                </div>
              </div>
              
              </>)}

              {tab === 'style' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur de fond (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={quoteBgValue} onChange={(e) => setQuoteBackgroundColor(e.target.value)} style={{ width: 48, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={quoteBackgroundColor} onChange={(e) => setQuoteBackgroundColor(e.target.value)} placeholder="ou hex" style={{ ...inputStyle, width: 120 }} />
                  {quoteBackgroundColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setQuoteBackgroundColor("")}>Effacer</button> : null}
                </div>
              </div>
              <div style={{ marginBottom: 4 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Style des cartes témoignages</label>
              </div>
              <div style={{ marginBottom: 10 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Fond des cartes</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={/^#[0-9a-f]{6}$/i.test(quoteCardBackground) ? quoteCardBackground : "#192425"} onChange={(e) => setQuoteCardBackground(e.target.value)} style={{ width: 40, height: 32, padding: 2, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={quoteCardBackground} onChange={(e) => setQuoteCardBackground(e.target.value)} placeholder="hex / transparent" style={{ ...inputStyle, width: 140 }} />
                  {quoteCardBackground ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setQuoteCardBackground("")}>Effacer</button> : null}
                </div>
              </div>
              <div style={{ marginBottom: 10 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Bordure haute des cartes</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={/^#[0-9a-f]{6}$/i.test(quoteCardBorderColor) ? quoteCardBorderColor : "#192425"} onChange={(e) => setQuoteCardBorderColor(e.target.value)} style={{ width: 40, height: 32, padding: 2, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={quoteCardBorderColor} onChange={(e) => setQuoteCardBorderColor(e.target.value)} placeholder="hex" style={{ ...inputStyle, width: 140 }} />
                  {quoteCardBorderColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setQuoteCardBorderColor("")}>Effacer</button> : null}
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur du texte des cartes</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={/^#[0-9a-f]{6}$/i.test(quoteCardTextColor) ? quoteCardTextColor : "#f5f3ef"} onChange={(e) => setQuoteCardTextColor(e.target.value)} style={{ width: 40, height: 32, padding: 2, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={quoteCardTextColor} onChange={(e) => setQuoteCardTextColor(e.target.value)} placeholder="hex" style={{ ...inputStyle, width: 140 }} />
                  {quoteCardTextColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setQuoteCardTextColor("")}>Effacer</button> : null}
                </div>
              </div>
              <RadiusInputs top={quoteRadiusTop} setTop={setQuoteRadiusTop} bottom={quoteRadiusBottom} setBottom={setQuoteRadiusBottom} />
              <PaddingInputs top={quotePaddingTop} setTop={setQuotePaddingTop} bottom={quotePaddingBottom} setBottom={setQuotePaddingBottom} />
              </>)}
            </>
          )}

          {blockKey === "home_cta" && (
            <>
              {tab === 'contenu' && (<>
              <EyebrowField value={eyebrowText} onChange={setEyebrowText} hidden={eyebrowHidden} onHiddenChange={setEyebrowHidden} placeholder={EYEBROW_DEFAULTS[blockKey] || ""} />
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Titre</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="text" value={ctaTitle} onChange={(e) => setCtaTitle(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 120 }} />
                  <select value={ctaTitleStyle} onChange={(e) => setCtaTitleStyle(e.target.value as TitleStyleKey)} style={{ ...inputStyle, width: 120 }}>
                    {TITLE_STYLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <FontSizeInput value={ctaTitleFontSize} onChange={setCtaTitleFontSize} />
                  <input type="color" value={ctaTitleColor || "#1a1a18"} onChange={(e) => setCtaTitleColor(e.target.value)} style={{ width: 40, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6, cursor: "pointer" }} title="Couleur du titre" />
                  {ctaTitleColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setCtaTitleColor("")}>↺</button> : null}
                  <AlignmentButtons value={ctaTitleAlign} onChange={(v) => setCtaTitleAlign(v as any)} />
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Texte du bouton</label>
                <input type="text" value={ctaButtonLabel} onChange={(e) => setCtaButtonLabel(e.target.value)} style={inputStyle} />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Lien du bouton</label>
                <input type="text" value={ctaButtonHref} onChange={(e) => setCtaButtonHref(e.target.value)} style={inputStyle} placeholder="/contact" />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Style du bouton</label>
                <select value={ctaButtonStyle} onChange={(e) => setCtaButtonStyle(e.target.value as "1" | "2")} style={inputStyle}>
                  <option value="1">Style 1</option>
                  <option value="2">Style 2</option>
                </select>
              </div>
              </>)}

              {tab === 'style' && (<>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>Couleur de fond (optionnel)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={ctaBgValue} onChange={(e) => setCtaBackgroundColor(e.target.value)} style={{ width: 48, height: 32, padding: 0, border: "1px solid #e6e6e6", borderRadius: 6 }} />
                  <input type="text" value={ctaBackgroundColor} onChange={(e) => setCtaBackgroundColor(e.target.value)} placeholder="ou hex" style={{ ...inputStyle, width: 120 }} />
                  {ctaBackgroundColor ? <button type="button" className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setCtaBackgroundColor("")}>Effacer</button> : null}
                </div>
              </div>
              <RadiusInputs top={ctaRadiusTop} setTop={setCtaRadiusTop} bottom={ctaRadiusBottom} setBottom={setCtaRadiusBottom} />
              <PaddingInputs top={ctaPaddingTop} setTop={setCtaPaddingTop} bottom={ctaPaddingBottom} setBottom={setCtaPaddingBottom} />
              </>)}
            </>
          )}

          {error && <div style={{ color: "crimson", marginBottom: 8 }}>{error}</div>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 20 }}>
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>Annuler</button>
            <button type="button" className="btn-primary" onClick={save} disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</button>
          </div>
        </div>
      </div>

      {editingIntroTitleHtml && blockKey === "home_intro" && (
        <RichTextModal title="Grand titre" initial={introTitleHtml || introTitle} onClose={() => setEditingIntroTitleHtml(false)} onSave={(h) => { setIntroTitleHtml(h); setIntroTitle(""); setEditingIntroTitleHtml(false); }} />
      )}
      {editingHtml && blockKey === "home_intro" && (
        <RichTextModal title="Description (colonne gauche)" initial={introHtml} onClose={() => setEditingHtml(false)} onSave={(h) => { setIntroHtml(h); setEditingHtml(false); }} />
      )}
      {editingIntroServicesHtml && blockKey === "home_intro" && (
        <RichTextModal title="Services (colonne droite)" initial={introServicesHtml} onClose={() => setEditingIntroServicesHtml(false)} onSave={(h) => { setIntroServicesHtml(h); setEditingIntroServicesHtml(false); }} />
      )}
      {editingBannerHtml && blockKey === "home_banner" && (
        <RichTextModal title="Texte bannière" initial={bannerHtml} onClose={() => setEditingBannerHtml(false)} onSave={(h) => { setBannerHtml(h); setEditingBannerHtml(false); }} editorBackground={bannerBackgroundColor || undefined} />
      )}
      {editingSlideIndex !== null && blockKey === "home_portrait" && portraitSlides[editingSlideIndex] && (
        <RichTextModal
          title={`Texte — ${portraitSlides[editingSlideIndex].title || "Slide"}`}
          initial={portraitSlides[editingSlideIndex].text}
          onClose={() => setEditingSlideIndex(null)}
          onSave={(h) => {
            setPortraitSlides((prev) => prev.map((s, j) => (j === editingSlideIndex ? { ...s, text: h } : s)));
            setEditingSlideIndex(null);
          }}
        />
      )}
      {editingCadreurHtml && blockKey === "home_cadreur" && (
        <RichTextModal title="Texte Cadreur" initial={cadreurHtml} onClose={() => setEditingCadreurHtml(false)} onSave={(h) => { setCadreurHtml(h); setEditingCadreurHtml(false); }} />
      )}
      {editingAnimationHtml && blockKey === "home_animation" && (
        <RichTextModal title="Texte Animation" initial={animationHtml} onClose={() => setEditingAnimationHtml(false)} onSave={(h) => { setAnimationHtml(hasRichTextContent(h) ? h : ""); setEditingAnimationHtml(false); }} />
      )}
    </>
  );
}
