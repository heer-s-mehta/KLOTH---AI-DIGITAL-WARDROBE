/* KLOTH Digital Wardrobe — Main Frontend Controller
 * Connects the 117 analyzed items, 85 curated outfits, 16 aesthetics, travel planner,
 * layering studio, upload manager, analytics, and shopping gap recommendations
 * directly to the KLOTH UI without altering the design system.
 */
(function (global) {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const CATEGORIES = ['All', 'Tops', 'Shirts', 'T-shirts', 'Blouses', 'Jeans', 'Trousers', 'Skirts', 'Shorts', 'Dresses', 'Jackets', 'Blazers', 'Sweaters', 'Hoodies', 'Coats', 'Ethnic wear', 'Activewear', 'Footwear', 'Accessories'];
  const AESTHETICS = ['Old Money', 'Chic', 'Minimalist', 'Maximalist', 'Y2K', 'Streetwear', 'Casual', 'Formal', 'Traditional', 'Indo-Western', 'Coquette', 'Vintage', 'Bohemian', 'Quiet Luxury', 'Korean Fashion', 'European Summer'];
  const OCCASIONS = ['Office', 'College', 'Business meeting', 'Casual outing', 'Brunch', 'Dinner date', 'Party', 'Wedding', 'Festival', 'Gym', 'Sports', 'Everyday wear', 'Formal event'];
  const SEASONS = ['Summer', 'Winter', 'Monsoon', 'Spring', 'Autumn'];
  const COLOR_OPTIONS = ['Black', 'White', 'Cream', 'Off-White', 'Ivory', 'Blue', 'Navy', 'Sky Blue', 'Grey', 'Charcoal', 'Beige', 'Taupe', 'Brown', 'Green', 'Olive', 'Red', 'Terracotta', 'Burgundy', 'Pink', 'Purple'];

  let seedData = null;
  let userState = null;
  let mediaMap = {};
  let wardrobe = [];
  let savedOutfits = [];
  let generatedLooks = [];
  let studioLooks = [];
  let aestheticLooks = [];
  let occasionLooks = [];
  let selectedAesthetics = ['Old Money'];
  let activeOccasion = 'Office';
  let activeSeason = 'Summer';
  let activeLookbookFilter = 'ALL';
  let lookbookItemFilter = '';
  let overviewTab = 'recent';
  let generatorOffset = 0;

  function activeItems() {
    return wardrobe.filter((x) => !x.archived);
  }

  function itemById(id) {
    return wardrobe.find((x) => x.id === id);
  }

  function allKnownOutfits() {
    const map = new Map();
    (seedData.outfits || []).forEach((o) => map.set(o.id, o));
    savedOutfits.forEach((o) => map.set(o.id, o));
    return Array.from(map.values());
  }

  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function imageBox(it) {
    if (it && it.image) {
      return `<img src="${esc(it.image)}" alt="${esc(it.name)}" loading="lazy">`;
    }
    return `<div class="placeholder-garment">◇</div>`;
  }

  function itemCard(it) {
    const colorTxt = (it.colors && it.colors.length) ? it.colors.join(' / ') : (it.primaryColor || 'Color not set');
    const archivedTag = it.archived ? '<span class="pill" style="position:absolute;left:9px;top:9px;background:#080808;color:#fff">Archived</span>' : '';
    const wearBadge = (it.usageCount || 0) > 0 ? ` · Worn ${it.usageCount}×` : '';
    return `<article class="item-card" data-id="${esc(it.id)}">
      <div class="item-visual" data-detail="${esc(it.id)}">
        ${imageBox(it)}
        ${archivedTag}
        <button class="heart ${it.favorite ? 'on' : ''}" data-fav="${esc(it.id)}" title="Favourite">${it.favorite ? '♥' : '♡'}</button>
      </div>
      <div class="item-info" data-detail="${esc(it.id)}">
        <b>${esc(it.name)}</b>
        <small>${esc(it.category)} · ${esc(colorTxt)}${wearBadge}</small>
      </div>
    </article>`;
  }

  function outfitCard(o, idx, context = 'generated') {
    const itemMap = new Map(wardrobe.map((x) => [x.id, x]));
    const { resolved, unavailableIds } = KLOTHEngine.hydrateOutfitItems(o, itemMap);
    const isSaved = savedOutfits.some((x) => (x.signature || KLOTHEngine.canonicalSig(x.itemIds)) === (o.signature || KLOTHEngine.canonicalSig(o.itemIds)));
    const savedMatch = savedOutfits.find((x) => x.id === o.id || (x.signature && x.signature === o.signature));
    const isFav = (savedMatch && savedMatch.favorite) || o.favorite;
    const previewItems = resolved.slice(0, 4);
    const extraCount = Math.max(0, resolved.length - 4);
    const comp = KLOTHEngine.computeCompleteness(resolved.filter((x) => !x._unavailable));
    const badgeText = unavailableIds.length ? 'Contains archived item' : comp.status;
    const pillBg = unavailableIds.length ? '#fff0f3;color:#c92a54' : (comp.status === 'Complete' ? '#e8fbe9;color:#1d6d34' : '#f2f3f5;color:#555');

    const thumbHtml = previewItems.map((x) => `
      <div class="mini ${x._unavailable ? 'unavailable' : ''}" data-detail="${esc(x.id)}" title="${esc(x.name)}${x._unavailable ? ' (Archived)' : ''}" style="cursor:pointer;position:relative">
        ${x.image ? `<img src="${esc(x.image)}" alt="${esc(x.name)}" loading="lazy" style="width:100%;height:100%;object-fit:contain;padding:5px;border-radius:8px;${x._unavailable ? 'opacity:.35;filter:grayscale(1)' : ''}">` : '◇'}
      </div>`).join('') + (extraCount ? `<div class="mini" style="font-size:12px;font-weight:800;color:#666">+${extraCount}</div>` : '');

    const chipsHtml = resolved.map((x) =>
      `<span data-detail="${esc(x.id)}" style="cursor:pointer;${x._unavailable ? 'text-decoration:line-through;opacity:.55' : ''}" title="Inspect ${esc(x.name)}">${esc(x.id)} · ${esc(x.name.split(' ').slice(0, 3).join(' '))}${x._unavailable ? ' (Archived)' : ''}</span>`
    ).join('');

    const tagsPill = (o.travelRole || (o.aesthetics && o.aesthetics[0]) || (o.occasions && o.occasions[0]) || o.style || 'Curated Look');

    let actionsHtml = '';
    if (context === 'lookbook') {
      actionsHtml = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
          <button class="btn small ${isFav ? 'lime' : 'soft'}" data-lb-fav="${esc(o.id)}">${isFav ? '♥ Favourited' : '♡ Favourite'}</button>
          <button class="btn small outline" data-swap-open="${esc(context)}:${idx}">⇄ Swap item</button>
          <button class="btn small outline" data-edit-outfit="${esc(o.id)}">Notes / Edit</button>
          <button class="btn small outline" data-export-single="${esc(o.id)}">PDF</button>
          <button class="btn small soft" data-lb-remove="${esc(o.id)}" title="Remove from lookbook">Remove</button>
        </div>`;
    } else {
      actionsHtml = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
          <button class="btn small ${isSaved ? 'lime' : 'black'}" data-save-outfit="${esc(context)}:${idx}">${isSaved ? 'Saved ✓' : 'Save look'}</button>
          <button class="btn small ${isFav ? 'lime' : 'soft'}" data-fav-outfit="${esc(context)}:${idx}" title="Favourite look">${isFav ? '♥' : '♡'}</button>
          <button class="btn small outline" data-swap-open="${esc(context)}:${idx}" title="Swap a garment">⇄ Swap</button>
          <button class="btn small soft" data-reject-outfit="${esc(context)}:${idx}" title="Reject & avoid repeating">✕ Reject</button>
        </div>`;
    }

    return `<article class="outfit-card" data-outfit-id="${esc(o.id)}">
      <div class="outfit-preview">${thumbHtml}</div>
      <div class="outfit-body">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
          <h4>${esc(o.title || o.name)}</h4>
          <span class="pill" style="background:${pillBg};flex:none">${esc(badgeText)}</span>
        </div>
        <p style="margin:6px 0">${esc(o.stylingExplanation || o.reason || '')}</p>
        ${o.layeringAdvice ? `<p style="margin:4px 0;color:#555"><b>Layering:</b> ${esc(o.layeringAdvice)}</p>` : ''}
        ${o.accessoryAdvice ? `<p style="margin:4px 0;color:#666"><b>Styling gap note:</b> ${esc(o.accessoryAdvice)}</p>` : ''}
        ${o.notes ? `<p style="margin:4px 0;color:var(--blue)"><b>Note:</b> ${esc(o.notes)}</p>` : ''}
        <div class="outfit-items">${chipsHtml}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="pill">${esc(tagsPill)}</span>
          ${o.seasons && o.seasons.length ? `<span style="font-size:9px;color:#888">${esc(o.seasons.slice(0, 2).join(' · '))}</span>` : ''}
        </div>
        ${actionsHtml}
      </div>
    </article>`;
  }

  function saveStateAndRender() {
    userState.savedOutfits = savedOutfits;
    KLOTHStorage.saveUserState(userState);
    renderAll();
  }

  function saveItemEdit(item) {
    const fields = ['name', 'category', 'subcategory', 'colors', 'primaryColor', 'secondaryColors', 'pattern', 'fabricAppearance', 'textureAppearance', 'fit', 'length', 'sleeveType', 'neckline', 'designDetails', 'seasons', 'occasions', 'aesthetics', 'tags', 'notes', 'favorite', 'archived', 'usageCount'];
    const ov = {};
    fields.forEach((f) => {
      if (item[f] !== undefined) ov[f] = item[f];
    });
    if (item.isSeed) {
      userState.itemOverrides[item.id] = ov;
    } else {
      const idx = userState.customItems.findIndex((x) => x.id === item.id);
      if (idx !== -1) Object.assign(userState.customItems[idx], ov);
    }
    saveStateAndRender();
  }

  function page(name) {
    document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === 'page-' + name));
    document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.page === name));
    const names = {
      overview: 'Overview', wardrobe: 'My wardrobe', upload: 'Upload clothes',
      outfits: 'AI outfit generator', aesthetics: 'Style aesthetics', occasion: 'Occasion planner',
      seasonal: 'Seasonal planner', travel: 'Travel planner', studio: 'Styling studio',
      lookbook: 'Saved lookbook', analytics: 'Wardrobe insights', shopping: 'Shopping gaps'
    };
    $('crumb').textContent = names[name] || 'KLOTH';
    $('sidebar').classList.remove('open');

    if (name === 'wardrobe') renderWardrobe();
    if (name === 'outfits') renderOutfitGenerator();
    if (name === 'aesthetics') renderAestheticsPage();
    if (name === 'occasion') renderOccasionPage();
    if (name === 'seasonal') renderSeasonalPage();
    if (name === 'travel') renderTravelPage();
    if (name === 'studio') { renderBaseSelect(); renderStudioOutfits(); }
    if (name === 'lookbook') renderSaved();
    if (name === 'analytics') renderAnalytics();
    if (name === 'shopping') renderShopping();
  }

  function renderAll() {
    const active = activeItems();
    const an = KLOTHAnalytics.computeAnalytics(wardrobe, allKnownOutfits());

    $('wardrobeCount').textContent = active.length;
    $('planCount').textContent = `${active.length} active · ${savedOutfits.length} saved looks`;
    const planBar = document.querySelector('.sidebar-bottom .progress span');
    if (planBar) planBar.style.width = `${Math.min(100, Math.round((an.populatedCategoriesCount / 18) * 100))}%`;

    $('statItems').textContent = active.length;
    $('statOutfits').textContent = savedOutfits.length;
    $('statCats').textContent = `${an.populatedCategoriesCount}/18`;
    $('statScore').textContent = active.length ? `${an.styleScore}/100` : '—';
    $('statScore').style.fontSize = '22px';
    $('statScore').style.letterSpacing = '-1px';

    renderOverview(active, an);
    renderWardrobe();
    renderBaseSelect();
    if ($('page-analytics').classList.contains('active')) renderAnalytics();
    if ($('page-lookbook').classList.contains('active')) renderSaved();
    if ($('page-shopping').classList.contains('active')) renderShopping();
  }

  function renderOverview(active, an) {
    // Dynamic day eyebrow
    const dayNames = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
    const ovEyebrow = document.querySelector('#page-overview .eyebrow');
    if (ovEyebrow) ovEyebrow.textContent = `${dayNames[new Date().getDay()]}, YOUR STYLE STARTS HERE`;

    // Left panel: switcher between Recent items, Favourites, Most Versatile, Recent Outfits
    const recHead = document.querySelector('#page-overview .split .panel:first-child .panel-head');
    if (recHead) {
      const titles = { recent: 'Recently added & highlights', fav: 'Favourite pieces', versatile: 'Most versatile pieces', outfits: 'Featured outfits' };
      recHead.innerHTML = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <h3>${titles[overviewTab]}</h3>
          <button class="tab ${overviewTab === 'recent' ? 'active' : ''}" data-ov-tab="recent">Highlights</button>
          <button class="tab ${overviewTab === 'fav' ? 'active' : ''}" data-ov-tab="fav">Favourites</button>
          <button class="tab ${overviewTab === 'versatile' ? 'active' : ''}" data-ov-tab="versatile">Versatile</button>
          <button class="tab ${overviewTab === 'outfits' ? 'active' : ''}" data-ov-tab="outfits">Recent outfits</button>
        </div>
        <button class="btn soft small" data-go="${overviewTab === 'outfits' ? 'lookbook' : 'wardrobe'}">View all →</button>`;
    }

    const container = $('recentItems');
    if (overviewTab === 'fav') {
      const favs = active.filter((x) => x.favorite).slice(0, 8);
      container.className = 'grid item-grid';
      container.innerHTML = favs.map(itemCard).join('') || '<div class="empty" style="grid-column:1/-1;padding:24px"><b>No favourites yet.</b><p>Tap ♥ on any garment to pin your go-to pieces here.</p></div>';
    } else if (overviewTab === 'versatile') {
      container.className = 'grid item-grid';
      container.innerHTML = an.mostVersatile.slice(0, 8).map(itemCard).join('');
    } else if (overviewTab === 'outfits') {
      container.className = 'grid outfit-grid';
      container.style.gridTemplateColumns = 'repeat(2,minmax(0,1fr))';
      const picks = (savedOutfits.length ? savedOutfits : (seedData.outfits || [])).slice(0, 4);
      generatedLooks = picks;
      container.innerHTML = picks.map((o, i) => outfitCard(o, i, 'overview')).join('');
    } else {
      container.className = 'grid item-grid';
      container.style.gridTemplateColumns = '';
      // Show custom uploaded items first, otherwise curated cross-category highlights
      const customs = active.filter((x) => !x.isSeed).reverse();
      const picks = customs.length >= 8 ? customs.slice(0, 8) : customs.concat([
        itemById('KLOTH-001'), itemById('KLOTH-005'), itemById('KLOTH-023'), itemById('KLOTH-064'),
        itemById('KLOTH-088'), itemById('KLOTH-098'), itemById('KLOTH-100'), itemById('KLOTH-103')
      ].filter((x) => x && !x.archived)).slice(0, 8);
      container.innerHTML = picks.map(itemCard).join('');
    }

    // Right panel: Real stylist recommendations + compact category summary
    const notePanel = document.querySelector('#page-overview .split .panel:nth-child(2)');
    if (notePanel) {
      const top3 = an.mostOwnedCats.slice(0, 3).map(([k, v]) => `${k} (${v})`).join(', ');
      notePanel.innerHTML = `
        <div class="panel-head"><h3>Your style note</h3><span>CURATED INSIGHTS</span></div>
        <div class="recommend"><b>Strongest foundation: ${esc(top3)}</b>You have ${active.length} photographed pieces across ${an.populatedCategoriesCount} categories and ${seedData.outfits.length} pre-curated outfits ready to wear.</div>
        <div class="recommend"><b>Top wardrobe gaps</b>${an.missingCats.length ? esc(an.missingCats.join(', ')) + ' are currently at 0 items.' : 'All 18 categories have at least 1 piece!'} All outfits mark missing footwear/accessories honestly.</div>
        <div style="margin:12px 0">
          ${an.sortedCats.slice(0, 5).map(([k, v]) => `<div class="barrow" style="margin:7px 0"><span>${esc(k)}</span><div class="bar"><i style="width:${(v / Math.max(1, active.length)) * 100}%"></i></div><b>${v}</b></div>`).join('')}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn outline small" data-go="analytics">View wardrobe insights</button>
          <button class="btn black small" data-go="shopping">See what to buy</button>
        </div>`;
    }
  }

  function renderWardrobe() {
    const activeTabEl = document.querySelector('#categoryTabs .tab.active');
    const currentCat = activeTabEl ? activeTabEl.dataset.cat : 'All';
    const statusMode = $('statusFilter') ? $('statusFilter').value : 'active';
    const pool = statusMode === 'archived'
      ? wardrobe.filter((x) => x.archived)
      : (statusMode === 'favorites' ? wardrobe.filter((x) => !x.archived && x.favorite) : wardrobe.filter((x) => !x.archived));

    $('categoryTabs').innerHTML = CATEGORIES.map((c) => {
      const cnt = c === 'All' ? pool.length : pool.filter((x) => x.category === c).length;
      return `<button class="tab ${c === currentCat ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)} <span style="opacity:.65;font-weight:500">(${cnt})</span></button>`;
    }).join('');

    const q = ($('globalSearch').value || '').trim().toLowerCase();
    const col = ($('colorFilter').value || '').toLowerCase();
    const sea = $('seasonFilter') ? $('seasonFilter').value : '';
    const occ = $('occasionFilter') ? $('occasionFilter').value : '';
    const aes = $('aestheticFilter') ? $('aestheticFilter').value : '';
    const sort = $('sortFilter').value;

    const filtered = pool.filter((x) => {
      if (currentCat !== 'All' && x.category !== currentCat) return false;
      if (col) {
        const colorsJoined = [...(x.colors || []), x.colorFamily || ''].join(' ').toLowerCase();
        if (!colorsJoined.includes(col)) return false;
      }
      if (sea && !(x.seasons || []).includes(sea)) return false;
      if (occ && !(x.occasions || []).includes(occ)) return false;
      if (aes && !(x.aesthetics || []).includes(aes)) return false;
      if (q) {
        const hay = [
          x.id, x.name, x.category, x.subcategory, ...(x.colors || []), x.pattern,
          x.fabricAppearance, x.fit, ...(x.designDetails || []), x.distinguishingFeatures,
          ...(x.seasons || []), ...(x.occasions || []), ...(x.aesthetics || []), ...(x.tags || [])
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'category') return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
      if (sort === 'color') return (a.primaryColor || '').localeCompare(b.primaryColor || '') || a.name.localeCompare(b.name);
      if (sort === 'wear') return (b.usageCount || 0) - (a.usageCount || 0);
      if (sort === 'rare') return (a.usageCount || 0) - (b.usageCount || 0);
      if (sort === 'fav') return Number(b.favorite) - Number(a.favorite) || a.id.localeCompare(b.id);
      if (sort === 'versatile') return (b.versatilityScore || 0) - (a.versatilityScore || 0);
      // default ID / recently added (custom uploads first, then KLOTH-001..)
      if (a.isSeed !== b.isSeed) return a.isSeed ? 1 : -1;
      return a.id.localeCompare(b.id);
    });

    if ($('wardrobeSummaryLine')) {
      $('wardrobeSummaryLine').textContent = `Showing ${filtered.length} of ${pool.length} ${statusMode === 'archived' ? 'archived' : 'active'} pieces`;
    }

    $('wardrobeGrid').innerHTML = filtered.map(itemCard).join('') || `
      <div class="empty" style="grid-column:1/-1">
        <b>No pieces match your current filters.</b>
        <p>Try clearing search text or switching category/season filters.</p>
        <button class="btn outline" id="clearWardrobeFilters">Reset filters</button>
      </div>`;
  }

  function openItemModal(it) {
    const modalEl = $('modal');
    const innerModal = modalEl.querySelector('.modal');
    if (innerModal) innerModal.style.width = 'min(760px, 100%)';

    $('modalTitle').textContent = `${it.id} · ${it.name}`;
    const itemMap = new Map(wardrobe.map((x) => [x.id, x]));
    const compatItems = (it.compatibleItems || []).map((id) => itemMap.get(id)).filter((x) => x && !x.archived);
    const matchingOutfits = allKnownOutfits().filter((o) => (o.itemIds || []).includes(it.id));

    const pillChecks = (list, selected, cls) => list.map((val) => {
      const checked = (selected || []).includes(val);
      return `<label class="pill" style="cursor:pointer;display:inline-flex;align-items:center;gap:4px;background:${checked ? '#080808;color:#fff' : '#f2f3f5;color:#555'}">
        <input type="checkbox" class="${cls}" value="${esc(val)}" ${checked ? 'checked' : ''} style="display:none"> ${esc(val)}
      </label>`;
    }).join('');

    $('modalBody').innerHTML = `
      <div style="display:grid;grid-template-columns:200px 1fr;gap:18px;align-items:start">
        <div>
          <div class="item-visual" style="height:230px;border-radius:14px">${imageBox(it)}</div>
          <div style="display:grid;gap:6px;margin-top:10px">
            <button class="btn ${it.favorite ? 'lime' : 'soft'} small" id="modalFavBtn">${it.favorite ? '♥ Favourited' : '♡ Favourite'}</button>
            <button class="btn outline small" id="modalWearBtn">＋ Log wear (Used: <b id="modalWearVal">${it.usageCount || 0}</b>×)</button>
            <button class="btn black small" id="modalStyleBtn">Style this item →</button>
          </div>
        </div>
        <div class="form-grid">
          <div class="field" style="grid-column:1/-1"><label>Item name (${esc(it.id)})</label><input id="editName" value="${esc(it.name)}"></div>
          <div class="field"><label>Category</label><select id="editCategory">${CATEGORIES.slice(1).map((c) => `<option ${it.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
          <div class="field"><label>Subcategory</label><input id="editSubcategory" value="${esc(it.subcategory || '')}"></div>
          <div class="field"><label>Primary & secondary colors (comma-separated)</label><input id="editColors" value="${esc((it.colors || []).join(', '))}"></div>
          <div class="field"><label>Pattern</label><input id="editPattern" value="${esc(it.pattern || '')}"></div>
          <div class="field"><label>Fabric appearance</label><input id="editFabric" value="${esc(it.fabricAppearance || '')}"></div>
          <div class="field"><label>Fit & silhouette</label><input id="editFit" value="${esc(it.fit || '')}"></div>
          <div class="field"><label>Neckline / Sleeve</label><input id="editDesignSummary" value="${esc([it.neckline, it.sleeveType].filter((x) => x && x !== 'N/A').join(' · '))}"></div>
          <div class="field"><label>Tags (comma-separated)</label><input id="editTags" value="${esc((it.tags || []).join(', '))}"></div>
        </div>
      </div>

      <div style="margin-top:14px">
        <div style="font-size:10px;font-weight:700;margin-bottom:6px">Garment design details</div>
        <input id="editDetails" style="width:100%;border:1px solid #e7e7e7;border-radius:10px;padding:9px;font-size:11px" value="${esc((it.designDetails || []).join(' · '))}">
      </div>

      <div style="margin-top:12px">
        <div style="font-size:10px;font-weight:700;margin-bottom:6px">Season suitability</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap" id="editSeasonChips">${pillChecks(SEASONS, it.seasons, 'm-sea')}</div>
      </div>
      <div style="margin-top:12px">
        <div style="font-size:10px;font-weight:700;margin-bottom:6px">Suitable occasions</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap" id="editOccChips">${pillChecks(OCCASIONS, it.occasions, 'm-occ')}</div>
      </div>
      <div style="margin-top:12px">
        <div style="font-size:10px;font-weight:700;margin-bottom:6px">Suitable aesthetics</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap" id="editAesChips">${pillChecks(AESTHETICS, it.aesthetics, 'm-aes')}</div>
      </div>

      <div class="field" style="margin-top:12px"><label>Personal notes</label><textarea id="editNotes">${esc(it.notes || '')}</textarea></div>

      <div style="margin-top:14px;border-top:1px solid var(--line);padding-top:12px">
        <div style="font-size:10px;font-weight:700;margin-bottom:8px">Compatible wardrobe items (${compatItems.length})</div>
        <div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:6px">
          ${compatItems.map((ci) => `
            <div data-detail="${esc(ci.id)}" style="flex:none;width:82px;border:1px solid #eee;border-radius:10px;padding:5px;cursor:pointer;text-align:center;background:#fafafa">
              <img src="${esc(ci.image)}" alt="${esc(ci.name)}" style="width:68px;height:68px;object-fit:contain">
              <div style="font-size:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(ci.name)}</div>
            </div>`).join('') || '<span style="font-size:10px;color:#888">No linked compatible pieces yet.</span>'}
        </div>
      </div>

      <div style="margin-top:12px;border-top:1px solid var(--line);padding-top:12px">
        <div style="font-size:10px;font-weight:700;margin-bottom:8px">Outfits containing this item (${matchingOutfits.length})</div>
        <div style="display:grid;gap:6px;max-height:150px;overflow:auto">
          ${matchingOutfits.map((mo) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 10px;border:1px solid #eee;border-radius:10px;font-size:10px">
              <div><b>${esc(mo.title)}</b> <span style="color:#888">· ${esc((mo.aesthetics || []).slice(0, 2).join(', '))}</span></div>
              <button class="btn soft small" data-view-outfit-from-modal="${esc(mo.id)}">Open in generator</button>
            </div>`).join('') || '<span style="font-size:10px;color:#888">No saved or curated outfits include this item yet.</span>'}
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:16px">
        <div style="display:flex;gap:8px">
          <button class="btn outline small" id="archiveItemBtn">${it.archived ? 'Restore from archive' : 'Archive item'}</button>
          <button class="btn soft small" id="deleteItemBtn" style="color:#c92a54">Delete</button>
        </div>
        <button class="btn black" id="saveItemBtn">Save changes</button>
      </div>`;

    modalEl.classList.add('show');

    // Interactive toggle styling for checkbox pills
    modalEl.querySelectorAll('label.pill input[type="checkbox"]').forEach((cb) => {
      cb.onchange = () => {
        const lbl = cb.parentElement;
        lbl.style.background = cb.checked ? '#080808' : '#f2f3f5';
        lbl.style.color = cb.checked ? '#fff' : '#555';
      };
    });

    $('modalFavBtn').onclick = () => {
      it.favorite = !it.favorite;
      saveItemEdit(it);
      openItemModal(it);
      toast(it.favorite ? 'Added to favourites' : 'Removed from favourites');
    };

    $('modalWearBtn').onclick = () => {
      it.usageCount = (it.usageCount || 0) + 1;
      $('modalWearVal').textContent = it.usageCount;
      saveItemEdit(it);
      toast(`Logged wear count: ${it.usageCount}×`);
    };

    $('modalStyleBtn').onclick = () => {
      modalEl.classList.remove('show');
      page('studio');
      if ($('baseItem')) {
        $('baseItem').value = it.id;
        renderStudioOutfits();
      }
    };

    $('archiveItemBtn').onclick = () => {
      it.archived = !it.archived;
      saveItemEdit(it);
      modalEl.classList.remove('show');
      toast(it.archived ? 'Item archived (hidden from new outfits)' : 'Item restored to active wardrobe');
    };

    $('deleteItemBtn').onclick = () => {
      if (!confirm(`Delete ${it.name} (${it.id}) from your wardrobe?`)) return;
      userState.deletedIds = [...new Set([...(userState.deletedIds || []), it.id])];
      userState.customItems = (userState.customItems || []).filter((x) => x.id !== it.id);
      wardrobe = wardrobe.filter((x) => x.id !== it.id);
      if (!it.isSeed) KLOTHStorage.deleteUploadedImage(it.id);
      modalEl.classList.remove('show');
      saveStateAndRender();
      toast('Item deleted.');
    };

    $('saveItemBtn').onclick = () => {
      it.name = $('editName').value.trim() || it.name;
      it.category = $('editCategory').value;
      it.subcategory = $('editSubcategory').value.trim();
      const colArr = $('editColors').value.split(',').map((s) => s.trim()).filter(Boolean);
      if (colArr.length) {
        it.colors = colArr;
        it.primaryColor = colArr[0];
        it.secondaryColors = colArr.slice(1);
      }
      it.pattern = $('editPattern').value.trim();
      it.fabricAppearance = $('editFabric').value.trim();
      it.fit = $('editFit').value.trim();
      it.designDetails = $('editDetails').value.split('·').map((s) => s.trim()).filter(Boolean);
      it.tags = $('editTags').value.split(',').map((s) => s.trim()).filter(Boolean);
      it.seasons = Array.from(modalEl.querySelectorAll('.m-sea:checked')).map((x) => x.value);
      it.occasions = Array.from(modalEl.querySelectorAll('.m-occ:checked')).map((x) => x.value);
      it.aesthetics = Array.from(modalEl.querySelectorAll('.m-aes:checked')).map((x) => x.value);
      it.notes = $('editNotes').value;
      modalEl.classList.remove('show');
      saveItemEdit(it);
      toast('Garment attributes updated and saved.');
    };
  }

  function openSwapModal(outfit, context, idx) {
    const modalEl = $('modal');
    const innerModal = modalEl.querySelector('.modal');
    if (innerModal) innerModal.style.width = 'min(640px, 100%)';
    $('modalTitle').textContent = `Swap an item · ${outfit.title}`;

    const active = activeItems();
    const itemMap = new Map(active.map((x) => [x.id, x]));
    const currentItems = (outfit.itemIds || []).map((id) => itemMap.get(id)).filter(Boolean);

    if (!currentItems.length) {
      toast('No active items available to swap in this outfit.');
      return;
    }

    let selectedSlotId = currentItems[0].id;
    const renderAlts = () => {
      const alts = KLOTHEngine.getSwapAlternatives(outfit, selectedSlotId, active);
      $('swapAltsGrid').innerHTML = alts.map((alt) => `
        <article class="item-card" data-pick-swap="${esc(alt.id)}" style="cursor:pointer">
          <div class="item-visual" style="height:125px">${imageBox(alt)}</div>
          <div class="item-info"><b>${esc(alt.name)}</b><small>${esc(alt.category)} · ${esc(alt.primaryColor)}</small></div>
        </article>`).join('') || '<div class="empty" style="grid-column:1/-1"><b>No compatible alternatives found in this category.</b></div>';
    };

    $('modalBody').innerHTML = `
      <p style="font-size:11px;color:#666;margin-top:0">Choose which garment in this look you want to swap, then pick a compatible replacement from your wardrobe.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px" id="swapSlotBtns">
        ${currentItems.map((it, i) => `<button class="tab ${i === 0 ? 'active' : ''}" data-slot-id="${esc(it.id)}">${esc(it.category)}: ${esc(it.name.split(' ').slice(0, 3).join(' '))}</button>`).join('')}
      </div>
      <div class="grid item-grid" id="swapAltsGrid" style="grid-template-columns:repeat(3,minmax(0,1fr));max-height:380px;overflow:auto"></div>`;

    renderAlts();
    modalEl.classList.add('show');

    $('swapSlotBtns').onclick = (e) => {
      const b = e.target.closest('[data-slot-id]');
      if (!b) return;
      selectedSlotId = b.dataset.slotId;
      $('swapSlotBtns').querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === b));
      renderAlts();
    };

    $('swapAltsGrid').onclick = (e) => {
      const card = e.target.closest('[data-pick-swap]');
      if (!card) return;
      const newId = card.dataset.pickSwap;
      const newIds = outfit.itemIds.map((id) => (id === selectedSlotId ? newId : id));
      outfit.itemIds = [...new Set(newIds)];
      outfit.signature = KLOTHEngine.canonicalSig(outfit.itemIds);
      const newItem = itemById(newId);
      outfit.stylingExplanation = `${outfit.stylingExplanation} (Updated with ${newItem ? newItem.name : newId} swap.)`;

      if (context === 'lookbook') {
        saveStateAndRender();
      } else {
        // Re-render current section
        if (context === 'generated') $('generatedLooks').innerHTML = generatedLooks.map((o, i) => outfitCard(o, i, 'generated')).join('');
        if (context === 'aesthetic') $('aestheticResults').innerHTML = aestheticLooks.map((o, i) => outfitCard(o, i, 'aesthetic')).join('');
        if (context === 'occasion') $('occasionResults').innerHTML = occasionLooks.map((o, i) => outfitCard(o, i, 'occasion')).join('');
        if (context === 'studio') $('layerResults').innerHTML = studioLooks.map((o, i) => outfitCard(o, i, 'studio')).join('');
        if (context === 'seasonal') renderSeasonalPage();
      }
      modalEl.classList.remove('show');
      toast('Swapped item with a compatible piece from your wardrobe.');
    };
  }

  function renderOutfitGenerator() {
    // Populate anchor dropdown cleanly if empty or stale
    const anchorSel = $('genAnchor');
    if (anchorSel) {
      const prev = anchorSel.value;
      anchorSel.innerHTML = '<option value="">Any wardrobe item (Auto-curate)</option>' +
        activeItems().map((x) => `<option value="${esc(x.id)}">${esc(x.id)} · ${esc(x.name)} (${esc(x.category)})</option>`).join('');
      if (prev) anchorSel.value = prev;
    }

    const occ = $('genOccasion').value;
    const sea = $('genSeason').value;
    const sty = $('genStyle').value;
    const anc = anchorSel ? anchorSel.value : '';
    const cnt = parseInt($('genCount').value, 10) || 6;

    generatedLooks = KLOTHEngine.filterAndGenerateOutfits({
      seedOutfits: seedData.outfits,
      activeWardrobe: activeItems(),
      rejectedSignatures: userState.rejectedSignatures,
      occasion: occ,
      season: sea,
      aesthetic: sty,
      anchorItemId: anc,
      count: cnt,
      offsetSeed: generatorOffset
    });

    $('lookCount').textContent = `${generatedLooks.length} LOOKS CURATED FROM YOUR CLOSET`;
    $('generatedLooks').innerHTML = generatedLooks.map((o, i) => outfitCard(o, i, 'generated')).join('') ||
      '<div class="empty" style="grid-column:1/-1"><b>No unrejected outfits match those exact filters.</b><p>Try widening occasion/season or clearing rejected outfits.</p></div>';
  }

  function renderAestheticsPage() {
    const active = activeItems();
    const aesList = seedData.aesthetics || [];

    $('aestheticGrid').innerHTML = AESTHETICS.map((a) => {
      const info = aesList.find((x) => x.name === a);
      const ownedCnt = active.filter((x) => (x.aesthetics || []).includes(a)).length;
      const outfitCnt = (info && info.outfitCount) || 0;
      const sel = selectedAesthetics.includes(a);
      return `<button class="aesthetic ${sel ? 'selected' : ''}" data-aesthetic="${esc(a)}">
        ${esc(a)}
        <small>${ownedCnt} pieces · ${outfitCnt} looks →</small>
      </button>`;
    }).join('');

    if (!selectedAesthetics.length) {
      $('aestheticResultLabel').textContent = 'SELECT A MOOD';
      $('aestheticResults').className = 'empty';
      $('aestheticResults').innerHTML = '<b>Your style story starts with a mood.</b><p>Select one or more aesthetics above.</p>';
      return;
    }

    $('aestheticResultLabel').textContent = selectedAesthetics.join(' · ').toUpperCase();
    const matchingGarments = active.filter((x) => selectedAesthetics.some((a) => (x.aesthetics || []).includes(a)));
    aestheticLooks = KLOTHEngine.filterAndGenerateOutfits({
      seedOutfits: seedData.outfits,
      activeWardrobe: active,
      rejectedSignatures: userState.rejectedSignatures,
      aesthetics: selectedAesthetics,
      count: 9
    });

    const selectedInfos = selectedAesthetics.map((a) => aesList.find((x) => x.name === a)).filter(Boolean);
    const missingPieces = [...new Set(selectedInfos.flatMap((x) => x.missingPieces || []))];

    $('aestheticResults').className = '';
    $('aestheticResults').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px">
        <div style="font-size:11px;color:#555;max-width:720px">
          ${selectedInfos.map((x) => `<div><b>${esc(x.name)}:</b> ${esc(x.description)}</div>`).join('')}
        </div>
        <button class="btn black small" id="saveAesCollectionBtn">Save aesthetic collection</button>
      </div>
      <div style="margin-bottom:16px">
        <div style="font-size:10px;font-weight:800;letter-spacing:1px;color:#888;margin-bottom:8px">OWNED ITEMS FITTING THIS AESTHETIC (${matchingGarments.length})</div>
        <div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:8px">
          ${matchingGarments.slice(0, 20).map((it) => `
            <div data-detail="${esc(it.id)}" style="flex:none;width:94px;border:1px solid #eee;border-radius:11px;padding:6px;cursor:pointer;background:#fff;text-align:center">
              <img src="${esc(it.image)}" alt="${esc(it.name)}" loading="lazy" style="width:78px;height:78px;object-fit:contain">
              <div style="font-size:8px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.name)}</div>
            </div>`).join('')}
        </div>
      </div>
      <div class="grid outfit-grid">${aestheticLooks.map((o, i) => outfitCard(o, i, 'aesthetic')).join('')}</div>
      <div class="recommend" style="margin-top:16px">
        <b>Missing pieces to strengthen ${esc(selectedAesthetics.join(' & '))}</b>
        ${missingPieces.map((p) => `<span class="pill" style="display:inline-block;margin:4px 6px 0 0;background:#fff;border:1px solid #e4e6ec">Buy next: ${esc(p)}</span>`).join('')}
      </div>`;
  }

  function renderOccasionPage() {
    $('occasionGrid').innerHTML = OCCASIONS.map((a, i) => {
      const cnt = (seedData.outfits || []).filter((o) => (o.occasions || []).includes(a)).length;
      const isAct = activeOccasion === a;
      return `<button class="quick ${isAct ? 'selected' : ''}" data-occasion="${esc(a)}" style="${isAct ? 'border-color:var(--blue);background:#f3f4ff' : ''}">
        <span class="tile">${String(i + 1).padStart(2, '0')}</span>
        <span><b>${esc(a)}</b><small>${cnt} curated looks ready</small></span>
      </button>`;
    }).join('');

    const occAes = $('occAestheticFilter') ? $('occAestheticFilter').value : 'Any aesthetic';
    const occSea = $('occSeasonFilter') ? $('occSeasonFilter').value : 'Any season';

    $('occasionLabel').textContent = `${activeOccasion.toUpperCase()} · ${occAes.toUpperCase()} · ${occSea.toUpperCase()}`;
    occasionLooks = KLOTHEngine.filterAndGenerateOutfits({
      seedOutfits: seedData.outfits,
      activeWardrobe: activeItems(),
      rejectedSignatures: userState.rejectedSignatures,
      occasion: activeOccasion,
      aesthetic: occAes,
      season: occSea,
      count: 6
    });

    const gapNotes = {
      Wedding: 'Note: Your wardrobe currently lacks formal wedding lehengas, sarees, or heavy dress heels—showing daytime/pre-wedding ethnic & Indo-Western edits from your kurtis and floral dresses.',
      Gym: 'Note: Dedicated technical activewear & running shoes are missing—showing breathable tanks, short-sleeve hoodie, and black flared stretch trousers.',
      Sports: 'Note: Athletic shoes are missing—showing comfortable polos, tees, and stretch flare bottoms.'
    };

    $('occasionResults').className = '';
    $('occasionResults').innerHTML =
      (gapNotes[activeOccasion] ? `<div class="recommend" style="margin-bottom:14px"><b>Honest wardrobe note for ${esc(activeOccasion)}</b>${esc(gapNotes[activeOccasion])}</div>` : '') +
      `<div class="grid outfit-grid">${occasionLooks.map((o, i) => outfitCard(o, i, 'occasion')).join('')}</div>`;
  }

  function renderSeasonalPage() {
    if (!$('seasonTabs')) return;
    $('seasonTabs').innerHTML = SEASONS.map((s) => `<button class="tab ${s === activeSeason ? 'active' : ''}" data-season-tab="${esc(s)}">${esc(s)}</button>`).join('');
    const data = KLOTHEngine.buildSeasonalAnalysis(activeSeason, activeItems(), seedData.outfits, userState.rejectedSignatures);
    generatedLooks = data.outfits;

    $('seasonalLabel').textContent = `${activeSeason.toUpperCase()} · ${data.items.length} SUITABLE PIECES`;
    $('seasonalResults').innerHTML = `
      <div class="grid analytics-grid" style="margin-bottom:16px">
        <div class="recommend" style="margin:0"><b>${esc(activeSeason)} wardrobe profile</b>${esc(data.guide.summary)}<div style="margin-top:6px;color:#666">${esc(data.guide.fabricNotes)}</div></div>
        <div class="recommend" style="margin:0"><b>Missing ${esc(activeSeason)} essentials</b>${data.guide.gaps.map((g) => `<div style="margin-top:4px">• ${esc(g)}</div>`).join('')}</div>
      </div>
      <div class="grid outfit-grid">${data.outfits.map((o, i) => outfitCard(o, i, 'seasonal')).join('')}</div>`;
  }

  function renderTravelPage() {
    if (userState.travelPlan) {
      $('destination').value = userState.travelPlan.destination || '';
      $('destinationType').value = userState.travelPlan.destinationType || 'Beach';
      $('travelDate').value = userState.travelPlan.travelDate || '';
      $('tripDays').value = userState.travelPlan.days || 4;
      if ($('travelWeather')) $('travelWeather').value = userState.travelPlan.weather || 'Auto by destination';
      $('activities').value = userState.travelPlan.activities || '';
      renderTravelPlanResult(userState.travelPlan);
    }
  }

  function renderTravelPlanResult(plan) {
    if (!plan) return;
    const packedCount = plan.packingItems.filter((p) => p.selected && p.packed).length;
    const selectedCount = plan.packingItems.filter((p) => p.selected).length;

    $('packSummary').textContent = `${plan.destination.toUpperCase()} · ${plan.days} DAYS · ${selectedCount} ITEMS`;
    $('packingList').className = '';
    $('packingList').innerHTML = `
      <div class="recommend" style="margin-top:0">
        <b>${esc(plan.destinationType)} capsule strategy (${plan.itinerary.length} outfits using ${selectedCount} garments)</b>
        ${esc(plan.summary)}
      </div>

      <h4 style="margin:14px 0 10px;font-size:12px">Planned trip outfits</h4>
      <div class="grid outfit-grid" style="margin-bottom:18px">
        ${plan.itinerary.map((o, i) => outfitCard(o, i, 'travel')).join('')}
      </div>

      <div class="grid analytics-grid">
        <div class="panel">
          <div class="panel-head"><h3>Interactive packing checklist</h3><span id="packProgress">${packedCount} of ${selectedCount} packed</span></div>
          <div>
            ${plan.packingItems.map((p, idx) => `
              <div style="display:flex;align-items:center;gap:10px;padding:8px 4px;border-bottom:1px solid #f0f0f0;font-size:11px">
                <label title="Include in trip" style="display:flex;align-items:center;gap:5px;cursor:pointer">
                  <input type="checkbox" class="pack-sel" data-pidx="${idx}" ${p.selected ? 'checked' : ''}>
                  <span style="font-size:9px;color:#888">Pack</span>
                </label>
                <img src="${esc(p.image)}" alt="${esc(p.name)}" style="width:38px;height:38px;object-fit:contain;border-radius:6px;background:#f7f7f7;cursor:pointer" data-detail="${esc(p.id)}">
                <div style="flex:1;min-width:0">
                  <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.name)}</div>
                  <div style="font-size:9px;color:#777">${esc(p.category)} · Reused in ${p.reuseCount} look${p.reuseCount > 1 ? 's' : ''}</div>
                </div>
                <button class="btn small ${p.packed ? 'lime' : 'soft'}" data-pack-toggle="${idx}">${p.packed ? 'Packed ✓' : 'Unpacked'}</button>
              </div>`).join('')}
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>Missing travel essentials</h3><span>NOT IN WARDROBE</span></div>
          <p style="font-size:10px;color:#666;margin-top:0">These essentials are recommended for ${esc(plan.destination)} (${esc(plan.destinationType)}) but are not yet in your 117-item wardrobe:</p>
          ${plan.missingEssentials.map((m) => `<div class="recommend"><b>Missing essential</b>${esc(m)}</div>`).join('')}
          <button class="btn outline small" data-go="shopping" style="margin-top:8px">View shopping recommendations →</button>
        </div>
      </div>`;

    generatedLooks = plan.itinerary;
  }

  function renderBaseSelect() {
    const active = activeItems();
    const sel = $('baseItem');
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = active.map((x) => `<option value="${esc(x.id)}">${esc(x.id)} · ${esc(x.name)} (${esc(x.category)})</option>`).join('') || '<option>No active items</option>';
    if (prev && active.some((x) => x.id === prev)) sel.value = prev;
  }

  function renderStudioOutfits() {
    const base = itemById($('baseItem').value);
    if (!base) {
      $('layerResults').innerHTML = '<div class="empty" style="grid-column:1/-1"><b>Select a base piece to explore styling.</b></div>';
      return;
    }
    studioLooks = KLOTHEngine.generateStudioVariations(base, activeItems());
    $('layerResults').innerHTML = studioLooks.map((o, i) => outfitCard(o, i, 'studio')).join('') ||
      '<div class="empty" style="grid-column:1/-1"><b>Add more complementary items to explore layering variations.</b></div>';
  }

  function renderSaved() {
    // Collections bar + weekly planner + item filter inside Saved Lookbook
    const pageEl = $('page-lookbook');
    let bar = $('lookbookControls');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'lookbookControls';
      pageEl.insertBefore(bar, $('savedLooks'));
    }

    const colNames = ['ALL', 'FAVOURITES', ...(userState.customCollections || []).map((c) => c.name)];
    const active = activeItems();

    bar.innerHTML = `
      <div class="toolbar" style="margin-bottom:14px">
        <div class="filters">
          ${colNames.map((c) => `<button class="tab ${activeLookbookFilter === c ? 'active' : ''}" data-lb-col="${esc(c)}">${c === 'ALL' ? `All Saved (${savedOutfits.length})` : (c === 'FAVOURITES' ? `Favourites (${savedOutfits.filter((o) => o.favorite).length})` : esc(c))}</button>`).join('')}
          <button class="btn outline small" id="addCollectionBtn">＋ New collection</button>
        </div>
        <div class="filters">
          <select class="select" id="lbItemFilter">
            <option value="">Filter by clothing item…</option>
            ${active.map((x) => `<option value="${esc(x.id)}" ${lookbookItemFilter === x.id ? 'selected' : ''}>${esc(x.id)} · ${esc(x.name)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="panel" style="margin-bottom:16px">
        <div class="panel-head"><h3>Weekly outfit schedule</h3><span>PLAN MON – SUN</span></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px">
          ${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => {
            const pickedId = (userState.weeklyPlan && userState.weeklyPlan[day]) || '';
            return `<div class="field"><label>${day}</label><select class="select week-day-sel" data-day="${day}" style="width:100%">
              <option value="">Unassigned</option>
              ${savedOutfits.map((o) => `<option value="${esc(o.id)}" ${pickedId === o.id ? 'selected' : ''}>${esc(o.title)}</option>`).join('')}
            </select></div>`;
          }).join('')}
        </div>
      </div>`;

    let list = savedOutfits;
    if (activeLookbookFilter === 'FAVOURITES') list = list.filter((o) => o.favorite);
    else if (activeLookbookFilter !== 'ALL') {
      list = list.filter((o) => (o.collections || []).includes(activeLookbookFilter) || (o.aesthetics || []).includes(activeLookbookFilter));
    }
    if (lookbookItemFilter) {
      list = list.filter((o) => (o.itemIds || []).includes(lookbookItemFilter));
    }

    $('savedLooks').innerHTML = list.map((o) => {
      const realIdx = savedOutfits.findIndex((s) => s.id === o.id);
      return outfitCard(o, realIdx, 'lookbook');
    }).join('') || '<div class="empty" style="grid-column:1/-1"><b>No saved outfits in this view yet.</b><p>Save looks from the AI outfit generator, Aesthetics, or Styling studio.</p></div>';
  }

  function exportOutfitsToPdf(outfitsList, docTitle) {
    const w = window.open('', '_blank');
    if (!w) {
      toast('Please allow pop-ups in your browser to export PDF.');
      return;
    }
    const baseHref = location.href.replace(/[^/]*$/, '');
    const cardsHtml = outfitsList.map((o) => {
      const items = (o.itemIds || []).map((id) => itemById(id)).filter(Boolean);
      const imgsHtml = items.map((it) => {
        const src = it.image.startsWith('./') ? baseHref + it.image.slice(2) : it.image;
        return `<div class="g"><img src="${esc(src)}" alt="${esc(it.name)}"><div><b>${esc(it.id)}</b><br>${esc(it.name)}</div></div>`;
      }).join('');
      return `<article>
        <div class="head"><h3>${esc(o.title)}</h3><span>${esc((o.aesthetics || []).join(' · '))}</span></div>
        <div class="row">${imgsHtml}</div>
        <p>${esc(o.stylingExplanation || '')}</p>
        ${o.layeringAdvice ? `<p><b>Layering:</b> ${esc(o.layeringAdvice)}</p>` : ''}
        ${o.accessoryAdvice ? `<p><b>Accessories & Footwear:</b> ${esc(o.accessoryAdvice)}</p>` : ''}
      </article>`;
    }).join('');

    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(docTitle)}</title>
      <style>
        body{font-family:Inter,Arial,sans-serif;padding:32px;color:#111;max-width:960px;margin:auto}
        h1{font-size:26px;margin:0 0 6px} .sub{color:#666;font-size:12px;margin-bottom:24px}
        article{border:1px solid #e4e4e4;border-radius:14px;padding:16px;margin-bottom:18px;page-break-inside:avoid}
        .head{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
        .head h3{margin:0;font-size:16px} .head span{font-size:11px;color:#666}
        .row{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:10px}
        .g{width:130px;text-align:center;font-size:10px;border:1px solid #f0f0f0;border-radius:10px;padding:8px}
        .g img{width:105px;height:105px;object-fit:contain;display:block;margin:0 auto 6px}
        p{font-size:11px;line-height:1.5;margin:4px 0;color:#333}
        @media print{body{padding:12px}}
      </style></head><body>
      <h1>KLOTH — ${esc(docTitle)}</h1>
      <div class="sub">${outfitsList.length} curated outfit(s) · Exported from your personal digital wardrobe</div>
      ${cardsHtml}
      <script>setTimeout(()=>window.print(),350);</script>
      </body></html>`);
    w.document.close();
  }

  function renderAnalytics() {
    const an = KLOTHAnalytics.computeAnalytics(wardrobe, allKnownOutfits());
    $('anItems').textContent = an.totalItems;
    $('anCats').textContent = `${an.populatedCategoriesCount}/18`;
    $('anFav').textContent = wardrobe.filter((x) => !x.archived && x.favorite).length;
    $('anRare').textContent = an.underutilised.length;

    $('categoryBars').innerHTML = an.sortedCats.map(([k, v]) => `
      <div class="barrow">
        <span>${esc(k)}</span>
        <div class="bar"><i style="width:${(v / Math.max(1, an.totalItems)) * 100}%;${v === 0 ? 'opacity:.25' : ''}"></i></div>
        <b>${v}</b>
      </div>`).join('');

    const colorHtml = an.dominantColors.slice(0, 8).map(([c, n]) =>
      `<span class="pill" style="display:inline-block;margin:4px 5px 0 0">${esc(c)} (${n})</span>`
    ).join('');

    $('insights').innerHTML = `
      <div class="recommend"><b>Dominant & missing colors</b>
        <div>${colorHtml}</div>
        <div style="margin-top:6px;color:#666"><b>Missing color areas:</b> ${esc(an.missingColors.join(' · ') || 'Balanced across palette')}</div>
      </div>
      <div class="recommend"><b>Missing categories (${an.missingCats.length})</b>
        ${an.missingCats.length ? esc(an.missingCats.join(', ')) : 'All 18 categories populated!'}
        ${an.sparseCats.length ? `<div style="margin-top:5px;color:#666"><b>Low coverage:</b> ${an.sparseCats.map(([k, v]) => `${k} (${v})`).join(', ')}</div>` : ''}
      </div>
      <div class="recommend"><b>Most versatile wardrobe staples</b>
        ${an.mostVersatile.slice(0, 5).map((x) => `<span class="pill" data-detail="${esc(x.id)}" style="cursor:pointer;display:inline-block;margin:4px 4px 0 0">${esc(x.name.split(' ').slice(0, 4).join(' '))} (${x.versatilityScore}/10)</span>`).join('')}
      </div>
      <div class="recommend"><b>Repetitive clusters detected</b>
        ${an.repetitiveClusters.slice(0, 4).map((cl) => `<div>• <b>${esc(cl.label)}</b>: ${cl.count} similar items</div>`).join('') || 'No heavy duplication detected.'}
      </div>
      <div class="recommend"><b>Seasonal & occasion gaps</b>
        ${an.seasonalGaps.map((g) => `<div>• ${esc(g)}</div>`).join('')}
        <div style="margin-top:6px;color:#666"><b>Lowest occasion coverage:</b> ${esc(an.occasionGaps.slice(0, 3).join(' | '))}</div>
      </div>
      <div class="recommend"><b>Usage tracking</b>
        ${an.frequentlyUsed.length ? `${an.frequentlyUsed.length} frequently worn piece(s): ${an.frequentlyUsed.slice(0, 4).map((x) => `${x.name} (${x.usageCount}×)`).join(', ')}.` : `${an.underutilised.length} pieces have 0–1 logged wears so far — click "+ Log wear" in any item's detail view to track real rotation.`}
      </div>`;
  }

  function renderShopping() {
    const budgetVal = parseFloat($('budget').value) || 0;
    const priorityVal = $('buyPriority').value;
    userState.shoppingState.budget = $('budget').value;
    userState.shoppingState.priority = priorityVal;
    KLOTHStorage.saveUserState(userState);

    const res = KLOTHAnalytics.computeShoppingRecommendations(wardrobe, seedData.shopping, {
      budget: budgetVal,
      priority: priorityVal,
      purchasedIds: userState.shoppingState.purchasedIds,
      dismissedIds: userState.shoppingState.dismissedIds
    });

    const recHtml = res.recommendations.map((r, i) => {
      const ownedPreviews = (r.sampleOwnedPairings || []).map((id) => itemById(id)).filter((x) => x && !x.archived).slice(0, 5);
      return `<div class="recommend" style="opacity:${r.isPurchased ? '.6' : '1'}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <b>${i + 1}. Recommend to buy: ${esc(r.name)}</b>
          <div style="display:flex;gap:6px;align-items:center">
            <span class="pill" style="background:${r.priority === 'Critical Gap' ? '#ffe6ee;color:#c92a54' : '#eef1ff;color:var(--blue)'}">${esc(r.priority)}</span>
            ${r.estimatedCostInr ? `<span class="pill">~₹${r.estimatedCostInr.toLocaleString()}</span>` : ''}
            ${budgetVal > 0 ? `<span class="pill" style="background:${r.withinBudget ? '#e8fbe9;color:#1d6d34' : '#fff4e5;color:#a15c00'}">${r.withinBudget ? 'Within budget' : 'Above budget'}</span>` : ''}
          </div>
        </div>
        <div style="margin:6px 0">${esc(r.whyItAddsValue)}</div>
        <div style="font-size:9px;color:#555;margin-bottom:6px">
          <b>Category:</b> ${esc(r.category)} (Currently owned: ${r.currentlyOwnedInCategory}) · <b>Pairs with ~${r.complementsCount} owned pieces</b>${r.potentialNewOutfits ? ` · <b>Completes ~${r.potentialNewOutfits} outfits</b>` : ''}
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:8px 0">
          <span style="font-size:9px;color:#777">Pairs with your owned items:</span>
          ${ownedPreviews.map((op) => `<img src="${esc(op.image)}" alt="${esc(op.name)}" title="${esc(op.name)}" data-detail="${esc(op.id)}" style="width:36px;height:36px;object-fit:contain;background:#fff;border:1px solid #eee;border-radius:7px;cursor:pointer">`).join('')}
        </div>
        <div style="display:flex;gap:6px">
          <button class="btn small ${r.isPurchased ? 'lime' : 'black'}" data-shop-buy="${esc(r.id)}">${r.isPurchased ? 'Purchased ✓' : 'Mark purchased'}</button>
          <button class="btn small soft" data-shop-dismiss="${esc(r.id)}">Dismiss</button>
        </div>
      </div>`;
    }).join('');

    const avoidHtml = res.avoidList.map((av) => `
      <div class="recommend" style="border-left:3px solid #f53b95">
        <b>Already well-stocked (Avoid repeating): ${esc(av.group)}</b>
        <div>${esc(av.reason)}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
          ${(av.ownedIds || []).map((id) => itemById(id)).filter(Boolean).map((it) => `
            <span class="pill" data-detail="${esc(it.id)}" style="cursor:pointer;background:#fff;border:1px solid #e5e5e5">${esc(it.id)} · ${esc(it.name.split(' ').slice(0, 3).join(' '))}</span>`).join('')}
        </div>
      </div>`).join('');

    $('shoppingResults').innerHTML = `
      <h4 style="font-size:12px;margin:0 0 8px">Recommended gaps to buy (${res.recommendations.length})</h4>
      ${recHtml}
      <h4 style="font-size:12px;margin:18px 0 8px">Already owned — avoid duplicate purchases</h4>
      ${avoidHtml}`;
  }

  function renderUploadQueueUI(warnings = []) {
    const queueEl = $('uploadQueue');
    const pending = KLOTHUpload.queueState.pending;
    if (!pending.length) {
      $('queueStatus').textContent = 'Waiting for files';
      queueEl.className = 'empty';
      queueEl.innerHTML = `<span class="ico">🖼️</span><b>Your upload queue is empty</b><p>Choose images, ZIP archives, PDFs, or an entire folder above.</p>${warnings.map((w) => `<div style="color:#c92a54;font-size:10px;margin-top:6px">${esc(w)}</div>`).join('')}`;
      return;
    }

    const exactDups = pending.filter((p) => p.duplicateStatus === 'exact_duplicate').length;
    const simCount = pending.filter((p) => p.duplicateStatus === 'visually_similar').length;
    $('queueStatus').textContent = `${pending.length} queued · ${exactDups} exact dup · ${simCount} visually similar`;
    queueEl.className = '';

    queueEl.innerHTML = `
      ${warnings.length ? `<div class="recommend" style="border-left:3px solid #f53b95">${warnings.map((w) => `<div>${esc(w)}</div>`).join('')}</div>` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <span style="font-size:10px;color:#666">Review imported pieces before adding to your wardrobe. Local pixel color sampling was applied; refine attributes as needed.</span>
        <div style="display:flex;gap:8px">
          <button class="btn black small" id="confirmAllNewBtn">Confirm all new items</button>
          <button class="btn soft small" id="clearQueueBtn">Clear queue</button>
        </div>
      </div>
      <div style="display:grid;gap:10px">
        ${pending.map((p, idx) => {
          const badgeStyle = p.duplicateStatus === 'exact_duplicate'
            ? 'background:#ffe5ec;color:#c92a54'
            : (p.duplicateStatus === 'visually_similar' ? 'background:#fff4db;color:#995c00' : 'background:#e8fbe9;color:#1d6d34');
          const badgeTxt = p.duplicateStatus === 'exact_duplicate'
            ? `Exact duplicate of ${p.matchedItemId}`
            : (p.duplicateStatus === 'visually_similar' ? `Visually similar to ${p.matchedItemId} (${p.similarityScore}%)` : 'New garment');
          return `<div style="display:grid;grid-template-columns:76px 1fr auto;gap:12px;align-items:center;border:1px solid #eee;border-radius:12px;padding:10px;background:#fff">
            <img src="${esc(p.image)}" alt="${esc(p.name)}" style="width:72px;height:72px;object-fit:contain;background:#f7f7f7;border-radius:8px">
            <div>
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:6px">
                <span class="pill" style="${badgeStyle}">${esc(badgeTxt)}</span>
                <span style="font-size:9px;color:#888">${esc(p.filename)}</span>
              </div>
              <div style="display:grid;grid-template-columns:1.4fr 1fr .8fr;gap:6px">
                <input class="select q-name" data-qidx="${idx}" value="${esc(p.name)}" placeholder="Item name">
                <select class="select q-cat" data-qidx="${idx}">${KLOTHUpload.CATEGORIES.map((c) => `<option ${p.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
                <input class="select q-col" data-qidx="${idx}" value="${esc(p.primaryColor)}" placeholder="Color">
              </div>
              ${p.matchedItemImage ? `<div style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:9px;color:#666"><img src="${esc(p.matchedItemImage)}" style="width:24px;height:24px;object-fit:contain;border-radius:4px"> Closest match: <b>${esc(p.matchedItemId)}</b> (${esc(p.matchedItemName)}) — verify if same garment or distinct variant.</div>` : ''}
            </div>
            <div style="display:flex;flex-direction:column;gap:6px">
              <button class="btn black small" data-q-approve="${idx}">${p.duplicateStatus === 'new' ? 'Add item' : 'Keep & Add'}</button>
              <button class="btn soft small" data-q-skip="${idx}">Skip</button>
            </div>
          </div>`;
        }).join('')}
      </div>`;
  }

  async function commitUploadEntry(idx) {
    const entry = KLOTHUpload.queueState.pending[idx];
    if (!entry) return;
    const record = KLOTHUpload.createWardrobeRecordFromUpload(entry, (userState.customItems || []).length + 1);
    await KLOTHStorage.putUploadedImage(record.id, record.image);
    const metaCopy = KLOTHStorage.clone(record);
    metaCopy.image = ''; // Stored in IndexedDB to keep localStorage fast and compact
    userState.customItems.push(metaCopy);
    wardrobe.push(record);
    KLOTHUpload.queueState.pending.splice(idx, 1);
  }

  function wireEvents() {
    // Navigation
    document.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => page(b.dataset.page)));
    document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => page(b.dataset.go)));
    $('menuBtn').onclick = () => $('sidebar').classList.toggle('open');

    $('helpBtn').onclick = () => {
      const modalEl = $('modal');
      $('modalTitle').textContent = 'KLOTH Studio Quick Guide';
      $('modalBody').innerHTML = `
        <div class="recommend"><b>117 Pre-Analysed Garments</b>Every item in your collection is cataloged with permanent IDs (KLOTH-001 to KLOTH-117), real attributes, and 85 curated outfits.</div>
        <div class="recommend"><b>Edit, Track & Swap</b>Click any clothing card to edit its details, log wear counts, see compatible items, or launch styling variations. On any outfit, swap individual items or reject combinations you dislike.</div>
        <div class="recommend"><b>Persistent Storage</b>All favourites, edits, saved outfits, travel packing checks, and new photo uploads persist automatically in your browser.</div>`;
      modalEl.classList.add('show');
    };

    // Global Search
    $('globalSearch').oninput = () => {
      if ($('page-wardrobe').classList.contains('active')) renderWardrobe();
    };
    $('globalSearch').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !$('page-wardrobe').classList.contains('active')) {
        page('wardrobe');
      }
    });

    // Wardrobe filters
    $('categoryTabs').onclick = (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      document.querySelectorAll('#categoryTabs .tab').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      renderWardrobe();
    };
    ['colorFilter', 'seasonFilter', 'occasionFilter', 'aestheticFilter', 'statusFilter', 'sortFilter'].forEach((id) => {
      if ($(id)) $(id).onchange = renderWardrobe;
    });

    // Upload handlers
    const startUpload = (fileList) => {
      const q = $('uploadQueue');
      q.className = '';
      q.innerHTML = `<div style="font-size:11px;font-weight:700;margin-bottom:8px">Scanning & processing files…</div><div class="progress"><span id="uploadProgress" style="width:4%"></span></div><div id="uploadLabel" style="font-size:9px;color:#888;margin-top:8px">Preparing…</div>`;
      KLOTHUpload.processIncomingFiles(
        fileList,
        wardrobe,
        ({ pct, label }) => {
          if ($('uploadProgress')) $('uploadProgress').style.width = pct + '%';
          if ($('uploadLabel')) $('uploadLabel').textContent = label;
        },
        ({ added, warnings }) => {
          renderUploadQueueUI(warnings);
          if (added > 0) toast(`Processed ${added} image(s) for review.`);
        }
      );
    };

    $('fileInput').onchange = (e) => startUpload(e.target.files);
    $('folderInput').onchange = (e) => startUpload(e.target.files);
    $('dropZone').ondragover = (e) => { e.preventDefault(); $('dropZone').classList.add('drag'); };
    $('dropZone').ondragleave = () => $('dropZone').classList.remove('drag');
    $('dropZone').ondrop = (e) => { e.preventDefault(); $('dropZone').classList.remove('drag'); startUpload(e.dataTransfer.files); };

    // Generator buttons
    $('generateBtn').onclick = () => {
      generatorOffset += parseInt($('genCount').value, 10) || 6;
      renderOutfitGenerator();
    };
    ['genOccasion', 'genSeason', 'genStyle', 'genAnchor', 'genCount'].forEach((id) => {
      if ($(id)) $(id).onchange = () => { generatorOffset = 0; renderOutfitGenerator(); };
    });

    // Aesthetics page
    $('aestheticGrid').onclick = (e) => {
      const b = e.target.closest('[data-aesthetic]');
      if (!b) return;
      const a = b.dataset.aesthetic;
      if (selectedAesthetics.includes(a)) selectedAesthetics = selectedAesthetics.filter((x) => x !== a);
      else selectedAesthetics.push(a);
      renderAestheticsPage();
    };
    $('aestheticGenerate').onclick = () => {
      if (!selectedAesthetics.length) { toast('Select at least one aesthetic.'); return; }
      renderAestheticsPage();
    };

    // Occasion page
    $('occasionGrid').onclick = (e) => {
      const b = e.target.closest('[data-occasion]');
      if (!b) return;
      activeOccasion = b.dataset.occasion;
      renderOccasionPage();
    };
    if ($('occAestheticFilter')) $('occAestheticFilter').onchange = renderOccasionPage;
    if ($('occSeasonFilter')) $('occSeasonFilter').onchange = renderOccasionPage;

    // Seasonal page
    if ($('seasonTabs')) {
      $('seasonTabs').onclick = (e) => {
        const b = e.target.closest('[data-season-tab]');
        if (!b) return;
        activeSeason = b.dataset.seasonTab;
        renderSeasonalPage();
      };
    }

    // Travel planner
    $('packBtn').onclick = () => {
      const plan = KLOTHTravel.buildTravelPlan({
        destination: $('destination').value,
        destinationType: $('destinationType').value,
        travelDate: $('travelDate').value,
        days: $('tripDays').value,
        weather: $('travelWeather') ? $('travelWeather').value : '',
        activities: $('activities').value
      }, activeItems(), seedData.outfits, seedData.travel, userState.rejectedSignatures);
      userState.travelPlan = plan;
      KLOTHStorage.saveUserState(userState);
      renderTravelPlanResult(plan);
      toast('Built your travel capsule and packing checklist.');
    };

    // Layering studio
    $('baseItem').onchange = renderStudioOutfits;
    $('layerBtn').onclick = renderStudioOutfits;
    $('studioSave').onclick = () => {
      if (!studioLooks.length) { toast('Generate styling options first.'); return; }
      const first = studioLooks[0];
      const sig = KLOTHEngine.canonicalSig(first.itemIds);
      if (!savedOutfits.some((x) => x.signature === sig)) {
        savedOutfits.unshift(Object.assign({}, first, { saved: true, savedAt: Date.now(), collections: ['Studio Looks'] }));
        saveStateAndRender();
      }
      toast('Saved styling combination to your lookbook.');
    };

    // Lookbook PDF export
    $('exportPdf').onclick = () => {
      if (!savedOutfits.length) { toast('Save at least one outfit first.'); return; }
      exportOutfitsToPdf(savedOutfits, 'My Curated Lookbook');
    };

    // Shopping analyzer
    $('shoppingAnalyze').onclick = renderShopping;
    $('buyPriority').onchange = renderShopping;

    // Modal close
    $('modalClose').onclick = () => $('modal').classList.remove('show');
    $('modal').onclick = (e) => { if (e.target === $('modal')) $('modal').classList.remove('show'); };

    // Delegated dynamic actions across entire app
    document.addEventListener('click', async (e) => {
      // Overview tabs
      const ovTab = e.target.closest('[data-ov-tab]');
      if (ovTab) {
        overviewTab = ovTab.dataset.ovTab;
        renderOverview(activeItems(), KLOTHAnalytics.computeAnalytics(wardrobe, allKnownOutfits()));
        return;
      }

      // Reset wardrobe filters
      if (e.target.id === 'clearWardrobeFilters') {
        $('globalSearch').value = '';
        $('colorFilter').value = '';
        if ($('seasonFilter')) $('seasonFilter').value = '';
        if ($('occasionFilter')) $('occasionFilter').value = '';
        if ($('aestheticFilter')) $('aestheticFilter').value = '';
        if ($('statusFilter')) $('statusFilter').value = 'active';
        document.querySelectorAll('#categoryTabs .tab').forEach((t, i) => t.classList.toggle('active', i === 0));
        renderWardrobe();
        return;
      }

      // Favourite garment button
      const favBtn = e.target.closest('[data-fav]');
      if (favBtn) {
        e.stopPropagation();
        const it = itemById(favBtn.dataset.fav);
        if (it) {
          it.favorite = !it.favorite;
          saveItemEdit(it);
          toast(it.favorite ? 'Added to favourites' : 'Removed from favourites');
        }
        return;
      }

      // Open garment detail modal
      const detailTrigger = e.target.closest('[data-detail]');
      if (detailTrigger) {
        const it = itemById(detailTrigger.dataset.detail);
        if (it) openItemModal(it);
        return;
      }

      // View outfit from garment modal
      const viewFromModal = e.target.closest('[data-view-outfit-from-modal]');
      if (viewFromModal) {
        const oid = viewFromModal.dataset.viewOutfitFromModal;
        const found = allKnownOutfits().find((o) => o.id === oid);
        $('modal').classList.remove('show');
        if (found) {
          page('outfits');
          generatedLooks = [found, ...generatedLooks.filter((x) => x.id !== found.id)];
          $('generatedLooks').innerHTML = generatedLooks.map((o, i) => outfitCard(o, i, 'generated')).join('');
        }
        return;
      }

      // Helper to resolve outfit from context:index
      const resolveCtxOutfit = (key) => {
        const [ctx, idxStr] = key.split(':');
        const idx = parseInt(idxStr, 10);
        const listMap = {
          generated: generatedLooks,
          aesthetic: aestheticLooks,
          occasion: occasionLooks,
          studio: studioLooks,
          lookbook: savedOutfits,
          overview: generatedLooks,
          seasonal: generatedLooks,
          travel: (userState.travelPlan && userState.travelPlan.itinerary) || []
        };
        return { ctx, idx, list: listMap[ctx] || [], outfit: (listMap[ctx] || [])[idx] };
      };

      // Save outfit
      const saveOutBtn = e.target.closest('[data-save-outfit]');
      if (saveOutBtn) {
        const { outfit } = resolveCtxOutfit(saveOutBtn.dataset.saveOutfit);
        if (!outfit) return;
        const sig = outfit.signature || KLOTHEngine.canonicalSig(outfit.itemIds);
        if (!savedOutfits.some((x) => (x.signature || KLOTHEngine.canonicalSig(x.itemIds)) === sig)) {
          savedOutfits.unshift(Object.assign(KLOTHStorage.clone(outfit), { saved: true, signature: sig, savedAt: Date.now() }));
          saveStateAndRender();
          saveOutBtn.textContent = 'Saved ✓';
          saveOutBtn.classList.add('lime');
          toast('Look saved to your lookbook.');
        } else {
          toast('This outfit combination is already in your lookbook.');
        }
        return;
      }

      // Favourite outfit
      const favOutBtn = e.target.closest('[data-fav-outfit]');
      if (favOutBtn) {
        const { outfit } = resolveCtxOutfit(favOutBtn.dataset.favOutfit);
        if (!outfit) return;
        outfit.favorite = !outfit.favorite;
        const sig = outfit.signature || KLOTHEngine.canonicalSig(outfit.itemIds);
        let existing = savedOutfits.find((x) => x.signature === sig || x.id === outfit.id);
        if (!existing && outfit.favorite) {
          existing = Object.assign(KLOTHStorage.clone(outfit), { saved: true, favorite: true, signature: sig, savedAt: Date.now() });
          savedOutfits.unshift(existing);
        } else if (existing) {
          existing.favorite = outfit.favorite;
        }
        saveStateAndRender();
        favOutBtn.textContent = outfit.favorite ? '♥' : '♡';
        favOutBtn.classList.toggle('lime', outfit.favorite);
        toast(outfit.favorite ? 'Outfit favourited.' : 'Removed from favourited outfits.');
        return;
      }

      // Reject outfit
      const rejBtn = e.target.closest('[data-reject-outfit]');
      if (rejBtn) {
        const { ctx, idx, list, outfit } = resolveCtxOutfit(rejBtn.dataset.rejectOutfit);
        if (!outfit) return;
        const sig = outfit.signature || KLOTHEngine.canonicalSig(outfit.itemIds);
        userState.rejectedSignatures = [...new Set([...(userState.rejectedSignatures || []), sig])];
        list.splice(idx, 1);
        KLOTHStorage.saveUserState(userState);
        if (ctx === 'generated') {
          generatorOffset++;
          renderOutfitGenerator();
        } else if (ctx === 'aesthetic') {
          $('aestheticResults').querySelector('.outfit-grid').innerHTML = list.map((o, i) => outfitCard(o, i, 'aesthetic')).join('');
        } else if (ctx === 'occasion') {
          $('occasionResults').querySelector('.outfit-grid').innerHTML = list.map((o, i) => outfitCard(o, i, 'occasion')).join('');
        } else if (ctx === 'studio') {
          $('layerResults').innerHTML = list.map((o, i) => outfitCard(o, i, 'studio')).join('');
        }
        toast('Outfit rejected — won’t regenerate immediately.');
        return;
      }

      // Swap modal
      const swapBtn = e.target.closest('[data-swap-open]');
      if (swapBtn) {
        const { ctx, idx, outfit } = resolveCtxOutfit(swapBtn.dataset.swapOpen);
        if (outfit) openSwapModal(outfit, ctx, idx);
        return;
      }

      // Lookbook controls
      const lbCol = e.target.closest('[data-lb-col]');
      if (lbCol) {
        activeLookbookFilter = lbCol.dataset.lbCol;
        renderSaved();
        return;
      }
      if (e.target.id === 'addCollectionBtn') {
        const cname = prompt('New collection name (e.g., Monsoon Office or Summer Goa):');
        if (cname && cname.trim()) {
          userState.customCollections.push({ name: cname.trim(), type: 'custom', note: '' });
          activeLookbookFilter = cname.trim();
          saveStateAndRender();
          toast('Created collection "' + cname.trim() + '".');
        }
        return;
      }
      const lbFav = e.target.closest('[data-lb-fav]');
      if (lbFav) {
        const o = savedOutfits.find((x) => x.id === lbFav.dataset.lbFav);
        if (o) {
          o.favorite = !o.favorite;
          saveStateAndRender();
        }
        return;
      }
      const lbRem = e.target.closest('[data-lb-remove]');
      if (lbRem) {
        savedOutfits = savedOutfits.filter((x) => x.id !== lbRem.dataset.lbRemove);
        saveStateAndRender();
        toast('Removed outfit from lookbook.');
        return;
      }
      const expSingle = e.target.closest('[data-export-single]');
      if (expSingle) {
        const o = savedOutfits.find((x) => x.id === expSingle.dataset.exportSingle);
        if (o) exportOutfitsToPdf([o], o.title || 'KLOTH Outfit');
        return;
      }
      const editOut = e.target.closest('[data-edit-outfit]');
      if (editOut) {
        const o = savedOutfits.find((x) => x.id === editOut.dataset.editOutfit);
        if (!o) return;
        const modalEl = $('modal');
        $('modalTitle').textContent = 'Edit saved outfit';
        const items = (o.itemIds || []).map((id) => itemById(id)).filter(Boolean);
        const colNames = (userState.customCollections || []).map((c) => c.name);
        $('modalBody').innerHTML = `
          <div class="field"><label>Outfit title</label><input id="edOutTitle" value="${esc(o.title)}"></div>
          <div class="field" style="margin-top:10px"><label>Personal notes</label><textarea id="edOutNotes">${esc(o.notes || '')}</textarea></div>
          <div style="margin-top:10px"><div style="font-size:10px;font-weight:700;margin-bottom:6px">Collections</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${colNames.map((cn) => `<label class="pill" style="cursor:pointer"><input type="checkbox" class="ed-out-col" value="${esc(cn)}" ${(o.collections || []).includes(cn) ? 'checked' : ''}> ${esc(cn)}</label>`).join('')}
            </div>
          </div>
          <div style="margin-top:12px"><div style="font-size:10px;font-weight:700;margin-bottom:6px">Items in this outfit (remove if desired)</div>
            ${items.map((it) => `<div style="display:flex;align-items:center;justify-content:space-between;padding:6px;border-bottom:1px solid #f0f0f0;font-size:10px"><span>${esc(it.id)} · ${esc(it.name)}</span><button class="btn soft small" data-rem-item-out="${esc(o.id)}:${esc(it.id)}">Remove</button></div>`).join('')}
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:14px"><button class="btn black" id="saveEdOutBtn">Save outfit</button></div>`;
        modalEl.classList.add('show');
        $('saveEdOutBtn').onclick = () => {
          o.title = $('edOutTitle').value.trim() || o.title;
          o.notes = $('edOutNotes').value;
          o.collections = Array.from(modalEl.querySelectorAll('.ed-out-col:checked')).map((c) => c.value);
          modalEl.classList.remove('show');
          saveStateAndRender();
          toast('Saved outfit updated.');
        };
        return;
      }
      const remItemOut = e.target.closest('[data-rem-item-out]');
      if (remItemOut) {
        const [oid, iid] = remItemOut.dataset.remItemOut.split(':');
        const o = savedOutfits.find((x) => x.id === oid);
        if (o && o.itemIds.length > 1) {
          o.itemIds = o.itemIds.filter((x) => x !== iid);
          o.signature = KLOTHEngine.canonicalSig(o.itemIds);
          saveStateAndRender();
          $('modal').classList.remove('show');
          toast('Removed item from outfit.');
        } else {
          toast('An outfit needs at least one garment.');
        }
        return;
      }

      // Save aesthetic collection
      if (e.target.id === 'saveAesCollectionBtn') {
        const colName = selectedAesthetics.join(' & ') + ' Edit';
        if (!(userState.customCollections || []).some((c) => c.name === colName)) {
          userState.customCollections.push({ name: colName, type: 'aesthetic', note: '' });
        }
        let added = 0;
        aestheticLooks.slice(0, 6).forEach((o) => {
          const sig = o.signature || KLOTHEngine.canonicalSig(o.itemIds);
          const existing = savedOutfits.find((x) => x.signature === sig);
          if (existing) {
            existing.collections = [...new Set([...(existing.collections || []), colName])];
          } else {
            savedOutfits.unshift(Object.assign(KLOTHStorage.clone(o), { saved: true, signature: sig, collections: [colName], savedAt: Date.now() }));
            added++;
          }
        });
        saveStateAndRender();
        toast(`Saved "${colName}" collection (${added} new looks added to Lookbook).`);
        return;
      }

      // Travel packing toggle
      const packTog = e.target.closest('[data-pack-toggle]');
      if (packTog && userState.travelPlan) {
        const idx = parseInt(packTog.dataset.packToggle, 10);
        const item = userState.travelPlan.packingItems[idx];
        if (item) {
          item.packed = !item.packed;
          KLOTHStorage.saveUserState(userState);
          renderTravelPlanResult(userState.travelPlan);
        }
        return;
      }

      // Upload queue actions
      const qApp = e.target.closest('[data-q-approve]');
      if (qApp) {
        const idx = parseInt(qApp.dataset.qApprove, 10);
        await commitUploadEntry(idx);
        saveStateAndRender();
        renderUploadQueueUI();
        toast('Item confirmed and added to your wardrobe!');
        return;
      }
      const qSkip = e.target.closest('[data-q-skip]');
      if (qSkip) {
        const idx = parseInt(qSkip.dataset.qSkip, 10);
        KLOTHUpload.queueState.pending.splice(idx, 1);
        renderUploadQueueUI();
        return;
      }
      if (e.target.id === 'confirmAllNewBtn') {
        let count = 0;
        for (let i = KLOTHUpload.queueState.pending.length - 1; i >= 0; i--) {
          if (KLOTHUpload.queueState.pending[i].duplicateStatus === 'new') {
            await commitUploadEntry(i);
            count++;
          }
        }
        saveStateAndRender();
        renderUploadQueueUI();
        toast(`Confirmed and added ${count} new wardrobe piece(s).`);
        return;
      }
      if (e.target.id === 'clearQueueBtn') {
        KLOTHUpload.queueState.pending = [];
        renderUploadQueueUI();
        return;
      }

      // Shopping buttons
      const shopBuy = e.target.closest('[data-shop-buy]');
      if (shopBuy) {
        const sid = shopBuy.dataset.shopBuy;
        const arr = userState.shoppingState.purchasedIds || [];
        if (arr.includes(sid)) userState.shoppingState.purchasedIds = arr.filter((x) => x !== sid);
        else userState.shoppingState.purchasedIds = [...arr, sid];
        KLOTHStorage.saveUserState(userState);
        renderShopping();
        return;
      }
      const shopDis = e.target.closest('[data-shop-dismiss]');
      if (shopDis) {
        const sid = shopDis.dataset.shopDismiss;
        userState.shoppingState.dismissedIds = [...new Set([...(userState.shoppingState.dismissedIds || []), sid])];
        KLOTHStorage.saveUserState(userState);
        renderShopping();
      }
    });

    // Delegated change events for Lookbook item filter, Weekly planner, Travel pack inclusion, Upload queue inputs
    document.addEventListener('change', (e) => {
      if (e.target.id === 'lbItemFilter') {
        lookbookItemFilter = e.target.value;
        renderSaved();
      }
      if (e.target.classList.contains('week-day-sel')) {
        userState.weeklyPlan[e.target.dataset.day] = e.target.value;
        KLOTHStorage.saveUserState(userState);
        toast('Updated weekly schedule.');
      }
      if (e.target.classList.contains('pack-sel') && userState.travelPlan) {
        const idx = parseInt(e.target.dataset.pidx, 10);
        if (userState.travelPlan.packingItems[idx]) {
          userState.travelPlan.packingItems[idx].selected = e.target.checked;
          KLOTHStorage.saveUserState(userState);
          renderTravelPlanResult(userState.travelPlan);
        }
      }
      if (e.target.classList.contains('q-name')) {
        const idx = parseInt(e.target.dataset.qidx, 10);
        if (KLOTHUpload.queueState.pending[idx]) KLOTHUpload.queueState.pending[idx].name = e.target.value;
      }
      if (e.target.classList.contains('q-cat')) {
        const idx = parseInt(e.target.dataset.qidx, 10);
        if (KLOTHUpload.queueState.pending[idx]) KLOTHUpload.queueState.pending[idx].category = e.target.value;
      }
      if (e.target.classList.contains('q-col')) {
        const idx = parseInt(e.target.dataset.qidx, 10);
        if (KLOTHUpload.queueState.pending[idx]) KLOTHUpload.queueState.pending[idx].primaryColor = e.target.value;
      }
    });
  }

  async function init() {
    seedData = global.KLOTH_SEED_DATA;
    if (!seedData && global.fetch) {
      // Fallback HTTP fetch if seed JS wasn't loaded
      const [w, o, a, t, s] = await Promise.all([
        fetch('./data/wardrobe-data.json').then((r) => r.json()),
        fetch('./data/outfits-data.json').then((r) => r.json()),
        fetch('./data/aesthetics-data.json').then((r) => r.json()),
        fetch('./data/travel-data.json').then((r) => r.json()),
        fetch('./data/shopping-recommendations.json').then((r) => r.json())
      ]);
      seedData = { wardrobe: w, outfits: o, aesthetics: a, travel: t, shopping: s };
    }

    userState = KLOTHStorage.loadUserState();
    mediaMap = await KLOTHStorage.getAllUploadedImages();
    wardrobe = KLOTHStorage.buildHydratedWardrobe(seedData.wardrobe || [], userState, mediaMap);
    savedOutfits = KLOTHStorage.initSavedOutfits(seedData.outfits || [], userState);

    // Restore saved shopping inputs
    if (userState.shoppingState) {
      if ($('budget') && userState.shoppingState.budget) $('budget').value = userState.shoppingState.budget;
      if ($('buyPriority') && userState.shoppingState.priority) $('buyPriority').value = userState.shoppingState.priority;
    }

    wireEvents();
    renderAll();
    renderOutfitGenerator();
    renderAestheticsPage();
    renderOccasionPage();
    renderSeasonalPage();
    renderTravelPage();
    renderStudioOutfits();
    renderSaved();
    renderAnalytics();
    renderShopping();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
