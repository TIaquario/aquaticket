import { apiUrl } from '../lib/apiBase';

export interface BrandPrintProfile {
  displayName: string;
  legalName: string;
  cnpj: string;
  logoUrl: string;
  addressLine: string;
  cityLine: string;
  phone: string;
  footer: string;
}

const STORAGE_KEY = 'brand_print_profile_v1';

export const DEFAULT_BRAND_PRINT: BrandPrintProfile = {
  displayName: 'Aquario de Ubatuba',
  legalName: 'Argonauta Comercio e Servicos Oceanograficos LTDA',
  cnpj: '00.643.743/0001-80',
  logoUrl: '/branding/logo-aquaticket.png',
  addressLine: 'Rua Guarani, 859 - Itagua',
  cityLine: 'Ubatuba - SP',
  phone: '(12) 3832-1382',
  footer: 'Documento auxiliar - Nao e documento fiscal',
};

export function saveBrandPrintProfile(profile: Partial<BrandPrintProfile>) {
  if (typeof window === 'undefined') return;
  const merged: BrandPrintProfile = {
    ...DEFAULT_BRAND_PRINT,
    ...profile,
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
}

export function saveBrandProfileFromCompany(company: {
  tradeName: string | null;
  legalName: string | null;
  document: string | null;
  logoUrl?: string | null;
  street?: string | null;
  number?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  phone?: string | null;
}) {
  const street = (company.street || '').trim();
  const number = (company.number || '').trim();
  const neighborhood = (company.neighborhood || '').trim();
  const city = (company.city || '').trim();
  const state = (company.state || '').trim();

  const mainAddress = [street, number].filter(Boolean).join(', ');
  const addressLine = [mainAddress, neighborhood ? `- ${neighborhood}` : ''].join(' ').trim();
  const cityLine = [city, state].filter(Boolean).join(' - ');

  saveBrandPrintProfile({
    displayName: (company.tradeName || '').trim() || DEFAULT_BRAND_PRINT.displayName,
    legalName: (company.legalName || '').trim() || DEFAULT_BRAND_PRINT.legalName,
    cnpj: (company.document || '').trim() || DEFAULT_BRAND_PRINT.cnpj,
    logoUrl: (company.logoUrl || '').trim() || DEFAULT_BRAND_PRINT.logoUrl,
    addressLine: addressLine || DEFAULT_BRAND_PRINT.addressLine,
    cityLine: cityLine || DEFAULT_BRAND_PRINT.cityLine,
    phone: (company.phone || '').trim() || DEFAULT_BRAND_PRINT.phone,
  });
}

export function getBrandPrintProfile(): BrandPrintProfile {
  if (typeof window === 'undefined') return DEFAULT_BRAND_PRINT;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return DEFAULT_BRAND_PRINT;
  try {
    const parsed = JSON.parse(raw) as Partial<BrandPrintProfile>;
    return {
      displayName: (parsed.displayName || '').trim() || DEFAULT_BRAND_PRINT.displayName,
      legalName: (parsed.legalName || '').trim() || DEFAULT_BRAND_PRINT.legalName,
      cnpj: (parsed.cnpj || '').trim() || DEFAULT_BRAND_PRINT.cnpj,
      logoUrl: (parsed.logoUrl || '').trim() || DEFAULT_BRAND_PRINT.logoUrl,
      addressLine: (parsed.addressLine || '').trim() || DEFAULT_BRAND_PRINT.addressLine,
      cityLine: (parsed.cityLine || '').trim() || DEFAULT_BRAND_PRINT.cityLine,
      phone: (parsed.phone || '').trim() || DEFAULT_BRAND_PRINT.phone,
      footer: (parsed.footer || '').trim() || DEFAULT_BRAND_PRINT.footer,
    };
  } catch {
    return DEFAULT_BRAND_PRINT;
  }
}

export async function syncBrandProfileFromApi(_apiBaseUrl: string, token: string | null) {
  if (typeof window === 'undefined' || !token) return;
  try {
    const primary = apiUrl('/api/settings/company/print');
    const legacy = apiUrl('/settings/company/print');
    const candidates = primary === legacy ? [primary] : [primary, legacy];

    for (const url of candidates) {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) continue;
      const company = await res.json();
      saveBrandProfileFromCompany(company);
      return;
    }
  } catch {
    // keep local fallback
  }
}
