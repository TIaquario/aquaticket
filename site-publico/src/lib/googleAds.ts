declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export interface GoogleAdsRuntimeConfig {
  enabled: boolean;
  adsId: string;
  conversionLabelPurchase: string;
  conversionLabelBeginCheckout: string;
  debug: boolean;
}

const ENV_CONFIG: GoogleAdsRuntimeConfig = {
  enabled: false,
  adsId: String(import.meta.env.VITE_GOOGLE_ADS_ID || '').trim(),
  conversionLabelPurchase: String(import.meta.env.VITE_GOOGLE_ADS_CONVERSION_LABEL_PURCHASE || '').trim(),
  conversionLabelBeginCheckout: String(import.meta.env.VITE_GOOGLE_ADS_CONVERSION_LABEL_BEGIN_CHECKOUT || '').trim(),
  debug: ['1', 'true', 'yes', 'on'].includes(String(import.meta.env.VITE_GOOGLE_ADS_DEBUG || '').trim().toLowerCase()),
};

let runtimeConfig: GoogleAdsRuntimeConfig = { ...ENV_CONFIG };
let initialized = false;

const debugLog = (event: string, payload?: unknown): void => {
  if (!runtimeConfig.debug) return;
  console.info('[GoogleAds]', event, payload ?? '');
};

const canRun = (): boolean => {
  return Boolean(runtimeConfig.enabled) && runtimeConfig.adsId.startsWith('AW-');
};

export const configureGoogleAds = (incoming?: Partial<GoogleAdsRuntimeConfig>): void => {
  const merged: GoogleAdsRuntimeConfig = {
    enabled: Boolean(incoming?.enabled ?? ENV_CONFIG.enabled),
    adsId: String(incoming?.adsId ?? ENV_CONFIG.adsId).trim(),
    conversionLabelPurchase: String(incoming?.conversionLabelPurchase ?? ENV_CONFIG.conversionLabelPurchase).trim(),
    conversionLabelBeginCheckout: String(
      incoming?.conversionLabelBeginCheckout ?? ENV_CONFIG.conversionLabelBeginCheckout
    ).trim(),
    debug: Boolean(incoming?.debug ?? ENV_CONFIG.debug),
  };
  runtimeConfig = merged;
  debugLog('configure', {
    enabled: merged.enabled,
    adsId: merged.adsId,
    hasPurchaseLabel: Boolean(merged.conversionLabelPurchase),
    hasBeginCheckoutLabel: Boolean(merged.conversionLabelBeginCheckout),
  });
};

export const initGoogleAdsTag = (): void => {
  if (!canRun() || initialized || typeof document === 'undefined') {
    if (runtimeConfig.debug && !canRun()) debugLog('init_skipped', { reason: 'disabled_or_invalid_ads_id' });
    return;
  }
  initialized = true;

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(runtimeConfig.adsId)}`;
  document.head.appendChild(script);

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function gtagShim(...args: unknown[]) {
    (window.dataLayer as unknown[]).push(args);
  };

  window.gtag('js', new Date());
  window.gtag('config', runtimeConfig.adsId);
  debugLog('init', { adsId: runtimeConfig.adsId });
};

export const trackPurchaseConversion = (payload: { value: number; currency?: string; transactionId?: string }): void => {
  if (!canRun() || !runtimeConfig.conversionLabelPurchase || typeof window === 'undefined' || typeof window.gtag !== 'function') {
    if (runtimeConfig.debug) {
      debugLog('purchase_skipped', {
        enabled: canRun(),
        hasLabel: Boolean(runtimeConfig.conversionLabelPurchase),
        hasGtag: typeof window !== 'undefined' && typeof window.gtag === 'function',
      });
    }
    return;
  }
  const currency = String(payload.currency || 'BRL').trim() || 'BRL';
  const eventPayload = {
    send_to: `${runtimeConfig.adsId}/${runtimeConfig.conversionLabelPurchase}`,
    value: Number.isFinite(payload.value) ? payload.value : 0,
    currency,
    transaction_id: payload.transactionId || undefined,
  };
  window.gtag('event', 'conversion', eventPayload);
  debugLog('purchase_conversion', eventPayload);
};

export const trackBeginCheckout = (payload: { value: number; currency?: string; itemCount?: number }): void => {
  if (!canRun() || typeof window === 'undefined' || typeof window.gtag !== 'function') {
    if (runtimeConfig.debug) {
      debugLog('begin_checkout_skipped', {
        enabled: canRun(),
        hasGtag: typeof window !== 'undefined' && typeof window.gtag === 'function',
      });
    }
    return;
  }
  const currency = String(payload.currency || 'BRL').trim() || 'BRL';
  const value = Number.isFinite(payload.value) ? payload.value : 0;
  const itemCount = Number.isFinite(payload.itemCount) ? Math.max(0, Number(payload.itemCount)) : undefined;

  const beginPayload = {
    value,
    currency,
    ...(typeof itemCount === 'number' ? { item_count: itemCount } : {}),
  };
  window.gtag('event', 'begin_checkout', beginPayload);
  debugLog('begin_checkout', beginPayload);

  if (runtimeConfig.conversionLabelBeginCheckout) {
    const conversionPayload = {
      send_to: `${runtimeConfig.adsId}/${runtimeConfig.conversionLabelBeginCheckout}`,
      value,
      currency,
    };
    window.gtag('event', 'conversion', conversionPayload);
    debugLog('begin_checkout_conversion', conversionPayload);
  }
};
