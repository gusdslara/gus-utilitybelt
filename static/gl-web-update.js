/*! gl-web-update.js — avisa quando o site/jogo ganhou versão nova e recarrega quando o usuário aceita.
 * Cópia oficial: apps-hub/web/gl-web-update.js (servida também em https://apps.gustavolara.pro/gl-web-update.js).
 *
 * Uso: <script src="/gl-web-update.js" defer></script>   (ou import "./gl-web-update.js" num bundle)
 * Opcional: <meta name="gl-version-url" content="/version.json">  (JSON com "version" ou "build")
 *
 * Como detecta: ao abrir, guarda a "assinatura" da página publicada (URLs dos scripts/CSS com hash do build;
 * sem eles, um hash do HTML). Ao voltar para a aba, ao reconectar e a cada 5 min busca de novo, sem cache.
 * Mudou = deploy novo: mostra "Nova versão disponível · Atualizar". Atualizar atualiza o service worker
 * (se houver) e recarrega. "×" esconde até a próxima versão. Nada recarrega sozinho no meio do uso.
 * window.glWebUpdate.check() força uma verificação; window.glWebUpdate.onUpdate = fn substitui o aviso.
 */
(function () {
  "use strict";
  if (typeof window === "undefined" || window.glWebUpdate) return;
  if (!/^https?:$/.test(location.protocol)) {
    window.glWebUpdate = { check: function () {} };
    return;
  }
  var EVERY = 5 * 60 * 1000;
  // Sempre a mesma URL (a da abertura): num SPA, cada rota pré-renderizada tem preloads próprios.
  var PAGE = location.pathname;
  var baseline = null;
  var dismissed = null;
  var busy = false;
  var bar = null;

  var lang = (navigator.language || "en").slice(0, 2);
  var T = {
    pt: ["Nova versão disponível", "Atualizar", "Fechar"],
    es: ["Nueva versión disponible", "Actualizar", "Cerrar"],
    en: ["New version available", "Update", "Close"],
  }[lang] || ["New version available", "Update", "Close"];

  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36);
  }

  function bust(url) {
    return url + (url.indexOf("?") < 0 ? "?" : "&") + "_glv=" + Date.now();
  }

  function signature() {
    var meta = document.querySelector('meta[name="gl-version-url"]');
    if (meta && meta.content) {
      return fetch(bust(meta.content), { cache: "no-store" }).then(function (r) {
        if (!r.ok) return null;
        return r.json().then(function (j) { return String(j.build || j.version || JSON.stringify(j)); });
      });
    }
    return fetch(bust(PAGE), { cache: "no-store", credentials: "same-origin" }).then(function (r) {
      if (!r.ok) return null;
      return r.text().then(function (html) {
        // Só os assets do build (estáveis entre requisições; mudam a cada deploy).
        var assets = html.match(/<(?:script|link)\b[^>]*(?:src|href)=["'][^"']+\.(?:m?js|css)(?:\?[^"']*)?["']/gi);
        return assets && assets.length ? hash(assets.join("|")) : hash(html);
      });
    });
  }

  function check() {
    if (busy || !navigator.onLine) return;
    busy = true;
    signature()
      .then(function (sig) {
        if (!sig) return;
        if (baseline === null) baseline = sig;
        else if (sig !== baseline && sig !== dismissed) found(sig);
      })
      .catch(function () {})
      .then(function () { busy = false; });
  }

  function found(sig) {
    if (typeof window.glWebUpdate.onUpdate === "function") return window.glWebUpdate.onUpdate(apply);
    show(sig);
  }

  /** Espera o service worker novo terminar de instalar (máx. 10 s) e pede para ele assumir. */
  function activate(r) {
    return new Promise(function (done) {
      var sw = r.installing || r.waiting;
      if (!sw) return done();
      var finish = function () {
        if (r.waiting) r.waiting.postMessage({ type: "SKIP_WAITING" });
        done();
      };
      if (sw.state === "installed") return finish();
      var t = setTimeout(finish, 10000);
      sw.addEventListener("statechange", function () {
        if (sw.state === "installed" || sw.state === "activated" || sw.state === "redundant") {
          clearTimeout(t);
          finish();
        }
      });
    });
  }

  function apply() {
    var reloaded = false;
    var go = function () {
      if (reloaded) return;
      reloaded = true;
      location.reload();
    };
    if (!("serviceWorker" in navigator)) return go();
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.getRegistrations().then(function (regs) {
      return Promise.all(regs.map(function (r) {
        return r.update().then(function () { return activate(r); }).catch(function () {});
      }));
    }).then(function () {
      // Com controller, espera o SW novo assumir (controllerchange); se não vier em 3 s, recarrega mesmo assim.
      if (!hadController) return go();
      navigator.serviceWorker.addEventListener("controllerchange", go);
      setTimeout(go, 3000);
    }, go);
  }

  function show(sig) {
    if (bar) return;
    var css =
      ".glwu{position:fixed;left:50%;bottom:max(16px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483647;" +
      "display:flex;align-items:center;gap:8px;padding:8px 8px 8px 16px;border-radius:999px;background:#111;color:#fff;" +
      "font:500 14px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35);" +
      "animation:glwu-in .25s ease-out;max-width:calc(100vw - 24px)}" +
      ".glwu button{font:inherit;border:0;cursor:pointer;border-radius:999px;min-height:36px}" +
      ".glwu .glwu-go{background:#fff;color:#111;padding:0 14px;font-weight:600}" +
      ".glwu .glwu-x{background:transparent;color:#bbb;width:36px;font-size:18px}" +
      ".glwu button:focus-visible{outline:2px solid #6cf;outline-offset:2px}" +
      "@keyframes glwu-in{from{opacity:0;transform:translate(-50%,8px)}}" +
      "@media (prefers-reduced-motion:reduce){.glwu{animation:none}}" +
      "@media (prefers-color-scheme:light){.glwu{background:#fff;color:#111}.glwu .glwu-go{background:#111;color:#fff}.glwu .glwu-x{color:#666}}";
    var st = document.createElement("style");
    st.textContent = css;
    document.head.appendChild(st);
    bar = document.createElement("div");
    bar.className = "glwu";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-live", "polite");
    var label = document.createElement("span");
    label.textContent = T[0];
    var go = document.createElement("button");
    go.className = "glwu-go";
    go.type = "button";
    go.textContent = T[1];
    go.onclick = apply;
    var x = document.createElement("button");
    x.className = "glwu-x";
    x.type = "button";
    x.setAttribute("aria-label", T[2]);
    x.textContent = "×";
    x.onclick = function () {
      dismissed = sig;
      bar.remove();
      bar = null;
    };
    bar.appendChild(label);
    bar.appendChild(go);
    bar.appendChild(x);
    document.body.appendChild(bar);
  }

  window.glWebUpdate = { check: check, onUpdate: null };
  var start = function () { setTimeout(check, 3000); };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") check(); });
  window.addEventListener("online", check);
  setInterval(function () { if (document.visibilityState === "visible") check(); }, EVERY);
})();
