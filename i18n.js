(function () {
  const LANG_STORAGE_KEY = "mathPhysicsLab.lang";
  const DEFAULT_LANG = "en";
  const locales = {};
  let currentLang = DEFAULT_LANG;

  function resolveKey(dict, key) {
    if (!dict || !key) return undefined;
    const parts = String(key).split(".");
    let cur = dict;
    for (let i = 0; i < parts.length; i++) {
      if (cur && typeof cur === "object" && Object.prototype.hasOwnProperty.call(cur, parts[i])) {
        cur = cur[parts[i]];
      } else {
        return undefined;
      }
    }
    return typeof cur === "string" ? cur : undefined;
  }

  function interpolate(template, vars) {
    if (!vars || typeof template !== "string") return template;
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) => {
      return Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== undefined
        ? String(vars[name])
        : match;
    });
  }

  function t(key, vars) {
    const activeDict = locales[currentLang];
    const fallbackDict = locales[DEFAULT_LANG];
    let val = resolveKey(activeDict, key);
    if (val === undefined) {
      val = resolveKey(fallbackDict, key);
    }
    if (val === undefined) {
      return key;
    }
    return interpolate(val, vars);
  }

  function registerLocale(code, dictionary) {
    if (!code || !dictionary) return;
    const norm = String(code).toLowerCase();
    locales[norm] = dictionary;
  }

  function getAvailableLocales() {
    return Object.keys(locales).map(code => {
      const meta = (locales[code] && locales[code].meta) || {};
      return {
        code,
        name: meta.name || code.toUpperCase(),
        nativeName: meta.nativeName || meta.name || code.toUpperCase()
      };
    });
  }

  function detectInitialLanguage() {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved && locales[saved]) return saved;
    } catch (_) {}

    if (typeof navigator !== "undefined") {
      const candidates = Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language || navigator.userLanguage || ""];
      for (let i = 0; i < candidates.length; i++) {
        const raw = String(candidates[i] || "").trim().toLowerCase();
        if (!raw) continue;
        if (locales[raw]) return raw;
        const base = raw.split("-")[0];
        if (locales[base]) return base;
      }
    }

    return locales[DEFAULT_LANG] ? DEFAULT_LANG : (Object.keys(locales)[0] || DEFAULT_LANG);
  }

  function applyDomTranslations(root) {
    if (typeof document === "undefined") return;
    const scope = root || document;

    scope.querySelectorAll("[data-i18n]").forEach(el => {
      el.textContent = t(el.dataset.i18n);
    });
    scope.querySelectorAll("[data-i18n-html]").forEach(el => {
      el.innerHTML = t(el.dataset.i18nHtml);
    });
    scope.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    });
    scope.querySelectorAll("[data-i18n-title]").forEach(el => {
      el.title = t(el.dataset.i18nTitle);
    });
    scope.querySelectorAll("[data-i18n-aria]").forEach(el => {
      el.setAttribute("aria-label", t(el.dataset.i18nAria));
    });
  }

  function setLanguage(code, options) {
    const norm = String(code || "").toLowerCase();
    const target = locales[norm]
      ? norm
      : (locales[DEFAULT_LANG] ? DEFAULT_LANG : (Object.keys(locales)[0] || DEFAULT_LANG));
    currentLang = target;

    if (!options || options.persist !== false) {
      try {
        localStorage.setItem(LANG_STORAGE_KEY, target);
      } catch (_) {}
    }

    if (typeof document !== "undefined") {
      document.documentElement.lang = target;
      const pageTitle = t("app.pageTitle");
      if (pageTitle && pageTitle !== "app.pageTitle") {
        document.title = pageTitle;
      }
      applyDomTranslations(document);
    }

    return currentLang;
  }

  function getLanguage() {
    return currentLang;
  }

  window.LabI18n = {
    LANG_STORAGE_KEY,
    DEFAULT_LANG,
    registerLocale,
    getAvailableLocales,
    detectInitialLanguage,
    setLanguage,
    getLanguage,
    applyDomTranslations,
    t
  };
  window.t = t;
})();
