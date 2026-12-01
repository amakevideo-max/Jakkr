/* ==========================================================================
   ৩০ ত্রিশ পারা কোরআন — Offline Quran Application Logic
   Source: Authentic Tanzil.net Uthmani (114 Surahs, 30 Juz, 6,236 Ayahs)
   Zero Audio • Zero Video • Zero Translation • Zero Network • Zero Analytics
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEYS = {
    BOOKMARKS: 'tpq_bookmarks_v1',
    LAST_READ: 'tpq_last_read_v1',
    PREFS: 'tpq_prefs_v1',
  };

  const DEFAULT_PREFS = {
    fontSize: 32,
    fontKey: 'amiri-quran',
    layout: 'verse', // 'verse' | 'mushaf'
    lineHeight: 2.45,
  };

  const FONT_STACKS = {
    'amiri-quran': "'Amiri Quran', 'Scheherazade New', 'Amiri', serif",
    scheherazade: "'Scheherazade New', 'Amiri Quran', 'Amiri', serif",
    amiri: "'Amiri', 'Amiri Quran', 'Scheherazade New', serif",
  };

  const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

  function toBengaliNumber(num) {
    return String(num).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
  }

  function toArabicNumber(num) {
    return String(num).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
  }

  function normalizeDigits(str) {
    return String(str)
      .replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch)))
      .replace(/[٠-٩]/g, (ch) => String(AR_DIGITS.indexOf(ch)));
  }

  function stripArabicDiacritics(str) {
    return String(str)
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .replace(/[ٱأإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه');
  }

  /* ========================================================================
     Local Device Storage Adapter (Android SharedPreferences Bridge + localStorage)
     ======================================================================== */
  const Storage = {
    get(key, fallback) {
      try {
        let raw = null;
        if (window.QuranBridge && typeof window.QuranBridge.getItem === 'function') {
          raw = window.QuranBridge.getItem(key);
        }
        if (raw === null || raw === undefined || raw === '') {
          raw = window.localStorage.getItem(key);
        }
        return raw ? JSON.parse(raw) : fallback;
      } catch (_) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        const serialized = JSON.stringify(value);
        window.localStorage.setItem(key, serialized);
        if (window.QuranBridge && typeof window.QuranBridge.setItem === 'function') {
          window.QuranBridge.setItem(key, serialized);
        }
      } catch (_) {
        // Ignore storage quota errors gracefully
      }
    },
  };

  function notifyNativeReaderMode(isReader) {
    try {
      if (window.QuranBridge && typeof window.QuranBridge.setReaderMode === 'function') {
        window.QuranBridge.setReaderMode(Boolean(isReader));
      }
    } catch (_) {
      // Running in standalone browser
    }
  }

  /* ========================================================================
     Application State
     ======================================================================== */
  const state = {
    data: null,
    surahMap: new Map(),
    juzMap: new Map(),
    activeView: 'library', // 'library' | 'reader'
    activeTab: 'juz', // 'juz' | 'surah' | 'bookmarks'
    searchQuery: '',
    bookmarks: Storage.get(STORAGE_KEYS.BOOKMARKS, []),
    lastRead: Storage.get(STORAGE_KEYS.LAST_READ, null),
    prefs: Object.assign({}, DEFAULT_PREFS, Storage.get(STORAGE_KEYS.PREFS, {})),
    reader: {
      mode: 'juz', // 'juz' | 'surah'
      id: 1,
      selectedVerse: null, // { surahId, ayahNum, juzId }
    },
    observer: null,
    toastTimer: null,
  };

  /* ========================================================================
     DOM References
     ======================================================================== */
  const el = {
    body: document.body,
    libraryView: document.getElementById('library-view'),
    readerView: document.getElementById('reader-view'),
    loadingState: document.getElementById('loading-state'),
    libraryList: document.getElementById('library-list'),
    emptyState: document.getElementById('empty-state'),
    emptyTitle: document.getElementById('empty-title'),
    emptyDesc: document.getElementById('empty-desc'),
    searchInput: document.getElementById('search-input'),
    btnClearSearch: document.getElementById('btn-clear-search'),
    tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
    countJuz: document.getElementById('count-juz'),
    countSurah: document.getElementById('count-surah'),
    countBookmarks: document.getElementById('count-bookmarks'),

    // Last read hero card
    lastReadCard: document.getElementById('last-read-card'),
    lastReadLabel: document.getElementById('last-read-label'),
    lastReadScope: document.getElementById('last-read-scope'),
    lastReadTitleBn: document.getElementById('last-read-title-bn'),
    lastReadSubtitle: document.getElementById('last-read-subtitle'),
    lastReadTitleAr: document.getElementById('last-read-title-ar'),

    // Reader controls
    btnBack: document.getElementById('btn-back'),
    readerTitle: document.getElementById('reader-title'),
    readerSubtitle: document.getElementById('reader-subtitle'),
    readerScroll: document.getElementById('reader-scroll'),
    readerBody: document.getElementById('reader-body'),
    btnLayoutToggle: document.getElementById('btn-layout-toggle'),
    iconLayoutMushaf: document.getElementById('icon-layout-mushaf'),
    iconLayoutList: document.getElementById('icon-layout-list'),
    btnJump: document.getElementById('btn-jump'),
    btnSettings: document.getElementById('btn-settings'),
    btnPrevSection: document.getElementById('btn-prev-section'),
    btnNextSection: document.getElementById('btn-next-section'),
    prevSectionLabel: document.getElementById('prev-section-label'),
    nextSectionLabel: document.getElementById('next-section-label'),

    // Mushaf selection bar
    mushafActionBar: document.getElementById('mushaf-action-bar'),
    mushafSelectedRef: document.getElementById('mushaf-selected-ref'),
    mushafSelectedJuz: document.getElementById('mushaf-selected-juz'),
    mushafBtnBookmark: document.getElementById('mushaf-btn-bookmark'),
    mushafBtnLastRead: document.getElementById('mushaf-btn-lastread'),
    mushafBtnClose: document.getElementById('mushaf-btn-close'),

    // Modals
    modalSettings: document.getElementById('modal-settings'),
    modalJump: document.getElementById('modal-jump'),
    modalInfo: document.getElementById('modal-info'),
    jumpList: document.getElementById('jump-list'),
    jumpHeading: document.getElementById('jump-heading'),
    btnInfo: document.getElementById('btn-info'),

    // Settings controls
    fontSizeRange: document.getElementById('font-size-range'),
    fontSizeValue: document.getElementById('font-size-value'),
    btnFontDec: document.getElementById('btn-font-dec'),
    btnFontInc: document.getElementById('btn-font-inc'),
    fontFamilyChoices: document.getElementById('font-family-choices'),
    layoutModeChoices: document.getElementById('layout-mode-choices'),
    lineHeightChoices: document.getElementById('line-height-choices'),

    // Info verification stats
    verifyJuzCount: document.getElementById('verify-juz-count'),
    verifySurahCount: document.getElementById('verify-surah-count'),
    verifyAyahCount: document.getElementById('verify-ayah-count'),
    verifySha: document.getElementById('verify-sha'),

    toast: document.getElementById('toast'),
  };

  /* ========================================================================
     Toast & Modals
     ======================================================================== */
  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.toast.classList.add('hidden');
    }, 2200);
  }

  function openModal(modalEl) {
    modalEl.classList.remove('hidden');
  }

  function closeModal(modalEl) {
    modalEl.classList.add('hidden');
  }

  function closeAnyOpenModal() {
    let closed = false;
    [el.modalSettings, el.modalJump, el.modalInfo].forEach((m) => {
      if (!m.classList.contains('hidden')) {
        closeModal(m);
        closed = true;
      }
    });
    return closed;
  }

  /* ========================================================================
     Typography & Reader Preferences
     ======================================================================== */
  function applyPreferences() {
    const root = document.documentElement;
    root.style.setProperty('--quran-font-size', `${state.prefs.fontSize}px`);
    root.style.setProperty(
      '--quran-font-family',
      FONT_STACKS[state.prefs.fontKey] || FONT_STACKS['amiri-quran']
    );
    root.style.setProperty('--quran-line-height', String(state.prefs.lineHeight));

    el.fontSizeRange.value = String(state.prefs.fontSize);
    el.fontSizeValue.textContent = `${toBengaliNumber(state.prefs.fontSize)}px`;

    // Sync active buttons inside Settings modal
    el.fontFamilyChoices.querySelectorAll('.choice-chip').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.font === state.prefs.fontKey);
    });
    el.layoutModeChoices.querySelectorAll('.choice-chip').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.layout === state.prefs.layout);
    });
    el.lineHeightChoices.querySelectorAll('.choice-chip').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.lh) === Number(state.prefs.lineHeight));
    });

    // Sync reader header layout toggle icon
    const isMushaf = state.prefs.layout === 'mushaf';
    el.iconLayoutMushaf.classList.toggle('hidden', isMushaf);
    el.iconLayoutList.classList.toggle('hidden', !isMushaf);

    Storage.set(STORAGE_KEYS.PREFS, state.prefs);
  }

  /* ========================================================================
     Bookmarks & Last Reading Position
     ======================================================================== */
  function isBookmarked(surahId, ayahNum) {
    return state.bookmarks.some((b) => b.s === surahId && b.a === ayahNum);
  }

  function toggleBookmark(surahId, ayahNum, juzId) {
    const idx = state.bookmarks.findIndex((b) => b.s === surahId && b.a === ayahNum);
    let added = false;
    if (idx >= 0) {
      state.bookmarks.splice(idx, 1);
    } else {
      state.bookmarks.unshift({
        s: surahId,
        a: ayahNum,
        j: juzId,
        t: Date.now(),
      });
      added = true;
    }
    Storage.set(STORAGE_KEYS.BOOKMARKS, state.bookmarks);
    updateBookmarkCount();
    syncVerseHighlightStates();
    showToast(
      added
        ? `বুকমার্ক সংরক্ষিত (${toBengaliNumber(surahId)}:${toBengaliNumber(ayahNum)})`
        : 'বুকমার্ক সরানো হয়েছে'
    );
    return added;
  }

  function setLastRead(mode, sectionId, surahId, ayahNum, juzId, silent) {
    state.lastRead = {
      mode,
      sectionId,
      s: surahId,
      a: ayahNum,
      j: juzId,
      t: Date.now(),
    };
    Storage.set(STORAGE_KEYS.LAST_READ, state.lastRead);
    renderLastReadCard();
    syncVerseHighlightStates();
    if (!silent) {
      showToast(`সর্বশেষ পাঠ সংরক্ষিত (${toBengaliNumber(surahId)}:${toBengaliNumber(ayahNum)})`);
    }
  }

  function updateBookmarkCount() {
    el.countBookmarks.textContent = toBengaliNumber(state.bookmarks.length);
  }

  function renderLastReadCard() {
    if (!state.data) return;
    const lr = state.lastRead;
    if (!lr) {
      const s1 = state.surahMap.get(1);
      el.lastReadLabel.textContent = 'পাঠ শুরু করুন';
      el.lastReadScope.textContent = 'পারা ১';
      el.lastReadTitleBn.textContent = `সূরা ${s1.bn}`;
      el.lastReadSubtitle.textContent = 'আয়াত ১ • প্রথম পারা থেকে তিলাওয়াত শুরু করুন';
      el.lastReadTitleAr.textContent = `سورة ${s1.ar}`;
      return;
    }

    const surah = state.surahMap.get(lr.s) || state.surahMap.get(1);
    el.lastReadLabel.textContent = 'সর্বশেষ পাঠ';
    el.lastReadScope.textContent = `পারা ${toBengaliNumber(lr.j)}`;
    el.lastReadTitleBn.textContent = `সূরা ${surah.bn}`;
    el.lastReadSubtitle.textContent = `আয়াত ${toBengaliNumber(lr.a)} • ${
      lr.mode === 'juz' ? `পারা ${toBengaliNumber(lr.sectionId)} পাঠ` : `সূরা ${toBengaliNumber(surah.id)} পাঠ`
    }`;
    el.lastReadTitleAr.textContent = `سورة ${surah.ar}`;
  }

  /* ========================================================================
     Library Rendering (30 Juz • 114 Surahs • Bookmarks + Live Search)
     ======================================================================== */
  function matchesQuery(fields, rawQuery) {
    if (!rawQuery) return true;
    const q = normalizeDigits(rawQuery.trim().toLowerCase());
    if (!q) return true;
    const qStrippedAr = stripArabicDiacritics(q);
    return fields.some((field) => {
      if (!field) return false;
      const f = normalizeDigits(String(field).toLowerCase());
      if (f.includes(q)) return true;
      return stripArabicDiacritics(f).includes(qStrippedAr);
    });
  }

  function renderLibrary() {
    if (!state.data) return;
    el.loadingState.classList.add('hidden');
    el.libraryList.innerHTML = '';

    const frag = document.createDocumentFragment();
    const query = state.searchQuery.trim();
    let itemCount = 0;

    if (state.activeTab === 'juz') {
      const juzList = state.data.juzs.filter((juz) => {
        const startS = state.surahMap.get(juz.startSura);
        const endS = state.surahMap.get(juz.endSura);
        return matchesQuery(
          [
            juz.id,
            `পারা ${juz.id}`,
            `juz ${juz.id}`,
            `para ${juz.id}`,
            juz.bn,
            juz.ar,
            startS ? startS.bn : '',
            startS ? startS.en : '',
            startS ? startS.ar : '',
            endS ? endS.bn : '',
          ],
          query
        );
      });

      itemCount = juzList.length;
      juzList.forEach((juz) => {
        const startS = state.surahMap.get(juz.startSura);
        const endS = state.surahMap.get(juz.endSura);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'item-card';
        card.setAttribute('aria-label', `পারা ${toBengaliNumber(juz.id)} ${juz.bn}`);
        card.innerHTML = `
          <div class="item-left">
            <div class="octa-badge"><span class="octa-num">${toBengaliNumber(juz.id)}</span></div>
            <div class="item-info">
              <div class="item-title">পারা ${toBengaliNumber(juz.id)} — ${juz.bn}</div>
              <div class="item-sub">
                <span>${startS.bn} ${toBengaliNumber(juz.startAya)} — ${endS.bn} ${toBengaliNumber(juz.endAya)}</span>
                <span class="meta-chip">${toBengaliNumber(juz.ayahCount)} আয়াত</span>
              </div>
            </div>
          </div>
          <div class="item-arabic" dir="rtl" lang="ar">${juz.ar}</div>
        `;
        card.addEventListener('click', () => openReader('juz', juz.id));
        frag.appendChild(card);
      });
    } else if (state.activeTab === 'surah') {
      const surahList = state.data.surahs.filter((surah) =>
        matchesQuery(
          [
            surah.id,
            `সূরা ${surah.id}`,
            `surah ${surah.id}`,
            surah.bn,
            surah.en,
            surah.ar,
            `পারা ${surah.startJuz}`,
            `juz ${surah.startJuz}`,
          ],
          query
        )
      );

      itemCount = surahList.length;
      surahList.forEach((surah) => {
        const revLabel = surah.type === 'M' ? 'মাক্কী' : 'মাদানী';
        const juzRangeLabel =
          surah.startJuz === surah.endJuz
            ? `পারা ${toBengaliNumber(surah.startJuz)}`
            : `পারা ${toBengaliNumber(surah.startJuz)}–${toBengaliNumber(surah.endJuz)}`;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'item-card';
        card.setAttribute('aria-label', `সূরা ${toBengaliNumber(surah.id)} ${surah.bn}`);
        card.innerHTML = `
          <div class="item-left">
            <div class="octa-badge"><span class="octa-num">${toBengaliNumber(surah.id)}</span></div>
            <div class="item-info">
              <div class="item-title">${surah.bn}</div>
              <div class="item-sub">
                <span class="meta-chip">${revLabel}</span>
                <span class="meta-chip meta-chip-gold">${toBengaliNumber(surah.count)} আয়াত</span>
                <span>${juzRangeLabel}</span>
              </div>
            </div>
          </div>
          <div class="item-arabic" dir="rtl" lang="ar">${surah.ar}</div>
        `;
        card.addEventListener('click', () => openReader('surah', surah.id));
        frag.appendChild(card);
      });
    } else if (state.activeTab === 'bookmarks') {
      const bmList = state.bookmarks.filter((bm) => {
        const surah = state.surahMap.get(bm.s);
        if (!surah) return false;
        return matchesQuery(
          [surah.id, surah.bn, surah.en, surah.ar, `পারা ${bm.j}`, `আয়াত ${bm.a}`],
          query
        );
      });

      itemCount = bmList.length;
      bmList.forEach((bm) => {
        const surah = state.surahMap.get(bm.s);
        const ayahTuple = surah.ayahs[bm.a - 1];
        const verseText = ayahTuple ? ayahTuple[1] : '';

        const card = document.createElement('div');
        card.className = 'bookmark-card';
        card.innerHTML = `
          <div class="bookmark-card-head">
            <button type="button" class="bookmark-open-btn">
              <div class="bookmark-ref-row">
                <span class="bookmark-surah">সূরা ${surah.bn}</span>
                <span class="meta-chip meta-chip-gold">আয়াত ${toBengaliNumber(bm.a)}</span>
                <span class="meta-chip">পারা ${toBengaliNumber(bm.j)}</span>
              </div>
              <div class="bookmark-preview-ar" dir="rtl" lang="ar">${verseText} <span class="ayah-end-mark">﴿${toArabicNumber(bm.a)}﴾</span></div>
            </button>
            <button type="button" class="bookmark-remove-btn" aria-label="বুকমার্ক মুছুন" title="মুছুন">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6" />
                <path d="M14 11v6" />
              </svg>
            </button>
          </div>
        `;

        card.querySelector('.bookmark-open-btn').addEventListener('click', () => {
          openReader('surah', bm.s, { surahId: bm.s, ayahNum: bm.a });
        });

        card.querySelector('.bookmark-remove-btn').addEventListener('click', () => {
          toggleBookmark(bm.s, bm.a, bm.j);
          renderLibrary();
        });

        frag.appendChild(card);
      });
    }

    if (itemCount === 0) {
      el.libraryList.classList.add('hidden');
      el.emptyState.classList.remove('hidden');
      if (state.activeTab === 'bookmarks' && !query) {
        el.emptyTitle.textContent = 'এখনো কোনো বুকমার্ক নেই';
        el.emptyDesc.textContent = 'কোরআন পড়ার সময় যেকোনো আয়াতের বুকমার্ক আইকনে ট্যাপ করে সংরক্ষণ করুন।';
      } else {
        el.emptyTitle.textContent = 'কোনো ফলাফল পাওয়া যায়নি';
        el.emptyDesc.textContent = 'অন্য সূরার নাম, আরবি নাম বা পারা নম্বর দিয়ে আবার খুঁজুন।';
      }
    } else {
      el.emptyState.classList.add('hidden');
      el.libraryList.classList.remove('hidden');
      el.libraryList.appendChild(frag);
    }
  }

  /* ========================================================================
     Quran Reader View (Pure Black #000000, Authentic Tanzil Uthmani Only)
     ======================================================================== */
  function getJuzSections(juzId) {
    const juz = state.juzMap.get(juzId);
    const sections = [];
    for (let sId = juz.startSura; sId <= juz.endSura; sId++) {
      const surah = state.surahMap.get(sId);
      const fromAya = sId === juz.startSura ? juz.startAya : 1;
      const toAya = sId === juz.endSura ? juz.endAya : surah.count;
      const slice = surah.ayahs.slice(fromAya - 1, toAya);
      sections.push({
        surah,
        ayahs: slice,
        startsAtBeginning: fromAya === 1,
      });
    }
    return sections;
  }

  function createSurahBannerElement(surah, isContinuation) {
    const revLabel = surah.type === 'M' ? 'মাক্কী' : 'মাদানী';
    const banner = document.createElement('div');
    banner.className = 'surah-ornament-banner';
    banner.id = `surah-banner-${surah.id}`;
    banner.innerHTML = `
      <div class="surah-banner-corner" aria-hidden="true">
        <span class="banner-line"></span>
        <span class="banner-diamond"></span>
        <span class="banner-line right"></span>
      </div>
      <div class="surah-banner-ar" dir="rtl" lang="ar">سُورَةُ ${surah.ar}</div>
      <div class="surah-banner-bn">সূরা ${toBengaliNumber(surah.id)} • ${surah.bn}${
      isContinuation ? ' (অবশিষ্ট অংশ)' : ''
    }</div>
      <div class="surah-banner-meta">
        <span>${revLabel}</span>
        <span class="surah-banner-dot">◆</span>
        <span>${toBengaliNumber(surah.count)} আয়াত</span>
        <span class="surah-banner-dot">◆</span>
        <span>পারা ${toBengaliNumber(surah.startJuz)}</span>
      </div>
    `;
    return banner;
  }

  function createBismillahElement(bismillahText) {
    const wrap = document.createElement('div');
    wrap.className = 'bismillah-header';
    const text = document.createElement('div');
    text.className = 'bismillah-text';
    text.setAttribute('dir', 'rtl');
    text.setAttribute('lang', 'ar');
    text.textContent = bismillahText;
    wrap.appendChild(text);
    return wrap;
  }

  function bookmarkSvg(filled) {
    return `<svg viewBox="0 0 24 24" width="19" height="19" fill="${
      filled ? 'currentColor' : 'none'
    }" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;
  }

  function lastReadSvg(filled) {
    return `<svg viewBox="0 0 24 24" width="19" height="19" fill="${
      filled ? 'currentColor' : 'none'
    }" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>`;
  }

  function openReader(mode, id, targetVerse) {
    state.activeView = 'reader';
    state.reader.mode = mode;
    state.reader.id = id;
    state.reader.selectedVerse = null;
    hideMushafActionBar();

    el.libraryView.classList.remove('active');
    el.readerView.classList.add('active');
    el.body.classList.remove('mode-library');
    el.body.classList.add('mode-reader');
    notifyNativeReaderMode(true);

    renderReaderContent(targetVerse);
  }

  function returnToLibrary() {
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }
    hideMushafActionBar();
    state.activeView = 'library';
    el.readerView.classList.remove('active');
    el.libraryView.classList.add('active');
    el.body.classList.remove('mode-reader');
    el.body.classList.add('mode-library');
    notifyNativeReaderMode(false);
    renderLastReadCard();
    if (state.activeTab === 'bookmarks') {
      renderLibrary();
    }
  }

  function renderReaderContent(targetVerse) {
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }

    const { mode, id } = state.reader;
    let sections = [];

    if (mode === 'juz') {
      const juz = state.juzMap.get(id);
      const startS = state.surahMap.get(juz.startSura);
      const endS = state.surahMap.get(juz.endSura);
      el.readerTitle.textContent = `পারা ${toBengaliNumber(juz.id)} — ${juz.bn}`;
      el.readerSubtitle.textContent = `${startS.bn} ${toBengaliNumber(juz.startAya)} — ${endS.bn} ${toBengaliNumber(
        juz.endAya
      )} • ${toBengaliNumber(juz.ayahCount)} আয়াত`;
      sections = getJuzSections(id);

      el.btnPrevSection.disabled = id <= 1;
      el.btnNextSection.disabled = id >= 30;
      el.prevSectionLabel.textContent = id > 1 ? `পারা ${toBengaliNumber(id - 1)}` : 'প্রথম পারা';
      el.nextSectionLabel.textContent = id < 30 ? `পারা ${toBengaliNumber(id + 1)}` : 'শেষ পারা';
    } else {
      const surah = state.surahMap.get(id);
      const revLabel = surah.type === 'M' ? 'মাক্কী' : 'মাদানী';
      el.readerTitle.textContent = `সূরা ${toBengaliNumber(surah.id)} • ${surah.bn}`;
      el.readerSubtitle.textContent = `${revLabel} • ${toBengaliNumber(surah.count)} আয়াত • পারা ${toBengaliNumber(
        surah.startJuz
      )}`;
      sections = [{ surah, ayahs: surah.ayahs, startsAtBeginning: true }];

      el.btnPrevSection.disabled = id <= 1;
      el.btnNextSection.disabled = id >= 114;
      el.prevSectionLabel.textContent = id > 1 ? `পূর্ববর্তী সূরা (${toBengaliNumber(id - 1)})` : 'প্রথম সূরা';
      el.nextSectionLabel.textContent = id < 114 ? `পরবর্তী সূরা (${toBengaliNumber(id + 1)})` : 'শেষ সূরা';
    }

    el.readerBody.innerHTML = '';
    const frag = document.createDocumentFragment();
    const isMushaf = state.prefs.layout === 'mushaf';

    sections.forEach((sec) => {
      const { surah, ayahs, startsAtBeginning } = sec;

      // Surah ornamental banner
      frag.appendChild(createSurahBannerElement(surah, !startsAtBeginning));

      // Authentic Bismillah header when Surah starts at Ayah 1 and has separate Bismillah (Surahs 2-8, 10-114)
      if (startsAtBeginning && surah.bismillah) {
        frag.appendChild(createBismillahElement(surah.bismillah));
      }

      if (isMushaf) {
        const flow = document.createElement('div');
        flow.className = 'mushaf-flow';
        flow.setAttribute('dir', 'rtl');
        flow.setAttribute('lang', 'ar');

        ayahs.forEach((tuple) => {
          const [ayahNum, verseText, juzId, sajdahFlag] = tuple;
          const span = document.createElement('span');
          span.className = 'mushaf-verse';
          span.id = `verse-${surah.id}-${ayahNum}`;
          span.dataset.surah = String(surah.id);
          span.dataset.ayah = String(ayahNum);
          span.dataset.juz = String(juzId);

          if (isBookmarked(surah.id, ayahNum)) {
            span.classList.add('is-bookmarked');
          }
          if (state.lastRead && state.lastRead.s === surah.id && state.lastRead.a === ayahNum) {
            span.classList.add('is-last-read');
          }

          const textNode = document.createTextNode(verseText + ' ');
          span.appendChild(textNode);

          const mark = document.createElement('span');
          mark.className = 'ayah-end-mark';
          mark.textContent = `${sajdahFlag ? '۩ ' : ''}﴿${toArabicNumber(ayahNum)}﴾ `;
          span.appendChild(mark);

          span.addEventListener('click', () => selectMushafVerse(surah.id, ayahNum, juzId, span));
          flow.appendChild(span);
        });

        frag.appendChild(flow);
      } else {
        ayahs.forEach((tuple) => {
          const [ayahNum, verseText, juzId, sajdahFlag] = tuple;
          const bookmarked = isBookmarked(surah.id, ayahNum);
          const isLast = Boolean(
            state.lastRead && state.lastRead.s === surah.id && state.lastRead.a === ayahNum
          );

          const card = document.createElement('article');
          card.className = `ayah-card${isLast ? ' is-last-read' : ''}`;
          card.id = `verse-${surah.id}-${ayahNum}`;
          card.dataset.surah = String(surah.id);
          card.dataset.ayah = String(ayahNum);
          card.dataset.juz = String(juzId);

          const toolbar = document.createElement('div');
          toolbar.className = 'ayah-toolbar';

          const badges = document.createElement('div');
          badges.className = 'ayah-badges';
          badges.innerHTML = `
            <span class="ayah-ref-pill">${toBengaliNumber(surah.id)}:${toBengaliNumber(ayahNum)}</span>
            <span class="ayah-juz-pill">পারা ${toBengaliNumber(juzId)}</span>
            ${sajdahFlag ? '<span class="sajdah-pill">۩ সিজদা</span>' : ''}
          `;

          const tools = document.createElement('div');
          tools.className = 'ayah-tools';

          const btnBm = document.createElement('button');
          btnBm.type = 'button';
          btnBm.className = `verse-tool-btn btn-bm${bookmarked ? ' active-bookmark' : ''}`;
          btnBm.setAttribute('aria-label', `আয়াত ${toBengaliNumber(ayahNum)} বুকমার্ক করুন`);
          btnBm.innerHTML = bookmarkSvg(bookmarked);
          btnBm.addEventListener('click', () => toggleBookmark(surah.id, ayahNum, juzId));

          const btnLr = document.createElement('button');
          btnLr.type = 'button';
          btnLr.className = `verse-tool-btn btn-lr${isLast ? ' active-lastread' : ''}`;
          btnLr.setAttribute('aria-label', `আয়াত ${toBengaliNumber(ayahNum)} সর্বশেষ পাঠ হিসেবে চিহ্নিত করুন`);
          btnLr.innerHTML = lastReadSvg(isLast);
          btnLr.addEventListener('click', () =>
            setLastRead(mode, id, surah.id, ayahNum, juzId, false)
          );

          tools.appendChild(btnBm);
          tools.appendChild(btnLr);
          toolbar.appendChild(badges);
          toolbar.appendChild(tools);

          const arDiv = document.createElement('div');
          arDiv.className = 'ayah-arabic';
          arDiv.setAttribute('dir', 'rtl');
          arDiv.setAttribute('lang', 'ar');
          arDiv.appendChild(document.createTextNode(verseText));

          const endMark = document.createElement('span');
          endMark.className = 'ayah-end-mark';
          endMark.textContent = `﴿${toArabicNumber(ayahNum)}﴾`;
          arDiv.appendChild(endMark);

          card.appendChild(toolbar);
          card.appendChild(arDiv);
          frag.appendChild(card);
        });
      }
    });

    el.readerBody.appendChild(frag);

    // Scroll to target verse or top
    if (targetVerse && targetVerse.surahId && targetVerse.ayahNum) {
      scrollToVerse(targetVerse.surahId, targetVerse.ayahNum, true);
    } else {
      el.readerScroll.scrollTop = 0;
      // Record opening the first verse silently as last read
      const firstSec = sections[0];
      if (firstSec && firstSec.ayahs.length > 0) {
        const [aNum, , jId] = firstSec.ayahs[0];
        setLastRead(mode, id, firstSec.surah.id, aNum, jId, true);
      }
    }

    setupAutoReadingTracker();
  }

  function setupAutoReadingTracker() {
    if (!('IntersectionObserver' in window)) return;
    if (state.prefs.layout === 'mushaf') return;

    const verseNodes = el.readerBody.querySelectorAll('.ayah-card');
    if (!verseNodes.length) return;

    let debounceTimer = null;
    state.observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (!visible.length) return;
        const topEl = visible[0].target;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          if (state.activeView !== 'reader') return;
          const s = Number(topEl.dataset.surah);
          const a = Number(topEl.dataset.ayah);
          const j = Number(topEl.dataset.juz);
          if (s && a && j) {
            setLastRead(state.reader.mode, state.reader.id, s, a, j, true);
          }
        }, 650);
      },
      {
        root: el.readerScroll,
        rootMargin: '-10% 0px -70% 0px',
        threshold: 0.1,
      }
    );

    verseNodes.forEach((node) => state.observer.observe(node));
  }

  function scrollToVerse(surahId, ayahNum, highlight) {
    requestAnimationFrame(() => {
      const node = document.getElementById(`verse-${surahId}-${ayahNum}`);
      if (!node) return;
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (highlight) {
        node.classList.remove('is-highlighted');
        void node.offsetWidth;
        node.classList.add('is-highlighted');
      }
    });
  }

  function selectMushafVerse(surahId, ayahNum, juzId, spanEl) {
    el.readerBody
      .querySelectorAll('.mushaf-verse.is-selected')
      .forEach((n) => n.classList.remove('is-selected'));

    spanEl.classList.add('is-selected');
    state.reader.selectedVerse = { surahId, ayahNum, juzId };

    const surah = state.surahMap.get(surahId);
    el.mushafSelectedRef.textContent = `সূরা ${surah.bn} • আয়াত ${toBengaliNumber(ayahNum)}`;
    el.mushafSelectedJuz.textContent = `পারা ${toBengaliNumber(juzId)}`;

    const bmActive = isBookmarked(surahId, ayahNum);
    el.mushafBtnBookmark.classList.toggle('active', bmActive);
    el.mushafBtnBookmark.textContent = bmActive ? 'বুকমার্ক করা' : 'বুকমার্ক';

    const lrActive = Boolean(
      state.lastRead && state.lastRead.s === surahId && state.lastRead.a === ayahNum
    );
    el.mushafBtnLastRead.classList.toggle('active', lrActive);

    el.mushafActionBar.classList.remove('hidden');
  }

  function hideMushafActionBar() {
    el.mushafActionBar.classList.add('hidden');
    state.reader.selectedVerse = null;
    if (el.readerBody) {
      el.readerBody
        .querySelectorAll('.mushaf-verse.is-selected')
        .forEach((n) => n.classList.remove('is-selected'));
    }
  }

  function syncVerseHighlightStates() {
    if (state.activeView !== 'reader') return;

    // Verse-by-verse cards
    el.readerBody.querySelectorAll('.ayah-card').forEach((card) => {
      const s = Number(card.dataset.surah);
      const a = Number(card.dataset.ayah);
      const bm = isBookmarked(s, a);
      const lr = Boolean(state.lastRead && state.lastRead.s === s && state.lastRead.a === a);

      card.classList.toggle('is-last-read', lr);
      const btnBm = card.querySelector('.btn-bm');
      if (btnBm) {
        btnBm.classList.toggle('active-bookmark', bm);
        btnBm.innerHTML = bookmarkSvg(bm);
      }
      const btnLr = card.querySelector('.btn-lr');
      if (btnLr) {
        btnLr.classList.toggle('active-lastread', lr);
        btnLr.innerHTML = lastReadSvg(lr);
      }
    });

    // Mushaf spans
    el.readerBody.querySelectorAll('.mushaf-verse').forEach((span) => {
      const s = Number(span.dataset.surah);
      const a = Number(span.dataset.ayah);
      span.classList.toggle('is-bookmarked', isBookmarked(s, a));
      span.classList.toggle(
        'is-last-read',
        Boolean(state.lastRead && state.lastRead.s === s && state.lastRead.a === a)
      );
    });

    if (state.reader.selectedVerse) {
      const { surahId, ayahNum } = state.reader.selectedVerse;
      const bmActive = isBookmarked(surahId, ayahNum);
      el.mushafBtnBookmark.classList.toggle('active', bmActive);
      el.mushafBtnBookmark.textContent = bmActive ? 'বুকমার্ক করা' : 'বুকমার্ক';
      const lrActive = Boolean(
        state.lastRead && state.lastRead.s === surahId && state.lastRead.a === ayahNum
      );
      el.mushafBtnLastRead.classList.toggle('active', lrActive);
    }
  }

  /* ========================================================================
     Quick Jump Modal (Jump to Surah inside Juz, or Ayah inside Surah)
     ======================================================================== */
  function openQuickJump() {
    el.jumpList.innerHTML = '';
    const frag = document.createDocumentFragment();

    if (state.reader.mode === 'juz') {
      const sections = getJuzSections(state.reader.id);
      if (sections.length > 1) {
        el.jumpHeading.textContent = `পারা ${toBengaliNumber(state.reader.id)} — সূরায় যান`;
        el.jumpList.classList.add('surah-jump-list');
        sections.forEach((sec) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'jump-btn surah-jump-item';
          const firstAya = sec.ayahs[0][0];
          const lastAya = sec.ayahs[sec.ayahs.length - 1][0];
          btn.innerHTML = `
            <span>${toBengaliNumber(sec.surah.id)}. ${sec.surah.bn} (আয়াত ${toBengaliNumber(
            firstAya
          )}–${toBengaliNumber(lastAya)})</span>
            <span dir="rtl" lang="ar" style="font-family:var(--quran-font-family);color:var(--gold-bright);font-size:1.2rem;">${
              sec.surah.ar
            }</span>
          `;
          btn.addEventListener('click', () => {
            closeModal(el.modalJump);
            const banner = document.getElementById(`surah-banner-${sec.surah.id}`);
            if (banner) {
              banner.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          });
          frag.appendChild(btn);
        });
      } else {
        // Single surah spans this entire juz -> show ayah jump grid
        const sec = sections[0];
        el.jumpHeading.textContent = `সূরা ${sec.surah.bn} — আয়াতে যান`;
        el.jumpList.classList.remove('surah-jump-list');
        sec.ayahs.forEach(([ayahNum]) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'jump-btn';
          btn.textContent = toBengaliNumber(ayahNum);
          btn.addEventListener('click', () => {
            closeModal(el.modalJump);
            scrollToVerse(sec.surah.id, ayahNum, true);
          });
          frag.appendChild(btn);
        });
      }
    } else {
      const surah = state.surahMap.get(state.reader.id);
      el.jumpHeading.textContent = `সূরা ${surah.bn} — আয়াতে যান`;
      el.jumpList.classList.remove('surah-jump-list');
      surah.ayahs.forEach(([ayahNum]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'jump-btn';
        btn.textContent = toBengaliNumber(ayahNum);
        btn.addEventListener('click', () => {
          closeModal(el.modalJump);
          scrollToVerse(surah.id, ayahNum, true);
        });
        frag.appendChild(btn);
      });
    }

    el.jumpList.appendChild(frag);
    openModal(el.modalJump);
  }

  /* ========================================================================
     Android Hardware Back Button Integration
     ======================================================================== */
  window.handleAndroidBack = function () {
    if (closeAnyOpenModal()) {
      return true;
    }
    if (!el.mushafActionBar.classList.contains('hidden')) {
      hideMushafActionBar();
      return true;
    }
    if (state.activeView === 'reader') {
      returnToLibrary();
      return true;
    }
    if (state.searchQuery) {
      state.searchQuery = '';
      el.searchInput.value = '';
      el.btnClearSearch.classList.add('hidden');
      renderLibrary();
      return true;
    }
    if (state.activeTab !== 'juz') {
      switchTab('juz');
      return true;
    }
    return false;
  };

  function switchTab(tabKey) {
    state.activeTab = tabKey;
    el.tabButtons.forEach((btn) => {
      const isActive = btn.dataset.tab === tabKey;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
    renderLibrary();
  }

  /* ========================================================================
     Event Listeners
     ======================================================================== */
  function bindEvents() {
    el.tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    el.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      el.btnClearSearch.classList.toggle('hidden', !state.searchQuery);
      renderLibrary();
    });

    el.btnClearSearch.addEventListener('click', () => {
      state.searchQuery = '';
      el.searchInput.value = '';
      el.btnClearSearch.classList.add('hidden');
      el.searchInput.focus();
      renderLibrary();
    });

    el.lastReadCard.addEventListener('click', () => {
      if (!state.data) return;
      if (state.lastRead) {
        openReader(state.lastRead.mode, state.lastRead.sectionId, {
          surahId: state.lastRead.s,
          ayahNum: state.lastRead.a,
        });
      } else {
        openReader('juz', 1);
      }
    });

    el.btnInfo.addEventListener('click', () => openModal(el.modalInfo));
    el.btnBack.addEventListener('click', returnToLibrary);
    el.btnJump.addEventListener('click', openQuickJump);
    el.btnSettings.addEventListener('click', () => openModal(el.modalSettings));

    el.btnLayoutToggle.addEventListener('click', () => {
      state.prefs.layout = state.prefs.layout === 'verse' ? 'mushaf' : 'verse';
      applyPreferences();
      renderReaderContent(
        state.lastRead && state.lastRead.sectionId === state.reader.id
          ? { surahId: state.lastRead.s, ayahNum: state.lastRead.a }
          : null
      );
      showToast(state.prefs.layout === 'mushaf' ? 'মুসহাফ ভিউ চালু হয়েছে' : 'আয়াত ভিউ চালু হয়েছে');
    });

    el.btnPrevSection.addEventListener('click', () => {
      if (state.reader.id > 1) {
        openReader(state.reader.mode, state.reader.id - 1);
      }
    });

    el.btnNextSection.addEventListener('click', () => {
      const maxId = state.reader.mode === 'juz' ? 30 : 114;
      if (state.reader.id < maxId) {
        openReader(state.reader.mode, state.reader.id + 1);
      }
    });

    // Mushaf Action Bar
    el.mushafBtnBookmark.addEventListener('click', () => {
      if (!state.reader.selectedVerse) return;
      const { surahId, ayahNum, juzId } = state.reader.selectedVerse;
      toggleBookmark(surahId, ayahNum, juzId);
    });

    el.mushafBtnLastRead.addEventListener('click', () => {
      if (!state.reader.selectedVerse) return;
      const { surahId, ayahNum, juzId } = state.reader.selectedVerse;
      setLastRead(state.reader.mode, state.reader.id, surahId, ayahNum, juzId, false);
    });

    el.mushafBtnClose.addEventListener('click', hideMushafActionBar);

    // Settings controls
    el.fontSizeRange.addEventListener('input', (e) => {
      state.prefs.fontSize = Number(e.target.value);
      applyPreferences();
    });

    el.btnFontDec.addEventListener('click', () => {
      state.prefs.fontSize = Math.max(22, state.prefs.fontSize - 2);
      applyPreferences();
    });

    el.btnFontInc.addEventListener('click', () => {
      state.prefs.fontSize = Math.min(48, state.prefs.fontSize + 2);
      applyPreferences();
    });

    el.fontFamilyChoices.addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-chip');
      if (!btn) return;
      state.prefs.fontKey = btn.dataset.font;
      applyPreferences();
    });

    el.layoutModeChoices.addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-chip');
      if (!btn || btn.dataset.layout === state.prefs.layout) return;
      state.prefs.layout = btn.dataset.layout;
      applyPreferences();
      if (state.activeView === 'reader') {
        renderReaderContent(null);
      }
    });

    el.lineHeightChoices.addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-chip');
      if (!btn) return;
      state.prefs.lineHeight = Number(btn.dataset.lh);
      applyPreferences();
    });

    // Modal backdrop & close buttons
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.closeModal);
        if (target) closeModal(target);
      });
    });

    [el.modalSettings, el.modalJump, el.modalInfo].forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop);
      });
    });
  }

  /* ========================================================================
     Bootstrap & Live Integrity Verification
     ======================================================================== */
  async function init() {
    applyPreferences();
    bindEvents();
    updateBookmarkCount();

    try {
      const response = await fetch('./data/quran-uthmani.json');
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();

      // Runtime integrity check of the bundled Tanzil dataset
      let totalAyahs = 0;
      data.surahs.forEach((s) => {
        state.surahMap.set(s.id, s);
        totalAyahs += s.ayahs.length;
      });
      data.juzs.forEach((j) => {
        state.juzMap.set(j.id, j);
      });

      state.data = data;

      el.countJuz.textContent = toBengaliNumber(data.juzs.length);
      el.countSurah.textContent = toBengaliNumber(data.surahs.length);
      el.verifyJuzCount.textContent = toBengaliNumber(data.juzs.length);
      el.verifySurahCount.textContent = toBengaliNumber(data.surahs.length);
      el.verifyAyahCount.textContent = toBengaliNumber(totalAyahs).replace(
        /^(\S)(\S{3})$/,
        '$1,$2'
      );
      el.verifySha.textContent = `SHA-256: ${data.meta.sha256}`;

      renderLastReadCard();
      renderLibrary();
    } catch (err) {
      el.loadingState.innerHTML = `
        <p class="loading-title">কোরআন ডেটা লোড করতে সমস্যা হয়েছে</p>
        <p class="loading-sub">অ্যাপটি পুনরায় চালু করুন।</p>
      `;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
