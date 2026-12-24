(() => {
  "use strict";
  const root = document.documentElement;
  const url = new URL(location.href);
  const explicit = url.searchParams.get("lang");
  let lang = "zh";
  try {
    if (localStorage.getItem("language") === "en") lang = "en";
  } catch {}
  if (["en", "zh"].includes(explicit)) lang = explicit;
  root.lang = lang === "en" ? "en" : "zh-CN";
  root.classList.add("js");

  document.addEventListener("DOMContentLoaded", () => {
    const qs = s => document.querySelector(s);
    const all = s => document.querySelectorAll(s);
    const text = (zh, en) => lang === "en" ? en : zh;
    const language = qs(".language");
    const isLife = Boolean(qs(".pastimes"));

    function localize() {
      root.lang = text("zh-CN", "en");
      document.title = isLife
        ? text("生活 · 陈凯伟", "Life · Kaiwei Chen")
        : text("陈凯伟 | 浙江大学", "Kaiwei Chen | Zhejiang University");
      const target = new URL(location.href);
      target.searchParams.set("lang", text("en", "zh"));
      language.href = target.href;
      language.hreflang = text("en", "zh");
      for (const link of all("[data-local]")) {
        const path = link.getAttribute("href").split("?")[0];
        link.setAttribute("href", path + "?lang=" + lang);
      }
      try {
        localStorage.setItem("language", lang);
      } catch {}
    }
    localize();
    language.addEventListener("click", e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      if (location.protocol === "file:") {
        location.assign(language.href);
        return;
      }
      history.replaceState(null, "", language.href);
      lang = text("en", "zh");
      localize();
    });

    if (isLife) {
      const controls = all("[data-pick]");
      const notes = all(".notes p");
      function select(topic) {
        if (![...notes].some(p => p.id === topic)) topic = "camera";
        for (const el of controls) {
          const selected = el.dataset.pick === topic;
          if (el.tagName === "A") {
            if (selected) el.setAttribute("aria-current", "true");
            else el.removeAttribute("aria-current");
          } else {
            el.setAttribute("aria-pressed", String(selected));
          }
        }
        for (const p of notes) p.hidden = p.id !== topic;
      }
      for (const control of controls) {
        control.addEventListener("click", e => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          const topic = control.dataset.pick;
          select(topic);
          history.replaceState(null, "", "#" + topic);
          localize();
        });
      }
      select(location.hash.slice(1));
      window.addEventListener("hashchange", () => select(location.hash.slice(1)));
      return;
    }

    const modal = qs("dialog");
    const zoom = qs(".original");
    const citation = qs(".citation");
    const message = qs("[role=status]");
    const code = qs("pre");
    function openModal(title, figure) {
      modal.classList.toggle("is-figure", figure);
      zoom.hidden = !figure;
      citation.hidden = figure;
      qs("#popup-title").textContent = title;
      message.textContent = "";
      modal.showModal();
    }
    for (const a of all("[data-figure]")) {
      a.addEventListener("click", e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !modal.showModal) return;
        e.preventDefault();
        zoom.href = a.href;
        const image = zoom.querySelector("img");
        image.alt = a.querySelector("img").alt;
        image.src = a.href;
        openModal(a.dataset.figure + text(" · 图 1", " · Figure 1"), true);
      });
    }
    for (const button of all("[data-cite]")) {
      button.addEventListener("click", () => {
        const id = button.dataset.cite;
        code.textContent = document.getElementById("ref-" + id).content.textContent;
        openModal(id + " · BibTeX", false);
      });
    }
    qs(".close").addEventListener("click", () => modal.close());
    modal.addEventListener("click", e => {
      if (e.target !== modal) return;
      const r = modal.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
    });
    qs(".copy").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code.textContent);
        message.textContent = text("已复制", "Copied");
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        message.textContent = text("已选中，请手动复制", "Selected for manual copying");
      }
    });
  });
})();
