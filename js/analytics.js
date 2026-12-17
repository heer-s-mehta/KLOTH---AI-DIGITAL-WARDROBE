/* KLOTH Wardrobe Analytics & Gap Analysis Engine
 * Computes real metrics from actual wardrobe inventory and curated/saved outfits.
 */
(function (global) {
  const ALL_CATEGORIES = ['Tops', 'Shirts', 'T-shirts', 'Blouses', 'Jeans', 'Trousers', 'Skirts', 'Shorts', 'Dresses', 'Jackets', 'Blazers', 'Sweaters', 'Hoodies', 'Coats', 'Ethnic wear', 'Activewear', 'Footwear', 'Accessories'];
  const ALL_SEASONS = ['Summer', 'Winter', 'Monsoon', 'Spring', 'Autumn'];
  const ALL_OCCASIONS = ['Office', 'College', 'Business meeting', 'Casual outing', 'Brunch', 'Dinner date', 'Party', 'Wedding', 'Festival', 'Gym', 'Sports', 'Everyday wear', 'Formal event'];

  function computeAnalytics(allItems, allOutfits) {
    const active = allItems.filter((x) => !x.archived);
    const archived = allItems.filter((x) => x.archived);

    // 1. Category counts across all 18 categories
    const catCounts = {};
    ALL_CATEGORIES.forEach((c) => (catCounts[c] = 0));
    active.forEach((it) => {
      catCounts[it.category] = (catCounts[it.category] || 0) + 1;
    });

    const sortedCats = Object.entries(catCounts).sort((a, b) => b[1] - a[1]);
    const mostOwnedCats = sortedCats.filter(([, c]) => c > 0).slice(0, 5);
    const missingCats = sortedCats.filter(([, c]) => c === 0).map(([k]) => k);
    const sparseCats = sortedCats.filter(([, c]) => c > 0 && c <= 3);

    // 2. Color distribution
    const colorMap = {};
    const familyMap = {};
    active.forEach((it) => {
      const pc = it.primaryColor || (it.colors && it.colors[0]) || 'Unknown';
      colorMap[pc] = (colorMap[pc] || 0) + 1;
      const cf = it.colorFamily || 'Neutrals';
      familyMap[cf] = (familyMap[cf] || 0) + 1;
    });
    const dominantColors = Object.entries(colorMap).sort((a, b) => b[1] - a[1]);

    const colorCheck = [
      { label: 'Yellow / Mustard / Gold accents', match: (x) => /yellow|mustard|gold/i.test((x.colors || []).join(' ')) },
      { label: 'Orange / Rust solids', match: (x) => /orange/i.test((x.colors || []).join(' ')) },
      { label: 'Deep Emerald / Teal', match: (x) => /emerald|teal/i.test((x.colors || []).join(' ')) },
      { label: 'Purple / Plum / Lavender', match: (x) => /purple|lavender|plum/i.test((x.colors || []).join(' ')) }
    ];
    const missingColors = colorCheck.filter((c) => active.filter(c.match).length <= 1).map((c) => c.label);

    // 3. Usage frequency & versatility
    const frequentlyUsed = [...active].filter((x) => (x.usageCount || 0) >= 2).sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0)).slice(0, 8);
    const underutilised = active.filter((x) => (x.usageCount || 0) < 2);
    const outfitRefCounts = {};
    allOutfits.forEach((o) => {
      (o.itemIds || []).forEach((id) => (outfitRefCounts[id] = (outfitRefCounts[id] || 0) + 1));
    });

    const mostVersatile = [...active]
      .sort((a, b) => ((b.versatilityScore || 5) + (outfitRefCounts[b.id] || 0)) - ((a.versatilityScore || 5) + (outfitRefCounts[a.id] || 0)))
      .slice(0, 8);
    const limitedPairing = active.filter((x) => (x.versatilityScore || 6) <= 6 || (outfitRefCounts[x.id] || 0) <= 1).slice(0, 8);

    // 4. Repetitive purchase clusters (detected dynamically by category + color family)
    const clusterGroups = {};
    active.forEach((it) => {
      const key = `${it.category} · ${it.colorFamily || it.primaryColor}`;
      if (!clusterGroups[key]) clusterGroups[key] = [];
      clusterGroups[key].push(it);
    });
    const repetitiveClusters = Object.entries(clusterGroups)
      .filter(([, arr]) => arr.length >= 4)
      .map(([label, arr]) => ({ label, count: arr.length, items: arr }))
      .sort((a, b) => b.count - a.count);

    // 5. Seasonal & Occasion coverage
    const seasonCounts = ALL_SEASONS.map((s) => ({
      season: s,
      items: active.filter((x) => (x.seasons || []).includes(s)).length,
      outfits: allOutfits.filter((o) => (o.seasons || []).includes(s)).length
    }));
    const occasionCounts = ALL_OCCASIONS.map((occ) => ({
      occasion: occ,
      items: active.filter((x) => (x.occasions || []).includes(occ)).length,
      outfits: allOutfits.filter((o) => (o.occasions || []).includes(occ)).length
    })).sort((a, b) => a.outfits - b.outfits);

    const seasonalGaps = [];
    if (catCounts.Coats === 0) seasonalGaps.push('Winter / Monsoon outerwear gap: 0 heavy wool coats or waterproof rain trenches owned.');
    if (catCounts.Footwear === 0) seasonalGaps.push('All-season footwear gap: 0 shoes owned (sandals for Summer, waterproof footwear for Monsoon, boots for Winter).');
    if (catCounts.Shorts <= 1) seasonalGaps.push('Peak Summer bottom gap: only ' + catCounts.Shorts + ' pair of shorts owned.');

    const occasionGaps = occasionCounts
      .filter((o) => o.outfits <= 6 || ['Gym', 'Sports', 'Wedding'].includes(o.occasion))
      .map((o) => `${o.occasion}: ${o.items} compatible pieces, ${o.outfits} curated outfits`);

    // 6. Potential new outfit score & style profile score (grounded in actual category coverage)
    const populatedCats = Object.values(catCounts).filter((c) => c > 0).length;
    const styleScore = active.length
      ? Math.min(98, Math.round((populatedCats / ALL_CATEGORIES.length) * 55 + Math.min(1, allOutfits.length / 80) * 35 + Math.min(1, active.length / 100) * 10))
      : 0;

    return {
      totalItems: active.length,
      archivedCount: archived.length,
      populatedCategoriesCount: populatedCats,
      styleScore,
      catCounts,
      sortedCats,
      mostOwnedCats,
      missingCats,
      sparseCats,
      dominantColors,
      familyMap,
      missingColors,
      frequentlyUsed,
      underutilised,
      mostVersatile,
      limitedPairing,
      repetitiveClusters,
      seasonCounts,
      occasionCounts,
      seasonalGaps,
      occasionGaps,
      totalOutfits: allOutfits.length,
      outfitRefCounts
    };
  }

  function computeShoppingRecommendations(allItems, shoppingSeed, options) {
    const { budget = 0, priority = 'Versatility', purchasedIds = [], dismissedIds = [] } = options || {};
    const active = allItems.filter((x) => !x.archived);
    const hasFootwear = active.some((x) => x.category === 'Footwear');
    const hasAccessories = active.some((x) => x.category === 'Accessories');
    const hasCoats = active.some((x) => x.category === 'Coats');
    const hasActivewear = active.some((x) => x.category === 'Activewear');
    const purchasedSet = new Set(purchasedIds);
    const dismissedSet = new Set(dismissedIds);

    const baseRecs = (shoppingSeed && shoppingSeed.recommendations) || [];
    const ranked = baseRecs
      .filter((r) => !dismissedSet.has(r.id))
      .map((r) => {
        let score = 0;
        if (priority && (r.priorityTags || []).includes(priority)) score += 20;
        if (r.category === 'Footwear' && !hasFootwear) score += 30;
        if (r.category === 'Accessories' && !hasAccessories) score += 24;
        if (r.category === 'Coats' && !hasCoats) score += 18;
        if (r.category === 'Activewear' && !hasActivewear) score += 14;
        score += (r.complementsCount || 0) * 0.25 + (r.potentialNewOutfits || 0) * 0.35;

        const withinBudget = !budget || budget <= 0 || (r.estimatedCostInr || 0) <= budget;
        if (!withinBudget) score -= 12;

        return Object.assign({}, r, {
          computedScore: score,
          withinBudget,
          isPurchased: purchasedSet.has(r.id),
          currentlyOwnedInCategory: active.filter((x) => x.category === r.category).length
        });
      })
      .sort((a, b) => Number(a.isPurchased) - Number(b.isPurchased) || b.computedScore - a.computedScore);

    return {
      recommendations: ranked,
      avoidList: (shoppingSeed && shoppingSeed.repetitiveCategoriesToAvoid) || []
    };
  }

  global.KLOTHAnalytics = {
    ALL_CATEGORIES,
    ALL_SEASONS,
    ALL_OCCASIONS,
    computeAnalytics,
    computeShoppingRecommendations
  };
})(window);
