import { useEffect, useState } from 'react';
import api from './api';

export const DEFAULT_SCHOOL_BRANDING = {
  schoolName: 'Mubuga Technical Secondary School',
  motto: '',
  logoUrl: ''
};

const BRANDING_EVENT = 'school-branding-updated';
const BRANDING_VERSION_KEY = 'school-branding-version';
let cachedBranding = null;
let brandingRequest = null;

const normalizeBranding = (settings) => ({
  schoolName: settings?.schoolName || DEFAULT_SCHOOL_BRANDING.schoolName,
  motto: settings?.motto || '',
  logoUrl: settings?.logoUrl || ''
});

const loadBranding = (force = false) => {
  if (cachedBranding && !force) return Promise.resolve(cachedBranding);
  if (!brandingRequest) {
    brandingRequest = api.get('/reports/branding', { cache: 'no-store' })
      .then(({ data }) => {
        cachedBranding = normalizeBranding(data);
        return cachedBranding;
      })
      .catch(() => DEFAULT_SCHOOL_BRANDING)
      .finally(() => { brandingRequest = null; });
  }
  return brandingRequest;
};

export const useSchoolBranding = () => {
  const [branding, setBranding] = useState(() => cachedBranding || DEFAULT_SCHOOL_BRANDING);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      loadBranding(true).then((nextBranding) => {
        if (active) setBranding(nextBranding);
      });
    };
    const handleBrandingUpdate = (event) => {
      if (event.detail) setBranding(normalizeBranding(event.detail));
    };
    const handleStorage = (event) => {
      if (event.key === BRANDING_VERSION_KEY && event.newValue) refresh();
    };

    window.addEventListener(BRANDING_EVENT, handleBrandingUpdate);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', refresh);
    refresh();

    return () => {
      active = false;
      window.removeEventListener(BRANDING_EVENT, handleBrandingUpdate);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  return branding;
};

export const saveSchoolLogo = async (logoUrl) => {
  const { data } = await api.patch('/reports/branding', { logoUrl });
  publishSchoolBranding(data.settings);
  return data.settings;
};

export const publishSchoolBranding = (settings) => {
  cachedBranding = normalizeBranding(settings);
  try {
    localStorage.setItem(BRANDING_VERSION_KEY, `${Date.now()}-${Math.random()}`);
  } catch {
    // Branding still updates in this tab when browser storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent(BRANDING_EVENT, { detail: cachedBranding }));
};
