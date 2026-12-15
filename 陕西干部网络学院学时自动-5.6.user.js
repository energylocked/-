// ==UserScript==
// @name         陕西干部网络学院学时自动
// @namespace    http://tampermonkey.net/
// @version      5.6
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(function() {
  const originalOpen = window.open;
  window.open = function(url) {
    return originalOpen.call(window, url, "_self");
  };

  let hasJump = false;
  let tipDom = null;
  let isClicking = false;
  let playCooldownUntil = 0;

  function createTipBox() {
    if (tipDom) return;
    tipDom = document.createElement("div");
    tipDom.style.position = "fixed";
    tipDom.style.zIndex = "999999";
    tipDom.style.top = "10px";
    tipDom.style.right = "10px";
    tipDom.style.background = "rgba(0,0,0,0.8)";
    tipDom.style.color = "#fff";
    tipDom.style.padding = "10px 14px";
    tipDom.style.borderRadius = "6px";
    tipDom.style.fontSize = "14px";
    document.body.appendChild(tipDom);
  }

  function getTime() {
    const bottom = document.querySelector(".videobottom");
    if (!bottom) return null;
    let qualify = null, studied = null;
    const walk = el => {
      if (el.nodeType === 3) {
        const text = el.textContent.trim();
        if (text === "合格时间:") {
          const next = el.nextElementSibling;
          if (next && next.tagName === "LABEL") qualify = Number(next.innerText.trim());
        }
        if (text === "已学时间:") {
          const next = el.nextElementSibling;
          if (next && next.tagName === "LABEL") studied = Number(next.innerText.trim());
        }
      }
      el.childNodes.forEach(walk);
    };
    walk(bottom);
    return { qualify, studied };
  }

  function getVideoEl() {
    return document.getElementById("dPlayerVideoMain");
  }

  // 完全复用你给脚本里的逻辑：.vvitem / .vvitemtitle.accc
  function getCurrentCourse() {
    const active = document.querySelector(".vvitemtitle.accc");
    if (!active) return null;
    const currentLi = active.closest(".vvitem");
    const list = Array.from(document.querySelectorAll(".vvitem"));
    const idx = list.indexOf(currentLi);
    return { idx, list };
  }

  function goNext() {
    const res = getCurrentCourse();
    if (!res) {
      tipDom.innerText = "❌找不到.vvitem目录";
      return false;
    }
    const { idx, list } = res;
    if (idx < 0 || idx >= list.length - 1) {
      tipDom.innerText = "✅已是本课程最后一课，返回课堂";
      return false;
    }
    const next = list[idx + 1];
    const title = next.querySelector(".vvitemtitle");
    (title || next).click();
    tipDom.innerText = "📖自动点击同课程下一课";
    hasJump = false;
    return true;
  }

  async function tryPlay() {
    const video = getVideoEl();
    if (!video) return false;

    if (video.readyState < 2 || !video.duration) {
      tipDom.innerText = "⏳缓冲加载中";
      return false;
    }
    if (!video.paused) {
      tipDom.innerText = "✅静音播放中";
      return true;
    }

    const now = Date.now();
    if (now < playCooldownUntil) {
      tipDom.innerText = `⌛冷却 ${Math.ceil((playCooldownUntil - now) / 1000)}s`;
      return false;
    }

    try {
      video.muted = true;
      await video.play();
      tipDom.innerText = "🔇静音播放成功";
      playCooldownUntil = Date.now() + 3000;
      return true;
    } catch (err) {
      tipDom.innerText = "❌播放被拦截，需要手动点一次";
      playCooldownUntil = Date.now() + 6000;
      return false;
    }
  }

  function forceSelfOpen(el) {
    if (el.tagName === "A") el.target = "_self";
  }

  function clickEnterStudy() {
    const btns = document.querySelectorAll(".btn");
    for (const b of btns) {
      if (b.innerText.trim() === "进入学习") {
        forceSelfOpen(b);
        b.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        tipDom.innerText = "📥进入学习";
        return true;
      }
    }
    return false;
  }

  function clickUnfinishedCourse() {
    if (isClicking) return false;
    const candidates = [];
    const allItems = document.querySelectorAll("div");
    for (const item of allItems) {
      const txt = item.textContent;
      const reg = txt.match(/进度\s*(\d+)%/);
      if (!reg) continue;
      const pct = Number(reg[1]);
      if (pct >= 100) continue;
      let targetBtn = null;
      if (pct === 0) {
        targetBtn = Array.from(item.querySelectorAll(".btn")).find(b => b.innerText.trim() === "开始学习");
      } else {
        targetBtn = Array.from(item.querySelectorAll(".btn")).find(b => b.innerText.trim() === "继续学习");
      }
      if (targetBtn) candidates.push({ pct, btn: targetBtn });
    }
    if (candidates.length === 0) {
      tipDom.innerText = "ℹ️暂无剩余课程";
      return false;
    }
    candidates.sort((a, b) => b.pct - a.pct);
    const target = candidates[0];
    tipDom.innerText = `🎯选中课程：${target.pct}%`;
    isClicking = true;
    setTimeout(() => {
      forceSelfOpen(target.btn);
      target.btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      setTimeout(() => { isClicking = false; }, 8000);
    }, 300);
    return true;
  }

  function backToClassroom() {
    tipDom.innerText = "🔍本课程全部小节完成，返回学习课堂";
    const links = document.querySelectorAll("a");
    for (const a of links) {
      if (a.innerText.trim() === "学习课堂") {
        forceSelfOpen(a);
        a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        return true;
      }
    }
    tipDom.innerText = "❌找不到学习课堂链接";
    return false;
  }

  function runWatch() {
    createTipBox();
    // DOM变动自动重置标记，复制自你给的脚本
    const ob = new MutationObserver(() => {
      hasJump = false;
    });
    ob.observe(document.body, { childList: true, subtree: true });

    setInterval(async () => {
      if (clickEnterStudy()) return;

      const video = getVideoEl();
      if (video) {
        await tryPlay();
        const t = getTime();
        if (t && t.qualify !== null && t.studied !== null) {
          tipDom.innerText += ` | 已学：${t.studied}｜合格：${t.qualify}`;
          if (!hasJump && t.studied >= t.qualify) {
            hasJump = true;
            const ok = goNext();
            if (!ok) {
              setTimeout(backToClassroom, 800);
            }
          }
        }
        return;
      }
      clickUnfinishedCourse();
    }, 1500);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", runWatch);
  } else {
    runWatch();
  }
})();
