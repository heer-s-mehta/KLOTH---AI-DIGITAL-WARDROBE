/* KLOTH Outfit, Aesthetic, Seasonal & Layering Engine
 * Serves curated outfits first, composes rule-verified non-repeating looks when needed,
 * respects archived/deleted/rejected constraints, and powers component swaps & studio variations.
 */
(function (global) {
  function roleOf(item) {
    if (!item) return 'top';
    const cat = item.category;
    if (cat === 'Footwear') return 'footwear';
    if (cat === 'Accessories') return 'accessory';
    if (['Jeans', 'Trousers', 'Skirts', 'Shorts'].includes(cat)) return 'bottom';
    if (cat === 'Dresses') return 'dress';
    if (item.layeringRole === 'outer_layer' || ['Jackets', 'Blazers', 'Hoodies', 'Coats'].includes(cat)) return 'outer';
    return 'top';
  }

  function canonicalSig(ids) {
    return [...new Set(ids)].sort().join('|');
  }

  function isNeutral(item) {
    return item.colorFamily === 'Neutrals' || item.colorFamily === 'Blacks & Greys' ||
      ['White', 'Cream', 'Ivory', 'Off-White', 'Black', 'Grey', 'Beige', 'Taupe', 'Oatmeal', 'Ecru'].includes(item.primaryColor);
  }

  function isPatterned(item) {
    const p = (item.pattern || '').toLowerCase();
    return p && !p.startsWith('solid') && !p.includes('heather') && !p.includes('marled');
  }

  function colorsCompatible(a, b) {
    if (!a || !b) return true;
    if (isNeutral(a) || isNeutral(b)) return true;
    const aPairs = new Set((a.colorPairings || []).map((c) => c.toLowerCase()));
    const bPairs = new Set((b.colorPairings || []).map((c) => c.toLowerCase()));
    if (aPairs.has((b.primaryColor || '').toLowerCase()) || bPairs.has((a.primaryColor || '').toLowerCase())) return true;
    if (a.colorFamily === 'Blues & Denims' || b.colorFamily === 'Blues & Denims') return true;
    return false;
  }

  function hydrateOutfitItems(outfit, itemMap) {
    const resolved = [];
    const unavailableIds = [];
    (outfit.itemIds || []).forEach((id) => {
      const it = itemMap.get(id);
      if (!it || it.archived) {
        unavailableIds.push(id);
        if (it) resolved.push(Object.assign({}, it, { _unavailable: true }));
      } else {
        resolved.push(it);
      }
    });
    return { resolved, unavailableIds };
  }

  function computeCompleteness(resolvedItems) {
    const hasFootwear = resolvedItems.some((x) => x.category === 'Footwear');
    const hasAccessory = resolvedItems.some((x) => x.category === 'Accessories');
    if (hasFootwear && hasAccessory) {
      return { status: 'Complete', note: 'Complete look including footwear and accessories' };
    }
    if (hasFootwear) {
      return { status: 'Almost complete', note: 'Includes footwear — no owned accessories in wardrobe yet' };
    }
    return { status: 'Partial', note: 'Partial — No owned footwear or accessories in wardrobe yet' };
  }

  function filterAndGenerateOutfits(options) {
    const {
      seedOutfits,
      activeWardrobe,
      rejectedSignatures,
      occasion = '',
      season = '',
      aesthetic = '',
      aesthetics = [],
      anchorItemId = '',
      count = 6,
      offsetSeed = 0
    } = options;

    const itemMap = new Map(activeWardrobe.map((x) => [x.id, x]));
    const rejectedSet = new Set(rejectedSignatures || []);
    const targetAes = aesthetics.length ? aesthetics : (aesthetic && aesthetic !== 'Any aesthetic' ? [aesthetic] : []);
    const targetOcc = occasion && occasion !== 'Any occasion' ? occasion : '';
    const targetSea = season && season !== 'Any season' ? season : '';

    // 1. Score curated outfits that contain ONLY active, non-rejected items
    const curatedMatches = [];
    for (const o of seedOutfits) {
      const sig = o.signature || canonicalSig(o.itemIds);
      if (rejectedSet.has(sig)) continue;
      if (!o.itemIds.every((id) => itemMap.has(id))) continue;
      if (anchorItemId && !o.itemIds.includes(anchorItemId)) continue;

      let score = 0;
      if (targetOcc) {
        const occMatch = (o.occasions || []).some((x) => x.toLowerCase() === targetOcc.toLowerCase() || (targetOcc === 'Everyday' && x === 'Everyday wear'));
        if (occMatch) score += 5;
        else continue;
      }
      if (targetSea) {
        const seaMatch = (o.seasons || []).some((x) => x.toLowerCase() === targetSea.toLowerCase());
        if (seaMatch) score += 4;
        else continue;
      }
      if (targetAes.length) {
        const hits = targetAes.filter((a) => (o.aesthetics || []).some((oa) => oa.toLowerCase() === a.toLowerCase())).length;
        if (hits > 0) score += hits * 5;
        else continue;
      }

      // Bonus for underused items in the outfit
      const underusedBonus = o.itemIds.reduce((acc, id) => {
        const it = itemMap.get(id);
        return acc + (it && (it.usageCount || 0) === 0 ? 1 : 0);
      }, 0);
      curatedMatches.push({ outfit: o, score: score + (o.versatilityScore || 7) * 0.2 + underusedBonus * 0.4 });
    }

    curatedMatches.sort((a, b) => b.score - a.score);
    const chosen = [];
    const seenSigs = new Set(rejectedSet);

    // Rotate starting offset cleanly when user hits "Generate" again so fresh looks surface first
    if (curatedMatches.length > 0) {
      const rot = offsetSeed % curatedMatches.length;
      const rotated = curatedMatches.slice(rot).concat(curatedMatches.slice(0, rot));
      for (const m of rotated) {
        const sig = m.outfit.signature || canonicalSig(m.outfit.itemIds);
        if (seenSigs.has(sig)) continue;
        seenSigs.add(sig);
        chosen.push(Object.assign({}, m.outfit));
        if (chosen.length >= count) break;
      }
    }

    // 2. If fewer curated looks matched (e.g. specific niche filter or custom uploaded items),
    // compose strictly compatible, non-duplicate outfits from active wardrobe
    if (chosen.length < count) {
      const composed = composeRuleBasedOutfits({
        activeWardrobe,
        seenSigs,
        targetOcc,
        targetSea,
        targetAes,
        anchorItemId,
        needed: count - chosen.length
      });
      chosen.push(...composed);
    }

    return chosen;
  }

  function composeRuleBasedOutfits({ activeWardrobe, seenSigs, targetOcc, targetSea, targetAes, anchorItemId, needed }) {
    const out = [];
    if (activeWardrobe.length < 2) return out;

    const matchItem = (it) => {
      if (targetSea && !(it.seasons || []).includes(targetSea)) return false;
      if (targetOcc) {
        const normOcc = targetOcc === 'Everyday' ? 'Everyday wear' : targetOcc;
        if (!(it.occasions || []).includes(normOcc)) return false;
      }
      if (targetAes.length && !targetAes.some((a) => (it.aesthetics || []).includes(a))) return false;
      return true;
    };

    const tops = activeWardrobe.filter((x) => roleOf(x) === 'top').sort((a, b) => (a.usageCount || 0) - (b.usageCount || 0));
    const bottoms = activeWardrobe.filter((x) => roleOf(x) === 'bottom').sort((a, b) => (a.usageCount || 0) - (b.usageCount || 0));
    const dresses = activeWardrobe.filter((x) => roleOf(x) === 'dress').sort((a, b) => (a.usageCount || 0) - (b.usageCount || 0));
    const outers = activeWardrobe.filter((x) => roleOf(x) === 'outer').sort((a, b) => (a.usageCount || 0) - (b.usageCount || 0));
    const shoes = activeWardrobe.filter((x) => roleOf(x) === 'footwear');

    const anchor = anchorItemId ? activeWardrobe.find((x) => x.id === anchorItemId) : null;
    const fTops = tops.filter(matchItem).length ? tops.filter(matchItem) : tops;
    const fBottoms = bottoms.filter(matchItem).length ? bottoms.filter(matchItem) : bottoms;
    const fDresses = dresses.filter(matchItem).length ? dresses.filter(matchItem) : dresses;
    const fOuters = outers.filter(matchItem).length ? outers.filter(matchItem) : outers;

    let attempts = 0;
    const maxAttempts = 250;

    while (out.length < needed && attempts < maxAttempts) {
      attempts++;
      let candidateIds = [];

      if (anchor) {
        const ar = roleOf(anchor);
        if (ar === 'dress') {
          const lay = fOuters[(attempts - 1) % Math.max(1, fOuters.length)];
          candidateIds = lay && colorsCompatible(anchor, lay) ? [anchor.id, lay.id] : [anchor.id];
        } else if (ar === 'bottom') {
          const t = fTops[(attempts - 1) % Math.max(1, fTops.length)];
          if (!t || !colorsCompatible(t, anchor)) continue;
          if (isPatterned(t) && isPatterned(anchor)) continue;
          candidateIds = [t.id, anchor.id];
        } else if (ar === 'outer') {
          const t = fTops[(attempts - 1) % Math.max(1, fTops.length)];
          const b = fBottoms[Math.floor((attempts - 1) / Math.max(1, fTops.length)) % Math.max(1, fBottoms.length)];
          if (!t || !b || !colorsCompatible(t, b) || !colorsCompatible(t, anchor)) continue;
          if (isPatterned(t) && isPatterned(b)) continue;
          candidateIds = [t.id, anchor.id, b.id];
        } else {
          const b = fBottoms[(attempts - 1) % Math.max(1, fBottoms.length)];
          if (!b || !colorsCompatible(anchor, b)) continue;
          if (isPatterned(anchor) && isPatterned(b)) continue;
          candidateIds = [anchor.id, b.id];
          if (attempts % 2 === 0 && fOuters.length) {
            const o = fOuters[attempts % fOuters.length];
            if (o && o.id !== anchor.id && colorsCompatible(anchor, o) && !isPatterned(o)) {
              candidateIds.push(o.id);
            }
          }
        }
      } else {
        if (attempts % 5 === 0 && fDresses.length && fOuters.length) {
          const d = fDresses[attempts % fDresses.length];
          const o = fOuters[(attempts + 1) % fOuters.length];
          if (!colorsCompatible(d, o)) continue;
          candidateIds = [d.id, o.id];
        } else if (fTops.length && fBottoms.length) {
          const ti = (attempts * 3) % fTops.length;
          const bi = (attempts * 5 + Math.floor(attempts / fTops.length)) % fBottoms.length;
          const t = fTops[ti];
          const b = fBottoms[bi];
          if (t.id === b.id || !colorsCompatible(t, b)) continue;
          if (isPatterned(t) && isPatterned(b)) continue;
          candidateIds = [t.id, b.id];
          if ((targetSea === 'Winter' || targetSea === 'Autumn' || attempts % 3 === 0) && fOuters.length) {
            const o = fOuters[attempts % fOuters.length];
            if (o && o.id !== t.id && colorsCompatible(t, o) && colorsCompatible(b, o) && !(isPatterned(t) && isPatterned(o))) {
              candidateIds.push(o.id);
            }
          }
        }
      }

      if (shoes.length && candidateIds.length) {
        candidateIds.push(shoes[attempts % shoes.length].id);
      }

      candidateIds = [...new Set(candidateIds)];
      if (candidateIds.length < 2) continue;
      const sig = canonicalSig(candidateIds);
      if (seenSigs.has(sig)) continue;
      seenSigs.add(sig);

      const items = candidateIds.map((id) => activeWardrobe.find((x) => x.id === id)).filter(Boolean);
      const comp = computeCompleteness(items);
      const aesLabel = targetAes[0] || (items[0].aesthetics || ['Casual'])[0];
      const occLabel = targetOcc || (items[0].occasions || ['Casual outing'])[0];
      const seaLabel = targetSea || (items[0].seasons || ['Spring'])[0];

      out.push({
        id: 'COMP-' + Date.now().toString(36) + '-' + out.length,
        title: `${aesLabel} ${items[0].primaryColor} & ${items[1].primaryColor} Edit`,
        name: `${aesLabel} ${items[0].primaryColor} & ${items[1].primaryColor} Edit`,
        itemIds: candidateIds,
        signature: sig,
        aesthetics: targetAes.length ? targetAes : [aesLabel],
        occasions: [occLabel],
        seasons: [seaLabel],
        destinationTypes: ['City holiday'],
        collections: ['Custom Generated'],
        stylingExplanation: `Pairs your ${items[0].name.toLowerCase()} with ${items[1].name.toLowerCase()}${items[2] ? ' and ' + items[2].name.toLowerCase() : ''} using compatible proportions and balanced ${items[0].primaryColor}/${items[1].primaryColor} tones.`,
        layeringAdvice: items[2] ? `Includes ${items[2].name} as a finishing outer layer.` : 'Layer with an owned cardigan, blazer, or jacket if evening temperatures cool.',
        accessoryAdvice: items[0].suitableFootwear ? `Suggested unowned finishing pieces: ${(items[0].suitableFootwear || []).slice(0, 2).join(', ')}.` : 'Add footwear/accessories when uploaded.',
        completeness: comp.status,
        completenessNote: comp.note,
        missingEssentials: shoes.length ? ['Accessories'] : ['Footwear', 'Accessories'],
        versatilityScore: 8,
        isCurated: false,
        saved: false,
        favorite: false
      });
    }

    return out;
  }

  function getSwapAlternatives(outfit, targetItemId, activeWardrobe) {
    const target = activeWardrobe.find((x) => x.id === targetItemId);
    if (!target) return [];
    const targetRole = roleOf(target);
    const otherIds = new Set((outfit.itemIds || []).filter((id) => id !== targetItemId));
    const others = [...otherIds].map((id) => activeWardrobe.find((x) => x.id === id)).filter(Boolean);

    const scored = [];
    for (const cand of activeWardrobe) {
      if (cand.id === targetItemId || otherIds.has(cand.id)) continue;
      if (roleOf(cand) !== targetRole) continue;
      let score = 0;
      for (const o of others) {
        if (colorsCompatible(cand, o)) score += 3;
        if (isPatterned(cand) && isPatterned(o)) score -= 4;
        score += (cand.aesthetics || []).filter((a) => (o.aesthetics || []).includes(a)).length * 2;
        score += (cand.seasons || []).filter((s) => (o.seasons || []).includes(s)).length;
      }
      if ((outfit.aesthetics || []).some((a) => (cand.aesthetics || []).includes(a))) score += 4;
      if ((outfit.seasons || []).some((s) => (cand.seasons || []).includes(s))) score += 2;
      scored.push({ item: cand, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 10).map((x) => x.item);
  }

  // Layering & Styling Studio: generate 4 styling directions around ANY chosen garment
  function generateStudioVariations(baseItem, activeWardrobe) {
    if (!baseItem) return [];
    const baseRole = roleOf(baseItem);
    const others = activeWardrobe.filter((x) => x.id !== baseItem.id);

    const directions = [
      { key: 'Casual', label: 'Casual Everyday', filter: (x) => (x.aesthetics || []).some((a) => ['Casual', 'Streetwear', 'European Summer'].includes(a)) },
      { key: 'Formal', label: 'Smart & Polished', filter: (x) => (x.aesthetics || []).some((a) => ['Formal', 'Old Money', 'Quiet Luxury', 'Chic'].includes(a)) },
      { key: 'Minimalist', label: 'Clean Minimalist', filter: (x) => (x.aesthetics || []).some((a) => ['Minimalist', 'Quiet Luxury', 'Korean Fashion'].includes(a)) && isNeutral(x) },
      { key: 'Statement', label: 'Statement & Layered', filter: (x) => (x.aesthetics || []).some((a) => ['Y2K', 'Maximalist', 'Bohemian', 'Indo-Western', 'Coquette', 'Vintage'].includes(a)) }
    ];

    const usedSigs = new Set();
    const variations = [];

    for (const dir of directions) {
      let comboIds = [baseItem.id];
      const pickBest = (pool, excludeIds) => {
        const ranked = pool
          .filter((x) => !excludeIds.has(x.id) && colorsCompatible(baseItem, x))
          .map((x) => {
            let sc = dir.filter(x) ? 6 : 0;
            if ((baseItem.compatibleItems || []).includes(x.id)) sc += 4;
            sc += (x.seasons || []).filter((s) => (baseItem.seasons || []).includes(s)).length;
            if (isPatterned(baseItem) && isPatterned(x)) sc -= 5;
            return { item: x, sc };
          })
          .sort((a, b) => b.sc - a.sc);
        return ranked[0] ? ranked[0].item : null;
      };

      const ex = new Set(comboIds);
      if (baseRole === 'dress') {
        const outer = pickBest(others.filter((x) => roleOf(x) === 'outer'), ex);
        if (outer) comboIds.push(outer.id);
      } else if (baseRole === 'bottom') {
        const top = pickBest(others.filter((x) => roleOf(x) === 'top'), ex);
        if (top) { comboIds.push(top.id); ex.add(top.id); }
        const outer = pickBest(others.filter((x) => roleOf(x) === 'outer'), ex);
        if (outer && (dir.key !== 'Minimalist' || isNeutral(outer))) comboIds.push(outer.id);
      } else if (baseRole === 'outer') {
        const top = pickBest(others.filter((x) => roleOf(x) === 'top'), ex);
        if (top) { comboIds.push(top.id); ex.add(top.id); }
        const bottom = pickBest(others.filter((x) => roleOf(x) === 'bottom'), ex);
        if (bottom) comboIds.push(bottom.id);
      } else {
        // top
        const bottom = pickBest(others.filter((x) => roleOf(x) === 'bottom'), ex);
        if (bottom) { comboIds.push(bottom.id); ex.add(bottom.id); }
        const outer = pickBest(others.filter((x) => roleOf(x) === 'outer'), ex);
        if (outer) comboIds.push(outer.id);
      }

      const sig = canonicalSig(comboIds);
      if (comboIds.length < 2 || usedSigs.has(sig)) continue;
      usedSigs.add(sig);

      const items = comboIds.map((id) => activeWardrobe.find((x) => x.id === id)).filter(Boolean);
      const layers = items.filter((x) => x.id !== baseItem.id);
      variations.push({
        id: `STUDIO-${baseItem.id}-${dir.key}`,
        title: `${dir.label}: ${baseItem.name.split(' ').slice(0, 3).join(' ')}`,
        name: `${dir.label} Styling`,
        itemIds: comboIds,
        signature: sig,
        aesthetics: [dir.key === 'Statement' ? 'Chic' : dir.key],
        occasions: baseItem.occasions || ['Casual outing'],
        seasons: baseItem.seasons || ['Spring'],
        style: dir.label,
        stylingExplanation: `Uses ${layers.map((x) => x.name).join(' + ')} to shift your ${baseItem.name.toLowerCase()} into a ${dir.label.toLowerCase()} mood with balanced silhouette and ${items.map((x) => x.primaryColor).join(' / ')} tones.`,
        layeringAdvice: `Base piece: ${baseItem.name} (${baseItem.fit}). Supporting pieces balance texture (${baseItem.textureAppearance || 'clean finish'}) and hem proportion.`,
        accessoryAdvice: `Finish with unowned ${(baseItem.suitableFootwear || ['clean sneakers'])[0].toLowerCase()}.`,
        completeness: 'Partial',
        completenessNote: 'Partial — No owned footwear or accessories yet',
        isCurated: false,
        saved: false
      });
    }

    return variations;
  }

  function buildSeasonalAnalysis(seasonName, activeWardrobe, seedOutfits, rejectedSignatures) {
    const seasonalItems = activeWardrobe.filter((x) => (x.seasons || []).includes(seasonName));
    const seasonalOutfits = filterAndGenerateOutfits({
      seedOutfits,
      activeWardrobe,
      rejectedSignatures,
      season: seasonName,
      count: 9
    });

    const SEASON_GUIDES = {
      Summer: {
        summary: 'Strong summer lineup with breathable cotton sundresses, eyelet & block-print pieces, smocked camisoles, boxy tees, linen-blend wide trousers, and floral shorts.',
        fabricNotes: 'Prioritize lightweight poplin, linen-look weaves, open crochet, and sleeveless ribbed tanks.',
        gaps: ['Flat leather summer sandals / slides', 'UV sunglasses & wide-brim hat', 'Additional casual shorts (only 1 printed pair KLOTH-073 owned)']
      },
      Winter: {
        summary: 'Rich sweater collection (25 knit/sweatshirt options) and 7 hoodies, paired with full-length denim, faux-leather pants, and tailored wool-look trousers.',
        fabricNotes: 'Layer fine-ribbed mock-necks & crewnecks underneath your plush faux-fur hoodie (KLOTH-093), moto jacket (KLOTH-098), or open blazer (KLOTH-100).',
        gaps: ['Long tailored wool coat or heavy down puffer (0 owned)', 'Thermal base layers & scarves', 'Closed winter boots / Chelsea boots']
      },
      Monsoon: {
        summary: 'Practical quick-dry rayon/chiffon tunics, cropped frayed-hem mom jeans (KLOTH-031), slim chinos (KLOTH-094), and light zip hoodies.',
        fabricNotes: 'Avoid floor-skimming ivory pleated trousers on rainy commutes; favor cropped hems and breathable cotton tops.',
        gaps: ['Waterproof trench / rain jacket', 'Water-resistant clogs or monsoon sandals', 'Compact water-resistant tote']
      },
      Spring: {
        summary: 'Peak season for your wardrobe—floral blouses, puff sleeves, cropped cardigans, sweater vests, denim trucker jacket, and wrap mini dresses shine here.',
        fabricNotes: 'Ideal temperature range for sleeveless vests layered over crisp boxy tees and lightweight boleros over sundresses.',
        gaps: ['White leather sneakers', 'Canvas or raffia spring shoulder bag']
      },
      Autumn: {
        summary: 'Standout espresso corduroy jacket (KLOTH-084), taupe suede waterfall jacket (KLOTH-056), terracotta chevron knit (KLOTH-061), argyle vest, and faux-leather pleats.',
        fabricNotes: 'Combine warm earth tones (chocolate, espresso, terracotta, oatmeal, olive) with medium-wash denim and ankle-ready silhouettes.',
        gaps: ['Brown or black ankle boots', 'Structured suede/leather crossbody bag']
      }
    };

    return {
      season: seasonName,
      guide: SEASON_GUIDES[seasonName] || SEASON_GUIDES.Spring,
      items: seasonalItems,
      outfits: seasonalOutfits
    };
  }

  global.KLOTHEngine = {
    roleOf,
    canonicalSig,
    hydrateOutfitItems,
    computeCompleteness,
    filterAndGenerateOutfits,
    getSwapAlternatives,
    generateStudioVariations,
    buildSeasonalAnalysis
  };
})(window);
