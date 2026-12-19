/* ==========================================================================
   明法 · 案例夜读
   Tag/search filtering, case navigation, and four-step case rendering.
   No dependencies.
   ========================================================================== */
(function () {
  "use strict";

  var DATA = window.CASEBOOK || { tags: [], cases: [] };
  var TAGS = Array.isArray(DATA.tags) ? DATA.tags : [];
  var CASES = Array.isArray(DATA.cases) ? DATA.cases : [];

  var tagMap = {};
  TAGS.forEach(function (tag) { tagMap[tag.id] = tag.label; });

  var searchText = {};
  CASES.forEach(function (item) {
    var tagLabels = item.tags.map(function (id) { return tagMap[id] || id; }).join(" ");
    var parts = [
      item.title, item.officialTitle, item.deck, item.type, item.origin,
      item.court, item.caseNo, item.date, item.verdict,
      item.facts.join(" "),
      item.analysis.facts, item.analysis.issue, item.analysis.rule,
      item.analysis.fact, item.analysis.application, item.analysis.conclusion,
      item.laws.map(function (law) { return [law.name, law.article, law.text].join(" "); }).join(" "),
      item.insights.join(" "),
      tagLabels,
      Array.isArray(item.keywords) ? item.keywords.join(" ") : ""
    ];
    searchText[item.id] = normalize(parts.join(" "));
  });

  var state = {
    tag: "all",
    query: "",
    selectedId: CASES.length ? CASES[0].id : null
  };

  var els = {};

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function normalize(value) {
    return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function caseById(id) {
    return CASES.find(function (item) { return item.id === id; }) || null;
  }

  function getFiltered() {
    var needle = normalize(state.query);
    return CASES.filter(function (item) {
      if (state.tag !== "all" && item.tags.indexOf(state.tag) === -1) {
        return false;
      }
      return !needle || searchText[item.id].indexOf(needle) !== -1;
    });
  }

  function syncSearchChrome() {
    var hasQuery = els.search.value.trim().length > 0;
    var hasFilters = hasQuery || state.tag !== "all";
    els.searchClear.hidden = !hasQuery;
    els.searchHint.hidden = hasQuery;
    els.clearFilters.hidden = !hasFilters;
  }

  function renderTags() {
    var buttons = [
      '<button class="cbs-tag" type="button" data-tag="all" aria-pressed="true">全部</button>'
    ].concat(TAGS.map(function (tag) {
      return (
        '<button class="cbs-tag" type="button" data-tag="' + escapeHtml(tag.id) + '" aria-pressed="false">' +
          escapeHtml(tag.label) +
        "</button>"
      );
    }));
    els.tagList.innerHTML = buttons.join("");
  }

  function syncTagButtons() {
    $all("[data-tag]").forEach(function (button) {
      var active = button.getAttribute("data-tag") === state.tag;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function caseListMarkup(list) {
    if (!list.length) {
      return '<p class="cbs-index__empty">没有找到匹配的案例。换一个关键词或标签试试。</p>';
    }
    return list.map(function (item) {
      var active = item.id === state.selectedId;
      return (
        '<button class="cbs-case-tab' + (active ? " is-active" : "") + '" type="button" data-case-id="' + escapeHtml(item.id) + '"' +
          (active ? ' aria-current="true"' : "") + ">" +
          '<span class="cbs-case-tab__no">' + pad2(item.no) + "</span>" +
          '<span class="cbs-case-tab__title">' + escapeHtml(item.title) + "</span>" +
        "</button>"
      );
    }).join("");
  }

  function lawMarkup(law) {
    return (
      '<article class="law-card">' +
        '<div class="law-card__head"><strong>' + escapeHtml(law.name) + "</strong><span>" + escapeHtml(law.article) + "</span></div>" +
        "<p>" + escapeHtml(law.text) + "</p>" +
      "</article>"
    );
  }

  function sourceMarkup(item) {
    var source = item.source || {};
    var name = source.name || "公开案例材料";
    if (source.url) {
      return (
        '<a href="' + escapeHtml(source.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(name) + "</a>"
      );
    }
    return escapeHtml(name);
  }

  function caseTagsMarkup(item) {
    return item.tags.map(function (id) {
      var label = tagMap[id] || id;
      return (
        '<button class="case-tag' + (state.tag === id ? " is-active" : "") + '" type="button" data-tag="' + escapeHtml(id) + '" aria-pressed="' + String(state.tag === id) + '">' +
          escapeHtml(label) +
        "</button>"
      );
    }).join("");
  }

  function caseKeywordsMarkup(item) {
    if (!Array.isArray(item.keywords) || !item.keywords.length) {
      return "";
    }
    return (
      '<div class="case-keywords" aria-label="案例关键词，可点击搜索">' +
        '<span class="case-keywords__label">关键词</span>' +
        item.keywords.map(function (word) {
          return (
            '<button class="case-keyword" type="button" data-keyword="' + escapeHtml(word) + '" title="按该关键词搜索">' +
              escapeHtml(word) +
            "</button>"
          );
        }).join("") +
      "</div>"
    );
  }

  function caseDetailMarkup(item) {
    var metaBits = [
      '<span class="case-kicker__item">案例 ' + pad2(item.no) + " / " + pad2(CASES.length) + "</span>",
      '<span class="case-kicker__item">' + escapeHtml(item.type) + "</span>"
    ];
    var byline = [];
    if (item.court) {
      byline.push("<span>审理法院：" + escapeHtml(item.court) + "</span>");
    }
    if (item.caseNo) {
      byline.push("<span>案号：" + escapeHtml(item.caseNo) + "</span>");
    }
    if (item.date) {
      byline.push("<span>" + escapeHtml(item.date) + "</span>");
    }

    return (
      '<article class="case-file">' +
        '<header class="case-head">' +
          '<span class="case-watermark" aria-hidden="true">' + pad2(item.no) + "</span>" +
          '<div class="case-head__top">' +
            '<p class="case-kicker">' + metaBits.join("") + '<span class="case-origin">' + escapeHtml(item.origin) + "</span></p>" +
          "</div>" +
          '<div class="case-head__grid">' +
            '<div class="case-head__main">' +
              '<h2 class="case-title">' + escapeHtml(item.title) + "</h2>" +
              '<p class="case-official">' + escapeHtml(item.officialTitle) + "</p>" +
            "</div>" +
            '<div class="case-verdict"><span>裁判结果</span><strong>' + escapeHtml(item.verdict) + "</strong></div>" +
          "</div>" +
          '<p class="case-deck">' + escapeHtml(item.deck) + "</p>" +
          (byline.length ? '<div class="case-byline">' + byline.join("") + "</div>" : "") +
          '<div class="case-tags" aria-label="案例标签">' + caseTagsMarkup(item) + "</div>" +
          caseKeywordsMarkup(item) +
        "</header>" +

        '<section class="case-section case-facts">' +
          '<div class="case-section__head"><h3>案例内容</h3></div>' +
          '<div class="case-prose">' + item.facts.map(function (paragraph) { return "<p>" + escapeHtml(paragraph) + "</p>"; }).join("") + "</div>" +
        "</section>" +

        '<section class="case-analysis" aria-labelledby="analysis-title">' +
          '<div class="analysis-head">' +
            '<span class="analysis-head__tag">四步法</span>' +
            '<h3 id="analysis-title">案例分析</h3>' +
          "</div>" +
          '<ol class="analysis-steps">' +
            '<li class="analysis-step">' +
              '<span class="analysis-step__no" aria-hidden="true">01</span>' +
              '<div class="analysis-step__body">' +
                "<h4>还原事实</h4>" +
                "<p>" + escapeHtml(item.analysis.facts) + "</p>" +
              "</div>" +
            "</li>" +
            '<li class="analysis-step">' +
              '<span class="analysis-step__no" aria-hidden="true">02</span>' +
              '<div class="analysis-step__body">' +
                "<h4>识别争点</h4>" +
                "<p>" + escapeHtml(item.analysis.issue) + "</p>" +
              "</div>" +
            "</li>" +
            '<li class="analysis-step">' +
              '<span class="analysis-step__no" aria-hidden="true">03</span>' +
              '<div class="analysis-step__body">' +
                "<h4>规则涵摄</h4>" +
                '<div class="rule-application">' +
                  '<div class="rule-row"><span class="rule-row__label">规则</span><p>' + escapeHtml(item.analysis.rule) + "</p></div>" +
                  '<div class="rule-row"><span class="rule-row__label">事实</span><p>' + escapeHtml(item.analysis.fact) + "</p></div>" +
                  '<div class="rule-row"><span class="rule-row__label">适用</span><p>' + escapeHtml(item.analysis.application) + "</p></div>" +
                "</div>" +
              "</div>" +
            "</li>" +
            '<li class="analysis-step">' +
              '<span class="analysis-step__no" aria-hidden="true">04</span>' +
              '<div class="analysis-step__body">' +
                "<h4>得出结论</h4>" +
                "<p>" + escapeHtml(item.analysis.conclusion) + "</p>" +
              "</div>" +
            "</li>" +
          "</ol>" +
          '<div class="analysis-check" aria-label="四步法自检提示">' +
            '<span class="analysis-check__label">自检</span>' +
            "<span>事实写全？</span><span>争点成问？</span><span>法条回事实？</span><span>结论可推？</span>" +
          "</div>" +
        "</section>" +

        '<section class="case-section case-laws" aria-labelledby="laws-title">' +
          '<div class="case-section__head"><h3 id="laws-title">法律条例</h3></div>' +
          '<div class="law-grid">' + item.laws.map(lawMarkup).join("") + "</div>" +
        "</section>" +

        '<section class="case-insights" aria-labelledby="insights-title">' +
          '<div class="insights-head"><h3 id="insights-title">个人启示</h3><span>给大学生的行动提示</span></div>' +
          '<ol class="insight-list">' +
            item.insights.map(function (insight) { return "<li>" + escapeHtml(insight) + "</li>"; }).join("") +
          "</ol>" +
        "</section>" +

        '<footer class="case-source">' +
          '<span class="case-source__label">来源</span>' +
          sourceMarkup(item) +
          (item.caseNo ? "<span>· " + escapeHtml(item.caseNo) + "</span>" : "") +
        "</footer>" +
      "</article>"
    );
  }

  function renderDetail() {
    var item = caseById(state.selectedId);
    if (!item) {
      els.detail.innerHTML =
        '<div class="cbs-sheet__empty">' +
          '<span class="empty-mark" aria-hidden="true">?</span>' +
          "<h2>这组筛选没有找到案例</h2>" +
          "<p>换一个更短的关键词，或者清除标签再试一次。你也可以直接点左侧的“全部”，回到完整案例目录。</p>" +
          '<button class="cbs-empty-action" type="button" data-clear-filters>清除全部筛选</button>' +
        "</div>";
      return;
    }
    els.detail.innerHTML = caseDetailMarkup(item);
    els.detail.classList.remove("is-switching");
    void els.detail.offsetWidth;
    els.detail.classList.add("is-switching");
  }

  function refresh(options) {
    var list = getFiltered();
    var currentExists = list.some(function (item) { return item.id === state.selectedId; });
    if (!currentExists) {
      state.selectedId = list.length ? list[0].id : null;
    }
    els.caseList.innerHTML = caseListMarkup(list);
    els.caseCount.textContent = list.length + " / " + CASES.length;
    $all("[data-case-total]").forEach(function (node) {
      node.textContent = String(CASES.length);
    });
    renderDetail();
    syncTagButtons();
    syncSearchChrome();
    maybeScrollToDetail(false);
    if (options && options.announce) {
      var suffix = state.query.trim() ? "，关键词“" + state.query.trim() + "”" : "";
      els.status.textContent = list.length
        ? "显示 " + list.length + " / " + CASES.length + " 个案例" + suffix + "。"
        : "没有找到匹配的案例" + suffix + "。";
    }
  }

  function selectCase(id) {
    if (!caseById(id)) {
      return;
    }
    state.selectedId = id;
    $all("[data-case-id]").forEach(function (button) {
      var active = button.getAttribute("data-case-id") === id;
      button.classList.toggle("is-active", active);
      if (active) {
        button.setAttribute("aria-current", "true");
      } else {
        button.removeAttribute("aria-current");
      }
    });
    renderDetail();
    maybeScrollToDetail(true);
    var item = caseById(id);
    els.status.textContent = "已打开案例：" + (item ? item.title : "");
  }

  function setTag(id) {
    if (id !== "all" && !tagMap[id]) {
      return;
    }
    if (id === "all") {
      state.tag = "all";
    } else {
      state.tag = state.tag === id ? "all" : id;
    }
    refresh({ announce: true });
  }

  function clearAllFilters() {
    state.tag = "all";
    state.query = "";
    els.search.value = "";
    refresh({ announce: true });
  }

  function clearSearch(options) {
    state.query = "";
    els.search.value = "";
    refresh({ announce: true });
    if (options && options.focus) {
      els.search.focus();
    }
  }

  function maybeScrollToDetail(forceStacked) {
    if (!els.detail) {
      return;
    }
    var header = $(".cbs-header");
    var headerHeight = header ? header.getBoundingClientRect().height : 0;
    var top = els.detail.getBoundingClientRect().top + window.scrollY;
    var target = Math.max(0, top - headerHeight - 14);
    var stacked = window.matchMedia && window.matchMedia("(max-width: 980px)").matches;
    var shouldMove = (forceStacked && stacked) || window.scrollY > target + 2;
    if (shouldMove) {
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: target, behavior: reduce ? "auto" : "smooth" });
    }
  }

  function bindEvents() {
    document.addEventListener("click", function (event) {
      var clear = event.target.closest("[data-clear-filters]");
      if (clear) {
        clearAllFilters();
        return;
      }
      var keyword = event.target.closest("[data-keyword]");
      if (keyword) {
        state.tag = "all";
        state.query = keyword.getAttribute("data-keyword");
        els.search.value = state.query;
        refresh({ announce: true });
        return;
      }
      var tag = event.target.closest("[data-tag]");
      if (tag) {
        setTag(tag.getAttribute("data-tag"));
        return;
      }
      var caseButton = event.target.closest("[data-case-id]");
      if (caseButton) {
        selectCase(caseButton.getAttribute("data-case-id"));
      }
    });

    els.search.addEventListener("input", function () {
      state.query = els.search.value;
      refresh({ announce: true });
    });

    els.searchClear.addEventListener("click", function () {
      clearSearch({ focus: true });
    });

    els.clearFilters.addEventListener("click", function () {
      clearAllFilters();
      els.search.focus();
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
    els.tagList = $("#tag-list");
    els.caseList = $("#case-list");
    els.detail = $("#case-detail");
    els.search = $("#case-search");
    els.searchClear = $("#case-search-clear");
    els.searchHint = $(".cbs-search__hint");
    els.clearFilters = $("#clear-filters");
    els.caseCount = $("#case-count");
    els.status = $("#case-status");

    renderTags();
    bindEvents();
    refresh();
  }

  init();
})();
