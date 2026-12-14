import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import db from '../db.js';
import {
  encryptDataText,
  getEncryptedOnlyPlaintextStub,
  isDataEncryptionEnabled,
  isEncryptionWriteRequired,
  resolveStoredDataText,
  shouldPersistPlaintextData,
} from '../utils/dataCrypto.js';

const router = Router();
const warnedWriteFailures = new Set();

const profilesRateLimiter = rateLimit({
  windowMs: Math.max(Number(process.env.PROFILES_RATE_LIMIT_WINDOW_MS) || 60_000, 1_000),
  max: Math.max(Number(process.env.PROFILES_RATE_LIMIT_MAX) || 120, 10),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
});

router.use(profilesRateLimiter);

const safeParseJson = (raw, fallback = null) => {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const ensureRequestUser = (req, res) => {
  const requestUserId = req.authenticatedHaUser?.id;
  if (!requestUserId) {
    res.status(401).json({ error: 'Missing authenticated Home Assistant user' });
    return null;
  }
  return requestUserId;
};

const parseStoredProfileData = (row, context) => {
  const resolvedText = resolveStoredDataText({
    plainText: row?.data,
    encryptedText: row?.data_enc,
    context,
  });
  return safeParseJson(resolvedText, {});
};

const warnEncryptionWriteFailure = (context) => {
  if (!isDataEncryptionEnabled()) return;
  if (warnedWriteFailures.has(context)) return;
  warnedWriteFailures.add(context);
  console.warn(`[profiles] Failed to produce encrypted payload in ${context}.`);
};

// List profiles owned by the HA user plus household-shared profiles.
router.get('/', (req, res) => {
  const requestUserId = ensureRequestUser(req, res);
  if (!requestUserId) return;

  const { ha_user_id } = req.query;
  if (!ha_user_id) {
    return res.status(400).json({ error: 'ha_user_id query parameter is required' });
  }
  if (ha_user_id !== requestUserId) {
    return res.status(403).json({ error: 'Forbidden: user mismatch' });
  }

  const profiles = db
    .prepare(
      'SELECT id, ha_user_id, name, device_label, shared, data, data_enc, created_at, updated_at FROM profiles WHERE ha_user_id = ? OR shared = 1 ORDER BY updated_at DESC'
    )
    .all(ha_user_id);

  // Parse data JSON for each profile
  const parsed = profiles.map((p) => ({
    id: p.id,
    ha_user_id: p.ha_user_id,
    name: p.name,
    device_label: p.device_label,
    shared: Boolean(p.shared),
    data: parseStoredProfileData(p, `profiles/list:${ha_user_id}:${p.id}`),
    created_at: p.created_at,
    updated_at: p.updated_at,
  }));

  res.json(parsed);
});

// Get a single profile
router.get('/:id', (req, res) => {
  const requestUserId = ensureRequestUser(req, res);
  if (!requestUserId) return;

  const profile = db
    .prepare(
      'SELECT id, ha_user_id, name, device_label, shared, data, data_enc, created_at, updated_at FROM profiles WHERE id = ? AND (ha_user_id = ? OR shared = 1)'
    )
    .get(req.params.id, requestUserId);

  if (!profile) {
    return res.status(404).json({ error: 'Profile not found' });
  }

  res.json({
    id: profile.id,
    ha_user_id: profile.ha_user_id,
    name: profile.name,
    device_label: profile.device_label,
    shared: Boolean(profile.shared),
    data: parseStoredProfileData(profile, `profiles/get:${requestUserId}:${req.params.id}`),
    created_at: profile.created_at,
    updated_at: profile.updated_at,
  });
});

// Create a new profile
router.post('/', (req, res) => {
  const requestUserId = ensureRequestUser(req, res);
  if (!requestUserId) return;

  const { ha_user_id, name, device_label, data, shared } = req.body;

  if (!ha_user_id || !name || !data) {
    return res.status(400).json({ error: 'ha_user_id, name, and data are required' });
  }
  if (ha_user_id !== requestUserId) {
    return res.status(403).json({ error: 'Forbidden: user mismatch' });
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const payload = JSON.stringify(data);
  const encryptedPayload = encryptDataText(payload);
  if (encryptedPayload === null) {
    warnEncryptionWriteFailure('create');
    if (isEncryptionWriteRequired()) {
      return res.status(503).json({ error: 'Encryption is required but unavailable' });
    }
  }
  const plainPayload = shouldPersistPlaintextData() ? payload : getEncryptedOnlyPlaintextStub();

  // Profiles are household-shared by default. Treat an omitted flag from an
  // older cached client as shared, while still allowing an explicit private
  // profile with shared: false.
  const isShared = shared !== false;

  db.prepare(
    'INSERT INTO profiles (id, ha_user_id, name, device_label, shared, data, data_enc, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    id,
    ha_user_id,
    name,
    device_label || null,
    isShared ? 1 : 0,
    plainPayload,
    encryptedPayload,
    now,
    now
  );

  res.status(201).json({
    id,
    ha_user_id,
    name,
    device_label,
    shared: isShared,
    data,
    created_at: now,
    updated_at: now,
  });
});

const FAVORITE_LIGHTS_KEY = 'home::favorite_lights';
const FAVORITE_LIGHTS_CARD_ID = 'favorite_lights';
const MAX_FAVORITE_LIGHTS = 100;

// Save the caller's own starred lamps in a profile. Each household member has
// their own list inside a shared profile, so anyone who can read the profile
// may change their own list; nothing else in the profile is touched.
router.put('/:id/favorite-lights', (req, res) => {
  const requestUserId = ensureRequestUser(req, res);
  if (!requestUserId) return;

  const { entity_ids: entityIds } = req.body || {};
  if (
    !Array.isArray(entityIds) ||
    entityIds.length > MAX_FAVORITE_LIGHTS ||
    !entityIds.every((id) => typeof id === 'string' && /^light\.[a-z0-9_]+$/.test(id))
  ) {
    return res.status(400).json({ error: 'entity_ids must be a list of light entity ids' });
  }
  const ids = [...new Set(entityIds)];

  const profile = db
    .prepare(
      'SELECT id, ha_user_id, name, device_label, shared, data, data_enc, created_at, updated_at FROM profiles WHERE id = ? AND (ha_user_id = ? OR shared = 1)'
    )
    .get(req.params.id, requestUserId);
  if (!profile) {
    return res.status(404).json({ error: 'Profile not found' });
  }

  const data = parseStoredProfileData(profile, `profiles/favorites:${requestUserId}:${profile.id}`);
  const layout = data.layout && typeof data.layout === 'object' ? data.layout : {};
  const cardSettings =
    layout.cardSettings && typeof layout.cardSettings === 'object' ? layout.cardSettings : {};
  const settings =
    cardSettings[FAVORITE_LIGHTS_KEY] && typeof cardSettings[FAVORITE_LIGHTS_KEY] === 'object'
      ? cardSettings[FAVORITE_LIGHTS_KEY]
      : {};
  const byUser =
    settings.entityIdsByUser && typeof settings.entityIdsByUser === 'object'
      ? settings.entityIdsByUser
      : {};
  const nextSettings = { ...settings, entityIdsByUser: { ...byUser, [requestUserId]: ids } };

  const pagesConfig =
    layout.pagesConfig && typeof layout.pagesConfig === 'object' ? layout.pagesConfig : {};
  const home = Array.isArray(pagesConfig.home) ? pagesConfig.home : [];
  let nextPagesConfig = pagesConfig;
  if (ids.length > 0 && !home.includes(FAVORITE_LIGHTS_CARD_ID)) {
    // First star in this profile: the card goes first on the home page, full width.
    nextPagesConfig = { ...pagesConfig, home: [FAVORITE_LIGHTS_CARD_ID, ...home] };
    nextSettings.size = nextSettings.size || 'small';
    nextSettings.colSpan = nextSettings.colSpan || 'full';
  }

  const nextData = {
    ...data,
    layout: {
      ...layout,
      pagesConfig: nextPagesConfig,
      cardSettings: { ...cardSettings, [FAVORITE_LIGHTS_KEY]: nextSettings },
    },
  };

  const now = new Date().toISOString();
  const payload = JSON.stringify(nextData);
  const encryptedPayload = encryptDataText(payload);
  if (encryptedPayload === null) {
    warnEncryptionWriteFailure('favorites');
    if (isEncryptionWriteRequired()) {
      return res.status(503).json({ error: 'Encryption is required but unavailable' });
    }
  }
  const plainPayload = shouldPersistPlaintextData() ? payload : getEncryptedOnlyPlaintextStub();
  db.prepare('UPDATE profiles SET data = ?, data_enc = ?, updated_at = ? WHERE id = ?').run(
    plainPayload,
    encryptedPayload,
    now,
    profile.id
  );

  res.json({
    id: profile.id,
    ha_user_id: profile.ha_user_id,
    name: profile.name,
    device_label: profile.device_label,
    shared: Boolean(profile.shared),
    data: nextData,
    created_at: profile.created_at,
    updated_at: now,
  });
});

// Update a profile
router.put('/:id', (req, res) => {
  const requestUserId = ensureRequestUser(req, res);
  if (!requestUserId) return;

  const { ha_user_id, name, device_label, data } = req.body;
  if (ha_user_id && ha_user_id !== requestUserId) {
    return res.status(403).json({ error: 'Forbidden: user mismatch' });
  }
  if (data !== undefined && (!data || typeof data !== 'object' || Array.isArray(data))) {
    return res.status(400).json({ error: 'data must be an object when provided' });
  }

  const existing = db
    .prepare('SELECT id FROM profiles WHERE id = ? AND ha_user_id = ?')
    .get(req.params.id, requestUserId);
  if (!existing) {
    return res.status(404).json({ error: 'Profile not found' });
  }

  const now = new Date().toISOString();
  const payload = data === undefined ? null : JSON.stringify(data);
  const encryptedPayload = payload === null ? null : encryptDataText(payload);
  if (payload !== null && encryptedPayload === null) {
    warnEncryptionWriteFailure('update');
    if (isEncryptionWriteRequired()) {
      return res.status(503).json({ error: 'Encryption is required but unavailable' });
    }
  }
  const plainPayload =
    payload === null
      ? null
      : shouldPersistPlaintextData()
        ? payload
        : getEncryptedOnlyPlaintextStub();
  db.prepare(
    'UPDATE profiles SET name = CASE WHEN ? THEN ? ELSE name END, device_label = CASE WHEN ? THEN ? ELSE device_label END, data = CASE WHEN ? THEN ? ELSE data END, data_enc = CASE WHEN ? THEN ? ELSE data_enc END, updated_at = ? WHERE id = ? AND ha_user_id = ?'
  ).run(
    name !== undefined ? 1 : 0,
    name,
    device_label !== undefined ? 1 : 0,
    device_label,
    data !== undefined ? 1 : 0,
    plainPayload,
    data !== undefined ? 1 : 0,
    encryptedPayload,
    now,
    req.params.id,
    requestUserId
  );

  const updated = db
    .prepare(
      'SELECT id, ha_user_id, name, device_label, shared, data, data_enc, created_at, updated_at FROM profiles WHERE id = ? AND ha_user_id = ?'
    )
    .get(req.params.id, requestUserId);

  res.json({
    id: updated.id,
    ha_user_id: updated.ha_user_id,
    name: updated.name,
    device_label: updated.device_label,
    shared: Boolean(updated.shared),
    data: parseStoredProfileData(updated, `profiles/update:${requestUserId}:${req.params.id}`),
    created_at: updated.created_at,
    updated_at: updated.updated_at,
  });
});

// Delete a profile
router.delete('/:id', (req, res) => {
  const requestUserId = ensureRequestUser(req, res);
  if (!requestUserId) return;

  const result = db
    .prepare('DELETE FROM profiles WHERE id = ? AND ha_user_id = ?')
    .run(req.params.id, requestUserId);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Profile not found' });
  }
  res.json({ success: true });
});

export default router;
