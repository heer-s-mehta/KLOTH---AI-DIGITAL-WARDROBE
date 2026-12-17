/* KLOTH Storage & Persistence Layer
 * Keeps the initial 117-item seed dataset immutable and merges user edits,
 * favourites, archives, usage counts, custom items, saved/rejected outfits,
 * collections, travel plans, and shopping state cleanly via localStorage + IndexedDB.
 */
(function (global) {
  const STATE_KEY = 'kloth_user_state_v1';
  const IDB_NAME = 'kloth_media_db';
  const IDB_STORE = 'uploaded_images';

  function defaultUserState() {
    return {
      itemOverrides: {},
      customItems: [],
      deletedIds: [],
      savedOutfits: null, // null -> initialize featured curated outfits on first boot
      rejectedSignatures: [],
      customCollections: [
        { name: 'Weekly Rotation', type: 'weekly', note: 'Your planned looks across the week' },
        { name: 'Work & Office Staples', type: 'occasion', note: 'Polished looks for office & meetings' },
        { name: 'Weekend & Brunch', type: 'occasion', note: 'Relaxed effortless outfits' },
        { name: 'Old Money Capsule', type: 'aesthetic', note: 'Timeless neutrals & heritage tailoring' }
      ],
      weeklyPlan: {
        Monday: '', Tuesday: '', Wednesday: '', Thursday: '', Friday: '', Saturday: '', Sunday: ''
      },
      travelPlan: null,
      travelHistory: [],
      shoppingState: {
        budget: '',
        priority: 'Versatility',
        purchasedIds: [],
        dismissedIds: []
      }
    };
  }

  function loadUserState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return defaultUserState();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultUserState(), parsed || {});
    } catch (err) {
      console.warn('KLOTHStorage: failed to parse localStorage state, using defaults', err);
      return defaultUserState();
    }
  }

  function saveUserState(state) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.warn('KLOTHStorage: localStorage save failed', err);
      return false;
    }
  }

  // IndexedDB wrapper for persisting user-uploaded garment photos across refreshes
  function openMediaDB() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) return resolve(null);
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function putUploadedImage(id, dataUrl) {
    try {
      const db = await openMediaDB();
      if (!db) return false;
      return await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(dataUrl, id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) {
      return false;
    }
  }

  async function getAllUploadedImages() {
    try {
      const db = await openMediaDB();
      if (!db) return {};
      return await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const result = {};
        const req = store.openCursor();
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            result[cursor.key] = cursor.value;
            cursor.continue();
          } else {
            resolve(result);
          }
        };
        req.onerror = () => resolve({});
      });
    } catch (e) {
      return {};
    }
  }

  async function deleteUploadedImage(id) {
    try {
      const db = await openMediaDB();
      if (!db) return;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
    } catch (e) { /* noop */ }
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function canonicalSignature(itemIds) {
    return [...new Set(itemIds)].sort().join('|');
  }

  function buildHydratedWardrobe(seedItems, userState, mediaMap) {
    const deleted = new Set(userState.deletedIds || []);
    const overrides = userState.itemOverrides || {};
    const list = [];

    for (const seed of seedItems) {
      if (deleted.has(seed.id)) continue;
      const item = clone(seed);
      item.isSeed = true;
      const ov = overrides[seed.id];
      if (ov) Object.assign(item, ov);
      list.push(item);
    }

    for (const custom of (userState.customItems || [])) {
      if (deleted.has(custom.id)) continue;
      const item = clone(custom);
      item.isSeed = false;
      if (mediaMap && mediaMap[item.id]) {
        item.image = mediaMap[item.id];
      }
      const ov = overrides[item.id];
      if (ov) Object.assign(item, ov);
      list.push(item);
    }

    return list;
  }

  function initSavedOutfits(seedOutfits, userState) {
    if (Array.isArray(userState.savedOutfits)) {
      return clone(userState.savedOutfits);
    }
    // Pre-populate Saved Lookbook with curated featured signature looks
    const featured = seedOutfits
      .filter((o) => o.saved)
      .map((o) => Object.assign(clone(o), { savedAt: Date.now() }));
    userState.savedOutfits = featured;
    saveUserState(userState);
    return clone(featured);
  }

  global.KLOTHStorage = {
    loadUserState,
    saveUserState,
    putUploadedImage,
    getAllUploadedImages,
    deleteUploadedImage,
    buildHydratedWardrobe,
    initSavedOutfits,
    canonicalSignature,
    clone,
    resetAll: function () {
      localStorage.removeItem(STATE_KEY);
      return defaultUserState();
    }
  };
})(window);
