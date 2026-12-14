import { useState, useCallback, useEffect, useRef } from 'react';
import {
  fetchProfiles as apiFetchProfiles,
  fetchProfile as apiFetchProfile,
  createProfile as apiCreateProfile,
  updateProfile as apiUpdateProfile,
  deleteProfile as apiDeleteProfile,
  saveProfileFavoriteLights as apiSaveProfileFavoriteLights,
} from '../services/profileApi';
import { FAVORITE_LIGHTS_SETTINGS_KEY } from '../utils/favoriteLights';
import { useSettingsSync } from './useSettingsSync';
import { collectSnapshot, applySnapshot, isValidSnapshot } from '../services/snapshot';

const ACTIVE_PROFILE_STORAGE_KEY = 'tunet_active_profile_id';
const PROFILE_FOLLOW_DISABLED_STORAGE_KEY = 'tunet_profile_follow_disabled';
const DEFAULT_SHARED_PROFILE_NAME = 'mobil';

/** A user's own starred lamps in a snapshot, or null when they have no list. */
function ownFavoriteLightIds(snapshot, userId) {
  const ids =
    snapshot?.layout?.cardSettings?.[FAVORITE_LIGHTS_SETTINGS_KEY]?.entityIdsByUser?.[userId];
  return Array.isArray(ids) ? ids : null;
}

const sameIds = (a, b) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((id, i) => id === b[i]);

function parseSnapshot(serialized) {
  try {
    return serialized ? JSON.parse(serialized) : null;
  } catch {
    return null;
  }
}

function cloneJson(value, fallback = {}) {
  try {
    return globalThis.structuredClone(value ?? fallback);
  } catch {
    return globalThis.structuredClone(fallback);
  }
}

function normalizePagesConfig(candidate, fallback) {
  const notes = [];
  const fallbackConfig = cloneJson(fallback, { header: [], pages: ['home'], home: [] });

  if (!candidate || typeof candidate !== 'object') {
    notes.push('Profile page layout was missing, so current pages were kept.');
    return { pagesConfig: fallbackConfig, notes };
  }

  const next = cloneJson(candidate, fallbackConfig);
  if (!Array.isArray(next.header)) {
    next.header = Array.isArray(fallbackConfig.header) ? [...fallbackConfig.header] : [];
  }

  const detectedPages = Object.keys(next).filter(
    (key) =>
      Array.isArray(next[key]) && !['header', 'pages', 'settings', 'automations'].includes(key)
  );

  if (!Array.isArray(next.pages) || next.pages.length === 0) {
    const fallbackPages =
      Array.isArray(fallbackConfig.pages) && fallbackConfig.pages.length > 0
        ? [...fallbackConfig.pages]
        : ['home'];
    next.pages = detectedPages.length > 0 ? detectedPages : fallbackPages;
    notes.push('Profile page list was rebuilt.');
  }

  next.pages = next.pages.filter((id) => !['settings', 'automations'].includes(id));

  if (!next.pages.includes('home')) {
    next.pages = ['home', ...next.pages];
  }

  if (next.pages.length === 1 && next.pages[0] === 'home') {
    const extraDetected = detectedPages.filter((id) => id !== 'home');
    if (extraDetected.length > 0) {
      next.pages = ['home', ...extraDetected];
      notes.push('Recovered additional pages from profile data.');
    }
  }

  if (next.pages.length === 0) {
    next.pages =
      Array.isArray(fallbackConfig.pages) && fallbackConfig.pages.length > 0
        ? [...fallbackConfig.pages]
        : ['home'];
    notes.push('No valid pages were found; previous pages were restored.');
  }

  next.pages.forEach((pageId) => {
    if (!Array.isArray(next[pageId])) {
      next[pageId] = Array.isArray(fallbackConfig[pageId]) ? [...fallbackConfig[pageId]] : [];
    }
  });

  return { pagesConfig: next, notes };
}

function normalizeImportedSnapshot(snapshotCandidate) {
  if (!snapshotCandidate || typeof snapshotCandidate !== 'object') {
    return null;
  }

  const payload =
    snapshotCandidate.data && typeof snapshotCandidate.data === 'object'
      ? snapshotCandidate.data
      : snapshotCandidate;

  if (!payload || typeof payload !== 'object') {
    return null;
  }

  return payload;
}

/**
 * Hook for managing server-side profiles and templates.
 *
 * @param {object} options
 * @param {{ id?: string }|null} options.haUser - HA user from HomeAssistantContext
 * @param {Record<string, (...args: any[]) => any>} options.contextSetters - combined setters from PageContext + ConfigContext
 * @param {boolean} [options.prefetchProfiles] - fetch profiles immediately
 */
export function useProfiles({ haUser, contextSetters, prefetchProfiles = true }) {
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [loadSummary, setLoadSummary] = useState(null);
  const [backendAvailable, setBackendAvailable] = useState(true);
  const [activeProfileId, setActiveProfileId] = useState(() => {
    try {
      return localStorage.getItem(ACTIVE_PROFILE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [profileSyncStatus, setProfileSyncStatus] = useState('idle');
  const contextSettersRef = useRef(contextSetters);
  contextSettersRef.current = contextSetters;
  const activeProfileIdRef = useRef(activeProfileId);
  const profileSyncInFlightRef = useRef(false);
  const lastProfileHashRef = useRef('');
  const lastProfileUpdatedAtRef = useRef('');
  const autoSync = useSettingsSync({
    haUserId: haUser?.id,
    contextSettersRef,
    autoBootstrap: prefetchProfiles,
  });

  // ── Load profiles when haUser changes ──
  const refreshProfiles = useCallback(async () => {
    if (!haUser?.id) return;
    try {
      const data = await apiFetchProfiles(haUser.id);
      setProfiles(data);
      setBackendAvailable(true);
    } catch (err) {
      console.warn('Failed to fetch profiles:', err);
      setBackendAvailable(false);
    }
  }, [haUser?.id]);

  useEffect(() => {
    if (!prefetchProfiles) return;
    refreshProfiles();
  }, [refreshProfiles, prefetchProfiles]);

  const persistActiveProfileId = useCallback((profileId) => {
    const normalized = typeof profileId === 'string' ? profileId.trim() : '';
    activeProfileIdRef.current = normalized;
    setActiveProfileId(normalized);
    try {
      if (normalized) {
        localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, normalized);
        localStorage.removeItem(PROFILE_FOLLOW_DISABLED_STORAGE_KEY);
      } else {
        localStorage.removeItem(ACTIVE_PROFILE_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // ── Save current dashboard as a new profile ──
  const saveProfile = useCallback(
    async (name, deviceLabel = '') => {
      if (!haUser?.id) throw new Error('No HA user');
      setLoading(true);
      setError(null);
      try {
        const snapshot = collectSnapshot();
        if (!isValidSnapshot(snapshot)) {
          throw new Error('Invalid snapshot data');
        }
        const profile = await apiCreateProfile({
          ha_user_id: haUser.id,
          name,
          device_label: deviceLabel || null,
          shared: true,
          data: snapshot,
        });
        setProfiles((prev) => [profile, ...prev]);
        return profile;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [haUser?.id]
  );

  // ── Overwrite an existing profile with current dashboard ──
  const overwriteProfile = useCallback(
    async (profileId, name) => {
      if (!haUser?.id) throw new Error('No HA user');
      setLoading(true);
      setError(null);
      try {
        const snapshot = collectSnapshot();
        if (!isValidSnapshot(snapshot)) {
          throw new Error('Invalid snapshot data');
        }
        const updated = await apiUpdateProfile(profileId, {
          ha_user_id: haUser.id,
          name,
          data: snapshot,
        });
        setProfiles((prev) => prev.map((p) => (p.id === profileId ? updated : p)));
        return updated;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [haUser?.id]
  );

  // ── Load a profile onto this device ──
  const loadProfile = useCallback((profile) => {
    setError(null);
    setLoadSummary(null);

    if (!profile?.data || typeof profile.data !== 'object') {
      setError('Profile data is missing or invalid.');
      return;
    }

    const currentSnapshot = collectSnapshot();
    const currentPagesConfig = currentSnapshot?.layout?.pagesConfig;

    const normalizedSnapshot = {
      ...cloneJson(profile.data, {}),
      layout: {
        ...cloneJson(profile.data.layout, {}),
      },
    };

    const { pagesConfig, notes } = normalizePagesConfig(
      normalizedSnapshot.layout.pagesConfig,
      currentPagesConfig
    );

    normalizedSnapshot.layout.pagesConfig = pagesConfig;

    applySnapshot(normalizedSnapshot, contextSettersRef.current);

    if (notes.length > 0) {
      setLoadSummary(notes.join(' '));
    }
  }, []);

  const followProfile = useCallback(
    (profile) => {
      if (!profile?.id || !profile?.data || typeof profile.data !== 'object') {
        setError('Profile data is missing or invalid.');
        return;
      }

      loadProfile(profile);
      const serialized = JSON.stringify(profile.data);
      lastProfileHashRef.current = serialized;
      lastProfileUpdatedAtRef.current = profile.updated_at || '';
      persistActiveProfileId(profile.id);
      setProfileSyncStatus('synced');
    },
    [loadProfile, persistActiveProfileId]
  );

  const stopFollowingProfile = useCallback(() => {
    persistActiveProfileId('');
    try {
      localStorage.setItem(PROFILE_FOLLOW_DISABLED_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    lastProfileHashRef.current = '';
    lastProfileUpdatedAtRef.current = '';
    setProfileSyncStatus('idle');
  }, [persistActiveProfileId]);

  useEffect(() => {
    if (!prefetchProfiles || !haUser?.id || activeProfileId || profiles.length === 0) return;

    try {
      if (localStorage.getItem(PROFILE_FOLLOW_DISABLED_STORAGE_KEY) === '1') return;
    } catch {
      // If storage is unavailable, the shared profile is still the safest default.
    }

    const defaultProfile = profiles.find(
      (profile) =>
        profile?.shared !== false &&
        typeof profile?.name === 'string' &&
        profile.name.trim().toLocaleLowerCase('sv-SE') === DEFAULT_SHARED_PROFILE_NAME
    );

    if (defaultProfile) followProfile(defaultProfile);
  }, [activeProfileId, followProfile, haUser?.id, prefetchProfiles, profiles]);

  const syncActiveProfile = useCallback(async () => {
    const profileId = activeProfileIdRef.current;
    if (!prefetchProfiles || !haUser?.id || !profileId || profileSyncInFlightRef.current) return;

    profileSyncInFlightRef.current = true;
    setProfileSyncStatus('syncing');
    try {
      let remote = await apiFetchProfile(profileId, haUser.id);
      if (!remote?.data || typeof remote.data !== 'object') {
        throw new Error('Profile data is missing or invalid.');
      }

      let remoteSerialized = JSON.stringify(remote.data);
      let remoteUpdatedAt = remote.updated_at || '';
      const localSnapshot = collectSnapshot();
      const localSerialized = isValidSnapshot(localSnapshot) ? JSON.stringify(localSnapshot) : '';
      const hasBaseline = Boolean(lastProfileHashRef.current);

      // Someone following a profile they don't own can't save it, but their
      // own starred lamps belong in it. Send them up first, or the shared
      // profile would be applied over them and the stars would vanish.
      if (hasBaseline && localSerialized && remote.ha_user_id !== haUser.id) {
        const mine = ownFavoriteLightIds(localSnapshot, haUser.id);
        const synced = ownFavoriteLightIds(parseSnapshot(lastProfileHashRef.current), haUser.id);
        const remoteMine = ownFavoriteLightIds(remote.data, haUser.id);
        if (mine && !sameIds(mine, synced) && !sameIds(mine, remoteMine)) {
          remote = await apiSaveProfileFavoriteLights(profileId, mine);
          remoteSerialized = JSON.stringify(remote.data);
          remoteUpdatedAt = remote.updated_at || '';
          applySnapshot(remote.data, contextSettersRef.current);
          lastProfileHashRef.current = remoteSerialized;
          lastProfileUpdatedAtRef.current = remoteUpdatedAt;
          setBackendAvailable(true);
          setProfileSyncStatus('synced');
          setError(null);
          return;
        }
      }
      const remoteChanged =
        hasBaseline &&
        remoteSerialized !== lastProfileHashRef.current &&
        remoteUpdatedAt !== lastProfileUpdatedAtRef.current;

      if (!hasBaseline || remoteChanged) {
        applySnapshot(remote.data, contextSettersRef.current);
        lastProfileHashRef.current = remoteSerialized;
        lastProfileUpdatedAtRef.current = remoteUpdatedAt;
      } else if (
        localSerialized &&
        localSerialized !== lastProfileHashRef.current &&
        remote.ha_user_id !== haUser.id
      ) {
        applySnapshot(remote.data, contextSettersRef.current);
      } else if (localSerialized && localSerialized !== lastProfileHashRef.current) {
        const updated = await apiUpdateProfile(profileId, {
          ha_user_id: haUser.id,
          data: localSnapshot,
        });
        const updatedSerialized = JSON.stringify(updated.data || localSnapshot);
        lastProfileHashRef.current = updatedSerialized;
        lastProfileUpdatedAtRef.current = updated.updated_at || new Date().toISOString();
        setProfiles((prev) =>
          prev.map((profile) => (profile.id === profileId ? updated : profile))
        );
      }

      setBackendAvailable(true);
      setProfileSyncStatus('synced');
      setError(null);
    } catch (err) {
      setProfileSyncStatus('error');
      setError(err.message);
      if (Number(err?.status) === 404) stopFollowingProfile();
    } finally {
      profileSyncInFlightRef.current = false;
    }
  }, [haUser?.id, prefetchProfiles, stopFollowingProfile]);

  useEffect(() => {
    activeProfileIdRef.current = activeProfileId;
  }, [activeProfileId]);

  useEffect(() => {
    if (!prefetchProfiles || !haUser?.id || !activeProfileId) return undefined;

    syncActiveProfile();
    const intervalId = globalThis.setInterval(syncActiveProfile, 4000);
    const handleEditDone = () => syncActiveProfile();
    globalThis.window?.addEventListener('tunet:edit-done', handleEditDone);

    return () => {
      globalThis.clearInterval(intervalId);
      globalThis.window?.removeEventListener('tunet:edit-done', handleEditDone);
    };
  }, [activeProfileId, haUser?.id, prefetchProfiles, syncActiveProfile]);

  const importDashboard = useCallback((snapshotCandidate) => {
    setError(null);
    setLoadSummary(null);

    const payload = normalizeImportedSnapshot(snapshotCandidate);
    if (!payload || !isValidSnapshot(payload)) {
      const importError = new Error('Invalid snapshot data');
      setError(importError.message);
      throw importError;
    }

    const currentSnapshot = collectSnapshot();
    const currentPagesConfig = currentSnapshot?.layout?.pagesConfig;
    const normalizedSnapshot = {
      ...cloneJson(payload, {}),
      layout: {
        ...cloneJson(payload.layout, {}),
      },
    };

    const { pagesConfig, notes } = normalizePagesConfig(
      normalizedSnapshot.layout.pagesConfig,
      currentPagesConfig
    );

    normalizedSnapshot.layout.pagesConfig = pagesConfig;
    applySnapshot(normalizedSnapshot, contextSettersRef.current);

    if (notes.length > 0) {
      setLoadSummary(notes.join(' '));
    }
  }, []);

  const exportDashboard = useCallback(() => {
    setError(null);
    const snapshot = collectSnapshot();
    if (!isValidSnapshot(snapshot)) {
      const exportError = new Error('Invalid snapshot data');
      setError(exportError.message);
      throw exportError;
    }

    return {
      format: 'tunet-dashboard-export',
      version: 1,
      exported_at: new Date().toISOString(),
      data: snapshot,
    };
  }, []);

  // ── Edit profile name/label (no data change) ──
  const editProfile = useCallback(
    async (profileId, name, deviceLabel) => {
      if (!haUser?.id) throw new Error('No HA user');
      setLoading(true);
      setError(null);
      try {
        const updated = await apiUpdateProfile(profileId, {
          ha_user_id: haUser.id,
          name,
          device_label: deviceLabel || null,
        });
        setProfiles((prev) => prev.map((p) => (p.id === profileId ? updated : p)));
        return updated;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [haUser?.id]
  );

  // ── Delete a profile ──
  const removeProfile = useCallback(
    async (profileId) => {
      if (!haUser?.id) throw new Error('No HA user');
      setLoading(true);
      setError(null);
      try {
        await apiDeleteProfile(profileId, haUser.id);
        setProfiles((prev) => prev.filter((p) => p.id !== profileId));
        if (profileId === activeProfileIdRef.current) stopFollowingProfile();
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [haUser?.id, stopFollowingProfile]
  );

  // ── Start blank (reset dashboard layout) ──
  const startBlank = useCallback(() => {
    const current = collectSnapshot();
    const blank = {
      version: 1,
      layout: {
        pagesConfig: { header: [], pages: ['home'], home: [] },
        cardSettings: {},
        hiddenCards: [],
        customNames: {},
        customIcons: {},
        pageSettings: {},
        gridColumns: 4,
        gridGapH: 20,
        gridGapV: 20,
        cardBorderRadius: 16,
        headerSettings: { showTitle: true, showClock: true, showDate: true },
        headerTitle: '',
        headerScale: 1,
        sectionSpacing: { headerToStatus: 16, statusToNav: 24, navToGrid: 24 },
        statusPillsConfig: [],
      },
      appearance: current.appearance,
    };
    applySnapshot(blank, contextSettersRef.current);
  }, []);

  return {
    profiles,
    loading,
    error,
    loadSummary,
    backendAvailable,
    saveProfile,
    overwriteProfile,
    editProfile,
    loadProfile,
    activeProfileId,
    profileSyncStatus,
    followProfile,
    stopFollowingProfile,
    importDashboard,
    exportDashboard,
    removeProfile,
    startBlank,
    refreshProfiles,
    isValidSnapshot,
    autoSync,
  };
}
