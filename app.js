/* ==========================================================================
   明法 · 普法视频
   Vanilla JS application: filtering, watchlist, theater, and UI states.
   No build step, no dependencies. Open index.html or serve the folder.
   ========================================================================== */
(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     Data & constants
     ------------------------------------------------------------------------ */
  var DATA = Array.isArray(window.LEGAL_VIDEOS) ? window.LEGAL_VIDEOS.slice() : [];
  var byId = new Map(DATA.map(function (video) { return [video.id, video]; }));
  var featured = DATA.find(function (video) { return video.featured; }) || DATA[0] || null;

  var DEMO_LABELS = {
    loading: "加载中",
    error: "加载失败",
    empty: "片库为空",
    noresults: "搜索无结果",
    "favorites-empty": "空片单",
    "player-error": "播放器异常",
    offline: "离线提示"
  };

  var LIBRARY_DEMOS = ["loading", "error", "empty", "noresults"];
  var STORAGE_KEY = "mingfa.legal.video.favorites.v1";
  var NO_RESULTS_QUERY = "星际移民法";
  var SEARCH_SUGGESTIONS = ["正当防卫", "民法典", "未成年人保护", "罗翔", "宪法"];
  var ALL_GENRES = ["纪录片", "讲解", "微科普", "以案说法", "动画", "微电影"];

  var state = {
    query: "",
    category: "all",
    genre: "all",
    favorites: loadFavorites(),
    demo: null,
    favoritesPreviewEmpty: false,
    overlay: null,
    modalVideoId: null,
    playerStatus: "idle"
  };

  var els = {};
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var canHover = window.matchMedia("(hover: hover) and (pointer: fine)");
  var playerToken = 0;
  var playerLoadTimer = 0;
  var playerSlowTimer = 0;
  var playerFinishTimer = 0;
  var overlayTimers = { favorites: 0, theater: 0 };
  var overlayTokens = { favorites: 0, theater: 0 };
  var focusRestoreToken = 0;
  var favoritesReturnFocus = null;
  var theaterReturnFocus = null;
  var popoverReturnFocus = null;
  var scrollLockPadding = 0;

  /* ------------------------------------------------------------------------
     Tiny DOM & string helpers
     ------------------------------------------------------------------------ */
  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function escapeHTML(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function pad2(number) {
    var text = String(number);
    return text.length < 2 ? "0" + text : text;
  }

  function icon(name, className) {
    return '<svg class="icon' + (className ? " " + className : "") + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  function prefersReducedMotion() {
    return reduceMotion.matches;
  }

  function scrollBehavior() {
    return prefersReducedMotion() ? "auto" : "smooth";
  }

  function setHidden(element, hidden) {
    if (element) {
      element.hidden = hidden;
    }
  }

  function isTypingTarget(target) {
    if (!target || !(target instanceof Element)) {
      return false;
    }
    return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
  }

  function getFocusable(container) {
    return $all(
      "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex='-1'])",
      container
    ).filter(function (element) {
      return element.getClientRects().length > 0 && window.getComputedStyle(element).visibility !== "hidden";
    });
  }

  function restoreFocus(element) {
    if (!element || !element.isConnected || !(element instanceof HTMLElement)) {
      return;
    }
    if (element.closest("[inert]")) {
      return;
    }
    try {
      element.focus({ preventScroll: true });
    } catch (error) {
      element.focus();
    }
  }

  /* ------------------------------------------------------------------------
     Persistent watchlist
     ------------------------------------------------------------------------ */
  function loadFavorites() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return new Set();
      }
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return new Set();
      }
      return new Set(parsed.filter(function (id) { return byId.has(id); }));
    } catch (error) {
      return new Set();
    }
  }

  function persistFavorites() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(state.favorites)));
    } catch (error) {
      /* Private mode or full storage: the watchlist still works for this visit. */
    }
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  function cacheElements() {
    els.html = document.documentElement;
    els.body = document.body;

    els.siteHeader = $("#site-header");
    els.mobileMenu = $("#mobile-menu");
    els.menuToggle = $("#menu-toggle");
    els.headerSearch = $("#header-search");
    els.mobileSearch = $("#mobile-search");
    els.favOpen = $("#fav-open");
    els.favCount = $("#fav-count");

    els.networkBanner = $("#network-banner");

    els.library = $("#library");
    els.categoryList = $("#category-list");
    els.searchInput = $("#search-input");
    els.searchClear = $("#search-clear");
    els.genreFilter = $("#genre-filter");
    els.resultCount = $("#result-count");
    els.clearFilters = $("#clear-filters");
    els.libraryContent = $("#library-content");

    els.siteFooter = $(".site-footer");
    els.stateTrigger = $("#state-trigger");
    els.statePopover = $("#state-popover");
    els.stateClose = $("#state-close");
    els.stateOptions = $("#state-options");

    els.demoChip = $("#demo-chip");
    els.demoLabel = $("#demo-label");
    els.demoExit = $("#demo-exit");
    els.toastRegion = $("#toast-region");

    els.favOverlay = $("#fav-overlay");
    els.favDrawer = $("#fav-drawer");
    els.favClose = $("#fav-close");
    els.favBody = $("#fav-body");
    els.favDrawerCount = $("#fav-drawer-count");

    els.theaterOverlay = $("#theater-overlay");
    els.theater = $("#theater");
    els.theaterClose = $("#theater-close");
    els.theaterInfo = $("#theater-info");
    els.playerFrame = $("#player-frame");
    els.playerIframe = $("#player-iframe");
    els.playerLoading = $("#player-loading");
    els.playerError = $("#player-error");
    els.playerErrorDetail = $("#player-error-detail");
    els.playerRetry = $("#player-retry");
    els.playerExternal = $("#player-external");
    els.playerSlow = $("#player-slow");
    els.playerSlowLink = $("#player-slow-link");
  }

  function init() {
    cacheElements();
    bindEvents();

    syncControls();
    updateCounts();
    refreshLibrary();
    renderFavorites();
    updateDemoChip();
    updateNetworkBanner();
    updateStateOptions();

    initReveal();
    handleScroll();
    setInitialStateFromUrl();
  }

  function setInitialStateFromUrl() {
    var params = new URLSearchParams(window.location.search);
    var videoId = params.get("video");
    if (videoId && byId.has(videoId)) {
      window.setTimeout(function () {
        openVideo(videoId);
      }, 420);
    }
  }

  /* ------------------------------------------------------------------------
     Event binding
     ------------------------------------------------------------------------ */
  function bindEvents() {
    els.headerSearch.addEventListener("click", function () {
      focusSearch();
    });
    els.mobileSearch.addEventListener("click", function () {
      closeMobileMenu();
      focusSearch();
    });
    els.menuToggle.addEventListener("click", toggleMobileMenu);
    els.favOpen.addEventListener("click", function () {
      openFavorites();
    });
    els.favClose.addEventListener("click", function () {
      closeFavorites();
    });
    els.theaterClose.addEventListener("click", function () {
      closeTheater();
    });
    els.stateTrigger.addEventListener("click", toggleStatePopover);
    els.stateClose.addEventListener("click", function () {
      closeStatePopover();
    });

    els.searchInput.addEventListener("input", handleSearchInput);
    els.searchInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        els.searchInput.blur();
      }
    });
    els.searchClear.addEventListener("click", function () {
      clearSearch();
    });
    els.genreFilter.addEventListener("change", handleGenreChange);
    els.clearFilters.addEventListener("click", function () {
      resetFilters();
    });

    els.playerRetry.addEventListener("click", handlePlayerRetry);
    els.demoExit.addEventListener("click", handleDemoExit);

    document.addEventListener("click", handleDocumentClick);
    document.addEventListener("pointerdown", handleDocumentPointerDown, true);
    document.addEventListener("keydown", handleDocumentKeydown);
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleResize);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    if (reduceMotion.addEventListener) {
      reduceMotion.addEventListener("change", handleMotionPreferenceChange);
    }

  }

  function handleResize() {
    if (window.innerWidth > 900 && !els.mobileMenu.hidden) {
      closeMobileMenu();
    }
    if (window.innerWidth > 620 && !els.statePopover.hidden) {
      closeStatePopover({ restoreFocus: false });
    }
    handleScroll();
  }

  /* ------------------------------------------------------------------------
     Mobile menu & search focus
     ------------------------------------------------------------------------ */
  function toggleMobileMenu() {
    if (els.mobileMenu.hidden) {
      openMobileMenu();
    } else {
      closeMobileMenu();
    }
  }

  function openMobileMenu() {
    els.mobileMenu.hidden = false;
    els.menuToggle.setAttribute("aria-expanded", "true");
    els.menuToggle.setAttribute("aria-label", "收起导航");
    closeStatePopover({ restoreFocus: false });
  }

  function closeMobileMenu() {
    if (!els.mobileMenu || els.mobileMenu.hidden) {
      return;
    }
    els.mobileMenu.hidden = true;
    els.menuToggle.setAttribute("aria-expanded", "false");
    els.menuToggle.setAttribute("aria-label", "展开导航");
  }

  function focusSearch() {
    closeMobileMenu();
    closeStatePopover({ restoreFocus: false });
    els.library.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    var delay = prefersReducedMotion() ? 20 : 560;
    window.setTimeout(function () {
      els.searchInput.focus({ preventScroll: true });
      els.searchInput.select();
    }, delay);
  }

  /* ------------------------------------------------------------------------
     Filtering and library rendering
     ------------------------------------------------------------------------ */
  function matchesText(video, query) {
    if (!query) {
      return true;
    }
    var haystack = [
      video.title,
      video.originalTitle,
      video.creator,
      video.genre,
      video.categoryLabel,
      video.summary,
      video.cardNote
    ].concat(video.tags || []).join(" ").toLowerCase();
    return query.toLowerCase().split(/\s+/).filter(Boolean).every(function (token) {
      return haystack.indexOf(token) !== -1;
    });
  }

  function genreMatches(video) {
    return state.genre === "all" || video.genre === state.genre;
  }

  function categoryMatches(video) {
    return state.category === "all" || video.category === state.category;
  }

  function baseFilteredWithoutCategory() {
    return DATA.filter(function (video) {
      return genreMatches(video) && matchesText(video, state.query.trim());
    });
  }

  function getFilteredVideos() {
    return baseFilteredWithoutCategory().filter(categoryMatches);
  }

  function getLibraryView() {
    if (state.demo === "loading") {
      return { type: "loading", videos: [] };
    }
    if (state.demo === "error") {
      return { type: "error", videos: [] };
    }
    if (state.demo === "empty" || DATA.length === 0) {
      return { type: "empty", videos: [] };
    }
    if (state.demo === "noresults") {
      return { type: "noresults", videos: [] };
    }
    var videos = getFilteredVideos();
    return videos.length
      ? { type: "normal", videos: videos }
      : { type: "noresults", videos: [] };
  }

  function hasActiveFilters() {
    return state.query.trim() !== "" || state.category !== "all" || state.genre !== "all";
  }

  function updateCategoryCounts(type) {
    var counts;
    if (type === "loading") {
      counts = { all: "…", science: "…", story: "…" };
    } else if (type === "error") {
      counts = { all: "—", science: "—", story: "—" };
    } else if (type === "empty") {
      counts = { all: "0", science: "0", story: "0" };
    } else {
      var base = baseFilteredWithoutCategory();
      counts = {
        all: String(base.length),
        science: String(base.filter(function (video) { return video.category === "science"; }).length),
        story: String(base.filter(function (video) { return video.category === "story"; }).length)
      };
    }
    $all("[data-category-count]", els.categoryList).forEach(function (node) {
      var key = node.getAttribute("data-category-count");
      node.textContent = counts[key] != null ? counts[key] : "0";
    });
  }

  function updateResultSummary(type, total) {
    var text = "";
    if (type === "loading") {
      text = "正在载入片库…";
    } else if (type === "error") {
      text = "片库暂时不可用";
    } else if (type === "empty") {
      text = "暂无片源";
    } else if (type === "noresults") {
      text = "找到 0 部影片";
    } else if (state.query.trim()) {
      text = "找到 " + total + " 部影片";
    } else {
      text = "共 " + total + " 部影片";
    }
    els.resultCount.textContent = text;
    els.clearFilters.hidden = !hasActiveFilters();
    els.searchClear.hidden = state.query.length === 0;
  }

  function filmSkeletonMarkup() {
    return (
      '<article class="film film--skeleton" aria-hidden="true">' +
        '<div class="film__text film-skeleton__text">' +
          '<span class="film-skeleton__label skeleton-shimmer"></span>' +
          '<span class="film-skeleton__title skeleton-shimmer"></span>' +
          '<span class="film-skeleton__title film-skeleton__title--short skeleton-shimmer"></span>' +
          '<span class="film-skeleton__button skeleton-shimmer"></span>' +
          '<span class="film-skeleton__line skeleton-shimmer"></span>' +
          '<span class="film-skeleton__line film-skeleton__line--short skeleton-shimmer"></span>' +
        "</div>" +
        '<div class="film-skeleton__media skeleton-shimmer"></div>' +
      "</article>"
    );
  }

  function renderSkeleton() {
    var rows = "";
    for (var index = 0; index < 4; index += 1) {
      rows += filmSkeletonMarkup();
    }
    return (
      '<p class="sr-only" role="status">正在加载片库</p>' +
      '<div class="film-list film-list--skeleton" aria-hidden="true">' +
        rows +
      "</div>"
    );
  }

  function stateActions(actions) {
    return '<div class="state-panel__actions">' + actions + "</div>";
  }

  function noResultsMarkup() {
    var query = state.query.trim();
    var queryText = query ? '“<span class="no-results-query">' + escapeHTML(query) + "</span>”" : "";
    var title = query ? "没有找到相关影片" : "这个组合下暂时没有片源";
    var description = query
      ? "没有匹配 " + queryText + " 的片源。试试更短的关键词，或减少筛选条件。"
      : "当前的频道与体裁组合下暂时没有片源。清除筛选，回到全部片库看看。";

    var actions = stateActions(
      '<button class="button button--primary button--small" type="button" data-state-action="clear-filters">' +
        icon("close") + "清除筛选</button>" +
      '<button class="button button--ghost button--small" type="button" data-state-action="focus-search">' +
        icon("search") + "重新输入关键词</button>"
    );

    var suggestions = SEARCH_SUGGESTIONS.map(function (suggestion) {
      return '<button class="suggestion-chip" type="button" data-suggestion="' + escapeHTML(suggestion) + '">' +
        escapeHTML(suggestion) + "</button>";
    }).join("");

    return (
      '<div class="state-panel">' +
      '<span class="state-panel__icon state-panel__icon--warm" aria-hidden="true">' + icon("search") + "</span>" +
      "<h3>" + title + "</h3>" +
      "<p>" + description + "</p>" +
      actions +
      '<div class="state-panel__suggestions"><span>试试：</span>' + suggestions + "</div>" +
      "</div>"
    );
  }

  function emptyStateMarkup() {
    return (
      '<div class="state-panel">' +
      '<span class="state-panel__icon" aria-hidden="true">' + icon("inbox") + "</span>" +
      "<h3>片库正在整理中</h3>" +
      "<p>这一期还没有可播放的片源。片库更新后，纪录片、讲解、动漫与微电影都会出现在这里。</p>" +
      stateActions(
        '<button class="button button--primary button--small" type="button" data-state-action="retry">' +
          icon("refresh") + "刷新片库</button>"
      ) +
      "</div>"
    );
  }

  function errorStateMarkup() {
    return (
      '<div class="state-panel" role="alert">' +
      '<span class="state-panel__icon state-panel__icon--danger" aria-hidden="true">' + icon("alert") + "</span>" +
      "<h3>片库暂时没有响应</h3>" +
      "<p>可能是网络波动，或片库服务暂时不可用。页面其他部分仍可浏览，请稍后重试。</p>" +
      stateActions(
        '<button class="button button--primary button--small" type="button" data-state-action="retry">' +
          icon("refresh") + "重新加载</button>" +
        '<button class="button button--ghost button--small" type="button" data-state-action="focus-search">' +
          icon("search") + "搜索片库</button>"
      ) +
      "</div>"
    );
  }

  function filmItemMarkup(video, index, total) {
    var saved = state.favorites.has(video.id);
    var featuredTag = video.featured ? '<span class="film__featured">编辑精选</span>' : "";

    return (
      '<article class="film' + (video.featured ? " film--featured" : "") + '" data-category="' + escapeHTML(video.category) + '">' +
        '<div class="film__text">' +
          '<p class="film__meta">' +
            '<span class="film__taxonomy">' + escapeHTML(video.categoryLabel) + " · " + escapeHTML(video.genre) + "</span>" +
            featuredTag +
            '<span class="film__index">' + pad2(index + 1) + " / " + pad2(total) + "</span>" +
          "</p>" +
          '<h3 class="film__title">' + escapeHTML(video.title) + "</h3>" +
          '<div class="film__actions">' +
            '<button class="film__play" type="button" data-open-id="' + escapeHTML(video.id) + '" aria-label="观看：' + escapeHTML(video.title) + '">' +
              icon("play") + "<span>观看</span>" +
            "</button>" +
            '<button class="film__fav' + (saved ? " is-saved" : "") + '" type="button" data-fav-id="' + escapeHTML(video.id) + '"' +
              ' aria-pressed="' + saved + '" aria-label="' + (saved ? "取消收藏：" : "收藏：") + escapeHTML(video.title) + '"' +
              ' title="' + (saved ? "取消收藏" : "收藏到片单") + '">' +
              icon("bookmark") + '<span data-film-fav-label>' + (saved ? "已收藏" : "收藏") + "</span>" +
            "</button>" +
          "</div>" +
          '<p class="film__note">' + escapeHTML(video.cardNote || video.summary) + "</p>" +
          '<p class="film__byline"><span>' + escapeHTML(video.creator) + "</span><span>" + escapeHTML(video.durationLabel) + "</span></p>" +
        "</div>" +
        '<button class="film__media" type="button" data-open-id="' + escapeHTML(video.id) + '" aria-label="观看：' + escapeHTML(video.title) + '">' +
          '<img src="' + escapeHTML(video.cover) + '" width="1280" height="720" loading="lazy" decoding="async" alt="">' +
        "</button>" +
      "</article>"
    );
  }

  function contentMarkup(view) {
    if (view.type === "loading") {
      return renderSkeleton();
    }
    if (view.type === "error") {
      return errorStateMarkup();
    }
    if (view.type === "empty") {
      return emptyStateMarkup();
    }
    if (view.type === "noresults") {
      return noResultsMarkup();
    }

    var videos = view.videos;
    var total = videos.length;
    return (
      '<div class="film-list">' +
        videos.map(function (video, index) {
          return filmItemMarkup(video, index, total);
        }).join("") +
      "</div>"
    );
  }

  function restartContentAnimation() {
    els.libraryContent.classList.remove("is-entering");
    /* Force a style flush so the entrance animation can be replayed. */
    void els.libraryContent.offsetWidth;
    els.libraryContent.classList.add("is-entering");
  }

  function refreshLibrary(options) {
    var animate = Boolean(options && options.animate);
    var view = getLibraryView();
    els.libraryContent.innerHTML = contentMarkup(view);
    els.libraryContent.dataset.view = view.type;
    els.libraryContent.setAttribute("aria-busy", view.type === "loading" ? "true" : "false");

    if (view.type === "normal" && animate && !prefersReducedMotion()) {
      restartContentAnimation();
    } else if (view.type !== "normal") {
      els.libraryContent.classList.remove("is-entering");
    }

    updateCategoryCounts(view.type);
    updateResultSummary(view.type, view.videos.length);
    handleScroll();
  }

  function syncControls() {
    if (els.searchInput.value !== state.query) {
      els.searchInput.value = state.query;
    }
    els.searchInput.setAttribute("aria-label", "搜索片库");
    els.searchClear.hidden = state.query.length === 0;
    els.genreFilter.value = state.genre;
    $all(".category-item[data-category]", els.categoryList).forEach(function (button) {
      var active = button.getAttribute("data-category") === state.category;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function handleSearchInput(event) {
    state.query = event.target.value;
    cancelLibraryDemoForInteraction({ keepQuery: true });
    refreshLibrary({ animate: false });
  }

  function handleGenreChange(event) {
    state.genre = event.target.value;
    cancelLibraryDemoForInteraction({ keepQuery: false });
    syncControls();
    refreshLibrary({ animate: true });
  }

  function setCategory(category) {
    if (!["all", "science", "story"].includes(category)) {
      return;
    }
    if (
      !isLibraryDemo() &&
      state.category === category &&
      state.query === "" &&
      state.genre === "all"
    ) {
      return;
    }

    /* Sidebar channel clicks are a clean channel switch: drop search + genre. */
    cancelLibraryDemoForInteraction({ keepQuery: false });
    state.query = "";
    state.genre = "all";
    state.category = category;
    syncControls();
    refreshLibrary({ animate: true });
  }

  function clearSearch() {
    state.query = "";
    cancelLibraryDemoForInteraction({ keepQuery: true });
    syncControls();
    refreshLibrary({ animate: true });
    els.searchInput.focus({ preventScroll: true });
  }

  function resetFilters() {
    cancelLibraryDemoForInteraction({ keepQuery: false });
    state.query = "";
    state.category = "all";
    state.genre = "all";
    syncControls();
    refreshLibrary({ animate: true });
  }

  function applySuggestion(text) {
    cancelLibraryDemoForInteraction({ keepQuery: true });
    state.query = text;
    state.category = "all";
    state.genre = "all";
    syncControls();
    refreshLibrary({ animate: true });
    els.searchInput.focus({ preventScroll: true });
  }

  function isLibraryDemo() {
    return LIBRARY_DEMOS.indexOf(state.demo) !== -1;
  }

  function cancelLibraryDemoForInteraction(options) {
    var keepQuery = Boolean(options && options.keepQuery);
    if (!isLibraryDemo()) {
      return false;
    }
    var previous = state.demo;
    if (previous === "noresults" && !keepQuery) {
      state.query = "";
    }
    state.demo = null;
    updateDemoChip();
    updateNetworkBanner();
    updateStateOptions();
    return true;
  }

  function scrollToLibrary() {
    if (!els.library) {
      return;
    }
    els.library.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  }

  /* ------------------------------------------------------------------------
     Demo / UI state preview
     ------------------------------------------------------------------------ */
  function toggleStatePopover() {
    if (els.statePopover.hidden) {
      openStatePopover();
    } else {
      closeStatePopover();
    }
  }

  function openStatePopover() {
    if (state.overlay) {
      return;
    }
    closeMobileMenu();
    popoverReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : els.stateTrigger;
    clearToasts();
    els.statePopover.hidden = false;
    els.stateTrigger.setAttribute("aria-expanded", "true");
    updateStateOptions();
    var active = $(".state-option.is-active", els.stateOptions) || $(".state-option", els.stateOptions);
    if (active) {
      window.setTimeout(function () {
        active.focus({ preventScroll: true });
      }, 40);
    }
  }

  function closeStatePopover(options) {
    var restore = !options || options.restoreFocus !== false;
    if (!els.statePopover || els.statePopover.hidden) {
      return;
    }
    els.statePopover.hidden = true;
    els.stateTrigger.setAttribute("aria-expanded", "false");
    if (restore) {
      restoreFocus(popoverReturnFocus || els.stateTrigger);
    }
  }

  function updateStateOptions() {
    $all("[data-demo]", els.stateOptions).forEach(function (button) {
      var active = button.getAttribute("data-demo") === (state.demo || "normal");
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function updateDemoChip() {
    var active = Boolean(state.demo);
    els.demoChip.hidden = !active;
    els.body.classList.toggle("has-demo", active);
    els.demoLabel.textContent = active ? DEMO_LABELS[state.demo] || "" : "";
    updateStateOptions();
  }

  function resetDemoData() {
    if (state.demo === "noresults") {
      state.query = "";
      state.category = "all";
      state.genre = "all";
    }
    state.demo = null;
    state.favoritesPreviewEmpty = false;
  }

  function exitDemo() {
    var previous = state.demo;
    if (!previous) {
      return false;
    }
    if (previous === "noresults") {
      state.query = "";
      state.category = "all";
      state.genre = "all";
      syncControls();
    }
    state.demo = null;
    state.favoritesPreviewEmpty = false;
    updateDemoChip();
    updateNetworkBanner();
    updateStateOptions();
    renderAll();
    return true;
  }

  function applyDemo(demo) {
    var previousDemo = state.demo;
    closeStatePopover({ restoreFocus: true });

    if (demo === "normal") {
      if (state.overlay === "theater") {
        closeTheater({ instant: true, restoreFocus: false });
      }
      if (state.overlay === "favorites") {
        closeFavorites({ instant: true, restoreFocus: false });
      }
      if (state.demo) {
        exitDemo();
      } else {
        renderAll();
      }
      if (previousDemo) {
        window.setTimeout(scrollToLibrary, 60);
      }
      return;
    }

    if (!DEMO_LABELS[demo]) {
      return;
    }

    /* Make sure no previous overlay or library demo survives. */
    if (state.overlay === "theater") {
      closeTheater({ instant: true, restoreFocus: false });
    }
    if (state.overlay === "favorites") {
      closeFavorites({ instant: true, restoreFocus: false });
    }
    resetDemoData();

    if (["loading", "error", "empty", "offline", "favorites-empty", "player-error"].indexOf(demo) !== -1) {
      state.query = "";
      state.category = "all";
      state.genre = "all";
    } else if (demo === "noresults") {
      state.query = NO_RESULTS_QUERY;
      state.category = "all";
      state.genre = "all";
    }

    state.demo = demo;
    if (demo === "favorites-empty") {
      state.favoritesPreviewEmpty = true;
    }

    syncControls();
    updateNetworkBanner();
    renderAll();

    if (demo === "favorites-empty") {
      openFavorites({ previewEmpty: true });
    } else if (demo === "player-error" && featured) {
      openTheater(featured.id, { opener: els.stateTrigger, simulateError: true });
    } else if (LIBRARY_DEMOS.indexOf(demo) !== -1) {
      window.setTimeout(scrollToLibrary, 80);
    }
  }

  function handleDemoExit() {
    if (state.demo === "favorites-empty") {
      closeFavorites();
      return;
    }
    if (state.demo === "player-error") {
      closeTheater();
      return;
    }
    if (state.demo) {
      exitDemo();
    }
  }

  function handleOnline() {
    updateNetworkBanner();
    if (state.demo !== "offline") {
      showToast("网络已恢复", "check");
    }
  }

  function handleOffline() {
    updateNetworkBanner();
    showToast("网络已断开，视频播放暂时不可用", "wifi-off");
    if (state.overlay === "theater" && state.modalVideoId) {
      var video = byId.get(state.modalVideoId);
      if (video) {
        clearPlayerTimers();
        if (state.playerStatus === "loading" || state.playerStatus === "slow") {
          showPlayerError("当前网络已断开。恢复网络后重新加载，或前往 B 站观看。");
        }
      }
    }
  }

  function isOffline() {
    return !window.navigator.onLine || state.demo === "offline";
  }

  function updateNetworkBanner() {
    var offline = !window.navigator.onLine || state.demo === "offline";
    setHidden(els.networkBanner, !offline);
  }

  /* ------------------------------------------------------------------------
     Stats, feature, watchlist
     ------------------------------------------------------------------------ */
  function updateCounts() {
    els.favCount.textContent = String(state.favorites.size);
    els.favOpen.setAttribute("aria-label", "打开我的片单，已收藏 " + state.favorites.size + " 部");
    els.favDrawerCount.textContent = String(state.favoritesPreviewEmpty ? 0 : state.favorites.size);
  }

  function renderAll() {
    updateCounts();
    refreshLibrary();
    renderFavorites();
    updateDemoChip();
    updateNetworkBanner();
    updateStateOptions();
  }

  function syncFavoriteButtons(id) {
    var video = byId.get(id);
    if (!video) {
      return;
    }
    var saved = state.favorites.has(id);

    $all("[data-fav-id]").forEach(function (button) {
      if (button.getAttribute("data-fav-id") !== id) {
        return;
      }
      button.classList.toggle("is-saved", saved);
      button.setAttribute("aria-pressed", String(saved));
      button.setAttribute("aria-label", (saved ? "取消收藏：" : "收藏：") + video.title);
      button.setAttribute("title", saved ? "取消收藏" : "收藏到片单");
      var filmLabel = button.querySelector("[data-film-fav-label]");
      if (filmLabel) {
        filmLabel.textContent = saved ? "已收藏" : "收藏";
      }
    });

    $all("[data-theater-fav]").forEach(function (button) {
      if (button.getAttribute("data-theater-fav") !== id) {
        return;
      }
      button.classList.toggle("is-saved", saved);
      button.setAttribute("aria-pressed", String(saved));
      var label = $("[data-fav-label]", button);
      if (label) {
        label.textContent = saved ? "已收藏" : "收藏片单";
      }
      var iconUse = $("use", button);
      if (iconUse) {
        iconUse.setAttribute("href", "#i-bookmark");
      }
    });
  }

  function updateFavCountUI() {
    els.favCount.textContent = String(state.favorites.size);
    els.favOpen.setAttribute("aria-label", "打开我的片单，已收藏 " + state.favorites.size + " 部");
    els.favOpen.classList.remove("is-bumped");
    void els.favOpen.offsetWidth;
    els.favOpen.classList.add("is-bumped");
    window.setTimeout(function () {
      els.favOpen.classList.remove("is-bumped");
    }, 450);
  }

  function toggleFavorite(id, trigger) {
    var video = byId.get(id);
    if (!video) {
      return;
    }
    var wasSaved = state.favorites.has(id);
    if (wasSaved) {
      state.favorites.delete(id);
    } else {
      state.favorites.add(id);
    }
    persistFavorites();
    syncFavoriteButtons(id);
    updateFavCountUI();
    renderFavorites();
    if (!state.overlay) {
      showToast(wasSaved ? "已从片单移除" : "已加入片单", "bookmark");
    }

    if (trigger && trigger.classList) {
      trigger.classList.remove("is-bumped");
      void trigger.offsetWidth;
      trigger.classList.add("is-bumped");
      window.setTimeout(function () {
        trigger.classList.remove("is-bumped");
      }, 500);
    }
  }

  function removeFavoriteFromDrawer(id) {
    var video = byId.get(id);
    if (!video || !state.favorites.has(id)) {
      return;
    }
    state.favorites.delete(id);
    persistFavorites();
    syncFavoriteButtons(id);
    updateFavCountUI();
    renderFavorites();

    var next = $(".fav-item__open", els.favBody) ||
      $(".drawer-empty .button", els.favBody) ||
      els.favClose;
    if (next) {
      next.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------------------
     Watchlist drawer
     ------------------------------------------------------------------------ */
  function favoritesEmptyMarkup(preview) {
    if (preview) {
      return (
        '<div class="drawer-empty">' +
          '<span class="drawer-empty__icon" aria-hidden="true">' + icon("bookmark") + "</span>" +
          "<h3>片单暂时为空</h3>" +
          "<p>这是“空片单”的状态预览。正常使用时，在影片条目旁点击书签，想看的片子就会留在这里。</p>" +
          '<button class="button button--primary button--small" type="button" data-state-action="exit-demo">' +
            icon("close") + "退出状态预览</button>" +
        "</div>"
      );
    }
    return (
      '<div class="drawer-empty">' +
        '<span class="drawer-empty__icon" aria-hidden="true">' + icon("bookmark") + "</span>" +
        "<h3>片单还是空的</h3>" +
        "<p>在影片条目旁点击书签，把想看的片子留在这里。片单只保存在本机浏览器。</p>" +
        '<button class="button button--primary button--small" type="button" data-state-action="browse-library">' +
          icon("arrow-right") + "去片库逛逛</button>" +
      "</div>"
    );
  }

  function renderFavorites() {
    if (!els.favBody) {
      return;
    }
    var previewEmpty = state.favoritesPreviewEmpty && state.demo === "favorites-empty";
    var list = Array.from(state.favorites).map(function (id) { return byId.get(id); }).filter(Boolean);
    els.favDrawerCount.textContent = String(previewEmpty ? 0 : list.length);

    if (previewEmpty || list.length === 0) {
      els.favBody.innerHTML =
        (previewEmpty
          ? '<p class="drawer-demo-note">' + icon("info") + "演示状态 · 空片单，用于检查收藏夹的初始界面。</p>"
          : "") +
        favoritesEmptyMarkup(previewEmpty);
      return;
    }

    var items = list.map(function (video) {
      return (
        '<div class="fav-item">' +
          '<button class="fav-item__open" type="button" data-open-id="' + escapeHTML(video.id) + '" aria-label="播放：' + escapeHTML(video.title) + '">' +
            '<span class="fav-item__thumb">' +
              '<img src="' + escapeHTML(video.cover) + '" width="1280" height="720" loading="lazy" decoding="async" alt="">' +
              icon("play") +
            "</span>" +
            '<span class="fav-item__info">' +
              '<span class="fav-item__genre">' + escapeHTML(video.categoryLabel) + " · " + escapeHTML(video.genre) + "</span>" +
              '<span class="fav-item__title">' + escapeHTML(video.title) + "</span>" +
              '<span class="fav-item__meta">' + escapeHTML(video.creator) + " · " + escapeHTML(video.durationLabel) + "</span>" +
            "</span>" +
          "</button>" +
          '<button class="fav-item__remove" type="button" data-remove-fav="' + escapeHTML(video.id) + '" aria-label="从片单移除：' + escapeHTML(video.title) + '" title="从片单移除">' +
            icon("trash") +
          "</button>" +
        "</div>"
      );
    }).join("");

    els.favBody.innerHTML = '<div class="fav-list">' + items + "</div>";
  }

  function openFavorites(options) {
    var previewEmpty = Boolean(options && options.previewEmpty);
    if (state.overlay === "theater") {
      closeTheater({ instant: true, restoreFocus: false });
    }
    closeStatePopover({ restoreFocus: false });
    closeMobileMenu();

    favoritesReturnFocus =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : els.favOpen;

    clearToasts();
    state.favoritesPreviewEmpty = previewEmpty;
    renderFavorites();
    focusRestoreToken += 1;
    state.overlay = "favorites";
    setPageInert(true);
    lockScroll();
    showOverlay(els.favOverlay, "favorites", function () {
      try {
        els.favClose.focus({ preventScroll: true });
      } catch (error) {
        /* Older browsers may ignore focus options. */
      }
    });
  }

  function closeFavorites(options) {
    if (state.overlay !== "favorites") {
      return;
    }
    var instant = Boolean(options && options.instant);
    var restore = !options || options.restoreFocus !== false;
    var skipDemoExit = Boolean(options && options.skipDemoExit);
    var returnEl = favoritesReturnFocus;
    var restoreToken = ++focusRestoreToken;

    state.overlay = null;
    unlockScroll();
    setPageInert(false);
    hideOverlay(els.favOverlay, "favorites", {
      instant: instant,
      onHidden: function () {
        if (restore && restoreToken === focusRestoreToken && !state.overlay) {
          restoreFocus(returnEl || els.favOpen);
        }
      }
    });
    favoritesReturnFocus = null;

    if (!skipDemoExit && state.demo === "favorites-empty") {
      exitDemo();
    }
  }

  function browseLibraryFromDrawer() {
    closeFavorites({ restoreFocus: false });
    window.setTimeout(function () {
      scrollToLibrary();
    }, 40);
  }

  /* ------------------------------------------------------------------------
     Theater & embed player
     ------------------------------------------------------------------------ */
  function embedUrl(video) {
    var params = new URLSearchParams();
    if (video.aid) {
      params.set("aid", String(video.aid));
    }
    params.set("bvid", video.bvid);
    if (video.cid) {
      params.set("cid", String(video.cid));
    }
    var part = Number(video.p) > 0 ? Number(video.p) : 1;
    params.set("p", String(part));
    params.set("page", String(part));
    params.set("high_quality", "1");
    params.set("danmaku", "0");
    params.set("autoplay", "1");
    params.set("isOutside", "true");
    params.set("t", String(Date.now()));
    return "https://player.bilibili.com/player.html?" + params.toString();
  }

  function renderTheaterInfo(video) {
    var saved = state.favorites.has(video.id);
    var tags = (video.tags || []).map(function (tag) {
      return '<span class="chip">' + escapeHTML(tag) + "</span>";
    }).join("");

    els.theaterInfo.innerHTML =
      '<div class="theater__info-main">' +
        '<div class="theater__copy">' +
          '<p class="kicker">' + escapeHTML(video.categoryLabel) + " · " + escapeHTML(video.genre) + " · B站公开片源</p>" +
          '<h2 id="theater-title">' + escapeHTML(video.title) + "</h2>" +
          '<div class="theater__meta">' +
            '<span class="theater__meta-creator">' + escapeHTML(video.creator) + "</span>" +
            '<span class="dot" aria-hidden="true">•</span>' +
            "<span>" + escapeHTML(video.durationLabel) + "</span>" +
            '<span class="source-badge">哔哩哔哩</span>' +
          "</div>" +
          '<div class="chip-row theater__tags">' + tags + "</div>" +
          '<p class="theater__summary">' + escapeHTML(video.summary) + "</p>" +
        "</div>" +
        '<div class="theater__actions">' +
          '<button class="button button--primary' + (saved ? " is-saved" : "") + '" type="button" data-theater-fav="' + escapeHTML(video.id) + '" aria-pressed="' + saved + '">' +
            icon("bookmark") + '<span data-fav-label>' + (saved ? "已收藏" : "收藏片单") + "</span>" +
          "</button>" +
          '<button class="button button--ghost" type="button" data-theater-copy="' + escapeHTML(video.id) + '">' +
            icon("link") + '<span data-copy-label>复制链接</span></button>' +
          '<a class="button button--ghost" href="' + escapeHTML(video.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
            icon("external") + "去 B 站看</a>" +
          '<p class="theater__credit">视频版权归原作者及出品方所有。播放器由哔哩哔哩提供。</p>' +
        "</div>" +
      "</div>";

    els.playerIframe.title = "《" + video.title + "》播放器";
    els.playerExternal.href = video.sourceUrl;
    els.playerSlowLink.href = video.sourceUrl;
  }

  function clearPlayerTimers() {
    window.clearTimeout(playerLoadTimer);
    window.clearTimeout(playerSlowTimer);
    window.clearTimeout(playerFinishTimer);
    playerLoadTimer = 0;
    playerSlowTimer = 0;
    playerFinishTimer = 0;
  }

  function showPlayerError(message) {
    state.playerStatus = "error";
    els.playerFrame.classList.remove("is-ready");
    setHidden(els.playerLoading, true);
    setHidden(els.playerSlow, true);
    setHidden(els.playerError, false);
    els.playerErrorDetail.textContent =
      message || "可能是网络波动，或 B 站外链播放器暂时不可用。";
  }

  function loadPlayer(video, simulateError) {
    clearPlayerTimers();
    var token = ++playerToken;
    state.playerStatus = "loading";

    els.playerFrame.classList.remove("is-ready");
    setHidden(els.playerLoading, false);
    setHidden(els.playerError, true);
    setHidden(els.playerSlow, true);
    els.playerIframe.onload = null;
    els.playerIframe.title = "《" + video.title + "》播放器";
    els.playerExternal.href = video.sourceUrl;
    els.playerSlowLink.href = video.sourceUrl;

    if (simulateError) {
      window.setTimeout(function () {
        if (token !== playerToken || state.overlay !== "theater") {
          return;
        }
        showPlayerError("这是状态预览演示。实际播放时，可能是网络波动，或 B 站外链播放器暂时不可用。");
      }, 900);
      return;
    }

    if (!window.navigator.onLine) {
      window.setTimeout(function () {
        if (token !== playerToken || state.overlay !== "theater") {
          return;
        }
        showPlayerError("当前网络已断开。恢复网络后重新加载，或前往 B 站观看。");
      }, 500);
      return;
    }

    els.playerIframe.onload = function () {
      if (token !== playerToken) {
        return;
      }
      if (state.playerStatus === "error" || state.playerStatus === "idle") {
        return;
      }
      window.clearTimeout(playerLoadTimer);
      window.clearTimeout(playerSlowTimer);
      playerLoadTimer = 0;
      playerSlowTimer = 0;
      setHidden(els.playerSlow, true);

      /*
       * The iframe fires load before Bilibili has painted its own controls.
       * Keep the local loader up briefly so the hand-off never flashes black.
       */
      playerFinishTimer = window.setTimeout(function () {
        if (token !== playerToken || state.playerStatus === "error" || state.playerStatus === "idle") {
          return;
        }
        state.playerStatus = "ready";
        els.playerFrame.classList.add("is-ready");
        setHidden(els.playerLoading, true);
        setHidden(els.playerSlow, true);
      }, 1500);
    };

    els.playerIframe.src = embedUrl(video);

    playerSlowTimer = window.setTimeout(function () {
      if (token !== playerToken || state.playerStatus !== "loading") {
        return;
      }
      state.playerStatus = "slow";
      setHidden(els.playerSlow, false);
    }, 9000);

    playerLoadTimer = window.setTimeout(function () {
      if (token !== playerToken || state.playerStatus === "error" || state.playerStatus === "ready") {
        return;
      }
      showPlayerError("加载时间较长，可能是网络较慢。可以重新加载，或直接前往 B 站观看。");
    }, 19000);
  }

  function openVideo(videoId, opener) {
    var video = byId.get(videoId);
    if (!video) {
      return;
    }
    if (isOffline()) {
      showToast("当前处于离线状态，请联网后再播放", "wifi-off");
      return;
    }
    openTheater(video.id, { opener: opener });
  }

  function openTheater(videoId, options) {
    var video = byId.get(videoId);
    if (!video) {
      return;
    }
    var opts = options || {};
    var fromDrawer = Boolean(opts.fromDrawer);
    var simulateError = Boolean(opts.simulateError);

    if (!simulateError && isOffline()) {
      showToast("当前处于离线状态，请联网后再播放", "wifi-off");
      return;
    }

    if (state.overlay === "favorites") {
      closeFavorites({ instant: true, skipDemoExit: true, restoreFocus: false });
    }
    closeStatePopover({ restoreFocus: false });
    closeMobileMenu();

    theaterReturnFocus = fromDrawer
      ? els.favOpen
      : opts.opener instanceof HTMLElement
        ? opts.opener
        : document.activeElement instanceof HTMLElement
          ? document.activeElement
          : els.favOpen;

    clearToasts();
    state.modalVideoId = video.id;
    renderTheaterInfo(video);
    focusRestoreToken += 1;
    state.overlay = "theater";
    setPageInert(true);
    lockScroll();
    showOverlay(els.theaterOverlay, "theater", function () {
      try {
        els.theaterClose.focus({ preventScroll: true });
      } catch (error) {
        /* Older browsers may ignore focus options. */
      }
    });
    loadPlayer(video, simulateError);
  }

  function closeTheater(options) {
    if (state.overlay !== "theater") {
      return;
    }
    var instant = Boolean(options && options.instant);
    var restore = !options || options.restoreFocus !== false;
    var returnEl = theaterReturnFocus;
    var restoreToken = ++focusRestoreToken;

    clearPlayerTimers();
    playerToken += 1;
    els.playerIframe.onload = null;
    els.playerIframe.src = "about:blank";
    els.playerFrame.classList.remove("is-ready");
    setHidden(els.playerLoading, true);
    setHidden(els.playerError, true);
    setHidden(els.playerSlow, true);
    state.playerStatus = "idle";
    state.modalVideoId = null;

    state.overlay = null;
    unlockScroll();
    setPageInert(false);
    hideOverlay(els.theaterOverlay, "theater", {
      instant: instant,
      onHidden: function () {
        if (restore && restoreToken === focusRestoreToken && !state.overlay) {
          restoreFocus(returnEl || els.favOpen);
        }
      }
    });
    theaterReturnFocus = null;

    if (state.demo === "player-error") {
      exitDemo();
    }
  }

  function handlePlayerRetry() {
    if (!state.modalVideoId) {
      return;
    }
    var video = byId.get(state.modalVideoId);
    if (!video) {
      return;
    }
    if (state.demo === "player-error") {
      state.demo = null;
      updateDemoChip();
      updateNetworkBanner();
      updateStateOptions();
      renderAll();
    }
    if (isOffline()) {
      showPlayerError("当前处于离线状态，联网后再试。");
      return;
    }
    loadPlayer(video, false);
  }

  async function copyTextToClipboard(text) {
    if (window.navigator.clipboard && window.isSecureContext) {
      try {
        await window.navigator.clipboard.writeText(text);
        return true;
      } catch (error) {
        /* Fall through to the legacy path. */
      }
    }
    try {
      var textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-1000px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      var copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      return copied;
    } catch (error) {
      return false;
    }
  }

  async function copyVideoLink(id) {
    var video = byId.get(id);
    if (!video) {
      return;
    }
    var button = $('[data-theater-copy="' + id + '"]');
    var label = button ? $("[data-copy-label]", button) : null;
    var iconUse = button ? $("use", button) : null;
    var copied = await copyTextToClipboard(video.sourceUrl);

    if (copied) {
      if (button && label) {
        button.classList.add("is-copied");
        label.textContent = "已复制";
        if (iconUse) {
          iconUse.setAttribute("href", "#i-check");
        }
        window.clearTimeout(button.copyTimer);
        button.copyTimer = window.setTimeout(function () {
          button.classList.remove("is-copied");
          label.textContent = "复制链接";
          if (iconUse) {
            iconUse.setAttribute("href", "#i-link");
          }
        }, 1900);
      } else {
        showToast("视频链接已复制，可在浏览器中打开", "link");
      }
    } else {
      showToast("复制失败，请打开 B 站页面后复制地址", "alert");
    }
  }

  /* ------------------------------------------------------------------------
     Overlays, scroll lock, focus trap
     ------------------------------------------------------------------------ */
  function showOverlay(overlayElement, key, onShown) {
    window.clearTimeout(overlayTimers[key]);
    focusRestoreToken += 1;
    overlayElement.hidden = false;
    var token = ++overlayTokens[key];
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        if (token !== overlayTokens[key]) {
          return;
        }
        overlayElement.classList.add("is-open");
        if (onShown) {
          onShown();
        }
      });
    });
  }

  function hideOverlay(overlayElement, key, options) {
    var opts = options || {};
    window.clearTimeout(overlayTimers[key]);
    var token = ++overlayTokens[key];
    overlayElement.classList.remove("is-open");

    if (opts.instant) {
      overlayElement.hidden = true;
      if (opts.onHidden) {
        opts.onHidden();
      }
      return;
    }

    overlayTimers[key] = window.setTimeout(function () {
      if (token !== overlayTokens[key]) {
        return;
      }
      overlayElement.hidden = true;
      if (opts.onHidden) {
        opts.onHidden();
      }
    }, prefersReducedMotion() ? 20 : 310);
  }

  function lockScroll() {
    if (els.body.classList.contains("no-scroll")) {
      return;
    }
    var scrollbarWidth = window.innerWidth - els.html.clientWidth;
    scrollLockPadding = Math.max(0, scrollbarWidth);
    if (scrollLockPadding > 0) {
      els.body.style.paddingRight = scrollLockPadding + "px";
    }
    els.html.classList.add("no-scroll");
    els.body.classList.add("no-scroll");
  }

  function unlockScroll() {
    els.html.classList.remove("no-scroll");
    els.body.classList.remove("no-scroll");
    els.body.style.paddingRight = "";
  }

  function setPageInert(inert) {
    [
      els.siteHeader,
      document.getElementById("main"),
      els.siteFooter,
      els.demoChip,
      els.statePopover,
      els.networkBanner
    ].forEach(function (element) {
      if (!element) {
        return;
      }
      if (inert) {
        element.setAttribute("inert", "");
      } else {
        element.removeAttribute("inert");
      }
    });
  }

  function trapFocus(event, panel) {
    var focusables = getFocusable(panel);
    if (!focusables.length) {
      event.preventDefault();
      return;
    }
    var first = focusables[0];
    var last = focusables[focusables.length - 1];

    if (event.shiftKey) {
      if (document.activeElement === first || !panel.contains(document.activeElement)) {
        event.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------------------------
     Global event handlers
     ------------------------------------------------------------------------ */
  function handleDocumentClick(event) {
    var target = event.target instanceof Element ? event.target : null;
    if (!target) {
      return;
    }

    var demoButton = target.closest("[data-demo]");
    if (demoButton) {
      applyDemo(demoButton.getAttribute("data-demo"));
      return;
    }

    var openButton = target.closest("[data-open-id]");
    if (openButton) {
      event.preventDefault();
      var inDrawer = state.overlay === "favorites";
      openTheater(openButton.getAttribute("data-open-id"), {
        opener: openButton,
        fromDrawer: inDrawer
      });
      return;
    }

    var categoryButton = target.closest(".category-item[data-category]");
    if (categoryButton) {
      event.preventDefault();
      setCategory(categoryButton.getAttribute("data-category"));
      return;
    }

    var favoriteButton = target.closest("[data-fav-id]");
    if (favoriteButton) {
      event.preventDefault();
      toggleFavorite(favoriteButton.getAttribute("data-fav-id"), favoriteButton);
      return;
    }

    var theaterFav = target.closest("[data-theater-fav]");
    if (theaterFav) {
      event.preventDefault();
      toggleFavorite(theaterFav.getAttribute("data-theater-fav"), theaterFav);
      return;
    }

    var copyButton = target.closest("[data-theater-copy]");
    if (copyButton) {
      event.preventDefault();
      copyVideoLink(copyButton.getAttribute("data-theater-copy"));
      return;
    }

    var removeButton = target.closest("[data-remove-fav]");
    if (removeButton) {
      event.preventDefault();
      removeFavoriteFromDrawer(removeButton.getAttribute("data-remove-fav"));
      return;
    }

    var stateAction = target.closest("[data-state-action]");
    if (stateAction) {
      handleStateAction(stateAction.getAttribute("data-state-action"));
      return;
    }

    var suggestion = target.closest("[data-suggestion]");
    if (suggestion) {
      applySuggestion(suggestion.getAttribute("data-suggestion"));
      return;
    }

    if (target.closest("[data-close-theater]")) {
      closeTheater();
      return;
    }
    if (target.closest("[data-close-favorites]")) {
      closeFavorites();
      return;
    }

    var anchor = target.closest("a[href]");
    if (anchor) {
      closeMobileMenu();
    }
  }

  function handleStateAction(action) {
    if (action === "clear-filters") {
      resetFilters();
    } else if (action === "focus-search") {
      focusSearch();
    } else if (action === "retry") {
      retryLibrary();
    } else if (action === "browse-library") {
      browseLibraryFromDrawer();
    } else if (action === "exit-demo") {
      if (state.overlay === "favorites") {
        closeFavorites();
      } else if (state.overlay === "theater") {
        closeTheater();
      } else {
        exitDemo();
      }
    }
  }

  function retryLibrary() {
    if (isLibraryDemo()) {
      exitDemo();
      return;
    }
    if (DATA.length === 0) {
      renderAll();
      return;
    }
    refreshLibrary({ animate: true });
  }

  function handleDocumentPointerDown(event) {
    var target = event.target instanceof Element ? event.target : null;
    if (!target) {
      return;
    }
    if (
      !els.statePopover.hidden &&
      !els.statePopover.contains(target) &&
      !els.stateTrigger.contains(target)
    ) {
      closeStatePopover({ restoreFocus: false });
    }
    if (
      !els.mobileMenu.hidden &&
      !els.mobileMenu.contains(target) &&
      !els.menuToggle.contains(target)
    ) {
      closeMobileMenu();
    }
  }

  function handleDocumentKeydown(event) {
    if (event.key === "Escape") {
      if (!els.statePopover.hidden) {
        event.preventDefault();
        closeStatePopover();
        return;
      }
      if (state.overlay === "theater") {
        event.preventDefault();
        closeTheater();
        return;
      }
      if (state.overlay === "favorites") {
        event.preventDefault();
        closeFavorites();
        return;
      }
      if (!els.mobileMenu.hidden) {
        event.preventDefault();
        closeMobileMenu();
        els.menuToggle.focus();
        return;
      }
      if (document.activeElement === els.searchInput) {
        if (state.query) {
          event.preventDefault();
          clearSearch();
        } else {
          els.searchInput.blur();
        }
        return;
      }
    }

    if (event.key === "Tab" && state.overlay) {
      trapFocus(event, state.overlay === "theater" ? els.theater : els.favDrawer);
      return;
    }

    if (state.overlay) {
      return;
    }

    if (isTypingTarget(event.target) && !(event.ctrlKey || event.metaKey)) {
      return;
    }

    var isSlash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey;
    var isCommandK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
    if (isSlash || isCommandK) {
      event.preventDefault();
      closeStatePopover({ restoreFocus: false });
      focusSearch();
    }
  }

  /* ------------------------------------------------------------------------
     Toast
     ------------------------------------------------------------------------ */
  var toastTimer = 0;

  function clearToasts() {
    if (!els.toastRegion) {
      return;
    }
    $all(".toast", els.toastRegion).forEach(function (toast) {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    });
  }

  function showToast(message, iconName) {
    var existing = $all(".toast", els.toastRegion);
    if (existing.length >= 2) {
      existing[0].remove();
    }
    var toast = document.createElement("div");
    toast.className = "toast";
    toast.innerHTML = icon(iconName || "check") + "<span>" + escapeHTML(message) + "</span>";
    els.toastRegion.appendChild(toast);
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.add("is-leaving");
      window.setTimeout(function () {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 260);
    }, 2600);
  }

  /* ------------------------------------------------------------------------
     Scroll UI: header theme
     ------------------------------------------------------------------------ */
  var scrollTicking = false;

  function handleScroll() {
    if (scrollTicking) {
      return;
    }
    scrollTicking = true;
    window.requestAnimationFrame(function () {
      scrollTicking = false;
      var scrollTop = window.scrollY || window.pageYOffset || 0;
      if (els.siteHeader) {
        els.siteHeader.classList.toggle("is-scrolled", scrollTop > 14);
        var headerHeight = els.siteHeader.offsetHeight;
        var libraryTop = els.library ? els.library.getBoundingClientRect().top : Infinity;
        els.body.classList.toggle("is-paper", libraryTop <= headerHeight + 1);
      }
      revealVisibleByPosition();
      updateNavActive(scrollTop);
    });
  }

  function updateNavActive(scrollTop) {
    var marker = scrollTop + window.innerHeight * 0.34;
    var current = "top";
    ["library"].forEach(function (id) {
      var section = document.getElementById(id);
      if (section && section.getBoundingClientRect().top + scrollTop <= marker) {
        current = id;
      }
    });
    $all(".main-nav a[href^='#']").forEach(function (link) {
      link.classList.toggle("is-current", link.getAttribute("href") === "#" + current);
    });
  }

  function revealVisibleByPosition() {
    $all(".reveal:not(.is-visible)").forEach(function (node) {
      if (node.getBoundingClientRect().top < window.innerHeight * 0.93) {
        node.classList.add("is-visible");
      }
    });
  }

  /* ------------------------------------------------------------------------
     Reveal on scroll
     ------------------------------------------------------------------------ */
  var revealObserver = null;

  function initReveal() {
    var nodes = $all(".reveal");
    if (!("IntersectionObserver" in window) || prefersReducedMotion()) {
      nodes.forEach(function (node) { node.classList.add("is-visible"); });
      return;
    }

    $all(".principle-card", document).forEach(function (node, index) {
      node.style.setProperty("--reveal-delay", index * 70 + "ms");
    });

    revealObserver = new IntersectionObserver(function (entries, observer) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -7% 0px", threshold: 0.08 });

    nodes.forEach(function (node) {
      revealObserver.observe(node);
    });
  }

  /* ------------------------------------------------------------------------
     Ambient FX: ion particle canvas, slow parallax, pointer tilt
     ------------------------------------------------------------------------ */
  var ambient = {
    canvas: null,
    ctx: null,
    particles: [],
    width: 0,
    height: 0,
    dpr: 1,
    running: false,
    frame: 0,
    pointerX: 0,
    pointerY: 0,
    currentX: 0,
    currentY: 0,
    scrollY: window.scrollY,
    layers: []
  };

  function initAmbient() {
    ambient.canvas = $("#ion-field");
    ambient.layers = [
      { el: $(".ambient__mesh"), depth: 16, scroll: 0.035, scale: 1.04 },
      { el: $(".ambient__orb--one"), depth: 30, scroll: 0.085, scale: 1 },
      { el: $(".ambient__orb--two"), depth: 22, scroll: 0.055, scale: 1 },
      { el: $(".ambient__orb--three"), depth: 18, scroll: 0.07, scale: 1 }
    ].filter(function (layer) { return layer.el; });

    if (prefersReducedMotion()) {
      if (ambient.canvas) {
        ambient.canvas.style.display = "none";
      }
      return;
    }

    if (ambient.canvas) {
      ambient.ctx = ambient.canvas.getContext("2d");
      resizeIonField();
    }

    window.addEventListener("pointermove", handleAmbientPointer, { passive: true });
    window.addEventListener("pointerleave", resetAmbientPointer, { passive: true });
    window.addEventListener("blur", resetAmbientPointer);
    window.addEventListener("scroll", function () {
      ambient.scrollY = window.scrollY;
    }, { passive: true });

    ambient.running = true;
    ambient.frame = window.requestAnimationFrame(tickAmbient);
  }

  function handleAmbientPointer(event) {
    if (!canHover.matches) {
      return;
    }
    ambient.pointerX = event.clientX / window.innerWidth - 0.5;
    ambient.pointerY = event.clientY / window.innerHeight - 0.5;
  }

  function resetAmbientPointer() {
    ambient.pointerX = 0;
    ambient.pointerY = 0;
  }

  function resizeIonField() {
    if (!ambient.canvas || !ambient.ctx) {
      return;
    }
    var width = window.innerWidth;
    var height = window.innerHeight;
    ambient.width = width;
    ambient.height = height;
    ambient.dpr = Math.min(window.devicePixelRatio || 1, 2);
    ambient.canvas.width = Math.round(width * ambient.dpr);
    ambient.canvas.height = Math.round(height * ambient.dpr);
    ambient.canvas.style.width = width + "px";
    ambient.canvas.style.height = height + "px";
    ambient.ctx.setTransform(ambient.dpr, 0, 0, ambient.dpr, 0, 0);

    var count = Math.round(Math.min(64, Math.max(24, (width * height) / 26000)));
    ambient.particles = [];
    for (var index = 0; index < count; index += 1) {
      ambient.particles.push(makeParticle(width, height));
    }
  }

  function makeParticle(width, height) {
    var depth = 0.35 + Math.random() * 0.65;
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.12 * depth,
      vy: -0.03 - Math.random() * 0.1 * depth,
      radius: 0.6 + Math.random() * 1.7 * depth,
      alpha: 0.1 + Math.random() * 0.23,
      depth: depth,
      phase: Math.random() * Math.PI * 2,
      twinkle: 0.0007 + Math.random() * 0.0012
    };
  }

  function tickAmbient(time) {
    if (!ambient.running) {
      return;
    }

    ambient.currentX += (ambient.pointerX - ambient.currentX) * 0.045;
    ambient.currentY += (ambient.pointerY - ambient.currentY) * 0.045;

    ambient.layers.forEach(function (layer) {
      var x = ambient.currentX * layer.depth;
      var y = ambient.currentY * layer.depth - Math.min(ambient.scrollY, 6000) * layer.scroll;
      layer.el.style.transform =
        "translate3d(" + x.toFixed(2) + "px, " + y.toFixed(2) + "px, 0) scale(" + layer.scale + ")";
    });

    if (ambient.ctx) {
      drawIonField(time || 0);
    }
    ambient.frame = window.requestAnimationFrame(tickAmbient);
  }

  function drawIonField(time) {
    var ctx = ambient.ctx;
    var width = ambient.width;
    var height = ambient.height;
    if (!width || !height) {
      return;
    }

    ctx.clearRect(0, 0, width, height);

    for (var index = 0; index < ambient.particles.length; index += 1) {
      var particle = ambient.particles[index];
      particle.x += particle.vx;
      particle.y += particle.vy;

      if (particle.x < -30) {
        particle.x = width + 30;
      } else if (particle.x > width + 30) {
        particle.x = -30;
      }
      if (particle.y < -30) {
        particle.y = height + 30;
        particle.x = Math.random() * width;
      } else if (particle.y > height + 30) {
        particle.y = -30;
      }

      var offsetX = ambient.currentX * 64 * particle.depth;
      var offsetY = ambient.currentY * 46 * particle.depth - (ambient.scrollY % 2400) * 0.012 * particle.depth;
      var x = particle.x + offsetX;
      var y = ((particle.y + offsetY) % (height + 60) + (height + 60)) % (height + 60) - 30;
      var twinkle = 0.76 + 0.24 * Math.sin(time * particle.twinkle + particle.phase);
      var alpha = particle.alpha * twinkle;

      var halo = ctx.createRadialGradient(x, y, 0, x, y, particle.radius * 7);
      halo.addColorStop(0, "rgba(155, 185, 218," + (alpha * 0.42).toFixed(3) + ")");
      halo.addColorStop(0.42, "rgba(127, 158, 191," + (alpha * 0.16).toFixed(3) + ")");
      halo.addColorStop(1, "rgba(110, 141, 173, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, particle.radius * 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(202, 220, 238," + (alpha * 0.9).toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(x, y, particle.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function handleMotionPreferenceChange() {
    if (prefersReducedMotion()) {
      ambient.running = false;
      window.cancelAnimationFrame(ambient.frame);
      if (ambient.canvas) {
        ambient.canvas.style.display = "none";
      }
      ambient.layers.forEach(function (layer) {
        layer.el.style.transform = "";
      });
      $all(".reveal").forEach(function (node) { node.classList.add("is-visible"); });
    }
  }

  function handleResizeDebounced() {
    window.clearTimeout(resizeIonField.timer);
    resizeIonField.timer = window.setTimeout(function () {
      if (!prefersReducedMotion()) {
        resizeIonField();
      }
    }, 180);
  }

  window.addEventListener("resize", handleResizeDebounced);

  function initTilt() {
    if (!els.heroFeature || !canHover.matches) {
      return;
    }
    els.heroFeature.addEventListener("pointermove", function (event) {
      if (prefersReducedMotion()) {
        return;
      }
      var rect = els.heroFeature.getBoundingClientRect();
      var x = (event.clientX - rect.left) / rect.width - 0.5;
      var y = (event.clientY - rect.top) / rect.height - 0.5;
      els.heroFeature.style.setProperty("--tilt-x", (-y * 2.6).toFixed(2) + "deg");
      els.heroFeature.style.setProperty("--tilt-y", (x * 3.2).toFixed(2) + "deg");
    });
    els.heroFeature.addEventListener("pointerleave", function () {
      els.heroFeature.style.setProperty("--tilt-x", "0deg");
      els.heroFeature.style.setProperty("--tilt-y", "0deg");
    });
  }

  /* ------------------------------------------------------------------------
     Fatal fallback
     ------------------------------------------------------------------------ */
  function fatalFallback(error) {
    if (window.console && console.error) {
      console.error("[明法 · 普法视频] 初始化失败", error);
    }
    var content = document.getElementById("library-content");
    if (content) {
      content.innerHTML =
        '<div class="fatal-note">页面初始化时遇到问题。请刷新页面重试；若仍无法使用，可直接访问 <a href="https://www.bilibili.com" target="_blank" rel="noopener noreferrer">哔哩哔哩</a> 搜索普法视频。</div>';
    }
    $all(".reveal").forEach(function (node) { node.classList.add("is-visible"); });
  }

  /* ------------------------------------------------------------------------
     Go
     ------------------------------------------------------------------------ */
  try {
    init();
  } catch (error) {
    fatalFallback(error);
  }
})();
