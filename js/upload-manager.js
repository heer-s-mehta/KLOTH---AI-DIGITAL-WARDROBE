/* KLOTH Upload Manager
 * Supports images, bulk folders, ZIP archives (Store + Deflate via DecompressionStream),
 * and PDF embedded image extraction without freezing the UI.
 * Performs SHA-256 exact duplicate detection + canvas RGB perceptual similarity checks.
 */
(function (global) {
  const IMAGE_EXT_RE = /\.(webp|png|jpe?g|gif|bmp|avif)$/i;
  const CATEGORIES = ['Tops', 'Shirts', 'T-shirts', 'Blouses', 'Jeans', 'Trousers', 'Skirts', 'Shorts', 'Dresses', 'Jackets', 'Blazers', 'Sweaters', 'Hoodies', 'Coats', 'Ethnic wear', 'Activewear', 'Footwear', 'Accessories'];

  function yieldFrame() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  async function sha256Hex(buffer) {
    if (!global.crypto || !global.crypto.subtle) {
      // Fallback lightweight checksum if subtle crypto unavailable on non-secure origin
      const bytes = new Uint8Array(buffer);
      let h1 = 0x811c9dc5;
      for (let i = 0; i < bytes.length; i += Math.max(1, Math.floor(bytes.length / 4096))) {
        h1 ^= bytes[i];
        h1 = Math.imul(h1, 0x01000193);
      }
      return 'fallback-' + (h1 >>> 0).toString(16) + '-' + bytes.length;
    }
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Extract 16x16 RGB fingerprint + dominant non-white garment color + compressed data URL
  function analyzeImageBlob(blob) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          // 8x8 signature (matches precomputed seed fingerprints)
          const sigCanvas = document.createElement('canvas');
          sigCanvas.width = 8;
          sigCanvas.height = 8;
          const sctx = sigCanvas.getContext('2d');
          sctx.fillStyle = '#ffffff';
          sctx.fillRect(0, 0, 8, 8);
          sctx.drawImage(img, 0, 0, 8, 8);
          const sdata = sctx.getImageData(0, 0, 8, 8).data;
          const vec = new Float32Array(8 * 8 * 3);
          for (let i = 0, j = 0; i < sdata.length; i += 4, j += 3) {
            vec[j] = sdata[i] / 255;
            vec[j + 1] = sdata[i + 1] / 255;
            vec[j + 2] = sdata[i + 2] / 255;
          }

          // Sample dominant non-white color
          const colorName = detectDominantColor(sdata);

          // Resize max 900px for clean persistent storage in IndexedDB
          const maxDim = 900;
          const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const w = Math.max(1, Math.round((img.naturalWidth || 400) * scale));
          const h = Math.max(1, Math.round((img.naturalHeight || 400) * scale));
          const outCanvas = document.createElement('canvas');
          outCanvas.width = w;
          outCanvas.height = h;
          const octx = outCanvas.getContext('2d');
          octx.drawImage(img, 0, 0, w, h);
          const dataUrl = outCanvas.toDataURL('image/webp', 0.86);

          URL.revokeObjectURL(url);
          resolve({
            vec,
            colorName,
            dataUrl,
            width: img.naturalWidth,
            height: img.naturalHeight
          });
        } catch (err) {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }

  function detectDominantColor(rgba) {
    let rSum = 0, gSum = 0, bSum = 0, count = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2], a = rgba[i + 3];
      if (a < 128) continue;
      // Ignore near-white background pixels unless everything is white
      if (r > 236 && g > 236 && b > 236) continue;
      rSum += r; gSum += g; bSum += b; count++;
    }
    if (count < 4) return 'White';
    const r = rSum / count, g = gSum / count, b = bSum / count;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), diff = max - min;
    if (max < 55) return 'Black';
    if (diff < 22) {
      if (max > 185) return 'Cream';
      if (max < 110) return 'Charcoal';
      return 'Grey';
    }
    if (r > g + 35 && r > b + 35) return g > 130 ? 'Terracotta' : (r > 180 && b > 140 ? 'Pink' : 'Red');
    if (b > r + 20 && b > g + 10) return max < 105 ? 'Navy' : 'Blue';
    if (g > r + 15 && g >= b) return 'Green';
    if (r > 150 && g > 125 && b < 135) return max > 185 ? 'Beige' : 'Brown';
    if (r > 140 && b > 140 && g < r - 15) return 'Pink';
    return 'Beige';
  }

  const fingerprintCache = new Map();
  async function getItemFingerprint(item) {
    if (fingerprintCache.has(item.id)) return fingerprintCache.get(item.id);
    if (Array.isArray(item.fingerprint) && item.fingerprint.length === 8 * 8 * 3) {
      const vec = new Float32Array(item.fingerprint.length);
      for (let i = 0; i < item.fingerprint.length; i++) vec[i] = item.fingerprint[i] / 255;
      fingerprintCache.set(item.id, vec);
      return vec;
    }
    if (!item.image) return null;
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = 8; c.height = 8;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, 8, 8);
          ctx.drawImage(img, 0, 0, 8, 8);
          const d = ctx.getImageData(0, 0, 8, 8).data;
          const vec = new Float32Array(8 * 8 * 3);
          for (let i = 0, j = 0; i < d.length; i += 4, j += 3) {
            vec[j] = d[i] / 255;
            vec[j + 1] = d[i + 1] / 255;
            vec[j + 2] = d[i + 2] / 255;
          }
          fingerprintCache.set(item.id, vec);
          resolve(vec);
        } catch (e) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = item.image;
    });
  }

  function vecDistance(a, b) {
    if (!a || !b || a.length !== b.length) return 1;
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
    return sum / a.length;
  }

  // Client-side ZIP parser (supports method 0 Store & method 8 Deflate via DecompressionStream)
  async function extractImagesFromZip(file) {
    const buf = await file.arrayBuffer();
    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);

    // Locate End of Central Directory (0x06054b50)
    let eocdOffset = -1;
    const minSearch = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minSearch; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) throw new Error('Invalid ZIP archive header');

    const cdCount = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const decoder = new TextDecoder('utf-8');
    const extracted = [];
    let ptr = cdOffset;

    for (let i = 0; i < cdCount; i++) {
      if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) break;
      const method = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);
      const nameBytes = bytes.slice(ptr + 46, ptr + 46 + nameLen);
      const entryName = decoder.decode(nameBytes);
      ptr += 46 + nameLen + extraLen + commentLen;

      if (entryName.endsWith('/') || entryName.includes('__MACOSX') || !IMAGE_EXT_RE.test(entryName)) {
        continue;
      }
      if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;
      const lNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const compSlice = bytes.slice(dataStart, dataStart + compSize);

      let outBlob = null;
      const mime = guessMime(entryName);
      if (method === 0) {
        outBlob = new Blob([compSlice], { type: mime });
      } else if (method === 8 && global.DecompressionStream) {
        try {
          const ds = new DecompressionStream('deflate-raw');
          const stream = new Blob([compSlice]).stream().pipeThrough(ds);
          const arr = await new Response(stream).arrayBuffer();
          outBlob = new Blob([arr], { type: mime });
        } catch (err) {
          console.warn('ZIP deflate failed for', entryName, err);
        }
      }
      if (outBlob) {
        const cleanName = entryName.split('/').pop();
        extracted.push(new File([outBlob], cleanName, { type: mime }));
      }
      if (extracted.length % 8 === 0) await yieldFrame();
    }
    return extracted;
  }

  function guessMime(filename) {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.bmp')) return 'image/bmp';
    return 'image/jpeg';
  }

  // Client-side PDF embedded image XObject extractor (DCTDecode JPEG & FlateDecode RGB/RGBA)
  async function extractImagesFromPdf(file) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const latin1 = new TextDecoder('latin1').decode(bytes);
    const extracted = [];

    // Locate stream ... endstream blocks preceded by Image XObject dictionaries
    const streamRe = /<<([\s\S]*?)>>\s*stream\r?\n/g;
    let match;
    let imgIdx = 1;

    while ((match = streamRe.exec(latin1)) !== null) {
      const dict = match[1];
      if (!/\/Subtype\s*\/Image/.test(dict)) continue;

      const streamStart = streamRe.lastIndex;
      const endPos = latin1.indexOf('endstream', streamStart);
      if (endPos === -1) continue;

      // Trim optional trailing newline before endstream
      let streamEnd = endPos;
      if (bytes[streamEnd - 1] === 10) streamEnd--;
      if (bytes[streamEnd - 1] === 13) streamEnd--;

      const rawSlice = bytes.slice(streamStart, streamEnd);
      const isJpeg = /\/DCTDecode/.test(dict);
      const isFlate = /\/FlateDecode/.test(dict);

      if (isJpeg) {
        const fName = file.name.replace(/\.pdf$/i, '') + '_img_' + imgIdx + '.jpg';
        extracted.push(new File([new Blob([rawSlice], { type: 'image/jpeg' })], fName, { type: 'image/jpeg' }));
        imgIdx++;
      } else if (isFlate && global.DecompressionStream) {
        const wMatch = dict.match(/\/Width\s+(\d+)/);
        const hMatch = dict.match(/\/Height\s+(\d+)/);
        if (wMatch && hMatch) {
          const w = parseInt(wMatch[1], 10), h = parseInt(hMatch[1], 10);
          try {
            const ds = new DecompressionStream('deflate');
            const arrBuf = await new Response(new Blob([rawSlice]).stream().pipeThrough(ds)).arrayBuffer();
            const rawPixels = new Uint8Array(arrBuf);
            if (rawPixels.length === w * h * 3 || rawPixels.length === w * h * 4) {
              const c = document.createElement('canvas');
              c.width = w; c.height = h;
              const ctx = c.getContext('2d');
              const imgData = ctx.createImageData(w, h);
              const channels = rawPixels.length === w * h * 4 ? 4 : 3;
              for (let p = 0, q = 0; p < rawPixels.length; p += channels, q += 4) {
                imgData.data[q] = rawPixels[p];
                imgData.data[q + 1] = rawPixels[p + 1];
                imgData.data[q + 2] = rawPixels[p + 2];
                imgData.data[q + 3] = channels === 4 ? rawPixels[p + 3] : 255;
              }
              ctx.putImageData(imgData, 0, 0);
              const pngBlob = await new Promise((res) => c.toBlob(res, 'image/png'));
              if (pngBlob) {
                const fName = file.name.replace(/\.pdf$/i, '') + '_img_' + imgIdx + '.png';
                extracted.push(new File([pngBlob], fName, { type: 'image/png' }));
                imgIdx++;
              }
            }
          } catch (e) { /* skip non-standard flate predictors */ }
        }
      }
      if (imgIdx % 4 === 0) await yieldFrame();
    }
    return extracted;
  }

  function guessCategoryFromName(name) {
    const s = name.toLowerCase();
    if (/shoe|sneaker|heel|boot|sandal|loafer|jutti|flat/.test(s)) return 'Footwear';
    if (/jean|denim/.test(s)) return 'Jeans';
    if (/trouser|pant|chino|cargo|slack/.test(s)) return 'Trousers';
    if (/skirt|skort/.test(s)) return 'Skirts';
    if (/short/.test(s)) return 'Shorts';
    if (/dress|gown|romper|jumpsuit/.test(s)) return 'Dresses';
    if (/kurti|kurta|saree|lehenga|ethnic|anarkali/.test(s)) return 'Ethnic wear';
    if (/hoodie/.test(s)) return 'Hoodies';
    if (/sweater|knit|cardigan|pullover|sweatshirt|vest/.test(s)) return 'Sweaters';
    if (/jacket|moto|puffer/.test(s)) return 'Jackets';
    if (/coat|trench|parka/.test(s)) return 'Coats';
    if (/blazer|suit/.test(s)) return 'Blazers';
    if (/blouse|peasant/.test(s)) return 'Blouses';
    if (/shirt|polo/.test(s)) return 'Shirts';
    if (/tee|t-shirt|tshirt/.test(s)) return 'T-shirts';
    if (/bag|belt|watch|necklace|earring|sunglass|scarf|hat|cap/.test(s)) return 'Accessories';
    if (/gym|yoga|sport|active|legging/.test(s)) return 'Activewear';
    return 'Tops';
  }

  function cleanDisplayName(filename) {
    const base = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    if (!base) return 'Uploaded Garment';
    return base.charAt(0).toUpperCase() + base.slice(1);
  }

  // Queue controller
  const queueState = {
    pending: [],
    isProcessing: false
  };

  async function processIncomingFiles(fileList, existingWardrobe, onProgress, onComplete) {
    const rawFiles = Array.from(fileList || []);
    if (!rawFiles.length) return;

    queueState.isProcessing = true;
    const expandedImages = [];
    const warnings = [];

    for (let i = 0; i < rawFiles.length; i++) {
      const f = rawFiles[i];
      const lower = f.name.toLowerCase();
      if (f.type.startsWith('image/') || IMAGE_EXT_RE.test(lower)) {
        expandedImages.push(f);
      } else if (lower.endsWith('.zip')) {
        onProgress({ pct: Math.round((i / rawFiles.length) * 30), label: 'Extracting ZIP archive: ' + f.name + '…' });
        try {
          const imgs = await extractImagesFromZip(f);
          if (!imgs.length) warnings.push('ZIP "' + f.name + '" contained no supported images.');
          expandedImages.push(...imgs);
        } catch (err) {
          warnings.push('Could not unpack "' + f.name + '": ' + err.message);
        }
      } else if (lower.endsWith('.pdf')) {
        onProgress({ pct: Math.round((i / rawFiles.length) * 30), label: 'Scanning PDF for clothing images: ' + f.name + '…' });
        try {
          const imgs = await extractImagesFromPdf(f);
          if (!imgs.length) warnings.push('PDF "' + f.name + '" had no directly embedded JPEG/RGB images (scanned/vector-only PDFs require image export first).');
          expandedImages.push(...imgs);
        } catch (err) {
          warnings.push('Could not read PDF "' + f.name + '": ' + err.message);
        }
      }
      await yieldFrame();
    }

    if (!expandedImages.length) {
      queueState.isProcessing = false;
      onComplete({ added: 0, warnings });
      return;
    }

    // Precompute existing hashes and lazy-ready vector list
    const existingHashes = new Map();
    existingWardrobe.forEach((it) => {
      if (it.sha256) existingHashes.set(it.sha256, it);
    });
    queueState.pending.forEach((p) => {
      if (p.sha256) existingHashes.set(p.sha256, p);
    });

    // Warm fingerprint cache for existing items (instant for seed fingerprints)
    onProgress({ pct: 30, label: `Found ${expandedImages.length} image(s) — checking duplicates…` });
    for (let k = 0; k < existingWardrobe.length; k++) {
      await getItemFingerprint(existingWardrobe[k]);
      if (k % 24 === 0) await yieldFrame();
    }

    for (let i = 0; i < expandedImages.length; i++) {
      const f = expandedImages[i];
      const pct = 30 + Math.round(((i + 1) / expandedImages.length) * 70);
      onProgress({ pct, label: `Processing ${i + 1} of ${expandedImages.length}: ${f.name}` });

      const arrBuf = await f.arrayBuffer();
      const sha256 = await sha256Hex(arrBuf);
      const analysis = await analyzeImageBlob(f);
      if (!analysis) {
        warnings.push('Skipped unreadable image: ' + f.name);
        continue;
      }

      // 1. Exact duplicate check
      let duplicateStatus = 'new';
      let matchedItem = null;
      let similarityScore = 0;

      if (existingHashes.has(sha256)) {
        duplicateStatus = 'exact_duplicate';
        matchedItem = existingHashes.get(sha256);
        similarityScore = 100;
      } else {
        // 2. Visual similarity check
        let bestDist = 1;
        let bestMatch = null;
        for (const existing of existingWardrobe) {
          const eVec = fingerprintCache.get(existing.id);
          if (!eVec) continue;
          const d = vecDistance(analysis.vec, eVec);
          if (d < bestDist) {
            bestDist = d;
            bestMatch = existing;
          }
        }
        if (bestDist < 0.045 && bestMatch) {
          duplicateStatus = 'visually_similar';
          matchedItem = bestMatch;
          similarityScore = Math.round((1 - bestDist) * 100);
        }
      }

      const suggestedName = cleanDisplayName(f.name);
      const suggestedCat = guessCategoryFromName(suggestedName);
      const entry = {
        tempId: 'UP-' + Date.now().toString(36) + '-' + i,
        filename: f.name,
        sha256,
        image: analysis.dataUrl,
        width: analysis.width,
        height: analysis.height,
        vec: analysis.vec,
        name: suggestedName.startsWith('Magnific') ? (analysis.colorName + ' ' + suggestedCat.replace(/s$/, '')) : suggestedName,
        category: suggestedCat,
        primaryColor: analysis.colorName,
        duplicateStatus,
        matchedItemId: matchedItem ? matchedItem.id : null,
        matchedItemName: matchedItem ? matchedItem.name : null,
        matchedItemImage: matchedItem ? matchedItem.image : null,
        similarityScore,
        approved: false
      };

      existingHashes.set(sha256, entry);
      queueState.pending.push(entry);
      await yieldFrame();
    }

    queueState.isProcessing = false;
    onComplete({ added: expandedImages.length, warnings });
  }

  function createWardrobeRecordFromUpload(entry, nextNumber) {
    const id = 'KLOTH-U' + String(nextNumber).padStart(3, '0') + '-' + Math.random().toString(36).slice(2, 5).toUpperCase();
    return {
      id,
      filename: entry.filename,
      image: entry.image,
      width: entry.width || 800,
      height: entry.height || 800,
      format: 'WEBP',
      sha256: entry.sha256,
      name: entry.name || 'Uploaded Wardrobe Item',
      category: entry.category || 'Tops',
      subcategory: entry.category || 'Tops',
      colors: [entry.primaryColor || 'Neutral'],
      primaryColor: entry.primaryColor || 'Neutral',
      secondaryColors: [],
      colorFamily: ['Black', 'Grey', 'Charcoal'].includes(entry.primaryColor) ? 'Blacks & Greys' : (['Blue', 'Navy'].includes(entry.primaryColor) ? 'Blues & Denims' : 'Neutrals'),
      pattern: 'Unverified (user upload)',
      fabricAppearance: 'Locally uploaded — review fabric & cut details',
      textureAppearance: 'Pending user review',
      fit: 'Regular',
      length: 'Regular',
      sleeveType: 'Standard',
      neckline: 'Standard',
      designDetails: ['Imported via local upload tool'],
      distinguishingFeatures: 'Imported by user; color sampled locally on-device (not cloud vision AI)',
      aesthetics: ['Casual'],
      occasions: ['Everyday wear', 'Casual outing'],
      seasons: ['Spring', 'Summer', 'Autumn'],
      weather: ['Mild', 'Warm'],
      formality: 'Casual',
      layeringRole: ['Jeans', 'Trousers', 'Skirts', 'Shorts'].includes(entry.category) ? 'bottom' : (entry.category === 'Dresses' ? 'one_piece' : (['Jackets', 'Blazers', 'Hoodies', 'Coats'].includes(entry.category) ? 'outer_layer' : 'base')),
      suitableFootwear: ['Everyday sneakers'],
      suitableAccessories: ['Everyday bag'],
      colorPairings: ['White', 'Black', 'Blue Denim', 'Beige'],
      tags: ['uploaded', 'review-pending'],
      versatilityScore: 6,
      compatibleItems: [],
      outfitCount: 0,
      usageCount: 0,
      favorite: false,
      archived: false,
      fingerprint: entry.vec ? Array.from(entry.vec, (v) => Math.round(v * 255)) : null,
      notes: 'Imported via upload queue (' + entry.filename + '). Local color estimate: ' + (entry.primaryColor || 'Unknown') + '.',
      isSeed: false
    };
  }

  global.KLOTHUpload = {
    CATEGORIES,
    queueState,
    processIncomingFiles,
    createWardrobeRecordFromUpload
  };
})(window);
