/* ==========================================================================
   明法 · 法律咨询 Q&A
   Category switching, cross-question search, and one-open-at-a-time accordion.
   No dependencies.
   ========================================================================== */
(function () {
  "use strict";

  var CATEGORIES = Array.isArray(window.CONSULT_CATEGORIES) ? window.CONSULT_CATEGORIES : [];
  var SUGGESTIONS = ["押金", "实习", "借条", "交通事故", "个人信息"];

  var els = {};
  var state = {
    categoryId: CATEGORIES.length ? CATEGORIES[0].id : null,
    query: "",
    openIndex: 0,
    items: []
  };

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function pad2(number) {
    return String(number).padStart(2, "0");
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalize(value) {
    return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function getCategory(id) {
    return CATEGORIES.find(function (category) { return category.id === id; }) || null;
  }

  function flattenCategories() {
    var output = [];
    CATEGORIES.forEach(function (category) {
      category.items.forEach(function (item, index) {
        output.push({
          categoryId: category.id,
          categoryLabel: category.label,
          categoryDesc: category.desc,
          index: index,
          q: item.q,
          a: item.a,
          haystack: normalize(category.label + " " + item.q + " " + item.a)
        });
      });
    });
    return output;
  }

  var ALL_ITEMS = flattenCategories();

  function syncSearchChrome() {
    var hasQuery = els.search.value.trim().length > 0;
    els.searchClear.hidden = !hasQuery;
    els.searchHint.hidden = hasQuery;
  }

  function syncCategoryButtons() {
    var searching = normalize(state.query).length > 0;
    Array.prototype.forEach.call(els.categoryList.querySelectorAll("[data-category]"), function (button) {
      var active = !searching && button.getAttribute("data-category") === state.categoryId;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function renderCategories() {
    els.categoryList.innerHTML = CATEGORIES.map(function (category, index) {
      return (
        '<button class="c-cat" type="button" data-category="' + escapeHtml(category.id) + '" aria-pressed="false">' +
          '<span class="c-cat__no">' + pad2(index + 1) + "</span>" +
          '<span class="c-cat__label">' + escapeHtml(category.label) + "</span>" +
          '<span class="c-cat__count">' + category.items.length + "</span>" +
        "</button>"
      );
    }).join("");
    $("#category-total").textContent = CATEGORIES.length + " 类";
  }

  function itemMarkup(item, index, showCategory) {
    var open = index === state.openIndex;
    var label = showCategory
      ? '<p class="qa__meta">' + escapeHtml(item.categoryLabel) + "</p>"
      : "";
    return (
      '<article class="qa' + (open ? " is-open" : "") + '" data-qa-index="' + index + '">' +
        label +
        '<h3 class="qa__heading">' +
          '<button class="qa__q" type="button" aria-expanded="' + String(open) + '" aria-controls="qa-answer-' + index + '">' +
            '<span class="qa__qlabel">Q：</span>' +
            '<span class="qa__question">' + escapeHtml(item.q) + "</span>" +
            '<span class="qa__toggle" aria-hidden="true"></span>' +
          "</button>" +
        "</h3>" +
        '<div class="qa__answer" id="qa-answer-' + index + '"' + (open ? "" : " hidden") + ">" +
          '<div class="qa__answer-inner">' +
            '<span class="qa__alabel">A：</span>' +
            '<div class="qa__atext">' + escapeHtml(item.a) + "</div>" +
          "</div>" +
        "</div>" +
      "</article>"
    );
  }

  function emptyMarkup(query) {
    var chips = SUGGESTIONS.map(function (suggestion) {
      return '<button type="button" data-suggestion="' + escapeHtml(suggestion) + '">' + escapeHtml(suggestion) + "</button>";
    }).join("");
    return (
      '<div class="c-empty">' +
        '<span class="c-empty__mark" aria-hidden="true">?</span>' +
        "<h3>没有找到相关问题</h3>" +
        "<p>没有找到与“" + escapeHtml(query) + "”相关的问答。换一个更短的关键词试试，或者点击下面的词。</p>" +
        '<div class="c-empty__chips">' + chips + "</div>" +
      "</div>"
    );
  }

  function updateSheetHeader() {
    var searching = normalize(state.query).length > 0;
    var category = getCategory(state.categoryId);
    var categoryIndex = CATEGORIES.findIndex(function (item) { return item.id === state.categoryId; });

    if (searching) {
      els.categoryIndex.textContent = "检索结果";
      els.categoryTitle.textContent = "搜索结果";
      els.categoryDesc.textContent = "在全部 " + ALL_ITEMS.length + " 个问题中，查找“" + state.query.trim() + "”。";
      els.categoryNumber.textContent = pad2(state.items.length);
      els.qaCount.textContent = state.items.length + " 问";
      return;
    }

    if (!category) {
      return;
    }

    els.categoryIndex.textContent = "问题 " + pad2(categoryIndex + 1) + " / " + pad2(CATEGORIES.length);
    els.categoryTitle.textContent = category.label;
    els.categoryDesc.textContent = category.desc;
    els.categoryNumber.textContent = pad2(categoryIndex + 1);
    els.qaCount.textContent = category.items.length + " 问";
  }

  function renderList() {
    var searching = normalize(state.query).length > 0;
    els.qaList.setAttribute("aria-busy", "false");
    els.qaList.classList.remove("is-switching");

    if (!state.items.length) {
      els.qaList.innerHTML = emptyMarkup(state.query.trim());
      return;
    }

    var markup = state.items.map(function (item, index) {
      return itemMarkup(item, index, searching);
    }).join("");

    els.qaList.innerHTML = markup;
    /* Restart the soft page transition after every switch. */
    void els.qaList.offsetWidth;
    els.qaList.classList.add("is-switching");
  }

  function render(resetOpen) {
    var query = state.query.trim();
    var searching = query.length > 0;

    if (searching) {
      var needle = normalize(query);
      state.items = ALL_ITEMS.filter(function (item) {
        return item.haystack.includes(needle);
      }).map(function (item) {
        return item;
      });
    } else {
      var category = getCategory(state.categoryId);
      state.items = category ? category.items.map(function (item) {
        return {
          categoryId: category.id,
          categoryLabel: category.label,
          categoryDesc: category.desc,
          q: item.q,
          a: item.a
        };
      }) : [];
    }

    if (resetOpen !== false) {
      state.openIndex = state.items.length ? 0 : -1;
    } else if (state.openIndex >= state.items.length) {
      state.openIndex = state.items.length ? 0 : -1;
    }

    syncCategoryButtons();
    syncSearchChrome();
    updateSheetHeader();
    renderList();
    els.qaStatus.textContent = searching
      ? (state.items.length ? "找到 " + state.items.length + " 个相关问题。" : "没有找到相关问题。")
      : (state.items.length ? "已切换到" + (getCategory(state.categoryId)?.label || "") + "，共 " + state.items.length + " 个问题。" : "暂无问题。");
  }

  function maybeScrollSheet(forceStacked) {
    if (!els.sheet) {
      return;
    }
    var header = $(".c-header");
    var headerHeight = header ? header.getBoundingClientRect().height : 0;
    var sheetTop = els.sheet.getBoundingClientRect().top + window.scrollY;
    var target = Math.max(0, sheetTop - headerHeight - 18);
    var stacked = window.matchMedia && window.matchMedia("(max-width: 980px)").matches;
    var shouldMove = (forceStacked && stacked) || window.scrollY > target + 2;
    if (shouldMove) {
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: target, behavior: reduce ? "auto" : "smooth" });
    }
  }

  function selectCategory(id) {
    if (!getCategory(id)) {
      return;
    }
    state.categoryId = id;
    state.query = "";
    els.search.value = "";
    state.openIndex = 0;
    render();
    maybeScrollSheet(true);
  }

  function setQuery(value, options) {
    state.query = value;
    els.search.value = value;
    render();
    maybeScrollSheet();
    if (options && options.focus) {
      els.search.focus();
    }
  }

  function clearSearch(options) {
    els.search.value = "";
    state.query = "";
    render();
    maybeScrollSheet();
    if (options && options.focus) {
      els.search.focus();
    }
  }

  function syncOpenState() {
    Array.prototype.forEach.call(els.qaList.querySelectorAll(".qa"), function (article) {
      var index = Number(article.getAttribute("data-qa-index"));
      var open = index === state.openIndex;
      var button = $(".qa__q", article);
      var answer = $(".qa__answer", article);
      article.classList.toggle("is-open", open);
      if (button) {
        button.setAttribute("aria-expanded", String(open));
      }
      if (answer) {
        answer.hidden = !open;
      }
    });
  }

  function toggleItem(index) {
    state.openIndex = state.openIndex === index ? -1 : index;
    syncOpenState();
    els.qaStatus.textContent = state.openIndex === -1 ? "已收起答案。" : "已展开第 " + (state.openIndex + 1) + " 个问题的答案。";
  }

  function bindEvents() {
    els.categoryList.addEventListener("click", function (event) {
      var button = event.target.closest("[data-category]");
      if (button) {
        selectCategory(button.getAttribute("data-category"));
      }
    });

    els.qaList.addEventListener("click", function (event) {
      var question = event.target.closest(".qa__q");
      if (question) {
        var article = question.closest(".qa");
        toggleItem(Number(article.getAttribute("data-qa-index")));
        return;
      }
      var suggestion = event.target.closest("[data-suggestion]");
      if (suggestion) {
        setQuery(suggestion.getAttribute("data-suggestion"), { focus: true });
      }
    });

    els.search.addEventListener("input", function () {
      state.query = els.search.value;
      render();
      maybeScrollSheet();
    });

    els.searchClear.addEventListener("click", function () {
      clearSearch({ focus: true });
    });

    document.addEventListener("keydown", function (event) {
      var target = event.target;
      var typing = target && (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      );
      var isSlash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey;
      var isCommandK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";

      if ((isSlash && !typing) || isCommandK) {
        event.preventDefault();
        els.search.focus();
        els.search.select();
        return;
      }

      if (event.key === "Escape" && target === els.search) {
        if (els.search.value) {
          event.preventDefault();
          clearSearch();
        } else {
          els.search.blur();
        }
      }
    });
  }

  function init() {
    els.search = $("#qa-search");
    els.searchClear = $("#qa-search-clear");
    els.searchHint = $(".c-search__hint");
    els.categoryList = $("#category-list");
    els.qaList = $("#qa-list");
    els.qaStatus = $("#qa-status");
    els.categoryIndex = $("#category-index");
    els.categoryTitle = $("#category-title");
    els.categoryDesc = $("#category-desc");
    els.categoryNumber = $("#category-number");
    els.qaCount = $("#qa-count");
    els.sheet = $(".c-sheet");

    renderCategories();
    bindEvents();
    render();
  }

  init();
})();
