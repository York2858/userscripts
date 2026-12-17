// ==UserScript==
// @name         番号搜索与纸鸢批量磁力
// @namespace    local.jav-kiteyuan-batch
// @version      1.3.2
// @updateURL    https://york2858.github.io/userscripts/JAV-Kiteyuan-Batch.user.js
// @downloadURL  https://york2858.github.io/userscripts/JAV-Kiteyuan-Batch.user.js
// @description  从 JavTrailers 和 SupJav 传入单个或多个番号到 Reex，也可批量查询纸鸢并复制磁力或打开手机云下载。
// @match        https://javtrailers.com/*
// @match        https://www.javtrailers.com/*
// @match        https://supjav.com/*
// @match        https://www.supjav.com/*
// @match        https://magnet.kiteyuan.info/*
// @match        https://sehuatang.org/search.php*
// @match        https://*.sehuatang.org/search.php*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(() => {
    'use strict';

    if (window.top !== window.self) return;

    const KITE = 'https://magnet.kiteyuan.info';
    const FORUM = 'https://sehuatang.org';
    const BATCH_HASH = '#jmk-batch=';
    const FORUM_HASH = '#jmk-code=';
    const SELECTION_KEY = 'jmk-selected-codes';
    const TOOLBAR_KEY = 'jmk-toolbar-open';
    const EYE_POSITION_KEY = 'jmk-eye-position';
    const CODE_SEPARATOR = '[.\\s_-]';
    const CODE_PATTERN = new RegExp(
        `(^|[^A-Z0-9])((?:FC2${CODE_SEPARATOR}*PPV|[A-Z][A-Z0-9]{1,11}|[0-9][A-Z][A-Z0-9]{1,10})${CODE_SEPARATOR}+\\d{2,9}(?:[-_]\\d{2,6})?)(?![A-Z0-9])`,
        'g',
    );
    const SOURCE_HOST = location.hostname.replace(/^www\./, '');

    function element(tag, text = '', className = '') {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function button(label, action) {
        const node = element('button', label);
        node.type = 'button';
        node.addEventListener('click', action);
        return node;
    }

    function link(label, href, newTab = true) {
        const node = element('a', label);
        node.href = href;
        if (newTab) {
            node.target = '_blank';
            node.rel = 'noopener noreferrer';
        }
        return node;
    }

    function statusLine() {
        const node = element('p', '', 'jmk-status');
        node.setAttribute('role', 'status');
        return node;
    }

    function addStyle() {
        if (document.getElementById('jmk-style')) return;
        const style = element('style');
        style.id = 'jmk-style';
        style.textContent = `
            .jmk-ui {color-scheme:dark;color:#eff4fb;background:#172130;font:14px/1.4 system-ui,sans-serif;
                text-align:left;box-sizing:border-box;letter-spacing:normal;text-transform:none}
            .jmk-ui a,.jmk-ui button {display:inline-flex;align-items:center;justify-content:center;
                min-height:34px;margin:0;padding:4px 9px;border:1px solid #516682;border-radius:7px;background:#243850;
                color:#eff4fb;font:inherit;text-decoration:none;cursor:pointer;box-sizing:border-box;white-space:nowrap}
            .jmk-ui a:focus-visible,.jmk-ui button:focus-visible,.jmk-ui input:focus-visible {outline:2px solid #9fceff;outline-offset:2px}
            .jmk-ui button:disabled {opacity:.55;cursor:default}
            .jmk-ui a[aria-disabled=true] {opacity:.55;cursor:default}
            .jmk-ui input[type=checkbox] {flex:none;width:18px;height:18px;min-width:0;margin:0;padding:0;appearance:auto;accent-color:#8cc7ff;cursor:pointer}
            .jmk-ui[hidden],.jmk-ui [hidden] {display:none!important}
            .jmk-actions {display:flex;align-items:center;gap:6px;flex-wrap:wrap}
            .jmk-date-check {display:inline-flex;align-items:center;vertical-align:middle;margin-inline-start:6px;
                flex:none;color-scheme:dark;cursor:pointer}
            .jmk-date-check[hidden] {display:none!important}
            .jmk-date-check input {width:16px;height:16px;min-width:0;margin:0;padding:0;appearance:auto;accent-color:#8cc7ff;cursor:pointer}
            .jmk-batch-open .jmk-date-line {display:inline-flex!important;align-items:center!important;
                justify-content:flex-start!important;flex-flow:row nowrap!important;white-space:nowrap!important}
            .jmk-batch-open .jmk-date-line.jmk-date-line-block {display:flex!important}
            .jmk-supjav-date {display:inline-block;white-space:nowrap}
            .jmk-check-corner {position:absolute;inset:6px 6px auto auto;margin:0;padding:4px;border-radius:6px;
                background:rgba(23,33,48,.78);z-index:2}
            .jmk-code-trigger {cursor:pointer}
            .jmk-code-menu {position:fixed;display:flex;flex-wrap:wrap;gap:6px;padding:5px;z-index:2147483601;
                max-width:calc(100vw - 16px);border:1px solid #516682;border-radius:8px;box-shadow:0 4px 18px #0007}
            .jmk-eye.jmk-ui {position:fixed;right:max(12px,env(safe-area-inset-right));top:max(80px,env(safe-area-inset-top));z-index:2147483602;
                scroll-margin:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);
                display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:50%;
                background:#ff6b6b;color:white;cursor:grab;touch-action:none;user-select:none;box-shadow:0 4px 20px #ff6b6b4d}
            .jmk-eye.jmk-ui:active {cursor:grabbing}
            .jmk-eye.jmk-ui[aria-expanded=true] {background:#f7971e;box-shadow:0 4px 20px #f7971e4d}
            .jmk-eye svg {width:20px;height:20px;display:block}
            .jmk-float {position:fixed;z-index:2147483600;left:max(8px,env(safe-area-inset-left));
                right:max(8px,env(safe-area-inset-right));bottom:calc(8px + env(safe-area-inset-bottom));margin:auto;
                max-width:680px;border:1px solid #516682;border-radius:11px;padding:8px;box-shadow:0 4px 18px #0007}
            .jmk-notice {display:flex;align-items:center;justify-content:space-between;gap:8px;overflow-wrap:anywhere}
            .jmk-notice > span {min-width:0}
            .jmk-notice > button {flex:none}
            .jmk-source-toolbar {position:fixed;z-index:2147483600;top:calc(max(80px,env(safe-area-inset-top)) + 50px);
                right:max(12px,env(safe-area-inset-right));display:flex;flex-direction:column;align-items:center;
                gap:6px;padding:4px 0;max-height:calc(100vh - max(80px,env(safe-area-inset-top)) - 54px - env(safe-area-inset-bottom));
                max-height:calc(100dvh - max(80px,env(safe-area-inset-top)) - 54px - env(safe-area-inset-bottom));
                overflow-y:auto;overscroll-behavior-y:contain;background:transparent}
            .jmk-source-toolbar > * {flex:none}
            .jmk-source-toolbar > :is(button,a) {width:112px;min-width:112px;max-width:112px;min-height:0;
                padding:8px;margin:0;border:0;border-radius:10px;font-size:13px;font-weight:500;
                line-height:1.3;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
                color:#3d2a1a;background:linear-gradient(135deg,#f7971e,#ffd200);
                box-shadow:0 4px 15px rgba(0,0,0,.1);transition:all .3s ease}
            .jmk-source-toolbar > button.jmk-page-status {width:auto;max-width:calc(100vw - 16px);padding:8px 10px}
            .jmk-source-toolbar > :is(button,a):hover {transform:translateY(-2px);box-shadow:0 8px 30px rgba(247,151,30,.4)}
            .jmk-source-toolbar > :is(button,a):active {transform:scale(.96)}
            .jmk-source-toolbar > :is(button:disabled,a[aria-disabled=true]) {opacity:1;color:#65615b;
                background:#dedbd6;box-shadow:none;transform:none;transition:none;cursor:default}
            .jmk-source-toolbar > span[aria-live] {color:#3d2a1a;background:#fff8eb;padding:2px 8px;border-radius:10px;
                font-size:13px;font-weight:500;line-height:1.3;text-align:center;white-space:nowrap}
            @media (max-width:640px) {
                .jmk-source-toolbar {right:max(6px,env(safe-area-inset-right));gap:4px}
                .jmk-source-toolbar > :is(button,a) {width:102px;min-width:102px;max-width:102px;min-height:32px;
                    padding:6px;font-size:12px}
                .jmk-source-toolbar > button.jmk-page-status {width:auto;max-width:calc(100vw - 16px);padding:6px 8px}
                .jmk-source-toolbar > span[aria-live] {font-size:11px}
            }
            .jmk-status {margin:5px 0;overflow-wrap:anywhere}
            .jmk-results {top:max(8px,env(safe-area-inset-top));bottom:calc(12px + env(safe-area-inset-bottom));
                display:flex;flex-direction:column;overflow:auto;padding:12px;overscroll-behavior:contain}
            .jmk-results > * {flex:none}
            .jmk-results h2,.jmk-results h3 {margin:3px 0;color:inherit;font:600 16px/1.4 system-ui,sans-serif;overflow-wrap:anywhere}
            .jmk-group {padding:8px 0;border-top:1px solid #3a4b60;overflow-wrap:anywhere}
            .jmk-group > a {max-width:100%;white-space:normal;text-align:center;overflow-wrap:anywhere}
            .jmk-result {display:flex;align-items:center;gap:8px;min-width:0;padding:5px 0;cursor:pointer;overflow-wrap:anywhere}
            .jmk-match {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:5px;
                padding:5px 0;border-bottom:1px solid #2d3d51}
            .jmk-match-select {display:grid;grid-template-columns:18px minmax(0,1fr);align-items:center;gap:8px;min-width:0;cursor:pointer}
            .jmk-match-select > span {min-width:0}
            .jmk-match-title {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
            .jmk-match-open .jmk-match-title {-webkit-line-clamp:unset}
            .jmk-match-summary {display:block;margin-top:2px;color:#b7c6d9;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
            .jmk-results .jmk-match-toggle {min-height:36px;min-width:38px;padding:3px 5px;border:0;background:transparent;color:#a9d4ff;font-size:12px}
            .jmk-match-details {grid-column:1/-1;min-width:0;margin:4px 0 3px 26px;padding:5px 0;color:#d8e3f0;font-size:12px}
            .jmk-match-details dl {display:grid;grid-template-columns:max-content minmax(0,1fr);gap:3px 8px;margin:0 0 6px}
            .jmk-match-details dt {color:#aabbd1}
            .jmk-match-details dd {min-width:0;margin:0;overflow-wrap:anywhere;white-space:pre-wrap}
            .jmk-results .jmk-match-details a {min-height:28px;padding:2px 6px;color:#a9d4ff}
            .jmk-engines {margin:6px 0;border:1px solid #516682;border-radius:7px;padding:7px}
            .jmk-engines summary {cursor:pointer;overflow-wrap:anywhere}
            .jmk-engine-list {display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:0 7px;
                max-height:154px;overflow:auto;overscroll-behavior:contain}
            .jmk-results textarea {width:100%;min-height:100px;padding:6px;border:1px solid #516682;border-radius:7px;color:#eff4fb;background:#0e1927;box-sizing:border-box}
        `;
        (document.head || document.documentElement).append(style);
    }

    function normalize(value) {
        return String(value || '').normalize('NFKC').replace(/[‐‑‒–—―−]/g, '-').replace(/\u200b/g, '').toUpperCase();
    }

    function codesIn(value) {
        return [...normalize(value).matchAll(CODE_PATTERN)].map((match) =>
            match[2].replace(/[.\s_-]+/g, '-'));
    }

    function singleCode(value) {
        const input = normalize(value).trim();
        const [code] = codesIn(input);
        return code && input.replace(/[.\s_-]+/g, '-') === code ? code : '';
    }

    function codeKey(code) {
        return code.replace(/(^|-)0+(?=\d)/g, '$1');
    }

    function titleMatches(title, code) {
        const parts = code.split('-').map((part) => /^\d+$/.test(part) ? `0*${Number(part)}` : part);
        const pattern = new RegExp(`(^|[^A-Z0-9])${parts.join(`${CODE_SEPARATOR}*`)}(?![A-Z0-9])`);
        return pattern.test(normalize(title));
    }

    function readList(value) {
        try {
            const items = JSON.parse(value || '[]');
            return Array.isArray(items) ? uniqueCodes(items.map(singleCode).filter(Boolean)) : [];
        } catch {
            return [];
        }
    }

    function getStore(key) {
        try { return sessionStorage.getItem(key); } catch { return null; }
    }

    function setStore(key, value) {
        try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* 当前页面仍可选择。 */ }
    }

    function kiteSearch(code) {
        const url = new URL('/search', KITE);
        url.searchParams.set('q', code);
        return url;
    }

    function uniqueCodes(codes) {
        const seen = new Map();
        for (const code of codes) {
            const key = codeKey(code);
            if (!seen.has(key)) seen.set(key, code);
        }
        return [...seen.values()];
    }

    function setSearchAction(action, href) {
        action.setAttribute('role', 'link');
        if (href) action.href = href;
        else action.removeAttribute('href');
        action.setAttribute('aria-disabled', String(!href));
        action.tabIndex = href ? 0 : -1;
    }

    function reexLink(codes) {
        const action = link('Reex 搜索', '', false);
        action.addEventListener('click', (event) => {
            if (!action.hasAttribute('href')) {
                event.preventDefault();
                if (action.dataset.overflow) window.alert('Reex 每批最多 100 个，请分批选择。');
            }
        });
        updateReexLink(action, codes);
        return action;
    }

    function updateReexLink(action, codes) {
        const terms = uniqueCodes(codes);
        action.dataset.overflow = terms.length > 100 ? '1' : '';
        action.textContent = action.dataset.overflow ? 'Reex 限 100 个' : 'Reex 搜索';
        action.title = action.dataset.overflow ? 'Reex 每批最多 100 个，请分批选择。' : '';
        setSearchAction(action, terms.length && !action.dataset.overflow
            ? 'reexlite://search?' + terms.map((term) => 'q=' + encodeURIComponent(term)).join('&')
            : '');
    }

    function forumSearch(code) {
        return `${FORUM}/search.php?mod=forum${FORUM_HASH}${encodeURIComponent(code)}`;
    }

    function hashValue(prefix) {
        if (!location.hash.startsWith(prefix)) return '';
        try { return decodeURIComponent(location.hash.slice(prefix.length)); } catch { return ''; }
    }

    function urlPath(anchor) {
        try {
            const url = new URL(anchor.href);
            return url.hostname.replace(/^www\./, '') === SOURCE_HOST ? decodeURIComponent(url.pathname) : '';
        } catch { return ''; }
    }

    function currentPath() {
        try { return decodeURIComponent(location.pathname); } catch { return location.pathname; }
    }

    function isDetailPath(path) {
        return SOURCE_HOST === 'javtrailers.com' ? /^\/video\/[^/]+\/?$/i.test(path)
            : /^\/(?:[a-z]{2}\/)?\d{3,}(?:[-_].+)?\.html\/?$/i.test(path);
    }

    const CARD_SELECTOR = 'article,.video,.video-item,.post,.card,.card-body,li';
    const PAGER_SELECTOR = '.pagination,.pager,.wp-pagenavi,.page-navi,.nav-links,.pages,nav[aria-label*="pagination" i]';

    function nextPage(doc) {
        const current = new URL(doc.baseURI);
        const pageNumber = (url) => {
            const raw = url.searchParams.get('page') || url.searchParams.get('paged')
                || url.pathname.match(/\/page\/(\d+)\/?$/)?.[1];
            const parsed = Number(raw);
            return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
        };
        const number = pageNumber(current) + 1;
        let numbered;
        let numberedInPager = false;
        for (const anchor of doc.querySelectorAll('a[href],link[rel~="next"][href]')) {
            const text = anchor.textContent.trim();
            const label = (anchor.getAttribute('aria-label') || anchor.title || text).trim();
            const explicit = anchor.matches('[rel~="next"],.next,.nextpostslink,.next a')
                || /^(?:next(?: page)?|下一[页頁]|下页|次へ|›|→|>)$/i.test(label);
            if (!explicit && (text !== String(number) || anchor.closest('aside'))) continue;
            if (anchor.closest('.jmk-ui,.disabled,[aria-disabled="true"]')) continue;
            const url = resultUrl(anchor.getAttribute('href'), current);
            if (!url) continue;
            const target = new URL(url);
            target.hash = '';
            if (target.origin !== location.origin || isDetailPath(target.pathname)
                || (target.pathname === current.pathname && target.search === current.search)) continue;
            if (explicit) return target.href;
            if (pageNumber(target) === number) {
                const inPager = Boolean(anchor.closest(PAGER_SELECTOR));
                if (inPager || !numberedInPager) {
                    numbered = target.href;
                    numberedInPager = inPager;
                }
            }
        }
        return numbered;
    }

    // 取同一列表下的整张卡片，保留网格外层，并合并封面和标题指向的同一详情页。
    function listCards(doc, sample) {
        const paths = new Map();
        for (const anchor of doc.querySelectorAll('a[href]')) {
            const path = urlPath(anchor);
            if (!isDetailPath(path) || anchor.closest('.jmk-ui,aside,nav')) continue;
            for (let node = anchor; node && node !== doc.documentElement; node = node.parentElement) {
                if (paths.get(node) === '') break;
                paths.set(node, paths.has(node) && paths.get(node) !== path ? '' : path);
            }
        }
        const groups = new Map();
        const matches = new Map();
        let best = new Map();
        const sampleClasses = sample ? [...sample.classList].filter((name) => !name.startsWith('jmk-')) : [];
        for (const [node, path] of paths) {
            if (!path) continue;
            const parent = node.parentElement;
            if (sample && parent && sample.parentElement && node.tagName === sample.tagName
                && parent.tagName === sample.parentElement.tagName
                && sampleClasses.every((name) => node.classList.contains(name))) matches.set(path, node);
            if (paths.get(parent) !== '') continue;
            if (!groups.has(parent)) groups.set(parent, new Map());
            const cards = groups.get(parent);
            cards.set(path, node);
            if (cards.size >= best.size) best = cards;
        }
        // 末页可能只剩一项，优先沿用前一页的卡片结构，避免取到推荐区。
        if (matches.size && ![...best.keys()].some((path) => matches.has(path))) return matches;
        if (!best.size && paths.size) {
            const [anchor, path] = paths.entries().next().value;
            best.set(path, anchor.closest(CARD_SELECTOR) || anchor);
        }
        return best;
    }

    function preparePage(doc, url) {
        doc.querySelectorAll('base,script,iframe,object,embed').forEach((node) => node.remove());
        const base = doc.createElement('base');
        base.href = url;
        doc.head.prepend(base);
        for (const node of doc.body.querySelectorAll('*')) {
            for (const attr of [...node.attributes]) {
                if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
            }
            if (node.matches('a[href]')) {
                const href = resultUrl(node.getAttribute('href'), url);
                if (href) node.href = href;
                else node.removeAttribute('href');
            }
            if (node.matches('img')) {
                const lazy = node.dataset.src || node.dataset.original;
                const src = resultUrl(lazy || node.getAttribute('src'), url);
                if (src) {
                    node.src = src;
                    if (lazy && /^\s*data:/i.test(node.getAttribute('srcset') || '')) node.removeAttribute('srcset');
                }
                node.loading = 'lazy';
            }
        }
    }

    function fitSupjavCovers(previous, additions) {
        function cover(card) {
            for (const image of card.querySelectorAll('img')) {
                const anchor = image.closest('a[href]');
                if (anchor && isDetailPath(urlPath(anchor))) return image;
            }
            return card.querySelector('.thumb img,.thumbnail img,img[data-src],img[data-original]');
        }

        // 追加的卡片没有执行原站的图片加载事件。保留已有的等比样式，只修正会拉伸的封面。
        const sample = cover(previous);
        const fit = sample && getComputedStyle(sample).objectFit;
        const images = additions.map(cover).filter((image) => image && getComputedStyle(image).objectFit === 'fill');
        for (const image of images) image.style.objectFit = fit === 'cover' ? 'cover' : 'contain';
    }

    function codeFor(anchor, title) {
        if (SOURCE_HOST === 'javtrailers.com') {
            for (const part of anchor.querySelectorAll('span,p,div,strong,small,b,em')) {
                const exact = singleCode(part.textContent);
                if (exact) return exact;
            }
        }
        const values = [title?.textContent, anchor.getAttribute('title'), anchor.textContent,
            anchor.querySelector('img')?.getAttribute('alt')];
        const word = values.map((value) => codesIn(value)[0]).find(Boolean);
        if (word) return word;
        const path = urlPath(anchor);
        if (SOURCE_HOST === 'supjav.com') return codesIn(path.replace(/^\/(?:[a-z]{2}\/)?\d+[-_]/i, ''))[0] || '';
        const compact = path.match(/\/video\/([a-z]{2,12})(\d{3,8})\/?$/i);
        if (!compact) return '';
        const [, prefix, digits] = compact;
        return `${prefix.toUpperCase()}-${digits.replace(/^00(?=\d{3}$)/, '')}`;
    }

    function javCardTime(anchor, card) {
        const date = /^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}\s+[a-z]{3,9}\s+\d{4}|[a-z]{3,9}\s+\d{1,2},?\s+\d{4})$/i;
        const duration = /^\d{1,3}:\d{2}(?::\d{2})?$/;
        const parts = [...new Set([anchor, card].filter(Boolean).flatMap((root) =>
            [...root.querySelectorAll('time,[datetime],span,p,small,div')]))]
            .filter((part) => !part.closest('.jmk-ui') && part.getClientRects().length);
        return parts.find((part) => part.matches('time[datetime],time') ||
            (!part.childElementCount && date.test(part.textContent.trim())))
            || parts.find((part) => !part.childElementCount && duration.test(part.textContent.trim()));
    }

    function supjavCardTime(card) {
        const date = /(?:\d{4}\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}|\d{1,2}\s+[a-z]{3,9}\s+\d{4}|[a-z]{3,9}\s+\d{1,2},?\s+\d{4})/i;
        for (const part of card?.querySelectorAll('time,.post-date,.entry-date,.meta,.post-meta') || []) {
            if (part.closest('.jmk-ui') || !date.test(part.textContent) || !part.getClientRects().length) continue;
            const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
            for (let text = walker.nextNode(); text; text = walker.nextNode()) {
                const match = date.exec(text.data);
                if (!match || !text.parentElement.getClientRects().length) continue;
                const range = document.createRange();
                range.setStart(text, match.index);
                range.setEnd(text, match.index + match[0].length);
                const line = element('span', '', 'jmk-supjav-date');
                range.surroundContents(line);
                return line;
            }
        }
    }

    function bindEyeDrag(eye, toolbar) {
        const margin = 6;
        const gap = 6;
        let position;
        try {
            const saved = JSON.parse(localStorage.getItem(EYE_POSITION_KEY) || 'null');
            if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) position = saved;
        } catch { /* 首次使用默认位置。 */ }
        let drag;
        let frame = 0;
        let suppressClick = false;
        const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

        function place(left, top, metrics) {
            const { width, height, top: minTop, right: minRight, bottom: minBottom, left: minLeft,
                eyeWidth, eyeHeight, toolbarWidth, toolbarHeight } = metrics;
            const x = clamp(left, minLeft, width - eyeWidth - minRight);
            const y = clamp(top, minTop, height - eyeHeight - minBottom);
            eye.style.right = 'auto';
            eye.style.left = `${x}px`;
            eye.style.top = `${y}px`;
            if (toolbarWidth) {
                const below = y + eyeHeight + gap;
                const spaceBelow = height - minBottom - below;
                const spaceAbove = y - gap - minTop;
                const opensBelow = toolbarHeight <= spaceBelow || spaceBelow >= spaceAbove;
                const maxHeight = Math.max(0, opensBelow ? spaceBelow : spaceAbove);
                const panelTop = opensBelow ? below : y - gap - Math.min(toolbarHeight, maxHeight);
                toolbar.style.right = 'auto';
                toolbar.style.left = `${clamp(x + eyeWidth - toolbarWidth, minLeft, width - toolbarWidth - minRight)}px`;
                toolbar.style.top = `${panelTop}px`;
                toolbar.style.maxHeight = `${maxHeight}px`;
            }
            return { x, y };
        }

        function measure() {
            const style = getComputedStyle(eye);
            const inset = (side) => Math.max(margin, parseFloat(style[side]) || 0);
            const viewport = window.visualViewport;
            const height = viewport && Math.abs((viewport.scale || 1) - 1) < 0.01
                ? Math.min(innerHeight, viewport.height) : innerHeight;
            return {
                width: document.documentElement.clientWidth || innerWidth, height,
                top: inset('scrollMarginTop'), right: inset('scrollMarginRight'),
                bottom: inset('scrollMarginBottom'), left: inset('scrollMarginLeft'),
                eyeWidth: eye.offsetWidth, eyeHeight: eye.offsetHeight,
                toolbarWidth: toolbar.offsetWidth, toolbarHeight: toolbar.scrollHeight,
            };
        }

        function sync() {
            if (!position || eye.hidden || drag) return;
            const metrics = measure();
            place(position.x * (metrics.width - metrics.eyeWidth), position.y * (metrics.height - metrics.eyeHeight), metrics);
        }

        eye.addEventListener('pointerdown', (event) => {
            if (!event.isPrimary || event.button !== 0) return;
            suppressClick = false;
            const rect = eye.getBoundingClientRect();
            drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY,
                left: rect.left, top: rect.top, metrics: measure(), moved: false };
            try { eye.setPointerCapture(event.pointerId); } catch { /* 指针已释放。 */ }
        });
        eye.addEventListener('pointermove', (event) => {
            if (drag?.id !== event.pointerId) return;
            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;
            if (!drag.moved && Math.hypot(dx, dy) < 6) return;
            drag.moved = true;
            drag.x = drag.left + dx;
            drag.y = drag.top + dy;
            if (!frame) frame = requestAnimationFrame(() => {
                frame = 0;
                if (drag?.moved) place(drag.x, drag.y, drag.metrics);
            });
        });
        function end(event) {
            if (drag?.id !== event.pointerId) return;
            if (frame) cancelAnimationFrame(frame);
            frame = 0;
            if (drag.moved) {
                const left = event.type === 'pointerup' ? drag.left + event.clientX - drag.startX : drag.x;
                const top = event.type === 'pointerup' ? drag.top + event.clientY - drag.startY : drag.y;
                const metrics = measure();
                const { x, y } = place(left, top, metrics);
                position = { x: x / Math.max(1, metrics.width - metrics.eyeWidth),
                    y: y / Math.max(1, metrics.height - metrics.eyeHeight) };
                try { localStorage.setItem(EYE_POSITION_KEY, JSON.stringify(position)); } catch { /* 当前位置仍有效。 */ }
                suppressClick = true;
            }
            drag = undefined;
        }
        eye.addEventListener('pointerup', end);
        eye.addEventListener('pointercancel', end);
        eye.addEventListener('lostpointercapture', end);
        eye.addEventListener('click', (event) => {
            if (!suppressClick || event.detail === 0) return;
            suppressClick = false;
            event.preventDefault();
            event.stopImmediatePropagation();
        }, true);
        window.addEventListener('resize', sync, { passive: true });
        window.addEventListener('orientationchange', sync, { passive: true });
        window.visualViewport?.addEventListener('resize', sync, { passive: true });
        return sync;
    }

    function sourcePage() {
        addStyle();
        const selected = new Map(readList(getStore(SELECTION_KEY)).map((code) => [codeKey(code), code]));
        const bars = new Map();
        const isJav = SOURCE_HOST === 'javtrailers.com';
        let toolbarOpen = getStore(TOOLBAR_KEY) === 'true';
        let currentMenu;
        const toolbar = element('aside', '', 'jmk-ui jmk-source-toolbar');
        toolbar.id = 'jmk-source-toolbar';
        const eye = button('', () => {
            toolbarOpen = !toolbarOpen;
            setStore(TOOLBAR_KEY, toolbarOpen);
            updateToolbarVisibility();
        });
        eye.className = 'jmk-ui jmk-eye';
        eye.setAttribute('aria-controls', toolbar.id);
        const selectPage = button('全选本页', () => {
            for (const { code } of bars.values()) {
                const codeId = codeKey(code);
                if (!selected.has(codeId)) selected.set(codeId, code);
            }
            refreshSelection();
        });
        const clear = button('清空', () => {
            selected.clear();
            refreshSelection();
        });
        const forum = link('98 堂搜索', FORUM);
        const batch = link('纸鸢搜索', KITE);
        const reex = reexLink([]);
        const count = element('span');
        count.setAttribute('aria-live', 'polite');
        const pageStatus = button('', () => checkBottom(true));
        pageStatus.className = 'jmk-page-status';
        pageStatus.setAttribute('aria-live', 'polite');
        pageStatus.hidden = true;
        toolbar.append(count, selectPage, clear, forum, batch, reex, pageStatus);
        document.body.append(eye, toolbar);
        const syncEyePosition = bindEyeDrag(eye, toolbar);
        let paging;
        let hadSelection = false;

        function setPageStatus(text = '', disabled = false) {
            const changed = pageStatus.hidden === Boolean(text) || pageStatus.textContent !== text;
            pageStatus.hidden = !text;
            pageStatus.disabled = disabled;
            pageStatus.textContent = text;
            pageStatus.title = text;
            if (changed) syncEyePosition();
        }

        function checkBottom(retry = false) {
            if (!selected.size || isDetailPath(currentPath()) || paging?.request) return;
            const scroller = document.scrollingElement || document.documentElement;
            if (!retry && scroller.scrollHeight - innerHeight - scrollY > 80) {
                if (!pageStatus.hidden) setPageStatus();
                return;
            }
            if (!retry && !pageStatus.hidden) return;
            const startUrl = location.href.split('#')[0];
            if (!paging || paging.start !== startUrl || !paging.last.isConnected) {
                const next = nextPage(document);
                if (!next) return;
                const cards = listCards(document);
                const last = [...cards.values()].at(-1);
                if (!last) return;
                paging = { start: startUrl, last, next, seen: new Set(cards.keys()),
                    visited: new Set([startUrl]) };
            }
            if (paging.next && !paging.visited.has(paging.next)) appendPage(paging);
        }

        async function appendPage(state) {
            const controller = new AbortController();
            state.request = controller;
            const timeout = setTimeout(() => controller.abort(), 20000);
            setPageStatus('正在加载下一页…', true);
            try {
                const response = await fetch(state.next, { signal: controller.signal, mode: 'same-origin' });
                if (!response.ok) throw new Error('HTTP ' + response.status);
                const html = await response.text();
                if (state.request !== controller || !selected.size) return;
                if (controller.signal.aborted) throw new Error('加载超时');
                setPageStatus();
                const finalUrl = (response.url || state.next).split('#')[0];
                if (location.href.split('#')[0] !== state.start || !state.last.isConnected) {
                    if (paging === state) paging = undefined;
                    return;
                }
                if (finalUrl !== state.next && state.visited.has(finalUrl)) {
                    state.visited.add(state.next);
                    state.next = undefined;
                    return;
                }
                const doc = new DOMParser().parseFromString(html, 'text/html');
                preparePage(doc, response.url || state.next);
                const cards = listCards(doc, state.last);
                if (!cards.size) throw new Error('没有找到下一页的列表');
                const additions = [];
                for (const [path, card] of cards) {
                    if (state.seen.has(path)) continue;
                    state.seen.add(path);
                    additions.push(card);
                }
                state.visited.add(state.next);
                state.visited.add(finalUrl);
                state.next = nextPage(doc);
                if (additions.length) {
                    // 页脚可能被浏览器选作滚动锚点，避免追加后直接跳过新内容。
                    const top = scrollY + Math.min(0, state.last.getBoundingClientRect().bottom);
                    state.last.after(...additions);
                    if (!isJav) fitSupjavCovers(state.last, additions);
                    state.last = additions.at(-1);
                    if (scrollY !== top) window.scrollTo({ top, behavior: 'instant' });
                }
                const pager = document.querySelector(PAGER_SELECTOR);
                const updated = doc.querySelector(PAGER_SELECTOR);
                if (pager && !pager.contains(state.last)) {
                    if (updated) pager.replaceWith(updated);
                    else if (!state.next) pager.remove();
                }
            } catch (error) {
                if (state.request === controller) {
                    console.warn('[纸鸢] 加载下一页失败', error);
                    setPageStatus('重试加载下一页', false);
                }
            } finally {
                clearTimeout(timeout);
                if (state.request === controller) state.request = null;
            }
        }

        function updateToolbarVisibility() {
            const available = !!(bars.size || selected.size);
            eye.hidden = !available;
            toolbar.hidden = !available || !toolbarOpen;
            syncEyePosition();
            const showChecks = toolbarOpen || selected.size > 0;
            document.body.classList.toggle('jmk-batch-open', showChecks);
            for (const { toggleBatchControl } of bars.values()) toggleBatchControl(showChecks);
            eye.title = toolbarOpen ? '隐藏批量工具栏' : '显示批量工具栏';
            eye.setAttribute('aria-label', eye.title);
            if (eye.getAttribute('aria-expanded') === String(toolbarOpen)) return;
            eye.setAttribute('aria-expanded', String(toolbarOpen));
            const shape = toolbarOpen ? '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'
                : '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>';
            eye.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`;
        }

        function refreshSelection() {
            const changedList = paging && (paging.start !== location.href.split('#')[0] || !paging.last.isConnected);
            if (paging && (!selected.size || changedList)) {
                paging.request?.abort();
                paging.request = null;
                setPageStatus();
                if (changedList) paging = undefined;
            }
            if (selected.size && !hadSelection) checkBottom();
            hadSelection = !!selected.size;
            count.textContent = `已选 ${selected.size} 个`;
            clear.disabled = !selected.size;
            selectPage.disabled = !bars.size || [...bars.values()].every(({ code }) => selected.has(codeKey(code)));
            const codes = [...selected.values()];
            setSearchAction(forum, codes.length === 1 ? forumSearch(codes[0]) : '');
            const url = new URL(KITE);
            url.hash = `${BATCH_HASH}${encodeURIComponent(JSON.stringify(codes))}`;
            setSearchAction(batch, codes.length ? url.href : '');
            updateReexLink(reex, codes);
            updateToolbarVisibility();
            setStore(SELECTION_KEY, codes);
            for (const { code, checkbox } of bars.values()) checkbox.checked = selected.has(codeKey(code));
        }

        function bindJavSearch(anchor, title, code) {
            const menu = element('span');
            menu.setAttribute('role', 'group');
            menu.setAttribute('aria-label', `${code} 搜索目标`);
            menu.append(link('98堂', forumSearch(code)), link('纸鸢磁力', kiteSearch(code)), reexLink([code]));
            menu.hidden = true;
            const originalCode = [...anchor.querySelectorAll('span,p,div,strong,small,b,em')].reverse()
                .find((part) => singleCode(part.textContent) === code) || title || anchor;
            originalCode.setAttribute('aria-expanded', 'false');
            originalCode.classList.add('jmk-code-trigger');
            const addedTabIndex = !originalCode.matches('a,button,[tabindex]');
            if (addedTabIndex) originalCode.tabIndex = 0;
            menu.className = 'jmk-ui jmk-code-menu';
            menu.addEventListener('click', (event) => {
                event.stopPropagation();
                if (event.target.closest('a[href]')) currentMenu?.();
            });
            document.body.append(menu);

            function toggleMenu(event) {
                event.preventDefault();
                event.stopPropagation();
                const opening = menu.hidden;
                currentMenu?.();
                if (opening) {
                    menu.hidden = false;
                    originalCode.setAttribute('aria-expanded', 'true');
                    const rect = originalCode.getBoundingClientRect();
                    const viewWidth = document.documentElement.clientWidth || window.innerWidth;
                    const viewHeight = window.innerHeight;
                    menu.style.left = `${Math.max(8, Math.min(rect.left, viewWidth - menu.offsetWidth - 8))}px`;
                    const top = rect.bottom + menu.offsetHeight + 4 <= viewHeight - 8
                        ? rect.bottom + 4 : rect.top - menu.offsetHeight - 4;
                    menu.style.top = `${Math.max(8, Math.min(top, viewHeight - menu.offsetHeight - 8))}px`;
                    currentMenu = () => {
                        menu.hidden = true;
                        originalCode.setAttribute('aria-expanded', 'false');
                        currentMenu = undefined;
                    };
                }
            }
            function onKey(event) {
                if (event.key === 'Enter' || event.key === ' ') toggleMenu(event);
            }
            originalCode.addEventListener('click', toggleMenu);
            originalCode.addEventListener('keydown', onKey);
            return () => {
                if (!menu.hidden) currentMenu?.();
                originalCode.removeEventListener('click', toggleMenu);
                originalCode.removeEventListener('keydown', onKey);
                originalCode.classList.remove('jmk-code-trigger');
                originalCode.removeAttribute('aria-expanded');
                if (addedTabIndex) originalCode.removeAttribute('tabindex');
                menu.remove();
            };
        }

        function mount(anchor, title, card, code, key) {
            const bar = element('span', '', 'jmk-date-check');
            const checkbox = element('input');
            checkbox.type = 'checkbox';
            checkbox.setAttribute('aria-label', `选中 ${code}`);
            checkbox.addEventListener('change', () => {
                const codeId = codeKey(code);
                if (checkbox.checked) selected.set(codeId, code);
                else selected.delete(codeId);
                refreshSelection();
            });
            bar.append(checkbox);
            bar.addEventListener('click', (event) => {
                event.stopPropagation();
                currentMenu?.();
                if (event.target === bar) {
                    event.preventDefault();
                    checkbox.click();
                }
            });
            const time = isJav ? javCardTime(anchor, card) : supjavCardTime(card);
            const placement = time || card || anchor;
            let restorePosition;
            if (time) {
                if (isJav) {
                    const inline = getComputedStyle(time).display.startsWith('inline');
                    time.classList.add('jmk-date-line');
                    time.classList.toggle('jmk-date-line-block', !inline);
                }
                time.append(bar);
            } else {
                if (getComputedStyle(placement).position === 'static') {
                    restorePosition = placement.style.position;
                    placement.style.position = 'relative';
                }
                bar.classList.add('jmk-check-corner');
                placement.append(bar);
            }

            const unbindSearch = isJav ? bindJavSearch(anchor, title, code) : undefined;
            bars.set(key, {
                code, checkbox, bar, anchor: placement,
                toggleBatchControl(visible) { bar.hidden = !visible; },
                remove() {
                    unbindSearch?.();
                    bar.remove();
                    if (isJav) time?.classList.remove('jmk-date-line', 'jmk-date-line-block');
                    else if (time) time.replaceWith(...time.childNodes);
                    if (restorePosition !== undefined && placement.style.position === 'relative') placement.style.position = restorePosition;
                },
            });
        }

        function scan() {
            for (const [key, entry] of bars) {
                if (entry.anchor.isConnected && entry.bar.isConnected) continue;
                entry.remove();
                bars.delete(key);
            }
            const pending = new Map();
            for (const anchor of document.querySelectorAll('a[href]')) {
                const path = urlPath(anchor);
                if (!isDetailPath(path) || anchor.closest('.jmk-ui')) continue;
                const card = anchor.closest(CARD_SELECTOR);
                const heading = anchor.closest('h2,h3,h4,.title,.video-title,.entry-title')
                    || anchor.querySelector('h2,h3,h4,.title,.video-title,.entry-title')
                    || card?.querySelector('h2,h3,h4,.video-title,.entry-title');
                const code = codeFor(anchor, heading);
                if (!code) continue;
                const strength = heading ? 3 : anchor.textContent.trim() ? 2 : 1;
                if ((pending.get(path)?.strength || 0) < strength) {
                    pending.set(path, { anchor, heading, card, code, strength });
                }
            }
            for (const [path, entry] of pending) {
                if (bars.get(path)?.code === entry.code) continue;
                bars.get(path)?.remove();
                mount(entry.anchor, entry.heading, entry.card, entry.code, path);
            }

            // 详情页可能只有标题，没有链接回当前页面。
            const detailPath = currentPath();
            const detailTitle = document.querySelector('main h1,.entry-title,h1');
            const detailCode = isDetailPath(detailPath) && (codesIn(detailTitle?.textContent)[0] || codesIn(document.title)[0]);
            if (detailTitle && detailCode && !bars.has(detailPath)) mount(detailTitle, detailTitle, detailTitle.parentElement, detailCode, detailPath);
            refreshSelection();
        }

        let timer;
        new MutationObserver((records) => {
            if (records.every(({ target }) => target.parentElement?.closest('.jmk-ui') || target.closest?.('.jmk-ui'))) return;
            clearTimeout(timer);
            timer = setTimeout(scan, 160);
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
        document.addEventListener('click', () => currentMenu?.());
        window.addEventListener('scroll', () => {
            currentMenu?.();
            checkBottom();
        }, { passive: true });
        window.addEventListener('resize', () => currentMenu?.(), { passive: true });
        window.addEventListener('pageshow', (event) => {
            if (!event.persisted) return;
            selected.clear();
            for (const code of readList(getStore(SELECTION_KEY))) selected.set(codeKey(code), code);
            toolbarOpen = getStore(TOOLBAR_KEY) === 'true';
            hadSelection = !!selected.size;
            refreshSelection();
        });
        document.addEventListener('keydown', (event) => { if (event.key === 'Escape') currentMenu?.(); });
        scan();
    }

    function submitForumSearch() {
        const code = singleCode(hashValue(FORUM_HASH));
        if (!code) return;
        const candidates = [];
        for (const candidate of document.forms) {
            const input = candidate.querySelector('input[name="srchtxt"],textarea[name="srchtxt"]');
            if (!input) continue;
            let action;
            try { action = new URL(candidate.getAttribute('action') || '', location.href); } catch { continue; }
            if (action.origin !== location.origin || action.pathname !== '/search.php') continue;
            const submit = candidate.querySelector('button[name="searchsubmit"],input[type="submit"][name="searchsubmit"]');
            const score = (submit ? 2 : 0) + (action.searchParams.get('mod') === 'forum' ? 1 : 0);
            candidates.push({ form: candidate, input, submit, score });
        }
        candidates.sort((a, b) => b.score - a.score);
        const target = candidates[0];
        if (!target) {
            addStyle();
            const notice = element('aside', '', 'jmk-ui jmk-float jmk-notice');
            notice.setAttribute('role', 'status');
            notice.append(element('span', `请登录 98堂后，用站内搜索查找 ${code}。`), button('关闭', () => notice.remove()));
            document.body.append(notice);
            return;
        }
        const { form, input, submit } = target;
        input.value = code;
        if (!form.querySelector('[name="searchsubmit"]')) {
            const marker = element('input');
            marker.type = 'hidden';
            marker.name = 'searchsubmit';
            marker.value = 'yes';
            form.append(marker);
        }
        try { history.replaceState(history.state, '', `${location.pathname}${location.search}`); } catch { /* 保持当前地址。 */ }
        if (form.requestSubmit) form.requestSubmit(submit || undefined);
        else if (submit) submit.click();
        else HTMLFormElement.prototype.submit.call(form);
    }

    function btihHex(value) {
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
        let buffer = 0;
        let bits = 0;
        let output = '';
        for (const character of value.toUpperCase()) {
            buffer = (buffer << 5) | alphabet.indexOf(character);
            bits += 5;
            if (bits < 8) continue;
            bits -= 8;
            output += ((buffer >> bits) & 255).toString(16).padStart(2, '0');
        }
        return output;
    }

    function magnetData(value) {
        const uri = String(value || '').trim().replace(/^magnet:/i, 'magnet:');
        if (!/^magnet:\?/i.test(uri) || /[\r\n\u0000]/.test(uri)) return null;
        const params = new URLSearchParams(uri.split('#')[0].slice(uri.indexOf('?') + 1));
        const topics = Array.from(params).filter(([name]) => name.toLowerCase() === 'xt').map(([, topic]) => topic);
        let v2;
        for (const topic of topics) {
            const btih = topic.match(/^urn:btih:([0-9a-f]{40}|[a-z2-7]{32})$/i)?.[1];
            if (btih) return { uri, key: btih.length === 32 ? btihHex(btih) : btih.toLowerCase() };
            v2 ||= topic.match(/^urn:btmh:(1220[0-9a-f]{64})$/i)?.[1]?.toLowerCase();
        }
        return v2 ? { uri, key: v2 } : null;
    }

    function batchMagnetFor115(links) {
        // 115 的 magnet: 协议会原样保留 %0A 而不解码；oof.disk://openurl/ 会 URL 解码一次，
        // 可将编码后的换行符还原为真实换行，把所有磁力链接逐行填入云下载输入框。
        if (!links.length) return '';
        const destination = `oof.disk://openurl/${encodeURIComponent(links.join('\n'))}`;
        return destination.length <= 256000 ? destination : '';
    }

    function wait(ms, signal) {
        return new Promise((resolve, reject) => {
            signal.throwIfAborted();
            const timer = setTimeout(() => {
                signal.removeEventListener('abort', abort);
                resolve();
            }, ms);
            function abort() {
                clearTimeout(timer);
                reject(signal.reason);
            }
            signal.addEventListener('abort', abort, { once: true });
        });
    }

    async function kiteClient() {
        const entry = document.querySelector('script[type="module"][src*="/assets/index-"]')?.src;
        if (!entry || new URL(entry).origin !== location.origin) throw new Error('纸鸢搜索组件尚未加载，请刷新后重试。');
        const response = await fetch(entry, { cache: 'force-cache' });
        if (!response.ok) throw new Error('无法读取纸鸢搜索组件，请刷新后重试。');
        const source = await response.text();
        const apiAsset = source.match(/(?:assets\/|\.\/)(api-[\w-]+\.js)/)?.[1];
        const enginesAsset = source.match(/(?:assets\/|\.\/)(engines-[\w-]+\.js)/)?.[1];
        if (!apiAsset || !enginesAsset) throw new Error('纸鸢搜索组件已变更，请先使用原站搜索。');
        const [apiModule, enginesModule] = await Promise.all([
            import(new URL(apiAsset, entry).href), import(new URL(enginesAsset, entry).href),
        ]);
        const api = Object.values(apiModule).find((item) => typeof item?.magnet?.searchLocal === 'function')?.magnet;
        const store = Object.values(enginesModule).find((item) => typeof item?.getEnabled === 'function');
        if (!api || !store) throw new Error('纸鸢搜索接口已变更，请先使用原站搜索。');
        const engines = [{ key: 'local_db', label: '快速搜索（纸鸢库）' }, ...store.getEnabled().filter(({ config }) =>
            config && !config.isExternalEngine && !config.externalLink)];
        return { api, engines };
    }

    function kiteResults(response) {
        const data = response?.data;
        const wrapped = data?.data;
        if (data?.error) throw new Error(String(data.error).slice(0, 160));
        return [data?.results, wrapped?.results, data?.list, wrapped?.list, data?.items, wrapped?.items,
            data?.raw_data?.results, wrapped?.raw_data?.results, data].find(Array.isArray) || [];
    }

    function resultText(...values) {
        for (const value of values) {
            if (typeof value === 'string' && value.trim()) return value.trim();
            if (typeof value === 'number' && Number.isFinite(value)) return String(value);
        }
        return '';
    }

    function resultUrl(value, base) {
        if (typeof value !== 'string' || !value.trim()) return '';
        try {
            const url = new URL(value, base);
            if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
        } catch { /* Incomplete source URL. */ }
        return '';
    }

    function resultMetadata(item, detail, engine) {
        const get = (...keys) => resultText(...keys.map((key) => item[key]), ...keys.map((key) => detail[key]));
        const base = resultUrl(engine.config?.engineUrl, KITE) || KITE;
        const source = [item, detail].flatMap((row) => [row.link, row.detailLink, row.detail_link, row.url, row.href])
            .map((value) => resultUrl(value, base)).find(Boolean);
        const tags = [item.tags, detail.tags].flatMap((value) => Array.isArray(value) ? value : [value])
            .map((tag) => resultText(tag, tag?.label, tag?.name, tag?.text)).filter(Boolean);
        return {
            engine: engine.label, source,
            size: get('size', 'file_size'), date: get('date', 'publish_date', 'publish_time'),
            searches: get('search_count'), tags: [...new Set(tags)].join('、'),
            description: get('description', 'summary'), category: get('category', 'resource_type'),
            files: get('file_count'), seeds: get('seeders', 'seeds'), peers: get('leechers', 'peers'),
            downloads: get('downloads', 'download_count', 'completed'),
            preview: resultUrl(get('preview_url', 'preview', 'cover', 'thumbnail'), source || base),
        };
    }

    async function searchEngine(api, engine, code, signal) {
        const options = { signal, timeout: 15000, silentToast: true };
        const query = { query: code, page: 1, sort_key: engine.config?.defaultSort || 'default' };
        const response = engine.config ? await api.search({ ...query, engine_config: engine.config }, options)
            : await api.searchLocal({ ...query, resource_types: [] }, options);
        const matches = [];
        let unresolved = 0;
        for (const item of kiteResults(response)) {
            signal.throwIfAborted();
            const name = String(item?.name ?? item?.title ?? item?.file_name ?? item?.text ?? '').trim();
            if (!name || !titleMatches(name, code)) continue;
            const source = item.link || item.detailLink || item.detail_link || item.url || item.href;
            let detail = {};
            let data = [item.magnet_url, item.magnet, item.magnet_link, item.magnetLink, item.magnetUrl, source].map(magnetData).find(Boolean);
            if (!data && engine.config && typeof source === 'string' && source) {
                try {
                    const response = await api.getDetail({ engineConfig: engine.config, link: source }, options);
                    detail = response?.data?.data ?? response?.data ?? {};
                    data = magnetData(detail.magnet_link || detail.magnet_url || detail.magnet || detail.magnetLink || detail.magnetUrl);
                } catch { signal.throwIfAborted(); }
            }
            if (data) matches.push({ ...data, name, metadata: resultMetadata(item, detail, engine) });
            else unresolved++;
        }
        return { matches, unresolved };
    }

    async function searchKite(api, engines, code, signal) {
        const results = await Promise.allSettled(engines.map((engine) => searchEngine(api, engine, code, signal)));
        signal.throwIfAborted();
        const matches = [];
        const errors = [];
        let unresolved = 0;
        results.forEach((result, index) => {
            if (result.status === 'fulfilled') {
                matches.push(...result.value.matches);
                unresolved += result.value.unresolved;
            } else {
                const status = result.reason?.response?.status;
                const message = status ? `HTTP ${status}` : result.reason?.message || '查询失败';
                errors.push(`${engines[index].label} · ${message}`);
            }
        });
        return { matches, unresolved, errors };
    }

    function copySync(value) {
        const active = document.activeElement;
        const textarea = element('textarea');
        textarea.value = value;
        textarea.readOnly = true;
        textarea.style.cssText = 'position:fixed;left:-10000px;top:0;font-size:16px';
        document.body.append(textarea);
        try {
            textarea.focus({ preventScroll: true });
            textarea.select();
            textarea.setSelectionRange(0, value.length);
            return document.execCommand('copy');
        } catch { return false; }
        finally {
            textarea.remove();
            active?.focus?.({ preventScroll: true });
        }
    }

    function batchPage(codes) {
        addStyle();
        const panel = element('section', '', 'jmk-ui jmk-float jmk-results');
        panel.setAttribute('aria-label', '纸鸢批量磁力');
        const status = statusLine();
        const selection = statusLine();
        const tools = element('div', '', 'jmk-actions');
        const enginePicker = element('details', '', 'jmk-engines');
        const engineSummary = element('summary', '搜索引擎');
        const engineList = element('div', '', 'jmk-engine-list');
        enginePicker.append(engineSummary, engineList);
        enginePicker.open = true;
        const results = element('div');
        const manual = element('textarea');
        manual.setAttribute('aria-label', '每行一条磁力链接');
        manual.readOnly = true;
        manual.hidden = true;
        const nativeLink = link('标准磁力入口', '#', false);
        nativeLink.hidden = true;
        const items = new Map();
        const chosen = new Set();
        const engineChecks = new Map();
        let selectIncoming = false;
        let client;
        let controller;
        const start = button('开始搜索', () => run());
        const stop = button('停止搜索', () => controller?.abort());
        const all = button('全选结果', () => select(true));
        const none = button('取消全选', () => select(false));
        const copy = button('复制磁力', () => copyChosen(false));
        const openApp = link('打开 115生活 App', '#', false);
        openApp.addEventListener('click', launch115App);
        function closePanel(clearHash = true) {
            controller?.abort();
            panel.remove();
            if (clearHash) {
                try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* 保持当前地址。 */ }
            }
        }
        const close = button('关闭', () => closePanel(true));
        tools.append(start, stop, reexLink(codes), all, none, copy, openApp, nativeLink, close);
        panel.append(element('h2', '纸鸢批量磁力'), status, enginePicker, tools, selection, manual, results);
        document.body.append(panel);

        function selectedEngines() {
            return client?.engines.filter(({ key }) => engineChecks.get(key)?.checked) || [];
        }

        function updateEngines() {
            const selected = selectedEngines();
            engineSummary.textContent = selected.length ? `搜索引擎（${selected.length}） · ${selected.map(({ label }) => label).join('、')}` : '搜索引擎 · 请至少勾选一个';
            start.disabled = !!controller || !selected.length;
            stop.disabled = !controller;
            for (const checkbox of engineChecks.values()) checkbox.disabled = !!controller;
        }

        function mountEngines() {
            const defaultEngine = client.engines.find(({ key, label, config }) =>
                [key, label, config?.engineUrl].some((value) => /\bsukebei\b/i.test(String(value || '').replace(/_/g, '-'))));
            for (const { key, label } of client.engines) {
                const row = element('label', '', 'jmk-result');
                const checkbox = element('input');
                checkbox.type = 'checkbox';
                checkbox.checked = key === defaultEngine?.key;
                checkbox.addEventListener('change', updateEngines);
                row.append(checkbox, element('span', label));
                engineList.append(row);
                engineChecks.set(key, checkbox);
            }
            status.textContent = defaultEngine ? `共 ${codes.length} 个番号，查询所选引擎的第一页。`
                : '当前纸鸢规则没有可用的 Sukebei，请启用该引擎或勾选其他引擎。';
            updateEngines();
        }

        function update() {
            all.disabled = !items.size || chosen.size === items.size;
            for (const control of [none, copy]) control.disabled = !chosen.size;
            setSearchAction(openApp, chosen.size ? '#' : '');
            manual.hidden = true;
            nativeLink.hidden = true;
            selection.textContent = `已选 ${chosen.size} / ${items.size} 条磁力，按哈希去重。`;
        }

        function select(checked) {
            selectIncoming = checked;
            chosen.clear();
            for (const [key, item] of items) {
                item.checkbox.checked = checked;
                if (checked) chosen.add(key);
            }
            update();
        }

        function chosenLinks() {
            return [...items].filter(([key]) => chosen.has(key)).map(([, item]) => item.uri);
        }

        function launch115App(event) {
            const links = chosenLinks();
            if (!event.isTrusted || !links.length) {
                event.preventDefault();
                return;
            }
            const destination = batchMagnetFor115(links);
            if (!destination) {
                event.preventDefault();
                void copyChosen(true);
                return;
            }
            openApp.href = destination;
            nativeLink.href = links[0];
            nativeLink.hidden = false;
            selection.textContent = links.length === 1 ? '已请求打开 115生活。'
                : `已请求打开 115生活（${links.length} 条，已按行分隔）。若 App 原添加窗口未关闭，请先返回后再点或使用「复制磁力」。`;
        }

        async function copyChosen(toApp) {
            const links = chosenLinks();
            if (!links.length) return;
            manual.hidden = true;
            const value = links.join('\n');
            let copied = copySync(value);
            if (copied && toApp) {
                selection.textContent = `已复制 ${links.length} 条，打开 App 后在云下载输入框中全选并粘贴。`;
                nativeLink.href = links[0];
                nativeLink.hidden = false;
                window.open(links[0], '_blank', 'noopener');
                return;
            }
            if (!copied && navigator.clipboard) {
                try { await navigator.clipboard.writeText(value); copied = true; } catch { /* 提供手动复制。 */ }
            }
            if (!copied) {
                manual.value = value;
                manual.hidden = false;
                manual.focus({ preventScroll: true });
                manual.select();
                manual.setSelectionRange(0, value.length);
            }
            selection.textContent = copied ? `已复制 ${links.length} 条，每行一条。` : '请长按下面的文本框，选择全选并复制。';
            if (toApp) {
                nativeLink.href = links[0];
                nativeLink.hidden = false;
                selection.textContent += ' 打开 App 后在云下载输入框中全选并粘贴。';
            }
        }

        function updateMatchDetails(item) {
            const sources = [...item.sources.values()];
            const first = (key) => sources.find((source) => source[key])?.[key];
            const date = first('date');
            const searches = first('searches');
            const seeds = first('seeds');
            item.summary.textContent = [first('size'), date?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || date,
                seeds && `做种 ${seeds}`, searches && `搜索 ${searches} 次`, [...new Set(sources.map(({ engine }) => engine))].join('、')]
                .filter(Boolean).join(' · ');
            if (item.details.hidden) return;

            function fields(rows) {
                const list = element('dl');
                for (const [label, value] of rows) {
                    if (!value) continue;
                    const cell = element('dd');
                    if (typeof value === 'string') cell.textContent = value;
                    else cell.append(value);
                    list.append(element('dt', label), cell);
                }
                return list;
            }
            item.details.replaceChildren(...sources.map((source) => fields([
                ['引擎', source.engine], ['大小', source.size], ['日期', source.date],
                ['搜索次数', source.searches], ['标签', source.tags], ['分类', source.category],
                ['文件数', source.files], ['做种', source.seeds], ['下载中', source.peers], ['下载次数', source.downloads],
                ['说明', source.description], ['来源', source.source && link('打开原条目', source.source)],
                ['预览', source.preview && link('查看预览', source.preview)],
            ])), fields([['哈希', item.key], ['磁力', item.uri]]));
        }

        function showMatches(group, code, { matches, unresolved, errors }, allFailed = false) {
            let added = 0;
            for (const match of matches) {
                const sourceKey = `${match.metadata.engine}\n${match.metadata.source || ''}`;
                const existing = items.get(match.key);
                if (existing) {
                    const earlier = existing.sources.get(sourceKey) || {};
                    existing.sources.set(sourceKey, { ...earlier, ...Object.fromEntries(Object.entries(match.metadata).filter(([, value]) => value)) });
                    updateMatchDetails(existing);
                    continue;
                }
                const row = element('article', '', 'jmk-match');
                const label = element('label', '', 'jmk-match-select');
                const checkbox = element('input');
                checkbox.type = 'checkbox';
                checkbox.checked = selectIncoming;
                checkbox.setAttribute('aria-label', match.name);
                checkbox.addEventListener('change', () => {
                    if (checkbox.checked) chosen.add(match.key);
                    else {
                        chosen.delete(match.key);
                        if (!chosen.size) selectIncoming = false;
                    }
                    update();
                });
                const text = element('span');
                const title = element('span', match.name, 'jmk-match-title');
                const summary = element('span', '', 'jmk-match-summary');
                const details = element('div', '', 'jmk-match-details');
                details.hidden = true;
                const item = { ...match, checkbox, summary, details, sources: new Map([[sourceKey, match.metadata]]) };
                const toggle = button('详情', () => {
                    details.hidden = !details.hidden;
                    toggle.setAttribute('aria-expanded', String(!details.hidden));
                    toggle.textContent = details.hidden ? '详情' : '收起';
                    row.classList.toggle('jmk-match-open', !details.hidden);
                    if (details.hidden) details.replaceChildren();
                    else updateMatchDetails(item);
                });
                toggle.className = 'jmk-match-toggle';
                toggle.setAttribute('aria-expanded', 'false');
                text.append(title, summary);
                label.append(checkbox, text);
                row.append(label, toggle, details);
                group.append(row);
                items.set(match.key, item);
                updateMatchDetails(item);
                if (selectIncoming) chosen.add(match.key);
                added++;
            }
            if (!added && (matches.length || !allFailed)) {
                group.append(element('p', matches.length ? '匹配链接已在前面列出。' : '纸鸢已加载的结果中没有可复制的匹配磁力。'));
            }
            if (unresolved) group.append(element('p', `${unresolved} 条匹配结果未能读取链接。`));
            for (const error of errors) group.append(element('p', error));
            group.append(link(`在纸鸢查看 ${code}`, kiteSearch(code)));
        }

        async function run() {
            const engines = selectedEngines();
            if (controller || !engines.length) return;
            controller = new AbortController();
            const { signal } = controller;
            items.clear();
            chosen.clear();
            selectIncoming = false;
            manual.hidden = true;
            nativeLink.hidden = true;
            results.replaceChildren();
            enginePicker.open = false;
            update();
            updateEngines();
            let completed = 0;
            let failed = 0;
            try {
                for (const code of codes) {
                    signal.throwIfAborted();
                    status.textContent = `正在查询 ${completed + 1} / ${codes.length} · ${code}`;
                    const group = element('section', '', 'jmk-group');
                    group.append(element('h3', code));
                    try {
                        const found = await searchKite(client.api, engines, code, signal);
                        const allFailed = found.errors.length === engines.length;
                        if (allFailed) failed++;
                        showMatches(group, code, found, allFailed);
                    } catch (error) {
                        if (signal.aborted) throw error;
                        failed++;
                        group.append(element('p', error.message || '搜索失败'), link('在纸鸢打开', kiteSearch(code)));
                    }
                    results.append(group);
                    completed++;
                    update();
                    if (completed < codes.length) await wait(350, signal);
                }
            } catch (error) {
                if (!signal.aborted) status.textContent = error.message || '批量搜索中断。';
            } finally {
                const stopped = signal.aborted ? '已停止' : '已完成';
                status.textContent = `${stopped} ${completed} / ${codes.length} 个番号${failed ? `，${failed} 个搜索失败` : ''}。`;
                controller = undefined;
                updateEngines();
            }
        }

        update();
        updateEngines();
        status.textContent = '正在读取纸鸢已启用的搜索引擎…';
        kiteClient().then((loaded) => {
            if (!panel.isConnected) return;
            client = loaded;
            mountEngines();
        }).catch((error) => {
            status.textContent = error.message || '引擎读取失败，请刷新后重试。';
        });
        return closePanel;
    }

    if (SOURCE_HOST === 'magnet.kiteyuan.info') {
        let closeBatch;
        const openBatch = () => {
            const codes = uniqueCodes(readList(hashValue(BATCH_HASH)));
            if (!codes.length) return;
            closeBatch?.(false);
            closeBatch = batchPage(codes);
        };
        openBatch();
        window.addEventListener('hashchange', openBatch);
    } else if (/(^|\.)sehuatang\.org$/.test(SOURCE_HOST)) {
        submitForumSearch();
    } else if (SOURCE_HOST === 'javtrailers.com' || SOURCE_HOST === 'supjav.com') {
        sourcePage();
    }
})();
