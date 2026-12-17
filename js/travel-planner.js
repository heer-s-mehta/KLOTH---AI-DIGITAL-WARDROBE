/* KLOTH Travel Outfit Planner
 * Builds capsule travel wardrobes using owned garments, maximizing garment reuse
 * across Airport, Sightseeing, Casual, Dinner/Evening, and Adventure outfits.
 */
(function (global) {
  function pickWeatherSeason(destType, weather) {
    if (weather && weather.includes('Cool')) return 'Winter';
    if (weather && weather.includes('Rainy')) return 'Monsoon';
    if (weather && weather.includes('Mild')) return 'Spring';
    if (weather && weather.includes('Warm')) return 'Summer';
    if (destType === 'Mountain') return 'Winter';
    if (destType === 'Beach') return 'Summer';
    return 'Spring';
  }

  function buildTravelPlan(params, activeWardrobe, seedOutfits, travelSeed, rejectedSignatures) {
    const dest = (params.destination || '').trim() || params.destinationType + ' Escape';
    const destType = params.destinationType || 'Beach';
    const days = Math.max(1, Math.min(30, parseInt(params.days, 10) || 4));
    const date = params.travelDate || '';
    const weather = params.weather || 'Auto by destination';
    const activities = (params.activities || '').trim();
    const occPref = params.occasionPref || 'Mixed sightseeing & dinners';

    const itemMap = new Map(activeWardrobe.map((x) => [x.id, x]));
    const outfitMap = new Map(seedOutfits.map((o) => [o.id, o]));
    const destCfg = (travelSeed && travelSeed.destinations && travelSeed.destinations[destType]) || {
      summary: 'Versatile capsule travel edit maximizing reuse.',
      capsuleItems: [],
      outfitRoles: {},
      missingEssentials: ['Comfortable travel footwear', 'Day bag']
    };

    const season = pickWeatherSeason(destType, weather);
    const rejectedSet = new Set(rejectedSignatures || []);

    const isUsableOutfit = (o) => {
      if (!o) return false;
      const sig = o.signature || global.KLOTHEngine.canonicalSig(o.itemIds);
      if (rejectedSet.has(sig)) return false;
      return o.itemIds.every((id) => itemMap.has(id));
    };

    // Assemble role-based trip outfits
    const roles = destCfg.outfitRoles || {};
    const itinerary = [];
    const usedOutfitIds = new Set();

    function addRoleOutfit(roleLabel, candidateId, fallbackOcc, fallbackSea) {
      let chosen = candidateId ? outfitMap.get(candidateId) : null;
      if (!isUsableOutfit(chosen) || usedOutfitIds.has(chosen.id)) {
        const pool = global.KLOTHEngine.filterAndGenerateOutfits({
          seedOutfits,
          activeWardrobe,
          rejectedSignatures,
          occasion: fallbackOcc,
          season: fallbackSea || season,
          count: 4
        });
        chosen = pool.find((x) => !usedOutfitIds.has(x.id)) || pool[0];
      }
      if (chosen) {
        usedOutfitIds.add(chosen.id);
        itinerary.push(Object.assign({}, chosen, { travelRole: roleLabel }));
      }
    }

    // 1. Airport / Transit outfit
    addRoleOutfit('Airport & Transit', roles.airport, 'Everyday wear', season === 'Summer' ? 'Spring' : season);

    // 2. Sightseeing outfits (scale gently with trip length while reusing core pieces)
    const sightIds = Array.isArray(roles.sightseeing) ? roles.sightseeing : [];
    const sightCount = Math.min(3, Math.max(1, Math.ceil(days / 2)));
    for (let i = 0; i < sightCount; i++) {
      addRoleOutfit(`Day ${i + 1} Sightseeing`, sightIds[i], 'Casual outing', season);
    }

    // 3. Casual / Daytime
    const casIds = Array.isArray(roles.casual) ? roles.casual : [];
    addRoleOutfit('Relaxed Casual Look', casIds[0], 'Brunch', season);

    // 4. Dinner & Evening
    const dinIds = Array.isArray(roles.dinner) ? roles.dinner : [];
    const dinCount = days >= 4 ? 2 : 1;
    for (let i = 0; i < dinCount; i++) {
      addRoleOutfit(i === 0 ? 'Dinner & Evening' : 'Special Evening Out', dinIds[i], 'Dinner date', season);
    }

    // 5. Adventure / Activity-specific
    const advIds = Array.isArray(roles.adventure) ? roles.adventure : [];
    const actLower = activities.toLowerCase();
    const advOcc = /party|club|night/.test(actLower) ? 'Party' : (/hike|trek|walk|sport|adventure|beach/.test(actLower) ? 'Casual outing' : 'Everyday wear');
    addRoleOutfit(activities ? `Activity: ${activities.split(',')[0].trim()}` : 'Adventure & Outdoors', advIds[0], advOcc, season);

    // Compute minimal capsule packing list from the itinerary + high-reuse capsule staples
    const itemUseCount = new Map();
    itinerary.forEach((o) => {
      o.itemIds.forEach((id) => {
        itemUseCount.set(id, (itemUseCount.get(id) || 0) + 1);
      });
    });

    // If trip > 5 days, add up to 2 extra versatile tops from the destination capsule for freshness without extra bottoms
    if (days >= 5 && Array.isArray(destCfg.capsuleItems)) {
      let addedExtra = 0;
      for (const cid of destCfg.capsuleItems) {
        const it = itemMap.get(cid);
        if (!it || itemUseCount.has(cid)) continue;
        if (['Tops', 'T-shirts', 'Blouses'].includes(it.category)) {
          itemUseCount.set(cid, 1);
          addedExtra++;
          if (addedExtra >= 2) break;
        }
      }
    }

    const packingItems = Array.from(itemUseCount.entries()).map(([id, reuseCount]) => {
      const it = itemMap.get(id);
      return {
        id,
        name: it.name,
        category: it.category,
        image: it.image,
        primaryColor: it.primaryColor,
        reuseCount,
        selected: true,
        packed: false
      };
    });

    // Sort by category then reuse descending
    packingItems.sort((a, b) => a.category.localeCompare(b.category) || b.reuseCount - a.reuseCount);

    // Extra weather/activity missing travel essentials
    const missingEssentials = [...(destCfg.missingEssentials || [])];
    if (/swim|pool|beach/.test(actLower) && !missingEssentials.some((x) => x.toLowerCase().includes('swim'))) {
      missingEssentials.push('Dedicated swimwear / beach cover-up');
    }
    if (/hike|trek|mountain/.test(actLower) && !missingEssentials.some((x) => x.toLowerCase().includes('hik'))) {
      missingEssentials.push('Trail hiking shoes & weatherproof shell');
    }

    return {
      id: 'TRIP-' + Date.now().toString(36),
      destination: dest,
      destinationType: destType,
      travelDate: date,
      days,
      weather,
      occasionPref: occPref,
      activities,
      summary: destCfg.summary,
      itinerary,
      packingItems,
      missingEssentials: [...new Set(missingEssentials)],
      createdAt: new Date().toISOString()
    };
  }

  global.KLOTHTravel = {
    buildTravelPlan
  };
})(window);
