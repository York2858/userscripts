// ==UserScript==
// @name         RYM 榜单工具包
// @namespace    local.rym-charts-toolkit
// @version      1.8.27
// @updateURL    https://york2858.github.io/userscripts/RYM-Charts-Toolkit.user.js
// @downloadURL  https://york2858.github.io/userscripts/RYM-Charts-Toolkit.user.js
// @description  RateYourMusic 增强：榜单以及站内任意专辑/歌曲列表（歌手页、歌单、流派页、搜索结果等）的实时筛选排序、歌手/流派速览、榜单统计、CSV/Markdown/JSON 导出、一键试听、双平台联动收藏、收藏/已听/隐藏标记、排名快照对比、Last.fm 已听/收藏导入、全站去广告、评论一键翻译（Google 免费接口）、键盘快捷键、分页加载，以及 Lyrico Deep Link 解析回传联动。
// @author       local
// @match        https://rateyourmusic.com/*
// @match        https://www.rateyourmusic.com/*
// @match        https://music.163.com/api/search/get*
// @match        https://u.y.qq.com/cgi-bin/musicu.fcg*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(() => {
    'use strict';

    const MUSIC_PROVIDERS = {
        netease: { label: '网易云音乐', endpoint: 'https://music.163.com/api/search/get', login: 'https://music.163.com/m/login' },
        qq: { label: 'QQ 音乐', endpoint: 'https://u.y.qq.com/cgi-bin/musicu.fcg', login: 'https://y.qq.com/n/ryqq_v2/profile' },
    };
    const embedded = window.top !== window.self;
    const rymOrigins = ['https://rateyourmusic.com', 'https://www.rateyourmusic.com'];
    if (embedded && (window.parent !== window.top || !Object.values(MUSIC_PROVIDERS)
        .some(provider => provider.endpoint === location.origin + location.pathname))) return;
    if (window.__rymtkLoaded) return;
    window.__rymtkLoaded = true;

    const ITEM_SELECTOR = '.page_charts_section_charts_item';
    const MUSIC_SEARCH_HASH = '#rymtk-search';
    const MUSIC_SEARCH_SOURCE_MAX_LENGTH = 2048;
    const MUSIC_PLATFORM_FAV_MESSAGE = 'rymtk-platform-favourite';
    const MUSIC_IMPORT_HASH = '#rymtk-import=';
    const MUSIC_SYNC_FAV_HASH = '#rymtk-syncfav=';
    const MUSIC_SYNC_FAV_KEY = 'rymtk:music-sync-fav';
    const MUSIC_SYNC_FAV_MAX_LENGTH = 4096;
    const NETEASE_LOGIN_HINT = '请在 Via 打开「官网登录」，在网易云的手机号登录页完成登录，再回到这里检测。';
    const MUSIC_KINDS = {
        song: { label: '单曲', netease: 1, qq: 0, qqResult: 'item_song', qqMid: 'mid', qqPath: 'songDetail' },
        album: { label: '专辑', netease: 10, qq: 2, qqResult: 'item_album', qqMid: 'albummid', qqPath: 'albumDetail' },
        artist: { label: '艺人', netease: 100, qq: 1, qqResult: 'singer', qqMid: 'singerMID', qqPath: 'singer' },
    };
    const CHART_SECTION_SELECTOR = '#page_charts_section_charts, .page_charts_section_charts';
    const CHART_ARTIST_SELECTOR = '.page_charts_section_charts_item_credited_links_primary';
    const CHART_RANK_SELECTOR = '.page_charts_section_charts_item_rank, .page_charts_section_charts_item_number';
    const DISCO_YEAR_SELECTOR = '.disco_year_y, .disco_year_ym, .disco_year_ymd, .disco_year, [class*="disco_year"]';
    const mobileChartLayout = window.matchMedia('(max-width:640px)');
    // 榜单界面只在 /charts/ 下挂载；去广告则全站生效。
    const IS_CHART_PAGE = /^\/charts(?:\/|$)/.test(location.pathname);
    const RYM_LIST_PAGE = /^(\/list\/[^/]+\/[^/]+)(?:\/(\d+))?\/?$/;
    const RYM_LIST_ENTRY_SELECTOR = 'tr:is(.trodd,.treven) > td.main_entry';
    const MARK_KEY = 'rymtk:marks';
    const SNAPSHOT_KEY = 'rymtk:snapshots';
    const POSITION_KEY = 'rymtk:eye-position';
    const OPEN_KEY = 'rymtk:panel-open';
    const MARQUEE_SPEED_KEY = 'rymtk:marquee-speed';
    const SETTINGS_PREFIX = 'rymtk:settings:';
    const DEFAULT_SETTINGS = {
        query: '', yearFrom: '', yearTo: '', minRating: '', minRatings: '', maxRatings: '', minAgeMonths: '', tier: '',
        favOnly: false, hideHeard: false, showHidden: false, compact: false, noAds: true, sort: 'rank',
    };
    const LIBRARY_TIERS = {
        classic: {
            label: '精选经典库', minRating: '3.8', minRatings: '5000', maxRatings: '', minAgeMonths: '24',
            hint: '3.80+ 且 5,000+ 人评分，或 3.90+ 且 2,000+ 人评分；发行满 24 个月。修改条件会转为自定义。',
        },
        daily: {
            label: '日常探索库', minRating: '3.6', minRatings: '1000', maxRatings: '', minAgeMonths: '6',
            hint: '3.60+ 且 1,000+ 人评分；发行满 6 个月（不满 6 个月需 3,000+ 人）。修改条件会转为自定义。',
        },
        niche: {
            label: '小众宝藏库', minRating: '3.75', minRatings: '100', maxRatings: '999', minAgeMonths: '12',
            hint: '3.75+ 且 100–999 人评分；发行满 12 个月。修改条件会转为自定义。',
        },
    };
    const RELEASE_MONTHS = {
        jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
        may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
        sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
    };
    const FORMATS = {
        csv: { label: 'CSV（Excel）', ext: 'csv', mime: 'text/csv;charset=utf-8' },
        tsv: { label: 'TSV', ext: 'tsv', mime: 'text/tab-separated-values;charset=utf-8' },
        markdown: { label: 'Markdown 表格', ext: 'md', mime: 'text/markdown;charset=utf-8' },
        json: { label: 'JSON', ext: 'json', mime: 'application/json;charset=utf-8' },
        text: { label: '纯文本列表', ext: 'txt', mime: 'text/plain;charset=utf-8' },
    };
    const RATING_BINS = [
        ['< 3.0', (rating) => rating > 0 && rating < 3],
        ['3.0–3.49', (rating) => rating >= 3 && rating < 3.5],
        ['3.5–3.99', (rating) => rating >= 3.5 && rating < 4],
        ['4.0–4.24', (rating) => rating >= 4 && rating < 4.25],
        ['4.25–4.49', (rating) => rating >= 4.25 && rating < 4.5],
        ['4.5–4.74', (rating) => rating >= 4.5 && rating < 4.75],
        ['4.75–5.0', (rating) => rating >= 4.75],
        ['无评分', (rating) => !rating],
    ];
    const LASTFM_KEY = 'rymtk:lastfm';
    const LASTFM_API = 'https://ws.audioscrobbler.com/2.0/';
    const LASTFM_CREATE_URL = 'https://www.last.fm/api/account/create';
    const LASTFM_STOPWORDS = new Set([
        'the', 'a', 'an', 'and', 'with', 'feat', 'ft', 'featuring', 'vs', 'versus',
        'artist', 'band', 'music', 'records', 'record', 'official', 'topic', 'vevo',
    ]);
    const LYRICO_CTX_KEY = 'rymtk:lyrico-ctx';
    const LYRICO_CALLBACK_URL = 'lyrico://rym-callback';
    const LYRICO_CLIPBOARD_PREFIX = 'LYRICO_RYM_V1:';
    const LYRICO_MAX_URI_LEN = 16000;
    const EYE_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10"/><path d="M9 20V4"/><path d="M14 20v-7"/><path d="M19 20V8"/></svg>';
    const SHORTCUTS = [
        ['/', '聚焦搜索框'],
        ['j / k', '向下 / 向上移动高亮'],
        ['Enter', '打开当前歌曲的 RYM 页面'],
        ['p', '打开当前歌曲的试听菜单'],
        ['f', '收藏 / 取消收藏当前歌曲'],
        ['v', '标记 / 取消「听过」'],
        ['x', '隐藏 / 恢复当前歌曲'],
        ['r', '随机抽一首并打开'],
        ['t', '打开榜单统计'],
        ['e', '打开导出窗口'],
        ['Esc', '关闭窗口 / 收起工具包'],
        ['?', '显示本帮助'],
    ];

    const state = {
        chartKey: chartKey(),
        rows: [],
        actionRows: new Set(),
        lists: [],
        marks: loadMarks(),
        snapshots: loadSnapshots(),
        settings: { ...DEFAULT_SETTINGS },
        lastfm: loadLastfm(),
        highlightedKey: '',
        nextUrl: null,
        modal: null,
        playMenu: null,
        menuBackdrop: null,
        appleMusicFallback: null,
        scanning: false,
        sorting: false,
        settingsTimer: 0,
        statusTimer: 0,
        newMatched: new Set(),
        lastBaseMatched: new Set(),
        lastRowKeys: new Set(),
        lastFilterSignature: '',
        lastFilterContext: null,
    };

    let ui = null;
    const savedMarqueeSpeed = getJSON(MARQUEE_SPEED_KEY, 32);
    let marqueeSpeed = Number.isInteger(savedMarqueeSpeed) && savedMarqueeSpeed >= 0 && savedMarqueeSpeed <= 120
        ? savedMarqueeSpeed : 32;

    // #region 基础工具

    function element(tag, text = '', className = '') {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function button(label, action, className = '') {
        const node = element('button', label, className);
        node.type = 'button';
        node.addEventListener('click', action);
        return node;
    }

    function linkElement(label, href, className = '') {
        const node = element('a', label, className);
        node.href = href;
        node.target = '_blank';
        node.rel = 'noopener noreferrer';
        return node;
    }

    function getJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw === null ? fallback : JSON.parse(raw);
        } catch {
            return fallback;
        }
    }

    function setJSON(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch {
            /* 本地存储不可用时仅本次有效。 */
            return false;
        }
    }

    function viewportSize() {
        return {
            width: document.documentElement?.clientWidth || window.innerWidth,
            height: document.documentElement?.clientHeight || window.innerHeight,
        };
    }

    function formatItemLabel(artist, title) {
        return [artist, title].filter(Boolean).join(' – ');
    }

    function normalize(value) {
        return String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function cleanText(node) {
        return String(node?.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function plainText(value) {
        return String(value ?? '').replace(/\s+/g, ' ').trim();
    }

    function parseCount(value) {
        const text = String(value || '').replace(/,/g, '');
        const match = text.match(/(\d+(?:\.\d+)?)\s*([kKmM])?/);
        if (!match) return 0;
        let number = Number.parseFloat(match[1]);
        if (!Number.isFinite(number)) return 0;
        if ((match[2] || '').toLowerCase() === 'k') number *= 1e3;
        if ((match[2] || '').toLowerCase() === 'm') number *= 1e6;
        return Math.round(number);
    }

    function formatNumber(value) {
        return Number(value || 0).toLocaleString('zh-CN');
    }

    function wait(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function chartKey() {
        const params = new URLSearchParams(location.search);
        for (const key of [...params.keys()]) {
            if (key.startsWith('_wl_') || key.startsWith('utm_') || key === 'page') params.delete(key);
        }
        const query = params.toString();
        return location.pathname.replace(/\/+$/, '') + (query ? `?${query}` : '');
    }

    function loadMarks() {
        const raw = getJSON(MARK_KEY, {});
        const list = (value) => Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
        return {
            fav: new Set(list(raw?.fav)),
            heard: new Set(list(raw?.heard)),
            hidden: new Set(list(raw?.hidden)),
        };
    }

    function saveMarks() {
        return setJSON(MARK_KEY, {
            fav: [...state.marks.fav],
            heard: [...state.marks.heard],
            hidden: [...state.marks.hidden],
        });
    }

    function loadSnapshots() {
        const raw = getJSON(SNAPSHOT_KEY, {});
        return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    }

    function loadSettings() {
        const raw = getJSON(SETTINGS_PREFIX + state.chartKey, {});
        const settings = { ...DEFAULT_SETTINGS };
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
            if (raw && Object.prototype.hasOwnProperty.call(raw, key) && typeof raw[key] === typeof DEFAULT_SETTINGS[key]) {
                settings[key] = raw[key];
            }
        }
        return settings;
    }

    function loadLastfm() {
        const raw = getJSON(LASTFM_KEY, {});
        return {
            username: typeof raw?.username === 'string' ? raw.username : '',
            apiKey: typeof raw?.apiKey === 'string' ? raw.apiKey : '',
        };
    }

    function saveLastfm() {
        setJSON(LASTFM_KEY, state.lastfm);
    }

    function copySync(value) {
        const active = document.activeElement;
        const textarea = element('textarea');
        textarea.value = value;
        textarea.readOnly = true;
        textarea.style.cssText = 'position:fixed;left:-10000px;top:0;font-size:16px';
        document.body.append(textarea);
        try {
            textarea.select();
            return document.execCommand('copy');
        } catch {
            return false;
        } finally {
            textarea.remove();
            active?.focus?.({ preventScroll: true });
        }
    }

    async function copyText(value) {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(value);
                return true;
            }
        } catch { /* 退回到 execCommand。 */ }
        return copySync(value);
    }

    function download(text, filename, mime) {
        const blob = new Blob([text], { type: mime });
        const url = URL.createObjectURL(blob);
        const anchor = element('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.style.display = 'none';
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    // #endregion
    // #region 榜单解析

    // 脚本支持站点榜单，以及页面上任何成组的歌曲 / 专辑列表：
    // 歌手页唱片目录、歌手页热门歌曲、用户歌单、流派页、搜索结果等。
    // 同一页面可能有多组列表，面板里用「列表」下拉切换。
    const GENERIC_LINK_SELECTOR = 'a[href*="/release/"], a[href*="/song/"]';

    let activeList = null;

    function isOwnNode(node) {
        return !!node?.closest?.('.rymtk-ui, .rymtk-actions, .rymtk-menu, .rymtk-menu-backdrop, .rymtk-backdrop, .rymtk-cover-score, .rymtk-name-text');
    }

    function queryList(def, root = document) {
        return [...root.querySelectorAll(def.selector)].filter((item) => !isOwnNode(item));
    }

    // 一条列表项可能同时有封面链接和标题链接（甚至歌词锚点），
    // 所以「一条」的标准是：包含 1–4 个歌曲/专辑链接，且不是整块列表。
    function itemLinks(el) {
        return el ? [...el.querySelectorAll(GENERIC_LINK_SELECTOR)] : [];
    }

    function isListItem(el) {
        const entry = rymListEntry(el);
        const links = itemLinks(entry || el);
        return links.length >= 1 && (!!entry || links.length <= 4 || el.matches('.disco_release'));
    }

    function genericItemSignature(el) {
        if (rymListEntry(el)) return 'RYM list entry';
        const classes = [...el.classList].filter((name) => !name.startsWith('rymtk-'));
        return `${el.tagName}|${classes.join(' ')}`;
    }

    function rymListEntry(item) {
        return item.matches('tr.trodd, tr.treven') && RYM_LIST_PAGE.test(location.pathname)
            ? item.querySelector(':scope > td.main_entry') : null;
    }

    // 从一条歌曲/专辑链接往上爬，找到「同一父元素下重复出现」的那个块，
    // 也就是列表里的一条。这样不用为每种页面硬编码类名。
    function repeatedItemFor(link) {
        let el = link;
        let parent = el.parentElement;
        while (parent && parent !== document.body && parent !== document.documentElement) {
            const kids = [...parent.children];
            if (kids.length >= 2 && kids.length <= 400) {
                const sig = genericItemSignature(el);
                const same = kids.filter((kid) => genericItemSignature(kid) === sig);
                // 列表容器里常夹着标题、展开区等不同类的块，所以只看
                // 「同类兄弟 ≥ 2 且每个都像一条列表项」，不要求占满整个容器。
                if (same.length >= 2 && same.every(isListItem)) {
                    return el;
                }
            }
            el = parent;
            parent = el.parentElement;
        }
        return null;
    }

    // 容器里只保留和样本同类、且像列表项的那些兄弟，跳过分组标题等杂项。
    function genericListItems(container, sample) {
        const sig = sample ? genericItemSignature(sample) : '';
        return [...container.children].filter((el) =>
            el.nodeType === 1 && isListItem(el) && !isOwnNode(el)
            && (!sig || genericItemSignature(el) === sig));
    }

    function listHeading(container) {
        // 往上找最近的标题，用于给下拉框起名字（Album / Single / 歌单标题等）。
        let node = container;
        for (let depth = 0; depth < 5 && node; depth++) {
            let prev = node.previousElementSibling;
            while (prev) {
                if (/^H[1-4]$/.test(prev.tagName)) return cleanText(prev).slice(0, 24);
                const inner = prev.querySelector?.('h2, h3, h4, .section_header, .ui_header');
                if (inner) return cleanText(inner).slice(0, 24);
                prev = prev.previousElementSibling;
            }
            const parent = node.parentElement;
            if (!parent) break;
            const head = parent.querySelector?.(':scope > h1, :scope > h2, :scope > h3, :scope > h4');
            if (head) return cleanText(head).slice(0, 24);
            node = parent;
        }
        return '';
    }

    function detectGenericLists() {
        const links = [...document.querySelectorAll(GENERIC_LINK_SELECTOR)]
            .filter((link) => !isOwnNode(link) && !link.closest(CHART_SECTION_SELECTOR));
        const items = new Set();
        for (const link of links) {
            const listEntry = RYM_LIST_PAGE.test(location.pathname) ? link.closest(RYM_LIST_ENTRY_SELECTOR) : null;
            const item = listEntry?.parentElement || link.closest('.disco_release') || repeatedItemFor(link);
            if (item) items.add(item);
        }
        const byParent = new Map();
        for (const item of items) {
            const parent = item.parentElement;
            if (!parent) continue;
            if (!byParent.has(parent)) byParent.set(parent, []);
            byParent.get(parent).push(item);
        }
        const lists = [];
        for (const [container, group] of byParent) {
            if (group.length < 2 && !group[0].matches('.disco_release')) continue;
            // 同一个容器可能混着专辑和单曲，以占多数的类型为准。
            const songs = group.filter((el) => el.querySelector('a[href*="/song/"]')).length;
            const kind = songs * 2 > group.length ? 'songs' : 'albums';
            lists.push({
                type: 'generic',
                kind,
                label: kind === 'songs' ? '歌曲' : '专辑',
                heading: listHeading(container),
                container,
                sample: group[0],
                count: group.length,
            });
        }
        lists.sort((a, b) =>
            (a.container.compareDocumentPosition(b.container) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1);
        const seen = new Map();
        for (const list of lists) {
            const base = list.heading || list.label;
            const n = (seen.get(base) || 0) + 1;
            seen.set(base, n);
            list.display = n > 1 ? `${base} ${n}` : base;
        }
        return lists;
    }

    function detectLists() {
        const lists = [];
        const chartItems = queryList({ selector: ITEM_SELECTOR });
        if (chartItems.length >= 2) {
            lists.push({ type: 'charts', selector: ITEM_SELECTOR, label: '榜单', display: '榜单', container: null, count: chartItems.length });
        }
        for (const list of detectGenericLists()) {
            // 榜单页里榜单条目本身也是「专辑链接组」，避免重复出现。
            if (lists.length && chartItems.some((item) => list.container.contains(item))) continue;
            lists.push(list);
        }
        return lists;
    }

    function isSameList(a, b) {
        if (!a || !b) return a === b;
        if (a === b) return true;
        if (a.type === 'charts' && b.type === 'charts') return true;
        return Boolean(a.container && a.container === b.container);
    }

    function listItems(list = activeList) {
        if (!list) return [];
        if (list.type === 'charts') return queryList(list);
        return genericListItems(list.container, list.sample);
    }

    // RYM 把每条榜单包在 .page_section_charts_item_wrapper 里，排名数字由
    // wrapper 内联的 counter-reset:component_charts_counter N 经 CSS 计数器渲染，
    // 条目本身没有排名文本。搬动/追加条目时必须连同 wrapper 一起处理，否则
    // 计数器的值会错乱（全部沿用第一个 wrapper 的 1）。
    function isItemWrapper(node) {
        if (!node || node.nodeType !== 1) return false;
        if (node.classList?.contains('page_section_charts_item_wrapper')) return true;
        if (/^pos\d+$/.test(node.id || '')) return true;
        return /counter-reset\s*:\s*component_charts_counter/i.test(node.getAttribute?.('style') || '');
    }

    function wrapperRank(node) {
        if (!isItemWrapper(node)) return 0;
        const style = node.getAttribute?.('style') || '';
        const counter = style.match(/counter-reset\s*:\s*component_charts_counter\s+(-?\d+)/i);
        if (counter) return Number.parseInt(counter[1], 10) || 0;
        const pos = /^pos(\d+)$/.exec(node.id || '');
        return pos ? Number.parseInt(pos[1], 10) || 0 : 0;
    }

    function itemWrapper(item) {
        const parent = item?.parentElement;
        return isItemWrapper(parent) ? parent : null;
    }

    function listContainer() {
        if (activeList && activeList.type !== 'charts') return activeList.container;
        const first = state.rows[0]?.el || listItems()[0];
        if (first) {
            // 从条目往上爬，跳过它自己的 wrapper，避免把列表容器误判成某个 wrapper。
            let node = first.parentElement;
            while (node && node !== document.body && isItemWrapper(node)) node = node.parentElement;
            if (node) return node;
        }
        return document.querySelector('.page_charts_section_charts_items')
            || document.querySelector(CHART_SECTION_SELECTOR);
    }

    function itemRank(item) {
        // 追加条目由脚本显式写入排名，最可信。
        const override = Number.parseInt(item.dataset?.rymtkRank || '', 10) || 0;
        if (override) return override;
        // RYM 当前用 wrapper 上的 CSS 计数器显示排名，这是页面自己的权威值。
        // 必须优先于文字解析：某些条目带有图表升降标记，宽松的 class 选择器
        // 会误抓到 "1" 之类的数字，导致这些条目被当成第 1 名、列表顺序错乱。
        const fromWrapper = wrapperRank(item.parentElement);
        if (fromWrapper) return fromWrapper;
        const rankNode = item.querySelector(CHART_RANK_SELECTOR);
        return Number.parseInt(cleanText(rankNode).replace(/\D+/g, ''), 10) || 0;
    }

    // RYM 的封面用 lazysizes 懒加载：下一页 HTML 里 <img> 的 src 只是一张
    // 1x1 透明占位图，真正的地址放在 data-src / data-srcset 上，等图片接近
    // 视口时再由 lazysizes 换上去。克隆出来的条目不会被 lazysizes 接管，
    // 所以封面会一直停在透明占位图上（看起来是一块空白）。这里手动完成
    // lazysizes 该做的事：把 data-src(set) 换回 src(set)，并补上淡入 class。
    function activateLazyMedia(root) {
        if (!root || root.nodeType !== 1) return;
        const sources = root.matches('source') ? [root] : [...root.querySelectorAll('source')];
        for (const source of sources) {
            const dataSrcset = source.getAttribute('data-srcset');
            if (dataSrcset) {
                source.setAttribute('srcset', dataSrcset);
                source.removeAttribute('data-srcset');
            }
        }
        const images = root.matches('img') ? [root] : [...root.querySelectorAll('img')];
        for (const img of images) {
            const dataSrcset = img.getAttribute('data-srcset');
            if (dataSrcset) {
                img.setAttribute('srcset', dataSrcset);
                img.removeAttribute('data-srcset');
            }
            const dataSizes = img.getAttribute('data-sizes');
            if (dataSizes && dataSizes !== 'auto') {
                img.setAttribute('sizes', dataSizes);
                img.removeAttribute('data-sizes');
            }
            const dataSrc = img.getAttribute('data-src');
            if (dataSrc) {
                img.setAttribute('src', dataSrc);
                img.removeAttribute('data-src');
            }
            if (img.getAttribute('loading') === 'lazy') img.removeAttribute('loading');
            // RYM 的淡入 class 由 onload 在第二次加载时加到 <picture> 上，
            // 克隆节点不会再走一遍，这里直接补齐。
            const picture = img.parentElement;
            const fadeClass = (img.dataset?.class || '').trim();
            if (picture && fadeClass) {
                for (const name of fadeClass.split(/\s+/)) if (name) picture.classList.add(name);
            }
        }
        const pictures = root.matches('picture') ? [root] : [...root.querySelectorAll('picture')];
        for (const picture of pictures) {
            if (picture.classList.contains('lazyload') || picture.classList.contains('lazyloading')) {
                picture.classList.remove('lazyload', 'lazyloading');
                picture.classList.add('lazyloaded');
            }
        }
    }

    // 取封面真实地址：优先 currentSrc，但跳过 data: 占位图，退到 data-src。
    function coverUrl(image) {
        if (!image) return '';
        const current = image.currentSrc || '';
        if (current && !/^data:/i.test(current)) return current;
        const dataSrc = image.getAttribute('data-src') || '';
        if (dataSrc) return dataSrc;
        const src = image.getAttribute('src') || '';
        if (src && !/^data:/i.test(src)) return src;
        const srcset = (image.getAttribute('data-srcset') || image.getAttribute('srcset') || '').trim().split(/\s+/)[0] || '';
        return srcset;
    }

    function coverImage(item) {
        const known = item.querySelector('.page_charts_section_charts_item_image img, .page_charts_section_charts_item_image_link img');
        if (known) return known;
        return [...item.querySelectorAll('img')].find((image) =>
            !/star|metadata|icon|spacer|blank/i.test(`${coverUrl(image)} ${image.className}`));
    }

    function genericTitleLink(item) {
        const entry = rymListEntry(item);
        return itemLinks(entry || item).find((link) => cleanText(link)) || item.querySelector(GENERIC_LINK_SELECTOR);
    }

    // 解析发行日期文本：支持 YYYY-MM-DD / YYYY-MM / 英文月份 / 只给年份。
    function makeReleaseParts(year, month, day) {
        if (!Number.isInteger(year) || year < 1800 || year > 2100) return null;
        let m = month == null ? null : Number(month);
        let d = day == null ? null : Number(day);
        if (m != null && (!Number.isInteger(m) || m < 1 || m > 12)) m = null;
        if (d != null && (!Number.isInteger(d) || d < 1 || d > 31 || m == null)) d = null;
        if (m && d) {
            const probe = new Date(year, m - 1, d);
            if (probe.getFullYear() !== year || probe.getMonth() !== m - 1 || probe.getDate() !== d) d = null;
        }
        return { year, month: m, day: m && d ? d : null };
    }

    function parseReleaseDateParts(value) {
        const text = String(value || '').replace(/\u00a0/g, ' ').replace(/[，]/g, ',').replace(/\s+/g, ' ').trim();
        if (!text) return null;
        let match = text.match(/(?:^|[^\d])((?:18|19|20)\d{2})\s*(?:年|[-\/.])\s*(\d{1,2})(?:\s*(?:月|[-\/.])\s*(\d{1,2}))?/);
        if (match) {
            const parts = makeReleaseParts(Number(match[1]), Number(match[2]), match[3] ? Number(match[3]) : null);
            if (parts) return parts;
        }
        match = text.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+((?:18|19|20)\d{2})\b/);
        if (match) {
            const month = RELEASE_MONTHS[match[1].toLowerCase()];
            if (month) {
                const parts = makeReleaseParts(Number(match[3]), month, Number(match[2]));
                if (parts) return parts;
            }
        }
        match = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+((?:18|19|20)\d{2})\b/);
        if (match) {
            const month = RELEASE_MONTHS[match[2].toLowerCase()];
            if (month) {
                const parts = makeReleaseParts(Number(match[3]), month, Number(match[1]));
                if (parts) return parts;
            }
        }
        match = text.match(/\b([A-Za-z]{3,9})\.?,?\s+((?:18|19|20)\d{2})\b/);
        if (match) {
            const month = RELEASE_MONTHS[match[1].toLowerCase()];
            if (month) {
                const parts = makeReleaseParts(Number(match[2]), month, null);
                if (parts) return parts;
            }
        }
        match = text.match(/(?:^|[^\d])((?:18|19|20)\d{2})(?!\d)/);
        return match ? makeReleaseParts(Number(match[1]), null, null) : null;
    }

    function formatReleaseDate(parts) {
        if (!parts) return '';
        const pad = (value) => String(value).padStart(2, '0');
        if (parts.month && parts.day) return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
        if (parts.month) return `${parts.year}-${pad(parts.month)}`;
        return String(parts.year);
    }

    function readReleaseInfo(item) {
        if (!item) return null;
        const attempts = [];
        const seen = new Set();
        const add = (value) => {
            const text = String(value || '').trim();
            if (text && !seen.has(text)) {
                seen.add(text);
                attempts.push(text);
            }
        };
        for (const node of item.querySelectorAll('time[datetime], [itemprop="datePublished"], [data-date], [data-release-date]')) {
            if (isOwnNode(node)) continue;
            add(node.getAttribute('datetime'));
            add(node.getAttribute('content'));
            add(node.getAttribute('data-date'));
            add(node.getAttribute('data-release-date'));
            add(cleanText(node));
        }
        const selectors = [
            '.page_charts_section_charts_item_title_date_compact',
            '[class*="title_date"]', '[class*="date_compact"]',
            '.disco_year_y', '.disco_year_ym', '.disco_year_ymd', '.disco_year', '[class*="disco_year"]',
            '.disco_subline',
            '[class*="release_date"]', '[class*="release-date"]', '[class*="releaseDate"]',
            '[class*="date"]', '[class*="year"]', 'time',
        ];
        for (const selector of selectors) {
            let nodes;
            try { nodes = item.querySelectorAll(selector); } catch { continue; }
            for (const node of nodes) {
                if (isOwnNode(node)) continue;
                const text = cleanText(node);
                if (!text) continue;
                if (text.length > 160 && node.tagName !== 'TIME') continue;
                add(node.getAttribute('datetime'));
                add(node.getAttribute('content'));
                add(node.getAttribute('title'));
                add(text);
            }
        }
        let best = null;
        let bestScore = 0;
        for (const raw of attempts) {
            const parts = parseReleaseDateParts(raw);
            if (!parts) continue;
            const score = parts.day ? 3 : parts.month ? 2 : 1;
            if (score > bestScore) {
                best = parts;
                bestScore = score;
                if (score === 3) break;
            }
        }
        return best ? { year: best.year, date: formatReleaseDate(best) } : null;
    }

    // 返回已发行月数；页面只有年份时按 7 月 1 日估算，只有年月时按 15 日估算。
    function releaseAgeMonths(data, now = new Date()) {
        const parts = parseReleaseDateParts(data?.releaseDate);
        if (!parts) return null;
        const month = parts.month || 7;
        const day = parts.day || (parts.month ? 15 : 1);
        const released = new Date(parts.year, month - 1, day);
        if (Number.isNaN(released.getTime())) return null;
        let months = (now.getFullYear() - released.getFullYear()) * 12 + (now.getMonth() - released.getMonth());
        if (now.getDate() < released.getDate()) months--;
        return months;
    }

    function readItemRatings(item) {
        const songStats = item.querySelector('.page_artist_tracks_track_stats_scores');
        const average = item.querySelector('.page_charts_section_charts_item_details_average_num, .component_discography_item_details_average_num, .disco_avg_rating, .newreleases_avg_rating_stat, .average-rating, .rating-average, [itemprop="ratingValue"], [class*="details_average"] [class*="num"]')
            || (songStats?.children.length > 1 ? songStats.firstElementChild : null);
        const count = item.querySelector('.page_charts_section_charts_item_details_ratings, .component_discography_item_details_ratings, .disco_ratings, .newreleases_ratings_stat, .rating-count, [itemprop="ratingCount"], [class*="details_ratings"]')
            || (songStats?.children.length > 1 ? songStats.lastElementChild : null);
        const averageText = average?.getAttribute('content') || cleanText(average);
        const value = Number.parseFloat(averageText.match(/\d+(?:\.\d+)?/)?.[0]);
        const rating = value > 0 && value <= 5 ? value : 0;

        const abbr = count?.querySelector('.abbr') || count;
        const detail = item.querySelector('.page_charts_section_charts_item_details');
        const countText = [cleanText(count?.querySelector('.full')), abbr?.getAttribute('title'),
            abbr?.getAttribute('content'), cleanText(abbr)]
            .map((text) => text?.match(/^\s*\(?\s*(\d[\d,]*(?:\.\d+)?\s*[kKmM]?)(?=\s*(?:\)|ratings?\b|votes?\b|$))/i)?.[1]?.trim())
            .find(Boolean) || cleanText(detail).match(/\(([\d,.]+\s*[kKmM]?)\)/)?.[1];
        const ratings = parseCount(countText);
        const ratingsLabel = countText && (/[kKmM]$/.test(countText) ? countText : formatNumber(ratings));
        return { rating, ratings, ratingsLabel };
    }

    function pageArtistName() {
        const path = location.pathname;
        if (/^\/artist\//i.test(path)) {
            return cleanText(document.querySelector('.artist_name_hdr, h1, .artist_name, .page_artist_name'));
        }
        if (/^\/(?:release|album)\//i.test(path)) {
            const links = [...document.querySelectorAll('table.album_info a.artist, div.album_title a.artist, [itemprop="byArtist"] a.artist')]
                .map(cleanText).filter(Boolean);
            if (links.length) return [...new Set(links)].join(' / ');
            return cleanText(document.querySelector('.album_title a[href*="/artist/"], table.album_info a[href*="/artist/"]'));
        }
        if (/^\/song\//i.test(path)) {
            return cleanText(document.querySelector('.page_song_header_info_artist a.artist'));
        }
        return '';
    }

    function releaseKey(href, title) {
        let url = '';
        let key = '';
        if (href) {
            try {
                const parsed = new URL(href, location.origin);
                url = parsed.href;
                key = parsed.pathname.replace(/\/+$/, '');
            } catch { }
        }
        return { url, key: key || title || '' };
    }

    // 通用列表条目解析：不依赖具体类名，尽量从一条里找出标题、歌手、年份、评分。
    function extractGeneric(item) {
        const link = genericTitleLink(item);
        let title = cleanText(link) || link?.getAttribute('title') || '';
        if (!title) {
            const heading = item.querySelector('h2, h3, h4, .title, [class*="title"]');
            title = cleanText(heading);
        }
        const releaseInfo = readReleaseInfo(item);
        let year = releaseInfo?.year || '';
        let releaseDate = releaseInfo?.date || '';
        if (!year) {
            const dateNode = item.querySelector(`${DISCO_YEAR_SELECTOR}, .disco_subline, time`);
            const text = cleanText(item).replace(/[\d,.]+\s*[kKmM]?\s+人评分/g, ' ');
            const yearMatch = cleanText(dateNode).match(/\b(?:18|19|20)\d{2}\b/) || text.match(/\b(?:18|19|20)\d{2}\b/);
            if (yearMatch) {
                year = Number.parseInt(yearMatch[0], 10);
                releaseDate = String(year);
            }
        }
        let artist = '';
        const artistLink = item.querySelector('a[href*="/artist/"]');
        if (artistLink) artist = cleanText(artistLink);
        if (!artist) {
            const pageName = pageArtistName();
            // 歌手页 / 专辑页 / 歌曲页本身归属明确，条目未重复列出歌手时回填页面歌手。
            artist = pageName || '';
        }

        const nativeRatings = readItemRatings(item);
        let { rating, ratings } = nativeRatings;
        for (const node of item.querySelectorAll('*')) {
            if (rating && (nativeRatings.ratingsLabel || ratings)) break;
            if (isOwnNode(node)) continue;
            if (node.children.length) continue;
            const value = cleanText(node);
            if (!value || value.length > 24) continue;
            const cls = String(node.className || '');
            if (!rating && /^(?:[0-5](?:\.\d{1,2})?|n\/a)$/.test(value) && !/count|ratings|reviews/i.test(cls)) {
                const number = Number.parseFloat(value);
                if (number > 0 && number <= 5) rating = number;
                continue;
            }
            if (!nativeRatings.ratingsLabel && !ratings && /^\d+(?:,\d{3})*(?:\.\d+)?\s*[kKmM]?$/.test(value) && /ratings|votes/i.test(cls)) {
                ratings = parseCount(value);
            }
        }

        const { url, key } = releaseKey(link?.getAttribute('href'), title);
        return {
            rank: 0, title, artist, year, releaseDate, rating, ratings,
            genres: [], cover: coverUrl(item.querySelector('img')), url, key,
        };
    }

    function extract(item, index, list = activeList) {
        if (list?.type === 'generic') return extractGeneric(item);
        const releaseLink = item.querySelector('a.page_charts_section_charts_item_link.song')
            || item.querySelector('a.page_charts_section_charts_item_link.release')
            || item.querySelector('a[href*="/song/"]')
            || item.querySelector('a[href*="/release/song/"]')
            || item.querySelector('a[href*="/release/album/"]')
            || item.querySelector('a[href*="/release/"]')
            || item.querySelector('.page_charts_section_charts_item_image_link[href]');
        const titleNode = releaseLink?.querySelector('.ui_name_locale_original')
            || item.querySelector('.page_charts_section_charts_item_title .ui_name_locale_original')
            || (cleanText(releaseLink) ? releaseLink : null)
            || item.querySelector('.page_charts_section_charts_item_title')
            || releaseLink;
        let rawTitle = '';
        if (titleNode?.querySelector?.('.rymtk-actions')) {
            const clone = titleNode.cloneNode(true);
            clone.querySelectorAll('.rymtk-actions').forEach((node) => node.remove());
            rawTitle = cleanText(clone);
        } else {
            rawTitle = cleanText(titleNode);
        }
        let title = rawTitle.replace(/\s+/g, ' ').trim();
        const primary = item.querySelector('.page_charts_section_charts_item_credited_links_primary');
        const primaryArtists = [...(primary?.querySelectorAll('a.artist') || [])]
            .map((node) => cleanText(node).replace(/^[\s/&,]+|[\s/&,]+$/g, ''))
            .filter(Boolean);
        const artistNode = primary?.querySelector('a.artist')
            || item.querySelector('a.artist')
            || item.querySelector('[class*="credited"] a[href*="/artist/"]')
            || item.querySelector('a[href*="/artist/"]');
        let artist = primaryArtists.length ? [...new Set(primaryArtists)].join(' / ') : cleanText(primary) || cleanText(artistNode);
        artist = artist.replace(/\blyrics\b/gi, ' ').replace(/\s*\/\s*\/\s*/g, ' / ')
            .replace(/^[\s/&,]+|[\s/&,]+$/g, '').replace(/\s+/g, ' ').trim();
        if (!artist) {
            const split = title.match(/^(.+?)\s+[–—]\s+(.+)$/);
            if (split) {
                artist = split[1].trim();
                title = split[2].trim();
            }
        }

        const rank = itemRank(item);

        const { rating, ratings } = readItemRatings(item);

        const releaseInfo = readReleaseInfo(item);
        let year = releaseInfo?.year || 0;
        let releaseDate = releaseInfo?.date || '';
        if (!year) {
            const dateNode = item.querySelector('.page_charts_section_charts_item_title_date_compact, time, [class*="title_date"], [class*="date_compact"]');
            const yearMatch = cleanText(dateNode).match(/\b(?:18|19|20)\d{2}\b/);
            if (yearMatch) year = Number.parseInt(yearMatch[0], 10);
            if (!year) {
                const text = cleanText(item).replace(/[\d,.]+\s*[kKmM]?\s+人评分|\d{1,3}(?:,\d{3})+/g, ' ');
                const fallback = text.match(/(?:^|[^\d])((?:18|19|20)\d{2})(?!\d)/);
                if (fallback) year = Number.parseInt(fallback[1], 10);
            }
            if (year) releaseDate = String(year);
        }

        const image = coverImage(item) || item.querySelector('img');
        const coverRaw = coverUrl(image);
        let cover = '';
        if (coverRaw) {
            try { cover = new URL(coverRaw, location.origin).href; } catch { cover = coverRaw; }
        }

        const genres = [...new Set([...item.querySelectorAll('a[href*="/genre/"]')].map(cleanText).filter(Boolean))];

        const href = releaseLink?.getAttribute('href')
            || item.querySelector('a[href*="/song/"]')?.getAttribute('href')
            || '';
        let url = '';
        let key = '';
        if (href) {
            try {
                const parsed = new URL(href, location.origin);
                url = parsed.href;
                key = parsed.pathname.replace(/\/+$/, '');
            } catch { /* 使用标题兜底。 */ }
        }
        if (!key) key = `item::${normalize(artist)}::${normalize(title)}`;

        return {
            index, rank, title, artist, year, releaseDate, rating, ratings,
            genres, cover, url, key,
        };
    }

    // #endregion
    // #region Last.fm 导入

    function chartType() {
        if (/\/charts\/top\/song\//.test(location.pathname)) return 'song';
        if (/\/charts\/top\/album\//.test(location.pathname)) return 'album';
        const path = state.rows[0]?.data.url || '';
        if (/\/song\//.test(path)) return 'song';
        if (/\/release\/album\//.test(path)) return 'album';
        return '';
    }

    let lastfmBusy = false;

    async function lastfmRequest(method, params = {}, apiKey = state.lastfm.apiKey) {
        const url = new URL(LASTFM_API);
        url.searchParams.set('method', method);
        url.searchParams.set('api_key', String(apiKey || '').trim());
        url.searchParams.set('format', 'json');
        for (const [key, value] of Object.entries(params)) {
            if (value === undefined || value === '') continue;
            url.searchParams.set(key, String(value));
        }
        const response = await fetch(url, { credentials: 'omit' });
        let data = null;
        try { data = await response.json(); } catch { /* 错误响应可能不是 JSON。 */ }
        if (data?.error) {
            const messages = {
                6: 'Last.fm 用户名不存在。',
                8: 'Last.fm 操作失败，请稍后重试。',
                10: 'API Key 无效，请检查后重试。',
                26: 'API Key 已被停用。',
                29: '请求过于频繁，请稍后再试。',
            };
            throw new Error(messages[data.error] || `Last.fm 返回错误：${data.message || data.error}`);
        }
        if (!response.ok) throw new Error(`Last.fm 请求失败：HTTP ${response.status}`);
        return data;
    }

    function lastfmBlock(method, data) {
        const key = {
            'user.getTopAlbums': 'topalbums',
            'user.getTopTracks': 'toptracks',
            'user.getRecentTracks': 'recenttracks',
            'user.getLovedTracks': 'lovedtracks',
        }[method];
        return data?.[key];
    }

    async function lastfmPages(method, params, { maxPages = 5, limit = 200, apiKey, onProgress } = {}) {
        const items = [];
        let page = 1;
        let totalPages = 1;
        do {
            onProgress?.(page, totalPages);
            const data = await lastfmRequest(method, { ...params, limit, page }, apiKey);
            const block = lastfmBlock(method, data);
            const rows = block?.album || block?.track || [];
            items.push(...(Array.isArray(rows) ? rows : [rows]).filter(Boolean));
            totalPages = Number.parseInt(block?.['@attr']?.totalPages, 10) || 1;
            if (page >= totalPages || page >= maxPages) break;
            page++;
            await wait(250);
        } while (true);
        return items;
    }

    function lastfmArtistName(item) {
        const artist = item?.artist;
        const name = typeof artist === 'string' ? artist : (artist?.name || artist?.['#text'] || '');
        return plainText(name);
    }

    function lastfmFold(value) {
        return normalize(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    }

    function lastfmTitleKey(value) {
        return lastfmFold(value)
            .replace(/[\(\[](?:[^)\]]*(?:remaster|deluxe|expanded|anniversary|edition|bonus|special|collector|limited|reissue|version)[^)\]]*)[\)\]]/gi, ' ')
            .replace(/[\(\[](?:[^)\]]*(?:feat\.?|ft\.?|featuring)\s+[^)\]]*)[\)\]]/gi, ' ')
            .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, ' ')
            .replace(/\s+-\s+(?:remaster(?:ed)?|deluxe|expanded|anniversary|.*?\bedition).*$/i, ' ')
            .replace(/[^\p{L}\p{N}]+/gu, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function lastfmTokens(value) {
        return new Set(
            lastfmFold(value)
                .replace(/[^\p{L}\p{N}]+/gu, ' ')
                .split(/\s+/)
                .filter((token) => token.length > 1 && !LASTFM_STOPWORDS.has(token)),
        );
    }

    function lastfmArtistMatches(rowTokens, lfmTokens) {
        if (!rowTokens.size || !lfmTokens.size) return false;
        const [small, large] = rowTokens.size <= lfmTokens.size
            ? [rowTokens, lfmTokens]
            : [lfmTokens, rowTokens];
        let intersection = 0;
        for (const token of small) if (large.has(token)) intersection++;
        if (intersection === small.size) return true;
        return intersection >= 2;
    }

    function lastfmMatches(rows, items) {
        const index = new Map();
        for (const item of items) {
            const title = lastfmTitleKey(item.title);
            const artistTokens = lastfmTokens(item.artist);
            if (!title || !artistTokens.size) continue;
            if (!index.has(title)) index.set(title, []);
            index.get(title).push({ artistTokens, loved: !!item.loved });
        }
        const matched = [];
        for (const row of rows) {
            const candidates = index.get(lastfmTitleKey(row.data.title));
            if (!candidates?.length) continue;
            const rowTokens = lastfmTokens(row.data.artist);
            if (!rowTokens.size) continue;
            const hits = candidates.filter((candidate) => lastfmArtistMatches(rowTokens, candidate.artistTokens));
            if (hits.length) matched.push({ row, loved: hits.some((hit) => hit.loved) });
        }
        return matched;
    }

    function applyLastfmMatches(matched) {
        let heard = 0;
        let favorites = 0;
        for (const { row, loved } of matched) {
            if (!state.marks.heard.has(row.key)) {
                state.marks.heard.add(row.key);
                heard++;
            }
            if (loved && !state.marks.fav.has(row.key)) {
                state.marks.fav.add(row.key);
                favorites++;
            }
        }
        if (heard || favorites) saveMarks();
        const keys = new Set(matched.map(({ row }) => row.key));
        for (const row of state.actionRows) {
            if (keys.has(row.key)) syncRow(row);
        }
        applyFilters({ persist: false });
        return { total: matched.length, heard, favorites };
    }

    async function lastfmFetch(options, progress, credentials = state.lastfm) {
        const username = String(credentials?.username || '').trim();
        const apiKey = String(credentials?.apiKey || '').trim();
        const type = options.type || chartType();
        const tasks = [];
        if (type === 'album') {
            tasks.push({
                method: 'user.getTopAlbums', label: '热门专辑',
                params: { user: username, period: 'overall' }, maxPages: 5, loved: false,
            });
        } else {
            if (options.topTracks) {
                tasks.push({
                    method: 'user.getTopTracks', label: '热门歌曲',
                    params: { user: username, period: 'overall' }, maxPages: 5, loved: false,
                });
            }
            if (options.recentTracks) {
                tasks.push({
                    method: 'user.getRecentTracks', label: '最近播放',
                    params: { user: username }, maxPages: 2, loved: false,
                });
            }
            if (options.lovedTracks) {
                tasks.push({
                    method: 'user.getLovedTracks', label: '喜欢的歌曲',
                    params: { user: username }, maxPages: 5, loved: true,
                });
            }
        }
        if (!tasks.length) throw new Error('请至少选择一项要导入的内容。');
        const items = [];
        for (const task of tasks) {
            progress(`正在读取 Last.fm：${task.label}…`);
            const raw = await lastfmPages(task.method, task.params, {
                maxPages: task.maxPages,
                apiKey,
                onProgress: (page, totalPages) => {
                    const known = Number.parseInt(totalPages, 10) || 1;
                    progress(`正在读取 ${task.label}：第 ${page} / ${Math.min(known, task.maxPages)} 页…`);
                },
            });
            for (const item of raw) {
                if (task.method === 'user.getRecentTracks' && String(item?.['@attr']?.nowplaying) === 'true') continue;
                const title = plainText(item?.name || item?.title);
                const artist = lastfmArtistName(item);
                if (!title || !artist) continue;
                items.push({ title, artist, loved: task.loved });
            }
            progress(`已读取 ${task.label} ${raw.length} 条。`);
            if (task !== tasks.at(-1)) await wait(250);
        }
        return items;
    }

    function showLastfm() {
        openModal('Last.fm 导入', (body) => {
            const type = chartType();
            if (!type) {
                body.append(element('p', '当前页面不是 RYM 的歌曲榜或专辑榜，暂不支持 Last.fm 导入。', 'rymtk-muted'));
                return;
            }
            body.append(element('p', 'Last.fm 没有公开的「已听专辑」写入接口，所以这里做的是单向导入：读取你 Last.fm 里的热门/最近/喜欢的条目，自动把当前榜单中匹配到的条目标记为已听；喜欢的歌曲同时标为收藏。只做加法，不会取消已有标记。'));

            const form = element('div', '', 'rymtk-form-row');
            const userLabel = element('label');
            userLabel.append(element('span', 'Last.fm 用户名'));
            const username = element('input');
            username.type = 'text';
            username.autocomplete = 'off';
            username.placeholder = '例如 rj';
            username.value = state.lastfm.username;
            userLabel.append(username);

            const keyLabel = element('label', '', 'rymtk-wide');
            keyLabel.append(element('span', 'API Key（只读）'));
            const apiKey = element('input');
            apiKey.type = 'text';
            apiKey.autocomplete = 'off';
            apiKey.spellcheck = false;
            apiKey.placeholder = '在 last.fm/api/account/create 免费申请';
            apiKey.value = state.lastfm.apiKey;
            keyLabel.append(apiKey);
            form.append(userLabel, keyLabel);
            body.append(form);

            const keyHelp = element('p', '', 'rymtk-muted');
            keyHelp.append('API Key 免费申请：', linkElement('last.fm/api/account/create', LASTFM_CREATE_URL), '。Key 只保存在本机，仅用于读取公开的 Last.fm 数据。');
            body.append(keyHelp);

            let topTracks = null;
            let recentTracks = null;
            let lovedTracks = null;
            if (type === 'song') {
                const options = element('div', '', 'rymtk-check-row');
                const option = (label, checked) => {
                    const wrapper = element('label');
                    const input = element('input');
                    input.type = 'checkbox';
                    input.checked = checked;
                    wrapper.append(input, element('span', label));
                    options.append(wrapper);
                    return input;
                };
                topTracks = option('热门歌曲（Overall，最多 1000 首）', true);
                recentTracks = option('最近播放（最多 400 首）', false);
                lovedTracks = option('喜欢的歌曲（同时标记收藏）', true);
                body.append(options);
            } else {
                body.append(element('p', '专辑榜会读取 Last.fm 的 Overall 热门专辑（最多 1000 张），按专辑名和歌手匹配。', 'rymtk-muted'));
            }

            const progress = element('p', lastfmBusy ? '另一项 Last.fm 导入正在进行中，请稍候…' : '', 'rymtk-status');
            const result = element('div', '', 'rymtk-lastfm-log');
            result.hidden = true;
            const tools = element('div', '', 'rymtk-tools');
            let clear;
            const setBusy = (busy) => {
                sync.disabled = busy;
                sync.textContent = busy ? '读取中…' : '开始导入';
                username.disabled = busy;
                apiKey.disabled = busy;
                if (clear) clear.disabled = busy;
            };
            const sync = button('开始导入', async () => {
                if (lastfmBusy) {
                    progress.textContent = '另一项 Last.fm 导入正在进行中，请稍候…';
                    return;
                }
                const user = username.value.trim();
                const key = apiKey.value.trim();
                if (!user || !key) {
                    progress.textContent = '请先填写 Last.fm 用户名和 API Key。';
                    return;
                }
                if (type === 'song' && !topTracks.checked && !recentTracks.checked && !lovedTracks.checked) {
                    progress.textContent = '请至少选择一项要导入的内容。';
                    return;
                }
                const targetList = activeList;
                state.lastfm = { username: user, apiKey: key };
                saveLastfm();
                lastfmBusy = true;
                setBusy(true);
                result.hidden = true;
                try {
                    const items = await lastfmFetch({
                        type,
                        topTracks: topTracks?.checked,
                        recentTracks: recentTracks?.checked,
                        lovedTracks: lovedTracks?.checked,
                    }, (text) => { progress.textContent = text; }, { username: user, apiKey: key });
                    if (!isSameList(activeList, targetList)) {
                        progress.textContent = '导入期间已切换列表，未写入当前列表。';
                        return;
                    }
                    progress.textContent = `已读取 ${items.length} 条，正在匹配当前榜单…`;
                    const matched = lastfmMatches(state.rows, items);
                    const applied = applyLastfmMatches(matched);
                    const lines = [
                        `Last.fm 读取：${items.length} 条`,
                        `匹配当前榜单：${applied.total} 条`,
                        `新增已听：${applied.heard} 条`,
                        `新增收藏：${applied.favorites} 条`,
                    ];
                    if (matched.length) {
                        lines.push('', '匹配到的条目：', ...matched.slice(0, 20).map(({ row }) => `· ${formatItemLabel(row.data.artist, row.data.title)}`));
                        if (matched.length > 20) lines.push(`… 另有 ${matched.length - 20} 条`);
                    }
                    result.textContent = lines.join('\n');
                    result.hidden = false;
                    progress.textContent = '导入完成。';
                    flash(`Last.fm 导入完成：新增已听 ${applied.heard}，收藏 ${applied.favorites}。`);
                } catch (error) {
                    progress.textContent = error instanceof TypeError
                        ? '无法连接 Last.fm，请检查网络后重试。'
                        : (error.message || '导入失败。');
                } finally {
                    lastfmBusy = false;
                    setBusy(false);
                }
            }, 'rymtk-primary');
            clear = button('清除凭据', () => {
                if (lastfmBusy) {
                    progress.textContent = '导入进行中，请等待完成后再清除凭据。';
                    return;
                }
                state.lastfm = { username: '', apiKey: '' };
                saveLastfm();
                username.value = '';
                apiKey.value = '';
                result.hidden = true;
                progress.textContent = '已清除本机保存的用户名和 API Key。';
            });
            tools.append(sync, clear, linkElement('申请 API Key', LASTFM_CREATE_URL, 'rymtk-button'));
            body.append(tools, progress, result);
        });
    }

    // #endregion
    // #region 样式

    function addStyle() {
        if (document.getElementById('rymtk-style')) return;
        const style = element('style');
        style.id = 'rymtk-style';
        style.textContent = `
            .rymtk-ui {color-scheme:dark;color:#e8eef8;background:#131b27;font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;
                text-align:left;letter-spacing:normal;text-transform:none;box-sizing:border-box}
            .rymtk-ui *,.rymtk-ui *::before,.rymtk-ui *::after {box-sizing:border-box}
            .rymtk-ui[hidden],.rymtk-ui [hidden],.rymtk-actions [hidden] {display:none!important}
            .rymtk-ui option {background:#131b27;color:#e8eef8}
            body.rymtk-modal-open {overflow:hidden!important}
            .rymtk-ui svg {display:block}
            .rymtk-ui button,.rymtk-ui .rymtk-button {display:inline-flex;align-items:center;justify-content:center;min-height:30px;
                padding:4px 9px;border:1px solid #3d5273;border-radius:8px;background:#1b2738;color:#dfe8f5;
                font:12px/1.3 inherit;text-decoration:none;cursor:pointer;white-space:nowrap;appearance:none;-webkit-appearance:none}
            .rymtk-ui button:hover,.rymtk-ui .rymtk-button:hover {background:#24344b;border-color:#55719b}
            .rymtk-ui button:disabled {opacity:.5;cursor:default}
            .rymtk-ui button.rymtk-primary {border-color:#5f8dff;background:#2c4a86;color:#fff}
            .rymtk-ui button.rymtk-danger {border-color:#a24b4b;background:#432020;color:#ffb4b4}
            .rymtk-ui.rymtk-eye {position:fixed;z-index:2147483602;display:grid;place-items:center;width:46px;height:46px;min-height:0;
                padding:0;border:0;border-radius:50%;background:linear-gradient(135deg,#3d6ef5,#8a4df0);color:#fff;
                cursor:grab;touch-action:none;user-select:none;box-shadow:0 6px 24px #3d6ef566,0 2px 8px #0008;
                transition:box-shadow .2s,transform .2s}
            .rymtk-ui.rymtk-eye:hover {transform:translateY(-1px);box-shadow:0 8px 28px #3d6ef599}
            .rymtk-ui.rymtk-eye:active {cursor:grabbing}
            .rymtk-ui.rymtk-eye[aria-expanded="true"] {background:linear-gradient(135deg,#e8a13c,#e05d5d);box-shadow:0 6px 24px #e05d5d55}
            .rymtk-ui.rymtk-eye svg {width:22px;height:22px;pointer-events:none}
            .rymtk-ui.rymtk-detail-search {display:inline-flex;vertical-align:middle;flex:none;cursor:pointer;
                width:var(--logo-size);height:var(--logo-size);min-height:0;margin:0 5px;padding:0;border:0;
                border-radius:21%;overflow:hidden;background:#e92012;align-self:center}
            .rymtk-detail-search img {display:block;width:100%;height:100%;margin:0;pointer-events:none}
            dialog.rymtk-ui.rymtk-inline {position:fixed;inset:0;margin:auto;padding:0;overflow:hidden;
                width:min(660px,96vw);height:min(820px,90vh);height:min(820px,90dvh);max-width:96vw;max-height:94dvh;
                border:1px solid #33455f;border-radius:18px;background:#0e141f;color:#f5f7fc;text-align:left}
            .rymtk-inline iframe {display:block;width:100%;height:100%;border:none;background:#0e141f}
            .rymtk-inline .rymtk-loading {position:absolute;inset:0;display:grid;place-content:center;gap:14px;padding:20px;background:#0e141f}
            .rymtk-inline .rymtk-loading[hidden] {display:none}
            .rymtk-ui.rymtk-detail-search.rymtk-artist-search {display:flex;margin:8px auto}
            .rymtk-inline::backdrop {background:rgba(5,10,18,.48)}
            .rymtk-panel {position:fixed;z-index:2147483601;width:336px;max-width:calc(100vw - 16px);
                max-height:calc(100vh - 16px);max-height:calc(100dvh - 16px);overflow:auto;
                overscroll-behavior:contain;padding:10px;border:1px solid #3d5273;border-radius:14px;background:#131b27;
                box-shadow:0 18px 60px #000a}
            .rymtk-panel[hidden] {display:none!important}
            .rymtk-head {display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 8px;margin:0 2px 8px;
                position:static!important;inset:auto!important;width:auto!important}
            .rymtk-head strong {font-size:14px;font-weight:650}
            .rymtk-count {color:#8fa4c0;font-size:11px;white-space:nowrap}
            .rymtk-ui .rymtk-search {width:100%;height:34px;margin:0 0 8px;padding:0 10px;border:1px solid #3d5273;border-radius:8px;
                background:#0d1520;color:#e8eef8;font:13px/1.4 inherit;outline:none;appearance:none;-webkit-appearance:none}
            .rymtk-ui .rymtk-search:focus {border-color:#6f9bff;box-shadow:0 0 0 2px #3d6ef533}
            .rymtk-ui .rymtk-search::-webkit-search-cancel-button {filter:invert(.7)}
            .rymtk-filter-grid {display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px}
            .rymtk-field {display:grid;gap:3px;min-width:0;color:#9fb3cc;font-size:11px}
            .rymtk-field-wide {grid-column:1/-1}
            .rymtk-ui .rymtk-field input,.rymtk-ui .rymtk-field select {width:100%;min-width:0;height:30px;padding:0 7px;
                border:1px solid #33455f;border-radius:7px;background:#0d1520;color:#e8eef8;font:12px/1.4 inherit;outline:none;
                appearance:none;-webkit-appearance:none}
            .rymtk-ui .rymtk-field input:focus,.rymtk-ui .rymtk-field select:focus {border-color:#6f9bff}
            .rymtk-range {display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:5px;min-width:0}
            .rymtk-range i {color:#6f83a0;font-style:normal;font-size:11px}
            .rymtk-flags {display:flex;flex-wrap:wrap;gap:4px 10px;margin-bottom:8px;color:#c8d6e8;font-size:12px}
            .rymtk-flags label {display:inline-flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap}
            .rymtk-flags input {width:15px;height:15px;margin:0;accent-color:#6f9bff}
            .rymtk-flags label.rymtk-new-toggle {color:#ffd166}
            .rymtk-tier-hint {margin:-2px 0 8px;color:#8fa4c0;font-size:11px;line-height:1.5;overflow-wrap:anywhere}
            .rymtk-sort-row {display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:8px}
            .rymtk-sort-row label {display:flex;align-items:center;gap:5px;flex:1 1 auto;min-width:0;color:#9fb3cc;font-size:12px}
            .rymtk-sort-row label span {flex:none;white-space:nowrap}
            .rymtk-ui .rymtk-sort-row select {min-width:0;max-width:100%;height:30px;padding:0 6px;border:1px solid #33455f;
                border-radius:7px;background:#0d1520;color:#e8eef8;font:12px/1.4 inherit;outline:none;appearance:none;-webkit-appearance:none}
            .rymtk-sort-row .rymtk-reset {min-height:28px;padding:3px 7px;font-size:11px;margin-left:auto}
            .rymtk-list-row {display:flex;align-items:center;gap:6px;margin:-2px 0 8px}
            .rymtk-list-row label {display:flex;align-items:center;gap:5px;min-width:0;color:#9fb3cc;font-size:12px;width:100%}
            .rymtk-list-row label span {flex:none;white-space:nowrap}
            .rymtk-ui .rymtk-list-row select {flex:1;min-width:0;height:30px;padding:0 6px;border:1px solid #33455f;border-radius:7px;
                background:#0d1520;color:#e8eef8;font:12px/1.4 inherit;text-overflow:ellipsis;outline:none;appearance:none;-webkit-appearance:none}
            .rymtk-ui a {color:#9fc1ff}
            .rymtk-tools {display:flex;flex-wrap:wrap;gap:5px;padding-top:8px;border-top:1px solid #283850}
            .rymtk-status {min-height:17px;margin:8px 2px 0;color:#9fb3cc;font-size:11px;line-height:1.5;overflow-wrap:anywhere}
            .rymtk-muted {color:#8fa4c0}
            .rymtk-cover-stack {display:inline-flex;flex-direction:column;align-items:center;max-inline-size:100%}
            .rymtk-cover-score {display:block;margin-block-start:3px;text-align:center;font:11px/1.25 system-ui,sans-serif;
                font-variant-numeric:tabular-nums}
            .rymtk-cover-score > span {display:block}
            .rymtk-cover-average {font-weight:650}
            .rymtk-discography-score {display:flex;align-items:baseline;gap:.5em;text-align:start;white-space:nowrap}
            .disco_release:has(.rymtk-name-line,.rymtk-disco-action-row,.rymtk-discography-score),
            .disco_release .disco_info:has(.rymtk-name-line,.rymtk-disco-action-row,.rymtk-discography-score) {block-size:auto;max-block-size:none}
            .disco_release .disco_info:has(.rymtk-name-line,.rymtk-disco-action-row) {flex-grow:1;min-inline-size:0}
            .disco_release .disco_mainline:has(.rymtk-name-line) {display:flex;align-items:center;gap:4px;inline-size:100%;max-inline-size:100%;
                min-inline-size:0;block-size:auto;max-block-size:none;white-space:nowrap;overflow:visible}
            .disco_release .disco_mainline :has(.rymtk-name-line) {display:flex;align-items:center;flex:1 1 0;inline-size:100%;min-inline-size:0;
                max-inline-size:100%;white-space:nowrap}
            .disco_release .disco_mainline .rymtk-name-line {display:block;flex:1 1 0;inline-size:100%;min-inline-size:0;max-inline-size:100%;
                white-space:nowrap;overflow:hidden}
            .disco_release .disco_info > .rymtk-name-line {inline-size:100%}
            @supports (overflow-x:clip) {
                .disco_release .disco_mainline .rymtk-name-line {overflow-x:clip;overflow-y:visible}
            }
            .rymtk-disco-action-row {display:flex;align-items:center;justify-content:space-between;flex-wrap:nowrap;gap:8px;
                inline-size:100%;max-inline-size:100%;min-inline-size:0;margin-block-start:4px}
            .rymtk-disco-action-row > :not(.rymtk-actions) {flex:0 1 auto;min-inline-size:0;max-inline-size:100%;margin:0;
                block-size:auto;max-block-size:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
            .rymtk-disco-action-row > :not(.rymtk-actions):empty {display:none}
            .rymtk-disco-action-row > .rymtk-actions {flex:none;margin:0;margin-inline-start:auto}
            .disco_release .disco_info > .rymtk-actions {display:inline-flex;margin:2px 0 0}
            .page_charts_section_charts_item_info,.page_charts_section_charts_item_title,
            .page_charts_section_charts_item_credited_links_primary,.disco_info,.page_artist_songs_song_info {min-inline-size:0}
            .page_charts_section_charts_item_title {inline-size:100%}
            /* 防止单行文字参与榜单列的固有宽度计算，把手机页面撑宽。 */
            .rymtk-name-line {display:block;flex:1 1 auto;contain:inline-size;min-inline-size:0;max-inline-size:100%;
                align-self:stretch;justify-self:stretch;overflow:hidden;white-space:nowrap}
            .rymtk-name-text {display:inline-block;flex:none;inline-size:max-content;max-inline-size:none;white-space:nowrap}
            .rymtk-actions {display:inline-flex;align-items:center;gap:2px;margin-inline-start:7px;vertical-align:middle;white-space:nowrap}
            .rymtk-actions button {display:inline-grid;place-items:center;width:23px;height:23px;margin:0;padding:0;
                border:1px solid #3a4c66;border-radius:6px;background:#1a2534;color:#9fb3cc;font:12px/1 system-ui,sans-serif;
                cursor:pointer;vertical-align:middle;appearance:none;-webkit-appearance:none;box-shadow:none}
            .rymtk-actions button:hover {color:#fff;border-color:#5c7aa6;background:#25374f}
            .rymtk-actions button.on {color:#ffd166;border-color:#7a5f22;background:#3a2f14}
            .rymtk-actions button.rymtk-heard.on {color:#7ee2a8;border-color:#2f6b4b;background:#153225}
            .rymtk-actions button.rymtk-hide.on {color:#ff9a9a;border-color:#803b3b;background:#3a1c1c}
            .rymtk-actions .rymtk-delta {display:inline-flex;align-items:center;height:20px;padding:0 5px;border-radius:9px;
                background:#24344a;color:#9fb3cc;font:10px/1 system-ui,sans-serif}
            .rymtk-actions .rymtk-delta.up {color:#7ee2a8;background:#173225}
            .rymtk-actions .rymtk-delta.down {color:#ff9a9a;background:#3a1c1c}
            .rymtk-actions .rymtk-delta.new {color:#ffd166;background:#3a2f14}
            .rymtk-actions .rymtk-delta.same {opacity:.65}
            .rymtk-off {display:none!important}
            .rymtk-marked-heard:not(.rymtk-marked-fav) .page_charts_section_charts_item_title {opacity:.72}
            .rymtk-marked-hidden {opacity:.55}
            .rymtk-focus {box-shadow:inset 0 0 0 2px #6f9bff!important;background:#6f9bff14!important;border-radius:6px}
            body.rymtk-compact .page_charts_section_charts_item {padding-top:2px!important;padding-bottom:2px!important}
            /* RYM 手机紧凑视图默认把流派整块折叠起来；这里强制保留，避免榜单只剩日期。 */
            body.setting_view_mode_mobile__compact .page_charts_section_charts_item_genres_descriptors_rating_frame {display:block!important}
            body.rymtk-noads .rymtk-ad-hidden,
            body.rymtk-noads .page_creative_frame,
            body.rymtk-noads [id^="frame-div-gpt-ad-"],
            body.rymtk-noads [id^="div-gpt-ad"],
            body.rymtk-noads [id^="google_ads_iframe"],
            body.rymtk-noads ins.adsbygoogle,
            body.rymtk-noads [data-google-query-id],
            body.rymtk-noads section[id*="_ad_"],
            body.rymtk-noads #page_charts_section_ad_top,
            body.rymtk-noads #page_charts_section_ad_bottom,
            body.rymtk-noads #page_charts_section_ad_side {display:none!important}
            .rymtk-quick-row {display:flex;gap:6px;margin:-2px 0 8px}
            .rymtk-quick-row .rymtk-quick {flex:1;min-height:32px}
            .rymtk-facet-controls {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin:8px 0}
            .rymtk-ui .rymtk-facet-controls select {min-width:0;max-width:100%;height:32px;padding:0 8px;border:1px solid #33455f;
                border-radius:7px;background:#0d1520;color:#e8eef8;font:12px/1.4 inherit;outline:none;appearance:none;-webkit-appearance:none}
            .rymtk-ui .rymtk-facet-controls select:focus {border-color:#6f9bff}
            .rymtk-facet-list {display:grid;gap:4px}
            .rymtk-ui .rymtk-facet-item {display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;
                min-height:0;padding:8px 10px;border:1px solid #2b3d55;border-radius:8px;background:#182335;color:#e8eef8;
                font:12px/1.35 inherit;text-align:left;white-space:normal}
            .rymtk-ui .rymtk-facet-item:hover {background:#22314a;border-color:#55719b}
            .rymtk-facet-name {overflow-wrap:anywhere}
            .rymtk-facet-count {flex:none;color:#9fb3cc;font-variant-numeric:tabular-nums}
            .rymtk-backdrop {position:fixed;inset:0;z-index:2147483606;display:grid;place-items:center;
                padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
                background:#0009;backdrop-filter:blur(2px);overscroll-behavior:contain}
            .rymtk-modal {display:flex;flex-direction:column;width:min(720px,100%);max-height:min(84vh,780px);
                max-height:min(84dvh,780px);overflow:hidden;padding:16px;border:1px solid #405679;border-radius:14px;
                background:#131b27;box-shadow:0 24px 80px #000b}
            .rymtk-modal-head {display:flex;flex:none;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;
                position:static!important;inset:auto!important;width:auto!important}
            .rymtk-modal-head h2 {margin:0;min-width:0;font-size:16px;font-weight:650;color:#e8eef8!important;overflow-wrap:anywhere}
            .rymtk-modal-head button {flex:none}
            .rymtk-modal-body {flex:0 1 auto;min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
            .rymtk-modal-body .rymtk-tools {margin-top:10px}
            .rymtk-modal-body > button,.rymtk-modal-body > a {margin-top:8px}
            .rymtk-modal-body h3 {margin:16px 0 6px;font-size:13px;font-weight:600;color:#c8d6e8!important}
            .rymtk-modal-body p {margin:6px 0}
            .rymtk-modal-body ul {margin:6px 0;padding-left:20px}
            .rymtk-modal-body li {margin:3px 0}
            body.rymtk-music-page {margin:0;background:#090d14;color:#f1f5fb;-webkit-font-smoothing:antialiased}
            .rymtk-ui.rymtk-music-results {--music-accent:#7c8cff;--music-accent-ink:#ffffff;--music-accent-soft:rgba(124,140,255,.16);
                --music-accent-border:rgba(124,140,255,.4);--music-accent-text:#aeb8ff;--music-glow:rgba(124,140,255,.12);
                --music-surface:#0e141f;--music-card:#141d2c;--music-card-hover:#182336;--music-nested:#0f1724;--music-input:#0a1019;
                --music-border:rgba(148,179,224,.15);--music-border-strong:rgba(148,179,224,.26);--music-muted:#8fa3be;
                width:min(calc(100% - 32px),820px);height:calc(100vh - 40px);height:calc(100dvh - 40px);margin:20px auto;
                display:flex;flex-direction:column;border:1px solid var(--music-border-strong);border-radius:22px;overflow:hidden;
                background:var(--music-surface);font-size:14px;box-shadow:0 22px 64px rgba(3,7,14,.68)}
            .rymtk-ui.rymtk-music-results[data-service="netease"] {--music-accent:#ef4850;--music-accent-ink:#ffffff;
                --music-accent-soft:rgba(239,72,80,.15);--music-accent-border:rgba(239,72,80,.42);--music-accent-text:#ff8b91;
                --music-glow:rgba(239,72,80,.16)}
            .rymtk-ui.rymtk-music-results[data-service="qq"] {--music-accent:#25c977;--music-accent-ink:#062314;
                --music-accent-soft:rgba(37,201,119,.14);--music-accent-border:rgba(37,201,119,.42);--music-accent-text:#6ae8a8;
                --music-glow:rgba(37,201,119,.15)}
            .rymtk-music-header {flex:none;padding:16px 18px 14px;border-bottom:1px solid var(--music-border);
                background:radial-gradient(ellipse 85% 130% at 12% 0%,var(--music-glow),transparent 70%),var(--music-surface)}
            .rymtk-music-title {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
            .rymtk-music-brand {display:flex;align-items:center;gap:8px;min-width:0}
            .rymtk-music-brand-dot {width:10px;height:10px;border-radius:50%;flex:none;background:var(--music-accent);
                box-shadow:0 0 0 4px var(--music-accent-soft)}
            .rymtk-music-title h1 {margin:0;min-width:0;font-size:18px;font-weight:700;line-height:1.25;letter-spacing:-.01em;
                color:#f5f7fc;overflow-wrap:anywhere}
            .rymtk-music-count {flex:none;padding:2px 8px;border-radius:999px;background:var(--music-accent-soft);
                color:var(--music-accent-text);font-size:11.5px;font-weight:600;font-variant-numeric:tabular-nums}
            .rymtk-music-head-links {display:flex;flex-wrap:wrap;align-items:center;gap:6px;flex:none}
            .rymtk-ui .rymtk-music-head-link {display:inline-flex;align-items:center;justify-content:center;min-height:30px;
                padding:4px 10px;border:1px solid var(--music-border-strong);border-radius:999px;background:rgba(255,255,255,.04);
                color:#d5e1f2;font-size:12px;font-weight:500;text-decoration:none;white-space:nowrap;transition:background .15s,border-color .15s,color .15s}
            .rymtk-ui .rymtk-music-head-link:hover {background:var(--music-accent-soft);border-color:var(--music-accent-border);color:#fff}
            .rymtk-music-query {display:flex;align-items:center;gap:6px;padding:4px;border:1px solid var(--music-border-strong);
                border-radius:14px;background:var(--music-input);transition:border-color .15s,box-shadow .15s}
            .rymtk-music-query:focus-within {border-color:var(--music-accent);box-shadow:0 0 0 3px var(--music-accent-soft)}
            .rymtk-music-query input {flex:1;min-width:0;min-height:38px;padding:6px 10px;border:0;border-radius:10px;
                background:transparent;color:#f5f7fc;font:16px/1.35 system-ui,-apple-system,sans-serif;outline:none;appearance:none;-webkit-appearance:none}
            .rymtk-music-query input::placeholder {color:#6d809b}
            .rymtk-music-query input::-webkit-search-cancel-button {filter:invert(.75)}
            .rymtk-ui .rymtk-music-query button {flex:none;min-height:38px;padding:0 16px;border:0;border-radius:10px;
                background:var(--music-accent);color:var(--music-accent-ink);font-size:13.5px;font-weight:700;letter-spacing:.01em}
            .rymtk-ui .rymtk-music-query button:hover {filter:brightness(1.08)}
            .rymtk-music-types {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin:10px 0 0;padding:4px;
                border:1px solid var(--music-border);border-radius:12px;background:var(--music-input);min-width:0}
            .rymtk-music-type {position:relative;display:grid;cursor:pointer}
            .rymtk-music-type input {position:absolute;width:1px;height:1px;opacity:0}
            .rymtk-music-type span {display:grid;place-items:center;min-height:34px;border-radius:8px;color:var(--music-muted);
                font-size:13px;font-weight:500;transition:background .15s,color .15s}
            .rymtk-music-type input:checked + span {background:var(--music-accent-soft);color:var(--music-accent-text);
                box-shadow:inset 0 0 0 1px var(--music-accent-border);font-weight:700}
            .rymtk-music-type input:focus-visible + span {outline:2px solid var(--music-accent);outline-offset:-2px}
            .rymtk-music-results-body {flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:14px 18px 18px;
                -webkit-overflow-scrolling:touch}
            .rymtk-music-list {list-style:none;margin:0;padding:0;display:grid;gap:10px}
            .rymtk-music-list > li {min-width:0;background:var(--music-card);border:1px solid var(--music-border);border-radius:14px;
                padding:12px;overflow-wrap:anywhere;transition:border-color .15s,background .15s}
            .rymtk-music-list > li:hover {border-color:var(--music-border-strong)}
            .rymtk-music-list > li > p {margin:6px 0}
            .rymtk-music-list > li.rymtk-import-matched {border-color:rgba(46,204,135,.4);box-shadow:inset 3px 0 0 #2ecc87}
            .rymtk-music-list > li.rymtk-import-skipped {opacity:.62}
            .rymtk-music-list > li.rymtk-sync-target {border-color:rgba(46,204,135,.5);box-shadow:inset 3px 0 0 #2ecc87}
            .rymtk-music-track {display:flex;align-items:center;gap:12px;margin-bottom:10px;min-width:0;overflow-wrap:anywhere}
            .rymtk-music-track > div {flex:1;min-width:0}
            .rymtk-music-track strong {display:block;font-size:15px;font-weight:650;line-height:1.35;color:#f4f7fc}
            .rymtk-music-cover {width:54px;height:54px;flex:none;object-fit:cover;border-radius:10px;background:#1e2b40;
                border:1px solid rgba(255,255,255,.07)}
            .rymtk-music-cover-fallback {display:grid;place-items:center;color:var(--music-accent-text);font-size:20px;
                background:linear-gradient(135deg,var(--music-accent-soft),rgba(255,255,255,.04))}
            .rymtk-music-track-num {width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:8px;
                background:rgba(255,255,255,.05);color:var(--music-muted);font-size:12px;font-weight:650;font-variant-numeric:tabular-nums}
            .rymtk-music-sub {display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin-top:3px;min-width:0}
            .rymtk-music-artist {display:inline-block;color:#b2c3dc;font-size:13px;line-height:1.35}
            .rymtk-music-album {display:inline-block;color:var(--music-muted);font-size:12px;line-height:1.35}
            .rymtk-music-actions {display:flex;flex-wrap:wrap;gap:6px;align-items:center}
            .rymtk-music-actions a {display:inline-flex;align-items:center;justify-content:center;min-height:34px;padding:0 11px;text-decoration:none}
            .rymtk-music-result-actions {gap:7px}
            .rymtk-music-result-actions > a,.rymtk-ui .rymtk-music-result-actions > button {min-height:34px;padding:4px 12px;
                border-radius:9px;font-size:12.5px;font-weight:550;line-height:1.25}
            .rymtk-ui .rymtk-music-primary-action {display:inline-flex;align-items:center;justify-content:center;min-height:34px;
                padding:4px 12px;border:1px solid transparent;border-radius:9px;background:var(--music-accent);
                color:var(--music-accent-ink);font-size:12.5px;font-weight:700;text-decoration:none;white-space:nowrap}
            .rymtk-ui .rymtk-music-primary-action:hover {filter:brightness(1.08)}
            .rymtk-ui .rymtk-music-chip {display:inline-flex;align-items:center;justify-content:center;min-height:34px;
                padding:4px 11px;border:1px solid var(--music-border-strong);border-radius:9px;background:rgba(255,255,255,.045);
                color:#dce6f5;font-size:12.5px;font-weight:550;text-decoration:none;white-space:nowrap;transition:background .15s,border-color .15s}
            .rymtk-ui .rymtk-music-chip:hover {background:rgba(255,255,255,.1);border-color:rgba(165,193,235,.4);color:#fff}
            .rymtk-music-details-wrap {margin-top:10px;border-top:1px solid var(--music-border);display:grid;gap:2px}
            .rymtk-music-detail {margin:0;min-width:0}
            .rymtk-music-detail + .rymtk-music-detail {border-top:1px solid rgba(148,179,224,.09)}
            .rymtk-music-detail summary {display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px;
                padding:6px 2px;color:#b8c8df;font-size:12.5px;font-weight:600;cursor:pointer;list-style:none;user-select:none}
            .rymtk-music-detail summary::-webkit-details-marker {display:none}
            .rymtk-music-detail summary::after {content:'›';font-size:16px;line-height:1;color:var(--music-muted);transition:transform .16s}
            .rymtk-music-detail[open] > summary {color:var(--music-accent-text)}
            .rymtk-music-detail[open] > summary::after {transform:rotate(90deg);color:var(--music-accent-text)}
            .rymtk-music-detail-body {padding:4px 0 6px;color:var(--music-muted);font-size:13px}
            .rymtk-music-detail-body > p {margin:6px 0 0}
            .rymtk-music-detail-body > p:empty {display:none}
            .rymtk-music-detail-body > p + .rymtk-music-chip {margin-top:8px}
            .rymtk-music-detail .rymtk-music-list {gap:7px}
            .rymtk-music-detail .rymtk-music-list > li {background:var(--music-nested);border-radius:11px;padding:9px 10px}
            .rymtk-music-detail .rymtk-music-track {gap:10px;margin-bottom:7px}
            .rymtk-music-detail .rymtk-music-track strong {font-size:13.5px}
            .rymtk-music-detail .rymtk-music-result-actions > a,.rymtk-ui .rymtk-music-detail .rymtk-music-result-actions > button {min-height:30px;padding:3px 9px;font-size:12px}
            .rymtk-music-comments > li {display:grid;gap:4px}
            .rymtk-music-comment-author {font-size:12px;font-weight:650;color:var(--music-accent-text)}
            .rymtk-music-detail li p {margin:0;color:#d8e3f2;font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
            .rymtk-music-detail-more {margin-top:8px;width:100%}
            .rymtk-music-empty {display:grid;justify-items:center;gap:12px;padding:36px 20px;text-align:center;
                border:1px dashed var(--music-border-strong);border-radius:16px;background:rgba(255,255,255,.02);color:var(--music-muted)}
            .rymtk-music-empty p {margin:0;font-size:14px;line-height:1.55;color:#cbd7ea}
            .rymtk-music-sync {display:grid;gap:6px;align-content:start;margin:0 0 12px;padding:11px 12px;
                border:1px solid var(--music-accent-border);border-radius:13px;
                background:linear-gradient(135deg,var(--music-accent-soft),rgba(255,255,255,.03));color:#e8effa;font-size:12.5px;line-height:1.5}
            .rymtk-music-sync strong {font-size:13px;color:#f5f8ff}
            .rymtk-music-sync p {margin:0;overflow-wrap:anywhere}
            .rymtk-music-sync-status {color:#c6d4e8}
            .rymtk-music-sync.ok {border-color:rgba(46,204,135,.5);background:linear-gradient(135deg,rgba(46,204,135,.16),rgba(255,255,255,.03))}
            .rymtk-music-sync.err {border-color:rgba(240,101,109,.5);background:linear-gradient(135deg,rgba(240,101,109,.14),rgba(255,255,255,.03))}
            .rymtk-music-sync .rymtk-music-actions {margin-top:2px}
            .rymtk-music-sync-pick {display:grid;gap:5px;min-width:0;color:#c6d4e8;font-size:12px}
            .rymtk-music-sync-pick select {width:100%;min-width:0;min-height:36px;padding:6px 8px;border:1px solid var(--music-border-strong);
                border-radius:9px;background:var(--music-input);color:#f0f3ff;font-size:14px}
            .rymtk-music-sync-hint {color:#b7c7dd;font-size:12px;line-height:1.5}
            .rymtk-music-sync-option {display:flex;align-items:center;gap:8px;margin:10px 0 0;padding:9px 10px;
                border:1px solid #33455f;border-radius:9px;background:#0d1520;color:#e8eef8;font-size:13px;line-height:1.4;cursor:pointer}
            .rymtk-music-sync-option input {width:16px;height:16px;margin:0;flex:none;accent-color:#6f9bff}
            .rymtk-music-account {flex:none;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;
                padding:10px 18px;border-top:1px solid var(--music-border);background:#0c121c}
            .rymtk-music-login {display:flex;align-items:center;justify-content:flex-end;gap:6px;min-width:0;flex:1}
            .rymtk-music-login a {flex:none}
            .rymtk-music-account-status {white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px;color:#a9bbd4}
            .rymtk-music-account-status[data-state="ok"] {color:#8ee9be}
            .rymtk-ui button.rymtk-minimize {flex:none;width:32px;height:32px;padding:0;border-radius:50%;font:22px/1 system-ui;
                color:var(--music-accent-text);background:var(--music-accent-soft);border:1px solid var(--music-accent-border)}
            .rymtk-music-title.rymtk-search-title {flex-wrap:nowrap}
            .rymtk-search-title .rymtk-music-brand {flex:none;gap:5px}
            .rymtk-search-title h1 {font-size:16px;white-space:nowrap}
            .rymtk-music-header > .rymtk-music-head-links {margin-bottom:10px}
            .rymtk-ui.rymtk-music-results.rymtk-collapsed {height:auto;min-height:0}
            .rymtk-collapsed .rymtk-music-title {margin:0}
            .rymtk-collapsed .rymtk-music-header > :not(.rymtk-music-title),.rymtk-collapsed .rymtk-music-results-body {display:none}
            .rymtk-ui.rymtk-restore {position:fixed;right:12px;bottom:calc(18px + env(safe-area-inset-bottom));z-index:2147483646;
                padding:10px 16px;border:1px solid #526484;border-radius:24px;color:white;background:#152138;box-shadow:0 4px 18px #0004;cursor:pointer}
            .rymtk-music-results button.rymtk-primary {border-color:transparent;background:var(--music-accent);color:var(--music-accent-ink);font-weight:700}
            .rymtk-music-results button.rymtk-primary:hover {filter:brightness(1.08);background:var(--music-accent)}
            .rymtk-import-controls {display:grid;gap:8px;min-width:0;min-inline-size:0;margin-top:8px}
            footer.rymtk-import-controls {display:grid;flex:0 1 auto;margin-top:0;max-height:46vh;max-height:46dvh;overflow-y:auto;overscroll-behavior:contain;
                padding:12px 18px;gap:9px;align-items:stretch;justify-content:stretch}
            .rymtk-import-controls label {display:grid;gap:4px;min-width:0}
            .rymtk-import-controls :is(input:not([type=checkbox]),select) {width:100%;min-width:0;min-height:38px;
                padding:6px 10px;border:1px solid var(--music-border-strong);border-radius:10px;background:var(--music-input);color:#f0f3ff;font-size:16px}
            .rymtk-import-controls button {min-height:36px;border-radius:9px}
            .rymtk-import-controls [role=status],.rymtk-import-source {overflow-wrap:anywhere}
            .rymtk-import-controls [role=status]:empty {display:none}
            .rymtk-import-source {margin:0;color:var(--music-muted);font-size:12.5px;line-height:1.45}
            .rymtk-import-controls [hidden],.rymtk-music-list > li[hidden],.rymtk-import-links[hidden] {display:none!important}
            @media (max-width:700px) {
                .rymtk-ui.rymtk-music-results {width:100%;height:100vh;height:100dvh;margin:0;border:0;border-radius:0;box-shadow:none}
                .rymtk-music-header {padding:max(12px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) 12px max(14px,env(safe-area-inset-left))}
                .rymtk-music-results-body {padding:12px max(12px,env(safe-area-inset-right)) 16px max(12px,env(safe-area-inset-left))}
                .rymtk-music-account,footer.rymtk-import-controls {padding:9px max(12px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
                .rymtk-music-cover {width:50px;height:50px}
            }
            @media (max-height:520px) {
                .rymtk-ui.rymtk-music-results {height:auto;min-height:100vh;min-height:100dvh;overflow:visible}
                .rymtk-music-results-body {overflow:visible}
                footer.rymtk-import-controls {max-height:none;overflow:visible}
            }
            .rymtk-playlist-choices label {display:grid;grid-template-columns:minmax(0,1fr);gap:4px;margin:8px 0;overflow-wrap:anywhere}
            .rymtk-playlist-choices select {width:100%;min-width:0;min-height:40px;padding:0 8px;border:1px solid #33455f;
                border-radius:7px;background:#0d1520;color:#e8eef8;text-overflow:ellipsis}
            .rymtk-stat-grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}
            .rymtk-stat {padding:8px 10px;border:1px solid #2b3d55;border-radius:9px;background:#182335}
            .rymtk-stat span {display:block;color:#8fa4c0;font-size:11px}
            .rymtk-stat b {display:block;margin-top:2px;font-size:17px;font-weight:650}
            .rymtk-bar-row {display:grid;grid-template-columns:minmax(72px,36%) minmax(0,1fr) 52px;align-items:center;gap:8px;margin:4px 0;font-size:12px}
            .rymtk-bar-label {color:#a9bcd4;white-space:normal;overflow-wrap:anywhere;line-height:1.3}
            .rymtk-ui button.rymtk-bar-row {display:grid;width:100%;min-height:0;padding:4px;border:0;border-radius:6px;
                background:transparent;text-align:left;white-space:normal}
            .rymtk-ui button.rymtk-bar-row:hover {background:#1b2738}
            .rymtk-ui button.rymtk-bar-row:active {background:#22314a}
            .rymtk-bar-track {height:10px;overflow:hidden;border-radius:6px;background:#1d2a3d}
            .rymtk-bar-fill {display:block;height:100%;border-radius:6px;background:linear-gradient(90deg,#3d6ef5,#8a4df0)}
            .rymtk-bar-value {color:#c8d6e8;text-align:right;font-variant-numeric:tabular-nums}
            .rymtk-form-row {display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;margin-bottom:10px}
            .rymtk-form-row label {display:grid;gap:4px;flex:1 1 140px;min-width:0;max-width:100%;color:#9fb3cc;font-size:11px}
            .rymtk-ui .rymtk-form-row select {width:100%;min-width:0;max-width:100%;height:32px;padding:0 8px;border:1px solid #33455f;
                border-radius:7px;background:#0d1520;color:#e8eef8;font:12px/1.4 inherit;outline:none;appearance:none;-webkit-appearance:none}
            .rymtk-ui .rymtk-form-row input {width:100%;min-width:0;max-width:100%;height:32px;padding:0 8px;border:1px solid #33455f;
                border-radius:7px;background:#0d1520;color:#e8eef8;font:12px/1.4 inherit;outline:none;appearance:none;-webkit-appearance:none}
            .rymtk-ui .rymtk-form-row input:focus,.rymtk-ui .rymtk-form-row select:focus {border-color:#6f9bff}
            .rymtk-form-row label.rymtk-wide {flex:1 1 260px}
            .rymtk-ui .rymtk-field select,.rymtk-ui .rymtk-sort-row select,.rymtk-ui .rymtk-list-row select,
            .rymtk-ui .rymtk-form-row select,.rymtk-ui .rymtk-facet-controls select {
                padding-right:24px;background-repeat:no-repeat;background-position:right 8px center;
                background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath fill='none' stroke='%239fb3cc' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round' d='M1 1l4 4 4-4'/%3E%3C/svg%3E")
            }
            .rymtk-check-row {display:flex;flex-wrap:wrap;gap:6px 12px;margin:8px 0;color:#c8d6e8;font-size:12px}
            .rymtk-check-row label {display:inline-flex;align-items:center;gap:4px;cursor:pointer}
            .rymtk-check-row input {width:15px;height:15px;margin:0;accent-color:#6f9bff}
            .rymtk-lastfm-log {margin-top:8px;padding:8px;max-height:220px;overflow:auto;border:1px solid #2b3d55;border-radius:8px;
                background:#0d1520;color:#b9c9dd;font:11px/1.5 ui-monospace,monospace;white-space:pre-wrap}
            .rymtk-lastfm-log[hidden] {display:none!important}
            .rymtk-export-preview {margin:8px 0 0;padding:8px;max-height:190px;max-width:100%;overflow:auto;border:1px solid #2b3d55;
                border-radius:8px;background:#0d1520;color:#b9c9dd;font:11px/1.5 ui-monospace,monospace;white-space:pre}
            .rymtk-playlist-preview {display:block;width:100%;resize:vertical;white-space:pre-wrap;overflow-wrap:anywhere}
            .rymtk-menu {position:fixed;z-index:2147483605;display:grid;gap:1px;min-width:210px;max-width:calc(100vw - 16px);
                max-height:70vh;max-height:70dvh;overflow:auto;overscroll-behavior:contain;
                padding:5px;border:1px solid #45597a;border-radius:10px;background:#131b27;box-shadow:0 14px 44px #000a}
            .rymtk-menu-backdrop {position:fixed;inset:0;z-index:2147483604;background:transparent}
            .rymtk-menu-label {max-width:min(280px,calc(100vw - 36px));padding:3px 8px;color:#8fa4c0;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
            .rymtk-menu a,.rymtk-menu button {display:flex;align-items:center;gap:8px;width:100%;min-height:30px;padding:5px 8px;
                border:0;border-radius:6px;background:transparent;color:#e8eef8;font:12px/1.3 inherit;text-align:left;
                text-decoration:none;cursor:pointer;white-space:nowrap}
            .rymtk-menu a:hover,.rymtk-menu button:hover {background:#22314a}
            .rymtk-menu hr {width:100%;margin:4px 0;border:0;border-top:1px solid #2b3d55}
            .rymtk-keys {display:grid;grid-template-columns:max-content minmax(0,1fr);gap:5px 12px;margin:8px 0;font-size:12px}
            .rymtk-keys dt {color:#c8d6e8}
            .rymtk-keys dd {margin:0;color:#9fb3cc}
            .rymtk-ui kbd {padding:1px 5px;border:1px solid #3d5273;border-bottom-width:2px;border-radius:5px;background:#1b2738;
                color:#dfe8f5;font:11px/1.5 ui-monospace,monospace}
            @media (max-width:640px) {
                .rymtk-panel {left:max(8px,env(safe-area-inset-left))!important;right:max(8px,env(safe-area-inset-right))!important;
                    top:auto!important;bottom:calc(8px + env(safe-area-inset-bottom))!important;width:auto!important;
                    max-height:64vh!important;max-height:min(68dvh,calc(100dvh - 16px - env(safe-area-inset-top) - env(safe-area-inset-bottom)))!important}
                .rymtk-backdrop {padding:max(10px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left))}
                .rymtk-modal {padding:12px;max-height:88vh;max-height:min(88dvh,calc(100dvh - max(10px,env(safe-area-inset-top)) - max(10px,env(safe-area-inset-bottom))))}
                .rymtk-flags label,.rymtk-check-row label {min-height:28px}
                .rymtk-ui.rymtk-eye {width:44px;height:44px}
                .rymtk-actions button {width:28px;height:28px}
                .rymtk-user-list-table td.list_art {width:clamp(48px,16vw,68px)}
                .rymtk-user-list-table td.list_art img {width:100%;height:auto}
                .rymtk-user-list-table td.main_entry > .rymtk-actions {
                    display:flex;width:max-content;max-width:100%;flex-wrap:wrap;margin:4px 0 0
                }
                .page_charts_section_charts_item_title:has(.rymtk-name-line) {display:block}
                .page_charts_section_charts_item_title .rymtk-actions {margin:3px 0 0}
                .rymtk-chart-actions-inline .page_charts_section_charts_item_title:has(.rymtk-name-line) {
                    display:block;position:relative;box-sizing:border-box;padding-inline-end:4ch
                }
                .rymtk-chart-actions-inline .page_charts_section_charts_item_title .rymtk-name-line {inline-size:100%}
                .rymtk-chart-actions-inline .page_charts_section_charts_item_title::after,
                .rymtk-chart-actions-inline .page_charts_section_charts_item_title :is(.page_charts_section_charts_item_rank,.page_charts_section_charts_item_number) {
                    position:absolute;inset-block-start:0;inset-inline-end:0;margin:0;padding:0;text-align:end;white-space:nowrap
                }
                .rymtk-artist-action-row {display:flex;align-items:center;gap:4px;inline-size:100%;min-inline-size:0}
                .rymtk-artist-action-row .rymtk-name-line {align-self:auto}
                .rymtk-artist-action-row .rymtk-actions {flex:none;margin:0}
                .disco_release .disco_info:has(> a img.image_release):has(> .disco_mainline):has(> .rymtk-disco-action-row) {
                    display:grid;grid-template-columns:clamp(34px,11vw,44px) minmax(0,1fr);
                    grid-template-areas:"cover title" "cover controls";column-gap:8px;row-gap:3px;align-items:center
                }
                .disco_release .disco_info:has(> .disco_mainline):has(> .rymtk-disco-action-row) > a:has(img.image_release) {
                    display:block;grid-area:cover;margin:0;min-inline-size:0
                }
                .disco_release .disco_info:has(> .disco_mainline):has(> .rymtk-disco-action-row) > a img.image_release {
                    display:block;float:none;margin:0;inline-size:100%;block-size:auto;aspect-ratio:1;object-fit:contain
                }
                .disco_release .disco_info > .disco_mainline {grid-area:title}
                .disco_release .disco_info:has(> a img.image_release) > .rymtk-disco-action-row {grid-area:controls;margin-block-start:0}
                .disco_release .disco_info > .rymtk-discography-score {grid-column:2}
                .rymtk-disco-action-row {gap:6px}
                .rymtk-disco-action-row .rymtk-actions button {width:24px;height:24px;font-size:11px}
                .rymtk-bar-row {grid-template-columns:minmax(60px,40%) minmax(0,1fr) 46px}
            }
            .rymtk-tr-bar {display:flex;justify-content:flex-end;align-items:center;gap:6px;margin:0 0 4px;line-height:1}
            .rymtk-tr-btn {display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;
                min-width:28px;min-height:24px;padding:2px 9px;border:1px solid rgba(104,132,174,.55);border-radius:7px;
                background:rgba(112,142,188,.12);color:inherit;font:600 12px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;
                letter-spacing:normal;text-transform:none;text-decoration:none;white-space:nowrap;vertical-align:middle;
                cursor:pointer;appearance:none;-webkit-appearance:none;-webkit-tap-highlight-color:transparent}
            .rymtk-tr-btn:hover {background:rgba(112,142,188,.24);border-color:rgba(104,132,174,.85)}
            .rymtk-tr-btn:active {background:rgba(112,142,188,.34)}
            .rymtk-tr-btn:disabled {opacity:.65;cursor:default}
            .rymtk-tr-btn-inline {margin-left:8px}
            .rymtk-tr-box {display:block;clear:both;box-sizing:border-box;margin:10px 0 4px;padding:9px 11px;
                border:1px solid rgba(110,140,190,.45);border-left:3px solid #4f7fe6;border-radius:8px;
                background:rgba(110,140,190,.10);color:inherit;font:inherit;line-height:1.65;text-align:left;letter-spacing:normal}
            .rymtk-tr-box[hidden] {display:none!important}
            .rymtk-tr-label {margin:0 0 4px;font:600 11px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;opacity:.65;letter-spacing:.02em}
            .rymtk-tr-text {white-space:pre-wrap;overflow-wrap:anywhere}
            .rymtk-tr-box.rymtk-tr-loading .rymtk-tr-text {opacity:.72}
            .rymtk-tr-box.rymtk-tr-error {border-color:rgba(220,110,110,.55);border-left-color:#d76a6a;background:rgba(220,110,110,.10)}
            .rymtk-tr-box.rymtk-tr-error .rymtk-tr-text {opacity:1}
            @media (max-width:700px) {
                .rymtk-tr-btn {min-height:28px;padding:3px 11px;font-size:13px}
            }
        `;
        (document.head || document.documentElement).append(style);
    }

    // #endregion
    // #region 悬浮球与面板

    function bindDrag(eye, panel) {
        const margin = 8;
        const gap = 8;
        let position = getJSON(POSITION_KEY, null);
        if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) position = { x: 1, y: 0.12 };
        let drag = null;
        let frame = 0;
        let suppressClick = false;
        const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

        function eyeSize() {
            return { width: eye.offsetWidth || 46, height: eye.offsetHeight || 46 };
        }

        function moveEye(left, top) {
            const { width, height } = eyeSize();
            const { width: vw, height: vh } = viewportSize();
            const x = clamp(left, margin, vw - width - margin);
            const y = clamp(top, margin, vh - height - margin);
            eye.style.left = `${x}px`;
            eye.style.top = `${y}px`;
            eye.style.right = 'auto';
            return { x, y };
        }

        function placePanel() {
            if (panel.hidden) return;
            if (mobileChartLayout.matches) {
                panel.style.left = '';
                panel.style.top = '';
                panel.style.maxHeight = '';
                return;
            }
            const { width: vw, height: vh } = viewportSize();
            const rect = eye.getBoundingClientRect();
            const panelWidth = panel.offsetWidth;
            const panelHeight = panel.scrollHeight;
            if (!panelWidth) return;
            const left = clamp(rect.right - panelWidth, margin, vw - panelWidth - margin);
            const below = rect.bottom + gap;
            const spaceBelow = vh - margin - below;
            const spaceAbove = rect.top - gap - margin;
            let top;
            let maxHeight;
            if (panelHeight <= spaceBelow || spaceBelow >= spaceAbove) {
                top = below;
                maxHeight = spaceBelow;
            } else {
                maxHeight = spaceAbove;
                top = rect.top - gap - Math.min(panelHeight, Math.max(0, maxHeight));
            }
            const available = Math.max(120, vh - margin * 2);
            const finalMaxHeight = Math.min(available, Math.max(120, maxHeight));
            panel.style.left = `${left}px`;
            panel.style.top = `${clamp(top, margin, vh - margin - Math.min(panelHeight, finalMaxHeight))}px`;
            panel.style.maxHeight = `${finalMaxHeight}px`;
        }

        function sync() {
            const { width, height } = eyeSize();
            const { width: vw, height: vh } = viewportSize();
            moveEye(position.x * Math.max(0, vw - width), position.y * Math.max(0, vh - height));
            placePanel();
        }

        eye.addEventListener('pointerdown', (event) => {
            if (!event.isPrimary || event.button !== 0) return;
            suppressClick = false;
            const rect = eye.getBoundingClientRect();
            drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top, moved: false };
            try { eye.setPointerCapture(event.pointerId); } catch { /* 忽略合成事件或不支持捕获的指针。 */ }
        });
        eye.addEventListener('pointermove', (event) => {
            if (drag?.id !== event.pointerId) return;
            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;
            if (!drag.moved && Math.hypot(dx, dy) < 6) return;
            drag.moved = true;
            drag.x = drag.left + dx;
            drag.y = drag.top + dy;
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                if (drag?.moved) {
                    moveEye(drag.x, drag.y);
                    placePanel();
                }
            });
        });
        function end(event) {
            if (drag?.id !== event.pointerId) return;
            if (frame) cancelAnimationFrame(frame);
            frame = 0;
            if (drag.moved) {
                const left = event.type === 'pointerup' ? drag.left + event.clientX - drag.startX : eye.offsetLeft;
                const top = event.type === 'pointerup' ? drag.top + event.clientY - drag.startY : eye.offsetTop;
                const { x, y } = moveEye(left, top);
                const { width, height } = eyeSize();
                const { width: vw, height: vh } = viewportSize();
                position = {
                    x: x / Math.max(1, vw - width),
                    y: y / Math.max(1, vh - height),
                };
                setJSON(POSITION_KEY, position);
                suppressClick = true;
            }
            drag = null;
            placePanel();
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
        sync();
        return sync;
    }

    function setPanelOpen(open, options = {}) {
        if (!ui) return;
        ui.panel.hidden = !open;
        ui.eye.setAttribute('aria-expanded', String(open));
        ui.eye.title = open ? '收起榜单工具包' : '打开榜单工具包';
        ui.eye.setAttribute('aria-label', ui.eye.title);
        if (options.persist !== false) setJSON(OPEN_KEY, open);
        if (open) requestAnimationFrame(() => ui?.place());
        else closeMenus();
    }

    function numberInput(placeholder, { min, max, step, inputMode } = {}) {
        const input = element('input');
        input.type = 'number';
        input.placeholder = placeholder;
        input.inputMode = inputMode || (typeof step === 'number' && !Number.isInteger(step) ? 'decimal' : 'numeric');
        if (min !== undefined) input.min = String(min);
        if (max !== undefined) input.max = String(max);
        if (step !== undefined) input.step = String(step);
        return input;
    }

    function field(labelText, input, wide = false) {
        const label = element('label', '', `rymtk-field${wide ? ' rymtk-field-wide' : ''}`);
        label.append(element('span', labelText), input);
        return label;
    }

    function mountUI() {
        state.settings = loadSettings();

        const eye = button('', () => setPanelOpen(ui?.panel.hidden ?? true), 'rymtk-ui rymtk-eye');
        eye.innerHTML = EYE_ICON;
        eye.id = 'rymtk-eye';
        eye.setAttribute('aria-controls', 'rymtk-panel');
        eye.setAttribute('aria-expanded', 'false');

        const panel = element('aside', '', 'rymtk-ui rymtk-panel');
        panel.id = 'rymtk-panel';
        panel.setAttribute('aria-label', 'RYM 榜单工具包');
        panel.hidden = true;

        const head = element('div', '', 'rymtk-head');
        const count = element('span', '', 'rymtk-count');
        head.append(element('strong', 'RYM 榜单工具包'), count);

        const search = element('input', '', 'rymtk-search');
        search.type = 'search';
        search.placeholder = '搜索歌名 / 歌手 / 流派（/）';
        search.setAttribute('aria-label', '搜索榜单');

        const listRow = element('div', '', 'rymtk-list-row');
        const listSelect = element('select');
        listSelect.setAttribute('aria-label', '选择列表');
        const listLabel = element('label');
        listLabel.append(element('span', '当前列表'), listSelect);
        listSelect.title = '选择工具包要筛选、排序和统计的页面内列表';
        listRow.append(listLabel);
        listRow.hidden = true;

        const yearFrom = numberInput('不限', { min: 1800, max: 2100, step: 1 });
        yearFrom.setAttribute('aria-label', '起始年份');
        const yearTo = numberInput('不限', { min: 1800, max: 2100, step: 1 });
        yearTo.setAttribute('aria-label', '结束年份');
        const range = element('span', '', 'rymtk-range');
        range.append(yearFrom, element('i', '–'), yearTo);

        const ratingMin = numberInput('0', { min: 0, max: 5, step: 0.05 });
        ratingMin.setAttribute('aria-label', '最低评分');
        const ratingsMin = numberInput('0', { min: 0, step: 10 });
        ratingsMin.setAttribute('aria-label', '最少评分人数');
        const maxRatings = numberInput('不限', { min: 0, step: 10 });
        maxRatings.setAttribute('aria-label', '最多评分人数');
        const minAgeMonths = numberInput('不限', { min: 0, step: 1 });
        minAgeMonths.setAttribute('aria-label', '发行满多少个月');
        minAgeMonths.title = '按发行日期计算；页面只显示年份时按当年 7 月估算，只显示年月时按当月 15 日估算。';
        const tierSelect = element('select');
        tierSelect.setAttribute('aria-label', '档位筛选');
        for (const [value, label] of [['', '自定义'], ...Object.entries(LIBRARY_TIERS).map(([key, tier]) => [key, tier.label])]) {
            const option = element('option', label);
            option.value = value;
            tierSelect.append(option);
        }
        const tierHint = element('p', '', 'rymtk-tier-hint');
        tierHint.hidden = true;

        const grid = element('div', '', 'rymtk-filter-grid');
        grid.append(
            field('档位筛选', tierSelect, true),
            field('年份', range, true),
            field('评分 ≥', ratingMin),
            field('评分数 ≥', ratingsMin),
            field('评分数 ≤', maxRatings),
            field('发行满（月）', minAgeMonths),
        );
        const marqueeInput = numberInput('', { min: 0, max: 120, step: 1 });
        marqueeInput.value = String(marqueeSpeed);
        grid.append(field('跑马灯速度（像素/秒，0 关闭）', marqueeInput, true));
        marqueeInput.addEventListener('input', () => {
            if (marqueeInput.value === '' || !marqueeInput.validity.valid) return;
            marqueeSpeed = marqueeInput.valueAsNumber;
            setJSON(MARQUEE_SPEED_KEY, marqueeSpeed);
            refreshMarquees();
        });
        marqueeInput.addEventListener('change', () => { marqueeInput.value = String(marqueeSpeed); });

        const favOnly = element('input');
        favOnly.type = 'checkbox';
        const hideHeard = element('input');
        hideHeard.type = 'checkbox';
        const showHidden = element('input');
        showHidden.type = 'checkbox';
        const compact = element('input');
        compact.type = 'checkbox';
        const noAds = element('input');
        noAds.type = 'checkbox';
        const syncFavourite = element('input');
        syncFavourite.type = 'checkbox';
        syncFavourite.checked = loadSyncFavouriteEnabled();
        const onlyNew = element('input');
        onlyNew.type = 'checkbox';
        const onlyNewWrap = element('label', '', 'rymtk-new-toggle');
        onlyNewWrap.hidden = true;
        const onlyNewLabel = element('span', '只看新加入');
        onlyNewWrap.title = '只显示筛选条件变化后新加入的条目';
        onlyNewWrap.append(onlyNew, onlyNewLabel);
        const flags = element('div', '', 'rymtk-flags');
        flags.append(onlyNewWrap);
        for (const [input, label, hint] of [
            [favOnly, '仅收藏'], [hideHeard, '隐藏已听'], [showHidden, '显示已隐藏'], [compact, '紧凑间距'],
            [noAds, '去广告'],
            [syncFavourite, '收藏同步到音乐平台', '点 ★ 收藏时，把当前条目同步收藏到已登录的网易云音乐 / QQ 音乐（会打开新标签页完成）'],
        ]) {
            const wrapper = element('label');
            wrapper.append(input, element('span', label));
            if (hint) wrapper.title = hint;
            flags.append(wrapper);
        }

        const quickRow = element('div', '', 'rymtk-quick-row');
        const artistButton = button('歌手', () => showFacet('artist'), 'rymtk-quick');
        const genreButton = button('流派', () => showFacet('genre'), 'rymtk-quick');
        quickRow.append(artistButton, genreButton);

        const sort = element('select');
        sort.setAttribute('aria-label', '排序方式');
        for (const [value, label] of [
            ['rank', '榜单顺序'], ['rating', '评分从高到低'], ['ratings', '评分人数从多到少'],
            ['newest', '年份新 → 旧'], ['oldest', '年份旧 → 新'], ['artist', '歌手 A → Z'], ['title', '歌名 A → Z'],
        ]) {
            const option = element('option', label);
            option.value = value;
            sort.append(option);
        }
        const sortRow = element('div', '', 'rymtk-sort-row');
        const sortLabel = element('label');
        sortLabel.append(element('span', '排序'), sort);
        const reset = button('重置筛选', () => resetFilters(), 'rymtk-reset');
        sortRow.append(sortLabel, reset);

        const tools = element('div', '', 'rymtk-tools');
        const stats = button('统计', () => showStats());
        const exportButton = button('导出', () => showExport());
        const lyricoSendButton = button('回传 Lyrico', () => handleLyricoParseClick(), 'rymtk-primary');
        const artistSearch = button('搜索艺人', () => showArtistMusicSearch());
        artistSearch.hidden = detectLyricoPageKind() !== 'artist';
        const random = button('随机', () => randomRow());
        const more = button('加载更多', () => loadMore());
        const snapshot = button('快照', () => showSnapshot());
        const lastfm = button('Last.fm', () => showLastfm());
        const help = button('帮助', () => showHelp());
        tools.append(stats, exportButton, lyricoSendButton, artistSearch, random, more, snapshot, lastfm, help);

        const status = element('p', '', 'rymtk-status');
        status.setAttribute('role', 'status');

        panel.append(head, search, listRow, quickRow, grid, tierHint, flags, sortRow, tools, status);
        document.body.append(eye, panel);

        const place = bindDrag(eye, panel);
        ui = {
            eye, panel, count, search, listRow, listSelect, yearFrom, yearTo, ratingMin, ratingsMin,
            maxRatings, minAgeMonths, tierSelect, tierHint,
            favOnly, hideHeard, showHidden, compact, noAds, onlyNew, onlyNewWrap, onlyNewLabel, sort, reset, tools,
            stats, exportButton, lyricoSendButton, artistSearch, random, more, snapshot, help, status, place,
        };

        search.addEventListener('input', scheduleFilter);
        [yearFrom, yearTo].forEach((input) => input.addEventListener('input', scheduleFilter));
        [ratingMin, ratingsMin, maxRatings, minAgeMonths].forEach((input) => input.addEventListener('input', () => {
            markTierCustom();
            scheduleFilter();
        }));
        tierSelect.addEventListener('change', () => applyTierPreset(tierSelect.value));
        [favOnly, hideHeard, showHidden, compact].forEach((input) => input.addEventListener('change', () => applyFilters()));
        onlyNew.addEventListener('change', () => applyFilters({ persist: false }));
        syncFavourite.addEventListener('change', () => saveSyncFavouriteEnabled(syncFavourite.checked));
        noAds.addEventListener('change', () => {
            applyFilters();
            if (noAds.checked) cleanupAds();
        });
        sort.addEventListener('change', () => {
            sortRows(sort.value);
            persistSettings();
        });
        listSelect.addEventListener('change', () => switchList(listSelect.value));

        restoreSettings(state.settings);
        refreshListSelect();
        updateToolVisibility();
        setPanelOpen(getJSON(OPEN_KEY, !mobileChartLayout.matches), { persist: false });
        applyFilters({ persist: false });
        ui.status.textContent = defaultStatus();
    }

    function refreshListSelect() {
        if (!ui?.listSelect) return;
        const lists = state.lists || [];
        const wasHidden = ui.listRow.hidden;
        ui.listSelect.innerHTML = '';
        lists.forEach((list, index) => {
            const option = element('option', `${list.display || list.label}（${list.count}）`);
            option.value = String(index);
            ui.listSelect.append(option);
        });
        ui.listRow.hidden = lists.length <= 1;
        const index = lists.indexOf(activeList);
        if (index >= 0) ui.listSelect.value = String(index);
        if (wasHidden !== ui.listRow.hidden && !ui.panel.hidden && !mobileChartLayout.matches) ui.place();
    }

    function updateToolVisibility() {
        if (!ui) return;
        const chartMode = activeList?.type === 'charts';
        ui.more.hidden = !chartMode;
        if (chartMode && !loading && state.nextUrl === null) {
            ui.more.disabled = false;
            ui.more.textContent = '加载更多';
        }
        ui.snapshot.hidden = !chartMode;
        if (ui.artistSearch) ui.artistSearch.hidden = detectLyricoPageKind() !== 'artist';
    }

    function switchList(value) {
        const list = (state.lists || [])[Number(value)];
        if (!list || list === activeList) return;
        state.nextUrl = null;
        activeList = list;
        resetNewTracking();
        updateToolVisibility();
        scan();
        flash(`已切换到${list.label}列表。`);
    }

    function updateTierHint() {
        if (!ui?.tierHint) return;
        const tier = LIBRARY_TIERS[ui.tierSelect?.value];
        ui.tierHint.hidden = !tier;
        ui.tierHint.textContent = tier ? tier.hint : '';
    }

    function markTierCustom() {
        if (!ui?.tierSelect || !LIBRARY_TIERS[ui.tierSelect.value]) return;
        ui.tierSelect.value = '';
        updateTierHint();
    }

    function applyTierPreset(tierId) {
        if (!ui) return;
        const tier = LIBRARY_TIERS[tierId];
        if (tier) {
            ui.ratingMin.value = tier.minRating;
            ui.ratingsMin.value = tier.minRatings;
            ui.maxRatings.value = tier.maxRatings;
            ui.minAgeMonths.value = tier.minAgeMonths;
        }
        updateTierHint();
        applyFilters();
    }

    function restoreSettings(settings) {
        ui.search.value = settings.query || '';
        ui.yearFrom.value = settings.yearFrom || '';
        ui.yearTo.value = settings.yearTo || '';
        ui.ratingMin.value = settings.minRating || '';
        ui.ratingsMin.value = settings.minRatings || '';
        ui.maxRatings.value = settings.maxRatings || '';
        ui.minAgeMonths.value = settings.minAgeMonths || '';
        ui.tierSelect.value = LIBRARY_TIERS[settings.tier] ? settings.tier : '';
        ui.favOnly.checked = !!settings.favOnly;
        ui.hideHeard.checked = !!settings.hideHeard;
        ui.showHidden.checked = !!settings.showHidden;
        ui.compact.checked = !!settings.compact;
        ui.noAds.checked = settings.noAds !== false;
        if (ui.onlyNew) ui.onlyNew.checked = false;
        updateTierHint();
        const sortValue = [...ui.sort.options].some((option) => option.value === settings.sort) ? settings.sort : 'rank';
        ui.sort.value = sortValue || 'rank';
    }

    function resetFilters() {
        clearTimeout(filterTimer);
        const reenableAds = !ui.noAds.checked;
        ui.search.value = '';
        ui.yearFrom.value = '';
        ui.yearTo.value = '';
        ui.ratingMin.value = '';
        ui.ratingsMin.value = '';
        ui.maxRatings.value = '';
        ui.minAgeMonths.value = '';
        ui.tierSelect.value = '';
        ui.favOnly.checked = false;
        ui.hideHeard.checked = false;
        ui.showHidden.checked = false;
        ui.compact.checked = false;
        ui.noAds.checked = true;
        ui.onlyNew.checked = false;
        resetNewTracking();
        updateTierHint();
        ui.sort.value = 'rank';
        sortRows('rank');
        applyFilters();
        if (reenableAds) cleanupAds();
        flash('筛选和排序已重置。');
    }

    // #endregion
    // #region 筛选、排序与计数

    let filterTimer = 0;

    function scheduleFilter() {
        clearTimeout(filterTimer);
        filterTimer = setTimeout(applyFilters, 120);
    }

    function readSettings() {
        return {
            query: ui.search.value,
            yearFrom: ui.yearFrom.value,
            yearTo: ui.yearTo.value,
            minRating: ui.ratingMin.value,
            minRatings: ui.ratingsMin.value,
            maxRatings: ui.maxRatings.value,
            minAgeMonths: ui.minAgeMonths.value,
            tier: LIBRARY_TIERS[ui.tierSelect?.value] ? ui.tierSelect.value : '',
            favOnly: ui.favOnly.checked,
            hideHeard: ui.hideHeard.checked,
            showHidden: ui.showHidden.checked,
            compact: ui.compact.checked,
            noAds: ui.noAds.checked,
            sort: ui.sort.value,
        };
    }

    function resetNewTracking() {
        state.newMatched = new Set();
        state.lastBaseMatched = new Set();
        state.lastRowKeys = new Set();
        state.lastFilterSignature = '';
        state.lastFilterContext = null;
        if (ui?.onlyNew) ui.onlyNew.checked = false;
    }

    function filterTrackingContext() {
        const index = state.lists.indexOf(activeList);
        return `${state.chartKey}::${index}::${activeList?.display || activeList?.label || ''}`;
    }

    function filterSettingsSignature(settings) {
        return JSON.stringify([
            settings.query, settings.yearFrom, settings.yearTo, settings.minRating, settings.minRatings,
            settings.maxRatings, settings.minAgeMonths, settings.tier,
            settings.favOnly, settings.hideHeard, settings.showHidden,
        ]);
    }

    let lastSavedSettings = '';

    function persistSettings() {
        if (!ui) return;
        clearTimeout(state.settingsTimer);
        state.settingsTimer = setTimeout(() => {
            state.settings = readSettings();
            const serialized = JSON.stringify(state.settings);
            if (serialized === lastSavedSettings) return;
            if (setJSON(SETTINGS_PREFIX + state.chartKey, state.settings)) lastSavedSettings = serialized;
        }, 250);
    }

    function searchMatcher(value) {
        const query = normalize(value).trim();
        const filter = query.match(/^(评分|年代|歌手|流派):\s*(.+)$/);
        if (filter) {
            const [, kind, term] = filter;
            if (kind === '评分') {
                const bin = RATING_BINS.find(([label]) => normalize(label) === term);
                if (bin) return (data) => bin[1](data.rating);
            }
            if (kind === '年代' && /^\d{4}s$/.test(term)) {
                const start = Number.parseInt(term, 10);
                return (data) => data.year >= start && data.year < start + 10;
            }
            if (kind === '歌手') return (data) => artistNames(data).some((name) => normalize(name) === term);
            if (kind === '流派') return (data) => data.genres.some((name) => normalize(name) === term);
        }
        if (!query) return () => true;
        const tokens = query.split(' ');
        return (data) => {
            const haystack = normalize(`${data.title} ${data.artist} ${data.year || ''} ${data.genres.join(' ')}`);
            return tokens.every((token) => haystack.includes(token));
        };
    }

    function tierMatches(tier, data, now = new Date()) {
        const rating = data.rating || 0;
        const ratings = data.ratings || 0;
        const age = releaseAgeMonths(data, now);
        if (tier === 'classic') {
            if (age === null || age < 24) return false;
            return (rating >= 3.8 && ratings >= 5000) || (rating >= 3.9 && ratings >= 2000);
        }
        if (tier === 'daily') {
            if (!(rating >= 3.6 && ratings >= 1000)) return false;
            return age === null ? ratings >= 3000 : age >= 6 || ratings >= 3000;
        }
        if (tier === 'niche') {
            if (age === null || age < 12) return false;
            return rating >= 3.75 && ratings >= 100 && ratings <= 999;
        }
        return false;
    }

    function matchesRow(row, settings, matchesSearch) {
        if (settings.favOnly && !state.marks.fav.has(row.key)) return false;
        if (settings.hideHeard && state.marks.heard.has(row.key)) return false;
        if (state.marks.hidden.has(row.key) && !settings.showHidden) return false;
        const data = row.data;
        const yearFrom = Number.parseInt(settings.yearFrom, 10);
        const yearTo = Number.parseInt(settings.yearTo, 10);
        if (Number.isFinite(yearFrom) && (!data.year || data.year < yearFrom)) return false;
        if (Number.isFinite(yearTo) && (!data.year || data.year > yearTo)) return false;
        const tier = LIBRARY_TIERS[settings.tier] ? settings.tier : '';
        if (tier) {
            if (!tierMatches(tier, data)) return false;
        } else {
            const minRating = Number.parseFloat(settings.minRating);
            const minRatings = Number.parseInt(String(settings.minRatings).replace(/\D+/g, ''), 10);
            const maxRatings = Number.parseInt(String(settings.maxRatings ?? '').trim(), 10);
            const minAgeMonths = Number.parseInt(String(settings.minAgeMonths ?? '').trim(), 10);
            if (Number.isFinite(minRating) && minRating > 0 && (!data.rating || data.rating < minRating)) return false;
            if (Number.isFinite(minRatings) && minRatings > 0 && data.ratings < minRatings) return false;
            if (Number.isFinite(maxRatings) && maxRatings > 0 && data.ratings > maxRatings) return false;
            if (Number.isFinite(minAgeMonths) && minAgeMonths > 0) {
                const age = releaseAgeMonths(data);
                if (age === null || age < minAgeMonths) return false;
            }
        }
        return matchesSearch(data);
    }

    function applyFilters(options = {}) {
        if (!ui) return;
        clearTimeout(filterTimer);
        const settings = readSettings();
        const matchesSearch = searchMatcher(settings.query);
        const baseKeys = new Set();
        const rowKeys = new Set();
        for (const row of state.rows) {
            rowKeys.add(row.key);
            if (matchesRow(row, settings, matchesSearch)) baseKeys.add(row.key);
        }
        const context = filterTrackingContext();
        const signature = filterSettingsSignature(settings);
        if (state.lastFilterContext !== context) {
            state.newMatched = new Set();
        } else if (state.lastFilterSignature !== signature) {
            const added = new Set();
            for (const key of baseKeys)if (!state.lastBaseMatched.has(key)) added.add(key);
            state.newMatched = added;
        } else if (!state.lastRowKeys.size) {
            // 列表刚加载 / 重渲染，把首次出现当作基线，不把整页算成新加入。
            state.newMatched = new Set();
        } else {
            const next = new Set();
            for (const key of state.newMatched) if (baseKeys.has(key)) next.add(key);
            for (const key of baseKeys) if (!state.lastRowKeys.has(key)) next.add(key);
            state.newMatched = next;
        }
        state.lastFilterContext = context;
        state.lastFilterSignature = signature;
        state.lastBaseMatched = baseKeys;
        state.lastRowKeys = rowKeys;
        const hasNew = state.newMatched.size > 0;
        if (!hasNew && ui.onlyNew?.checked) ui.onlyNew.checked = false;
        const onlyNewActive = hasNew && !!ui.onlyNew?.checked;
        let visible = 0;
        let hidden = 0;
        for (const row of state.rows) {
            const matched = baseKeys.has(row.key);
            const shown = matched && (!onlyNewActive || state.newMatched.has(row.key));
            row.el.classList.toggle('rymtk-off', !shown);
            itemWrapper(row.el)?.classList.toggle('rymtk-off', !shown);
            if (!shown) row.el.classList.remove('rymtk-focus');
            if (shown) visible++;
            if (state.marks.hidden.has(row.key) && !settings.showHidden) hidden++;
        }
        if (ui.onlyNewWrap) {
            ui.onlyNewWrap.hidden = !hasNew;
            if (ui.onlyNewLabel) ui.onlyNewLabel.textContent = hasNew ? `只看新加入（${state.newMatched.size}）` : '只看新加入';
        }
        let countText = onlyNewActive
            ? `只看新加入 ${visible} / ${state.rows.length}`
            : `显示 ${visible} / ${state.rows.length}`;
        if (!onlyNewActive && hasNew) countText += ` · 新加入 ${state.newMatched.size}`;
        if (hidden) countText += ` · 隐藏 ${hidden}`;
        ui.count.textContent = countText;
        document.body.classList.toggle('rymtk-compact', settings.compact);
        document.body.classList.toggle('rymtk-noads', settings.noAds !== false);
        if (options.persist !== false) persistSettings();
    }

    function visibleRows() {
        return state.rows.filter((row) => !row.el.classList.contains('rymtk-off'));
    }

    // #region 去广告

    const AD_SELECTORS = [
        '.page_creative_frame',
        '[id^="frame-div-gpt-ad-"]',
        '[id^="div-gpt-ad"]',
        '[id^="google_ads_iframe"]',
        'ins.adsbygoogle',
        '[data-google-query-id]',
        'section[id*="_ad_"]',
        '#page_charts_section_ad_top',
        '#page_charts_section_ad_bottom',
        '#page_charts_section_ad_side',
        '#adBanner',
        '.adBanner',
        '.adLeaderboard',
        '.leaderboard_ad',
        '[class*="adBanner"]',
        '[class*="adLeaderboard"]',
    ];

    function hideAdNode(node) {
        if (!node || node === document.body || node === document.documentElement) return;
        if (node.closest?.('.rymtk-ui, .rymtk-backdrop, .rymtk-modal, .rymtk-panel, .rymtk-menu')) return;
        node.classList.add('rymtk-ad-hidden');
    }

    function cleanupAds() {
        if (!document.body.classList.contains('rymtk-noads')) return;
        for (const selector of AD_SELECTORS) {
            for (const node of document.querySelectorAll(selector)) hideAdNode(node);
        }
        // 订阅促销横幅（连同只包着它的空壳父元素一起收起）。
        const banner = document.getElementById('subscription_black_friday_sale_banner');
        if (banner) {
            const wrap = banner.parentElement;
            const shell = wrap && wrap !== document.body && wrap.children.length <= 2 && wrap.textContent.trim().length < 200 ? wrap : banner;
            hideAdNode(shell);
        }
    }

    let adsTimer = 0;

    function scheduleAdsCleanup() {
        if (!document.body.classList.contains('rymtk-noads')) return;
        clearTimeout(adsTimer);
        adsTimer = setTimeout(cleanupAds, 300);
    }

    // #endregion

    function sortRows(mode) {
        if (!ui || !state.rows.length) return;
        const container = listContainer();
        if (!container) return;
        const original = new Map(state.rows.map((row, index) => [row, index]));
        const rank = (row) => row.data.rank || row.order + 1 || Number.MAX_SAFE_INTEGER;
        const compare = {
            rank: (a, b) => rank(a) - rank(b),
            rating: (a, b) => (b.data.rating || 0) - (a.data.rating || 0) || rank(a) - rank(b),
            ratings: (a, b) => (b.data.ratings || 0) - (a.data.ratings || 0) || rank(a) - rank(b),
            newest: (a, b) => (b.data.year || 0) - (a.data.year || 0) || rank(a) - rank(b),
            oldest: (a, b) => (a.data.year || 9999) - (b.data.year || 9999) || rank(a) - rank(b),
            artist: (a, b) => a.data.artist.localeCompare(b.data.artist, 'zh-Hans-CN') || rank(a) - rank(b),
            title: (a, b) => a.data.title.localeCompare(b.data.title, 'zh-Hans-CN') || rank(a) - rank(b),
        }[mode] || ((a, b) => rank(a) - rank(b));
        const rows = [...state.rows].sort((a, b) => compare(a, b) || original.get(a) - original.get(b));
        const changed = rows.some((row, index) => row !== state.rows[index]);
        if (!changed) return;
        state.sorting = true;
        try {
            const nodes = rows.map((row) => itemWrapper(row.el) || row.el);
            const moved = new Set(nodes);
            let anchor = null;
            for (const child of container.children) {
                if (moved.has(child)) anchor = child.nextSibling;
            }
            const fragment = document.createDocumentFragment();
            for (const node of nodes) fragment.append(node);
            container.insertBefore(fragment, anchor);
            state.rows = rows;
            domObserver?.takeRecords();
        } finally {
            state.sorting = false;
        }
    }

    // #endregion
    // #region 单条操作与标记

    const coverScores = new WeakMap();
    const nameLines = new Map();
    const collapsedNames = new WeakSet();
    const TRACKLIST_ANCESTOR_SELECTOR = '#tracks, #tracks_mobile, .tracks, .tracklisting, .tracklist_line, .tracklist_title, td, th';
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const marqueePauseMs = 5000;
    let marqueeObserver = null;
    let marqueeMargins = '';
    const nameObserver = typeof ResizeObserver === 'function' ? new ResizeObserver((entries) => {
        for (const { target } of entries) {
            updateMarquee(nameLines.has(target) ? target : target.parentElement);
        }
    }) : null;

    function syncMarqueeViewport() {
        if (typeof IntersectionObserver !== 'function') return;
        const layoutHeight = document.documentElement.clientHeight;
        const viewport = window.visualViewport;
        const height = viewport?.height ?? layoutHeight;
        const top = (viewport?.offsetTop ?? 0) + height * 0.3;
        const bottom = layoutHeight - top - height * 0.4;
        const margins = `${-top}px 0px ${-bottom}px 0px`;
        if (margins === marqueeMargins) return;
        marqueeMargins = margins;
        marqueeObserver?.disconnect();
        marqueeObserver = new IntersectionObserver((entries, observer) => {
            if (observer !== marqueeObserver) return;
            for (const { target, isIntersecting, intersectionRatio } of entries) {
                const line = nameLines.get(target);
                if (!line) continue;
                line.inCenter = isIntersecting && intersectionRatio === 1;
                updateMarquee(target);
            }
        }, { rootMargin: margins, threshold: 1 });
        for (const name of nameLines.keys()) marqueeObserver.observe(name);
    }

    function refreshMarquees() {
        for (const name of nameLines.keys()) updateMarquee(name);
    }

    function shouldPrepareName(name, item) {
        if (!name || !cleanText(name) || collapsedNames.has(name)) return false;
        if (item?.matches?.('.track')) return false;
        if (name.closest(TRACKLIST_ANCESTOR_SELECTOR)) return false;
        return true;
    }

    function unprepareName(name, { remember = false } = {}) {
        const line = nameLines.get(name);
        if (line) {
            line.animation?.cancel();
            nameObserver?.unobserve(name);
            nameObserver?.unobserve(line.text);
            marqueeObserver?.unobserve(name);
            if (line.text.parentElement === name) {
                line.text.replaceWith(...line.text.childNodes);
            }
            nameLines.delete(name);
        }
        name.classList.remove('rymtk-name-line');
        if (remember) collapsedNames.add(name);
    }

    function updateMarquee(name) {
        const line = nameLines.get(name);
        if (!line) return;
        const textWidth = line.text.offsetWidth;
        const containerWidth = name.clientWidth;
        if (textWidth > 0 && name.offsetHeight > 0 && containerWidth < Math.min(textWidth - 1, 48)) {
            unprepareName(name, { remember: true });
            return;
        }
        const width = line.inCenter && marqueeSpeed > 0 && !reducedMotion.matches ? containerWidth : 0;
        const scrollTextWidth = width ? textWidth : 0;
        if (line.width === width && line.textWidth === scrollTextWidth && line.speed === marqueeSpeed) return;
        Object.assign(line, { width, textWidth: scrollTextWidth, speed: marqueeSpeed });
        line.animation?.cancel();
        line.animation = null;
        if (width > 0 && scrollTextWidth - width > 1) {
            const moveMs = (scrollTextWidth + width) * 1000 / marqueeSpeed;
            const duration = moveMs + marqueePauseMs;
            const pauseStart = moveMs / duration;
            // 滑出左边后立即回到行首，静止 5 秒。
            line.animation = line.text.animate([
                { transform: `translateX(${width}px)`, offset: 0 },
                { transform: 'translateX(-100%)', offset: pauseStart },
                { transform: 'translateX(0)', offset: pauseStart },
                { transform: 'translateX(0)', offset: 1 },
            ], { duration, iterations: Infinity });
        }
    }

    function prepareName(name, { item = null, deferMeasure = false } = {}) {
        if (!shouldPrepareName(name, item)) return false;
        const previous = nameLines.get(name);
        if (previous?.text.parentElement === name) return false;
        if (previous) {
            previous.animation?.cancel();
            nameObserver?.unobserve(previous.text);
        }
        const text = element('span', '', 'rymtk-name-text');
        text.append(...name.childNodes);
        name.append(text);
        name.classList.add('rymtk-name-line');
        nameLines.set(name, { text, inCenter: previous?.inCenter ?? false });
        nameObserver?.observe(name);
        nameObserver?.observe(text);
        marqueeObserver?.observe(name);
        if (!deferMeasure) updateMarquee(name);
        return true;
    }

    function syncCoverScore(item, { rating, ratingsLabel }) {
        const oldScore = coverScores.get(item);
        const isDiscoRelease = item.matches('.disco_release');
        if (isDiscoRelease && item.querySelector('.disco_avg_rating, .disco_ratings')) {
            oldScore?.remove();
            return;
        }
        const discoInfo = isDiscoRelease ? item.querySelector('.disco_info') : null;
        const image = discoInfo ? null : coverImage(item);
        if ((!discoInfo && !image) || (!rating && !ratingsLabel)) {
            oldScore?.remove();
            return;
        }
        const score = oldScore || element('span', '', 'rymtk-cover-score');
        if (discoInfo) {
            score.classList.add('rymtk-discography-score');
            if (score.parentElement !== discoInfo || score.nextElementSibling) discoInfo.append(score);
        } else {
            const media = image.closest('picture') || image;
            const link = media.closest('a');
            const cover = link && item.contains(link) && !cleanText(link) ? link : media;
            if (cover.parentElement === item && /^(?:DIV|LI|ARTICLE|SECTION|A)$/.test(item.tagName)) {
                const stack = element('span', '', 'rymtk-cover-stack');
                cover.before(stack);
                stack.append(cover);
            }
            if (cover.nextElementSibling !== score) cover.after(score);
        }
        const averageText = rating ? `★ ${rating.toFixed(2)}` : '';
        const countText = ratingsLabel ? `${ratingsLabel} 人评分` : '';
        if (score.textContent !== averageText + countText) {
            score.replaceChildren();
            if (averageText) score.append(element('span', averageText, 'rymtk-cover-average'));
            if (countText) score.append(element('span', countText));
        }
        coverScores.set(item, score);
    }

    function syncListPresentation() {
        for (const [name, line] of nameLines) {
            if (document.body.contains(name)) continue;
            line.animation?.cancel();
            nameObserver?.unobserve(name);
            nameObserver?.unobserve(line.text);
            marqueeObserver?.unobserve(name);
            nameLines.delete(name);
        }
        const items = new Set(queryList({ selector: ITEM_SELECTOR }));
        for (const list of state.lists) {
            if (list.type === 'generic') {
                for (const item of genericListItems(list.container, list.sample)) items.add(item);
            }
        }
        const prepared = [];
        for (const item of items) {
            syncCoverScore(item, readItemRatings(item));
            if (rymListEntry(item)) continue;
            const title = item.querySelector('.page_charts_section_charts_item_title a[href*="/release/"], .page_charts_section_charts_item_title a[href*="/song/"]')
                || item.querySelector('.disco_mainline a[href*="/release/"], .disco_mainline a[href*="/song/"]')
                || genericTitleLink(item);
            const artist = item.querySelector('.page_charts_section_charts_item_credited_links_primary, .component_discography_item_credited_links_primary')
                || item.querySelector('a[href*="/artist/"]');
            if (title && !title.querySelector('img') && prepareName(title, { item, deferMeasure: true })) prepared.push(title);
            if (artist && !title?.contains(artist) && !artist.closest('.disco_subline, .rymtk-disco-action-row') && prepareName(artist, { item, deferMeasure: true })) prepared.push(artist);
        }
        for (const name of prepared) updateMarquee(name);
    }

    function syncRow(row) {
        const fav = state.marks.fav.has(row.key);
        const heard = state.marks.heard.has(row.key);
        const hidden = state.marks.hidden.has(row.key);
        row.el.classList.toggle('rymtk-marked-fav', fav);
        row.el.classList.toggle('rymtk-marked-heard', heard);
        row.el.classList.toggle('rymtk-marked-hidden', hidden);
        if (!row.actions) return;
        row.actions.star.classList.toggle('on', fav);
        row.actions.star.setAttribute('aria-pressed', String(fav));
        row.actions.heard.classList.toggle('on', heard);
        row.actions.heard.setAttribute('aria-pressed', String(heard));
        row.actions.hide.classList.toggle('on', hidden);
        row.actions.hide.textContent = hidden ? '↺' : '✕';
        row.actions.hide.title = hidden ? '取消隐藏（X）' : '隐藏这首歌（X）';
        row.actions.hide.setAttribute('aria-label', row.actions.hide.title);
        row.actions.hide.setAttribute('aria-pressed', String(hidden));
    }

    function buildActions(row) {
        const wrap = element('span', '', 'rymtk-actions');
        const delta = element('span', '', 'rymtk-delta');
        delta.hidden = true;
        const star = button('★', () => toggleMark('fav', row), 'rymtk-star');
        star.title = '收藏（F）';
        star.setAttribute('aria-label', '收藏');
        const heard = button('✓', () => toggleMark('heard', row), 'rymtk-heard');
        heard.title = '标记听过（V）';
        heard.setAttribute('aria-label', '标记听过');
        const play = button('▶', () => togglePlayMenu(row, play), 'rymtk-play');
        play.title = '试听 / 搜索（P）';
        play.setAttribute('aria-label', '试听或搜索');
        play.setAttribute('aria-expanded', 'false');
        const hide = button('✕', () => toggleMark('hidden', row), 'rymtk-hide');
        hide.title = '隐藏这首歌（X）';
        hide.setAttribute('aria-label', '隐藏这首歌');
        wrap.append(delta, star, heard, play, hide);
        wrap.addEventListener('click', (event) => event.stopPropagation());

        let host = row.el.querySelector('.page_charts_section_charts_item_title')
            || row.el.querySelector('.page_charts_section_charts_item_info')
            || row.el.querySelector('.disco_info')
            || row.el.querySelector('.page_artist_songs_song_info')
            || row.el.querySelector('.page_charts_section_charts_item_credited_links_primary')?.parentElement
            || rymListEntry(row.el)
            || row.el;
        if (host.closest('a')) host = row.el;
        if (host.matches(RYM_LIST_ENTRY_SELECTOR)) host.closest('table')?.classList.add('rymtk-user-list-table');
        host.append(wrap);
        row.actions = { wrap, delta, star, heard, play, hide, host, artistLine: null, discoLine: null, rankPlacement: null };
    }

    function removeArtistActionLine(row) {
        const actions = row.actions;
        const line = actions?.artistLine;
        if (!line) return;
        line.replaceWith(...line.childNodes);
        if (actions.rankPlacement) {
            const { anchor, rank } = actions.rankPlacement;
            anchor.replaceWith(rank);
            actions.rankPlacement = null;
        }
        actions.artistLine = null;
        row.el.classList.remove('rymtk-chart-actions-inline');
    }

    function discoSubline(discoInfo) {
        if (!discoInfo) return null;
        const isDate = (node) => !node.closest('a, .disco_mainline, .rymtk-actions') && cleanText(node);
        return [...discoInfo.querySelectorAll('.disco_subline')].find(isDate)
            || [...discoInfo.querySelectorAll(DISCO_YEAR_SELECTOR)].find(isDate)
            || null;
    }

    function removeDiscoActionLine(row) {
        const actions = row.actions;
        const line = actions?.discoLine;
        if (!line) return;
        if (line.contains(actions.wrap)) actions.wrap.remove();
        line.replaceWith(...line.childNodes);
        actions.discoLine = null;
    }

    function placeActions(row) {
        const actions = row.actions;
        if (row.el.matches('.disco_release')) {
            const subline = discoSubline(row.el.querySelector('.disco_info'));
            if (!subline) {
                if (actions.discoLine) {
                    const host = row.el.contains(actions.host) ? actions.host : row.el;
                    host.append(actions.wrap);
                    removeDiscoActionLine(row);
                }
                return;
            }
            if (subline.parentElement === actions.discoLine && actions.wrap.parentElement === actions.discoLine) return;
            removeDiscoActionLine(row);
            const line = element('div', '', 'rymtk-disco-action-row');
            subline.before(line);
            line.append(subline, actions.wrap);
            actions.discoLine = line;
            return;
        }
        const artist = mobileChartLayout.matches && row.el.matches(ITEM_SELECTOR)
            ? row.el.querySelector(CHART_ARTIST_SELECTOR) : null;
        if (!artist || artist.closest('a')) {
            if (actions.artistLine) {
                const host = row.el.contains(actions.host) ? actions.host : row.el;
                host.append(actions.wrap);
                removeArtistActionLine(row);
            }
            return;
        }
        if (artist.parentElement === actions.artistLine && actions.wrap.parentElement === actions.artistLine) return;
        removeArtistActionLine(row);
        const line = element('span', '', 'rymtk-artist-action-row');
        artist.before(line);
        line.append(artist, actions.wrap);
        actions.artistLine = line;
        const rank = [...row.el.querySelectorAll(CHART_RANK_SELECTOR)].find((node) => node.getClientRects().length);
        if (rank && actions.host.matches('.page_charts_section_charts_item_title') && !actions.host.contains(rank) && !rank.contains(actions.host)) {
            const anchor = document.createComment('原生排名位置');
            rank.before(anchor);
            actions.host.append(rank);
            actions.rankPlacement = { anchor, rank };
        }
        row.el.classList.add('rymtk-chart-actions-inline');
    }

    function removeRowActions(row) {
        if (!row.actions) return;
        if (state.playMenu?.__anchor === row.actions.play) closeMenus();
        row.actions.wrap.remove();
        removeArtistActionLine(row);
        removeDiscoActionLine(row);
        row.actions = null;
    }

    function cleanupRow(row) {
        if (row.el.__rymtkRow !== row) return;
        removeRowActions(row);
        delete row.el.__rymtkRow;
        row.el.classList.remove('rymtk-off', 'rymtk-focus', 'rymtk-marked-fav', 'rymtk-marked-heard', 'rymtk-marked-hidden');
        itemWrapper(row.el)?.classList.remove('rymtk-off');
    }

    function toggleMark(kind, row) {
        if (!row) return;
        const set = state.marks[kind];
        const on = !set.has(row.key);
        if (on) set.add(row.key);
        else set.delete(row.key);
        saveMarks();
        const willHide = ui && ((kind === 'hidden' && on && !ui.showHidden.checked)
            || (kind === 'heard' && on && ui.hideHeard.checked)
            || (kind === 'fav' && !on && ui.favOnly.checked));
        if (willHide && state.highlightedKey === row.key && state.rows.some((item) => item.key === row.key)) {
            if (!moveHighlight(1) && !moveHighlight(-1)) {
                state.highlightedKey = '';
                row.el.classList.remove('rymtk-focus');
            }
        }
        for (const item of state.actionRows) {
            if (item.key === row.key) syncRow(item);
        }
        applyFilters({ persist: false });
        const label = formatItemLabel(row.data.artist, row.data.title);
        if (kind === 'fav') {
            const syncState = syncRowFavouriteToPlatforms(row.data, on ? 'fav' : 'unfav');
            const base = on ? `已收藏：${label}` : `已取消收藏：${label}`;
            flash(syncState === 'blocked' ? `${base}（浏览器拦截了新标签页，未同步音乐平台）`
                : syncState === 'opened' ? `${base}，正在同步到已登录的音乐平台…` : base);
        }
        if (kind === 'heard') flash(on ? `已标记听过：${label}` : `已取消听过：${label}`);
        if (kind === 'hidden') flash(on ? '已隐藏，可在「显示已隐藏」里恢复。' : '已恢复显示。');
    }

    function updateDelta(row) {
        if (!row.actions) return;
        const badge = row.actions.delta;
        const snapshot = state.snapshots[state.chartKey];
        if (!snapshot || !row.data.rank) {
            badge.hidden = true;
            return;
        }
        badge.hidden = false;
        badge.className = 'rymtk-delta';
        const previous = snapshot.ranks?.[row.key];
        if (!Number.isFinite(previous)) {
            badge.textContent = 'NEW';
            badge.classList.add('new');
            badge.title = '上次快照中未出现';
            return;
        }
        const difference = previous - row.data.rank;
        if (!difference) {
            badge.hidden = true;
            return;
        }
        badge.textContent = difference > 0 ? `↑${difference}` : `↓${-difference}`;
        badge.classList.add(difference > 0 ? 'up' : 'down');
        badge.title = `上次快照第 ${previous} 名`;
    }

    function togglePlayMenu(row, anchor) {
        if (anchor && state.playMenu?.__anchor === anchor) {
            closeMenus();
            return;
        }
        openPlayMenu(row, anchor);
    }

    function qqMusicPayload(module, method, param, comm = {}) {
        return {
            comm: { ct: 19, cv: 2201, uin: 0, g_tk: 5381, format: 'json', ...comm },
            req_0: { module, method, param },
        };
    }

    function musicSearchSource(data) {
        const key = typeof data?.key === 'string' ? data.key.slice(0, 300) : '';
        const title = plainText(data?.title).slice(0, 200);
        const artist = plainText(data?.artist).slice(0, 200);
        return key || title ? { key, title, artist } : null;
    }

    function encodeMusicSearchSource(source) {
        if (!source || (!source.key && !source.title)) return '';
        try {
            const payload = {
                v: 1,
                key: String(source.key || '').slice(0, 300),
                title: String(source.title || '').slice(0, 200),
                artist: String(source.artist || '').slice(0, 200),
            };
            return toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
        } catch {
            return '';
        }
    }

    function readMusicSearchSource() {
        const prefix = `${MUSIC_SEARCH_HASH}=`;
        if (!location.hash.startsWith(prefix)) return null;
        const encoded = location.hash.slice(prefix.length);
        if (!encoded || encoded.length > MUSIC_SEARCH_SOURCE_MAX_LENGTH || encoded.length % 4 === 1
            || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
        try {
            const data = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded)));
            if (data?.v !== 1) return null;
            const key = typeof data.key === 'string' ? data.key.slice(0, 300) : '';
            const title = typeof data.title === 'string' ? plainText(data.title).slice(0, 200) : '';
            const artist = typeof data.artist === 'string' ? plainText(data.artist).slice(0, 200) : '';
            return key || title ? { key, title, artist } : null;
        } catch {
            return null;
        }
    }

    function musicSearchUrl(service, query, kind, source = null) {
        const url = new URL(MUSIC_PROVIDERS[service].endpoint);
        const type = MUSIC_KINDS[kind][service];
        if (service === 'netease') {
            url.search = new URLSearchParams({ s: query, type, limit: 12, offset: 0 });
        } else {
            const payload = qqMusicPayload('music.search.SearchCgiService', 'DoSearchForQQMusicMobile',
                { query, search_type: type, page_num: 1, num_per_page: 12 });
            url.searchParams.set('data', JSON.stringify(payload));
        }
        // Via can render the provider's own response in a tab without a cross-origin request.
        const encoded = encodeMusicSearchSource(source);
        url.hash = encoded ? `${MUSIC_SEARCH_HASH}=${encoded}` : MUSIC_SEARCH_HASH;
        return url.href;
    }

    function readMusicSearch(service) {
        const params = new URLSearchParams(location.search);
        let query = '';
        let type;
        if (service === 'netease') {
            query = params.get('s') || '';
            type = Number(params.get('type'));
        } else {
            try {
                const request = JSON.parse(params.get('data'))?.req_0?.param;
                query = typeof request?.query === 'string' ? request.query : '';
                type = request?.search_type;
            } catch { }
        }
        const kind = Object.keys(MUSIC_KINDS).find((key) => MUSIC_KINDS[key][service] === type) || 'song';
        return { query, kind };
    }

    function musicNumberId(value) {
        const id = (typeof value === 'string' || Number.isSafeInteger(value)) ? String(value) : '';
        return /^[1-9]\d{0,19}$/.test(id) ? id : '';
    }

    function musicItem(service, kind, row) {
        if (!row) return null;
        const isNetease = service === 'netease';
        const numberId = musicNumberId(kind === 'artist' && !isNetease ? row.singerID : row.id);
        const id = isNetease ? numberId : row[MUSIC_KINDS[kind].qqMid];
        if (!id || (!isNetease && (typeof id !== 'string' || !/^[a-zA-Z0-9]{5,40}$/.test(id)))) return null;
        const name = row.name ?? row.singerName;
        const title = typeof name === 'string' ? plainText(name.replace(/<\/?em\b[^>]*>/gi, '')) : '';
        if (!title) return null;
        const credits = isNetease ? row.artists ?? row.ar : kind === 'album' ? row.singer_list : row.singer;
        const artist = (Array.isArray(credits) ? credits : []).map((credit) => credit?.name)
            .filter((value) => typeof value === 'string' && value).join(' / ');
        const songType = Number(row.type ?? 0);
        const coverSource = isNetease ? row.picUrl ?? row.coverUrl ?? row.album?.picUrl ?? row.al?.picUrl
            : row.pic ?? row.singerPic;
        let cover = '';
        if (typeof coverSource === 'string' && coverSource) {
            try {
                const url = new URL(coverSource, location.origin);
                const host = url.hostname;
                const allowed = isNetease ? host.endsWith('.music.126.net') : host === 'y.gtimg.cn';
                if (allowed && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.port) {
                    url.protocol = 'https:';
                    cover = url.href;
                }
            } catch { }
        }
        return { id, numberId, title, artist, songType, cover,
            album: plainText(isNetease ? row.album?.name ?? row.al?.name : row.album?.name ?? row.album?.title) };
    }

    function musicItems(service, kind, rows) {
        if (!Array.isArray(rows)) return null;
        const items = new Map();
        for (const row of rows) {
            const item = musicItem(service, kind, row);
            if (item && !items.has(item.id)) items.set(item.id, item);
        }
        return [...items.values()];
    }

    function musicSearchResults(service, payload, kind) {
        const response = service === 'netease' ? payload : payload?.req_0;
        if (response?.code !== (service === 'netease' ? 200 : 0)) return null;
        const rows = service === 'netease'
            ? response.result?.[`${kind}s`]
            : response.data?.body?.[MUSIC_KINDS[kind].qqResult];
        return musicItems(service, kind, rows ?? []);
    }

    async function musicJson(path, options = {}) {
        const url = new URL(path, location.origin);
        if (url.origin !== location.origin) throw new Error('音乐页请求地址不匹配。');
        const response = await fetch(url, {
            credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000), ...options,
        });
        if (!response.ok) throw new Error(`平台请求失败（HTTP ${response.status}）。`);
        try {
            return await response.json();
        } catch {
            throw new Error('平台未返回可读取的数据。');
        }
    }

    async function qqMusicRpc(module, method, param, auth) {
        const url = new URL(MUSIC_PROVIDERS.qq.endpoint);
        let result;
        if (auth) {
            const current = qqMusicLogin();
            if (current?.key !== auth.key || current?.id !== auth.id) {
                throw new Error('QQ 音乐登录状态已变化，请重新检测账号。');
            }
            let hash = 5381;
            for (const char of auth.key) hash = (hash * 33 + char.charCodeAt(0)) | 0;
            const token = hash & 0x7fffffff;
            const comm = { ct: 20, cv: 4747474, uin: auth.id, authst: auth.key, g_tk: token,
                g_tk_new_20200303: token, platform: 'yqq.json', tmeLoginType: auth.loginType };
            result = await musicJson(url, {
                method: 'POST', credentials: 'same-origin', referrerPolicy: 'origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(qqMusicPayload(module, method, param, comm)),
            });
        } else {
            url.searchParams.set('data', JSON.stringify(qqMusicPayload(module, method, param)));
            result = await musicJson(url);
        }
        if (result?.code !== 0 || result.req_0?.code !== 0 || Number(result.req_0.data?.code || 0) !== 0) {
            throw new Error(`QQ 音乐请求未通过（${Number(result?.req_0?.code || result?.req_0?.data?.code || result?.code) || '未知状态'}）。`);
        }
        return result.req_0.data || {};
    }

    async function musicAlbumTracks(service, item) {
        if (service === 'netease') {
            const album = await musicJson(`/api/v1/album/${item.id}`);
            if (album.code !== 200 || musicNumberId(album.album?.id) !== item.id) throw new Error('未确认专辑曲目。');
            if (!Array.isArray(album.songs) || album.album.size > album.songs.length) {
                throw new Error('网易云未返回完整曲目列表。');
            }
            const songs = album.songs.map((row) => musicItem(service, 'song', row));
            if (songs.some((song) => !song)) throw new Error('网易云专辑返回了无效曲目。');
            return songs;
        }
        const tracks = [];
        let total = 1;
        while (tracks.length < total) {
            const page = await qqMusicRpc('music.musichallAlbum.AlbumSongList', 'GetAlbumSongList', {
                albumMid: item.id, begin: tracks.length, num: 100,
            });
            if (page.albumMid !== item.id || !Number.isSafeInteger(page.totalNum) || page.totalNum < 0
                || page.totalNum > 2000 || !Array.isArray(page.songList)) throw new Error('QQ 音乐未返回完整专辑曲目。');
            total = page.totalNum;
            if (!page.songList.length && tracks.length < total) throw new Error('QQ 专辑曲目读取中断。');
            tracks.push(...page.songList.map((entry) => entry?.songInfo));
        }
        if (tracks.length !== total || tracks.some((row) => !row)) throw new Error('QQ 专辑曲目未完整返回。');
        tracks.sort((a, b) => Number(a.index_cd || 0) - Number(b.index_cd || 0)
            || Number(a.index_album || 0) - Number(b.index_album || 0));
        const songs = tracks.map((row) => musicItem(service, 'song', row));
        if (songs.some((song) => !song)) throw new Error('QQ 专辑返回了无效曲目。');
        return songs;
    }

    async function musicComments(service, kind, item, page, cursor) {
        const size = 12;
        if (service === 'netease') {
            const type = kind === 'album' ? 'R_AL_3_' : 'R_SO_4_';
            const params = new URLSearchParams({ offset: page * size, limit: size, total: page === 0 });
            const data = await musicJson(`/api/v1/resource/comments/${type}${item.numberId}?${params}`);
            if (data.code !== 200 || !Array.isArray(data.comments)) throw new Error('网易云暂未返回评论。');
            return {
                items: data.comments.map((comment) => ({ name: comment?.user?.nickname, text: comment?.content })),
                more: data.more === true && data.comments.length > 0,
            };
        }
        const data = await qqMusicRpc('music.globalComment.CommentRead', 'GetNewCommentList', {
            BizType: kind === 'album' ? 2 : 1, BizId: item.numberId, PageSize: size, PageNum: page,
            LastCommentSeqNo: cursor, PicEnable: 1, HashTagID: '', SelfSeeEnable: 1, AudioEnable: 1,
        });
        const comments = data.CommentList?.Comments;
        if (data.SubCode !== 0 || !Array.isArray(comments)) throw new Error('QQ 音乐暂未返回评论。');
        return {
            items: comments.map((comment) => ({ name: comment?.Nick, text: comment?.Content })),
            more: Boolean(data.CommentList.HasMore) && comments.length > 0,
            cursor: String(comments.at(-1)?.SeqNo || ''),
        };
    }

    function musicDetail(label, load) {
        const detail = element('details', '', 'rymtk-music-detail');
        const body = element('div', '', 'rymtk-music-detail-body');
        detail.append(element('summary', label), body);
        async function open() {
            body.textContent = '正在读取…';
            try {
                await load(body);
            } catch (error) {
                body.replaceChildren(element('p', error.message), button('重试', open, 'rymtk-music-chip'));
            }
        }
        function init() {
            if (!detail.open) return;
            detail.removeEventListener('toggle', init);
            open();
        }
        detail.addEventListener('toggle', init);
        return detail;
    }

    function commentDetails(service, kind, item) {
        return musicDetail('评论', async (body) => {
            let page = 0;
            let cursor = '';
            const list = element('ul', '', 'rymtk-music-list rymtk-music-comments');
            const status = element('p', '', 'rymtk-muted');
            const more = button('加载更多评论', next, 'rymtk-music-chip rymtk-music-detail-more');
            async function next() {
                more.disabled = true;
                status.textContent = '正在读取…';
                try {
                    const result = await musicComments(service, kind, item, page, cursor);
                    for (const comment of result.items) {
                        const row = element('li');
                        row.append(element('span', plainText(comment.name) || '音乐用户', 'rymtk-music-comment-author'),
                            element('p', typeof comment.text === 'string' ? comment.text : ''));
                        list.append(row);
                    }
                    page += 1;
                    cursor = result.cursor || '';
                    more.hidden = !result.more;
                    more.textContent = '加载更多评论';
                    status.textContent = list.childElementCount ? '' : '暂无评论。';
                } catch (error) {
                    status.textContent = error.message;
                    more.textContent = '重试';
                } finally {
                    more.disabled = false;
                }
            }
            body.replaceChildren(list, status, more);
            await next();
        });
    }

    function musicWebLink(service, kind, item) {
        return service === 'netease' ? `https://music.163.com/m/${kind}?id=${item.id}`
            : `https://y.qq.com/n/ryqq/${MUSIC_KINDS[kind].qqPath}/${item.id}`;
    }

    function musicCoverFallback(kind) {
        const icon = element('span', kind === 'artist' ? '♪' : kind === 'album' ? '◎' : '♫', 'rymtk-music-cover rymtk-music-cover-fallback');
        icon.setAttribute('aria-hidden', 'true');
        return icon;
    }

    function musicResultRow(service, kind, item, accountActions, { trackIndex = 0 } = {}) {
        const entry = element('li');
        entry.dataset.musicId = item.id;
        const track = element('div', '', 'rymtk-music-track');
        if (trackIndex > 0) {
            track.append(element('span', String(trackIndex).padStart(2, '0'), 'rymtk-music-track-num'));
        } else if (item.cover) {
            const image = element('img', '', 'rymtk-music-cover');
            image.alt = '';
            image.loading = 'lazy';
            image.referrerPolicy = 'no-referrer';
            image.addEventListener('error', () => image.replaceWith(musicCoverFallback(kind)), { once: true });
            image.src = item.cover;
            track.append(image);
        } else {
            track.append(musicCoverFallback(kind));
        }
        const title = element('div');
        title.append(element('strong', item.title));
        const showAlbum = kind === 'song' && !trackIndex && item.album && item.album !== item.title;
        if (item.artist || showAlbum) {
            const sub = element('div', '', 'rymtk-music-sub');
            if (item.artist) sub.append(element('span', item.artist, 'rymtk-music-artist'));
            if (showAlbum) sub.append(element('span', `《${item.album}》`, 'rymtk-music-album'));
            title.append(sub);
        }
        track.append(title);
        const actions = element('div', '', 'rymtk-music-actions rymtk-music-result-actions');
        if (service === 'netease' && kind !== 'artist') {
            const app = element('a', '在 App 打开', 'rymtk-music-primary-action');
            app.href = `orpheus://${kind}/${item.id}`;
            actions.append(app);
            actions.append(linkElement('网页', musicWebLink(service, kind, item), 'rymtk-music-chip'));
        } else {
            actions.append(linkElement(kind === 'artist' ? '艺人主页' : '网页播放',
                musicWebLink(service, kind, item), 'rymtk-music-primary-action'));
        }
        accountActions(actions, kind, item);
        entry.append(track, actions);
        const details = [];
        if (kind === 'album') {
            details.push(musicDetail('曲目', async (body) => {
                const items = await musicAlbumTracks(service, item);
                const list = element('ol', '', 'rymtk-music-list');
                items.forEach((song, index) => {
                    list.append(musicResultRow(service, 'song', song, accountActions, { trackIndex: index + 1 }));
                });
                body.replaceChildren(items.length ? list : element('p', '这张专辑暂无曲目。'));
            }));
        }
        if (item.numberId && kind !== 'artist') details.push(commentDetails(service, kind, item));
        if (details.length) {
            const wrap = element('div', '', 'rymtk-music-details-wrap');
            wrap.append(...details);
            entry.append(wrap);
        }
        return entry;
    }

    // #region 音乐平台账号
    /*
     * Provider adapters adapted from Ease-RYM
     * Copyright (c) 2026 RYM × NetEase contributors
     *
     * Permission is hereby granted, free of charge, to any person obtaining a copy
     * of this software and associated documentation files (the "Software"), to deal
     * in the Software without restriction, including without limitation the rights
     * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
     * copies of the Software, and to permit persons to whom the Software is
     * furnished to do so, subject to the following conditions:
     *
     * The above copyright notice and this permission notice shall be included in all
     * copies or substantial portions of the Software.
     *
     * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
     * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
     * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
     * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
     * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
     * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
     * THE SOFTWARE.
     */
    function musicCookie(name) {
        const prefix = name + '=';
        return document.cookie.split(/;\s*/).find((entry) => entry.startsWith(prefix))?.slice(prefix.length) || '';
    }

    function qqMusicLogin() {
        const musicId = musicCookie('musicid');
        const musicKey = musicCookie('musickey');
        const unified = musicId && musicKey;
        const key = unified ? musicKey : musicCookie('qm_keyst') || musicCookie('qqmusic_key') || musicCookie('wxmusickey');
        const wechat = key.startsWith('W_X') || (!key.startsWith('Q_') && musicCookie('login_type') === '2');
        const user = unified ? musicId : (wechat && musicCookie('wxuin')) || musicCookie('uin')
            || musicCookie('p_uin') || musicCookie('qqmusic_uin');
        const id = musicNumberId(user.replace(/^o?0*/, ''));
        return id && key && !/[;\r\n]/.test(key) ? { id, key, loginType: wechat ? 1 : 2 } : null;
    }

    async function musicAccount(service, expectedId) {
        let account;
        if (service === 'netease') {
            const data = await musicJson('/api/nuser/account/get', { credentials: 'same-origin' });
            const profile = data?.profile;
            const id = musicNumberId(profile?.userId);
            if (id) account = { id, name: plainText(profile.nickname) || '网易云用户' };
        } else {
            const auth = qqMusicLogin();
            if (auth) {
                const data = await qqMusicRpc('music.UserInfo.userInfoServer', 'GetLoginUserInfo', {}, auth);
                const info = data.info;
                const actual = info?.str_musicid ?? info?.musicid ?? info?.uin ?? info?.musicId;
                const name = plainText(info?.nick ?? info?.nickname ?? info?.name);
                if (name && (actual === undefined || musicNumberId(actual) === auth.id)) {
                    account = { ...auth, name, euin: info.encryptUin || info.encrypt_uin || info.euin || auth.id };
                }
            }
        }
        if (!account) throw new Error('未检测到可用账号。请在同一浏览器登录官网后重试。', { cause: 'signed-out' });
        if (expectedId && account.id !== expectedId) throw new Error('登录账号已变化，请重新选择操作。');
        return account;
    }

    async function neteaseMusicPost(path, params) {
        // Ease-RYM 的网易云 Web 请求协议，凭据由浏览器附在同源请求中。
        const encoder = new TextEncoder();
        const iv = encoder.encode('0102030405060708');
        const secret = [...crypto.getRandomValues(new Uint8Array(16))]
            .map((byte) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'[byte & 63]).join('');
        async function encrypt(value, key) {
            const imported = await crypto.subtle.importKey('raw', encoder.encode(key), 'AES-CBC', false, ['encrypt']);
            const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, imported, encoder.encode(value)));
            return btoa(Array.from(ciphertext, (byte) => String.fromCharCode(byte)).join(''));
        }
        const modulus = BigInt('0xe0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7');
        let base = 0n;
        for (const byte of encoder.encode(secret).reverse()) base = (base << 8n) | BigInt(byte);
        let encoded = 1n;
        for (let exponent = 65537; exponent > 0; exponent >>= 1) {
            if (exponent & 1) encoded = (encoded * base) % modulus;
            base = (base * base) % modulus;
        }
        const csrfToken = musicCookie('__csrf');
        const json = JSON.stringify({ ...params, csrf_token: csrfToken });
        const encrypted = await encrypt(await encrypt(json, '0CoJUm6Qyw8W8jud'), secret);
        const response = await musicJson(`/weapi${path}?${new URLSearchParams({ csrf_token: csrfToken })}`, {
            method: 'POST', credentials: 'same-origin', referrerPolicy: 'origin',
            body: new URLSearchParams({ params: encrypted, encSecKey: encoded.toString(16).padStart(256, '0') }),
        });
        if (response.code !== 200) throw new Error(`网易云未确认操作（${Number(response.code) || '未知状态'}）。`);
        return response;
    }

    async function musicOwnedPlaylists(service, account) {
        if (service === 'qq') {
            const data = await qqMusicRpc('music.musicasset.PlaylistBaseRead', 'GetPlaylistByUin', { uin: account.id }, account);
            if (!Array.isArray(data.v_playlist) || data.bFinish === false || data.bFinish === 0) throw new Error('QQ 歌单列表未完整返回。');
            return data.v_playlist.map((item) => ({
                owner: String(item.uin), id: musicNumberId(item.tid ?? item.id), dirId: Number(item.dirId ?? item.dirid),
                name: plainText(item.dirName || item.name || item.title) || '未命名歌单',
            })).filter((item) => item.owner === account.id && item.id && Number.isSafeInteger(Number(item.id))
                && Number.isSafeInteger(item.dirId) && item.dirId > 0);
        }
        const playlists = [];
        let offset = 0;
        for (let page = 0; page < 50; page++) {
            const data = await neteaseMusicPost('/user/playlist', { uid: account.id, offset, limit: 50, includeVideo: false });
            if (!Array.isArray(data.playlist)) throw new Error('网易云未返回歌单列表。');
            for (const item of data.playlist) {
                const id = musicNumberId(item.id);
                if (id && String(item.creator?.userId ?? item.userId) === account.id) {
                    playlists.push({ id, name: plainText(item.name) || '未命名歌单' });
                }
            }
            if (!data.more) return playlists;
            if (!data.playlist.length) break;
            offset += data.playlist.length;
        }
        throw new Error('网易云歌单列表未完整返回，请在官网查看。');
    }

    async function musicPlaylistTracks(service, account, playlist) {
        if (service === 'netease') {
            const { playlist: data } = await neteaseMusicPost('/v3/playlist/detail', { id: playlist.id, n: 0, s: 0 });
            if (musicNumberId(data?.id) !== playlist.id
                || String(data.creator?.userId ?? data.userId) !== account.id || !Array.isArray(data.trackIds)
                || !Number.isSafeInteger(data.trackCount) || data.trackIds.length !== data.trackCount) {
                throw new Error('无法确认网易云歌单归属和完整曲目。');
            }
            const ids = data.trackIds.map((track) => musicNumberId(track?.id));
            if (ids.some((id) => !id)) throw new Error('网易云歌单包含无法核对的曲目。');
            return ids.map((numberId) => ({ numberId }));
        }
        const tracks = [];
        let total = 1;
        let begin = 0;
        while (begin < total) {
            const data = await qqMusicRpc('music.srfDissInfo.DissInfo', 'CgiGetDiss', {
                disstid: Number(playlist.id), dirid: playlist.dirId, song_begin: begin, song_num: 100,
                tag: 0, userinfo: 1, orderlist: 1, onlysonglist: 0,
            }, account);
            if (!Array.isArray(data.songlist) || !Number.isSafeInteger(data.total_song_num)
                || data.total_song_num < 0 || data.total_song_num > 20000) throw new Error('QQ 歌单曲目未完整返回。');
            total = data.total_song_num;
            if (!data.songlist.length && begin < total) throw new Error('QQ 歌单曲目读取中断。');
            for (const song of data.songlist) {
                const id = musicNumberId(song?.id);
                if (!id) throw new Error('QQ 歌单包含无法核对的曲目。');
                tracks.push({ numberId: id, songType: Number(song.type ?? song.songType ?? 0) });
            }
            begin += data.songlist.length;
        }
        if (begin !== total) throw new Error('QQ 歌单曲目数量在读取期间发生变化。');
        return tracks;
    }

    function qqPlaylistSong(item) {
        const songId = Number(item.numberId);
        if (!Number.isSafeInteger(songId) || songId < 1 || !Number.isSafeInteger(item.songType) || item.songType < 0) {
            throw new Error('QQ 音乐曲目缺少有效编号或类型。');
        }
        return { songId, songType: [0, 1].includes(item.songType) ? 0 : [5, 111, 112, 113].includes(item.songType) ? item.songType : 1 };
    }

    async function saveMusicItem(service, kind, item, expectedId) {
        const account = await musicAccount(service, expectedId);
        if (service === 'netease') {
            if (kind === 'song') await neteaseMusicPost('/radio/like', { trackId: item.numberId, like: true, alg: 'itembased', time: 3 });
            else await neteaseMusicPost(`/${kind}/sub`, { id: item.numberId, ...(kind === 'artist' ? { artistId: item.numberId } : {}) });
            return;
        }
        if (kind === 'artist') {
            await qqMusicRpc('Concern.ConcernSystemServer', 'cgi_concern_user_v2', {
                opertype: 0, source: 0, userinfo: { usertype: 1, userid: item.id }, encrypt_singerid: 1,
            }, account);
        } else if (kind === 'album') {
            const albumId = Number(item.numberId);
            if (!Number.isSafeInteger(albumId) || albumId < 1) throw new Error('QQ 音乐专辑编号无效。');
            const result = await qqMusicRpc('music.musicasset.AlbumFavWrite', 'FavAlbum', { v_albumId: [albumId] }, account);
            if (result.result !== 0 || !Array.isArray(result.v_failedAlbumId) || result.v_failedAlbumId.length) {
                throw new Error('QQ 未确认专辑收藏。');
            }
        } else {
            await addQQSongs(account, { dirId: 201 }, [item]);
        }
    }

    async function unsaveMusicItem(service, kind, item, expectedId) {
        const account = await musicAccount(service, expectedId);
        if (service === 'netease') {
            if (kind === 'song') await neteaseMusicPost('/radio/like', { trackId: item.numberId, like: false, alg: 'itembased', time: 3 });
            else await neteaseMusicPost(`/${kind}/unsub`, { id: item.numberId, ...(kind === 'artist' ? { artistId: item.numberId } : {}) });
            return;
        }
        if (kind === 'artist') {
            await qqMusicRpc('Concern.ConcernSystemServer', 'cgi_concern_user_v2', {
                opertype: 1, source: 0, userinfo: { usertype: 1, userid: item.id }, encrypt_singerid: 1,
            }, account);
        } else if (kind === 'album') {
            const albumId = Number(item.numberId);
            if (!Number.isSafeInteger(albumId) || albumId < 1) throw new Error('QQ 音乐专辑编号无效。');
            const result = await qqMusicRpc('music.musicasset.AlbumFavWrite', 'CancelFavAlbum', { v_albumId: [albumId] }, account);
            if (result.result !== 0 || !Array.isArray(result.v_failedAlbumId) || result.v_failedAlbumId.length) {
                throw new Error('QQ 未确认取消收藏专辑。');
            }
        } else {
            const result = await qqMusicRpc('music.musicasset.PlaylistDetailWrite', 'DelSonglist', {
                dirId: 201, v_songInfo: [qqPlaylistSong(item)],
            }, account);
            if (result.retCode !== 0) throw new Error('QQ 未确认取消收藏单曲。');
        }
    }

    async function addQQSongs(account, playlist, songs) {
        const result = await qqMusicRpc('music.musicasset.PlaylistDetailWrite', 'AddSonglist', {
            dirId: playlist.dirId, ...(playlist.id ? { tid: Number(playlist.id) } : {}),
            bFmtUtf8: true, v_songInfo: songs.map(qqPlaylistSong),
        }, account);
        if (result.retCode !== 0) throw new Error('QQ 未确认加入歌单。');
    }

    async function appendMusicTracks(service, account, playlist, tracks) {
        if (service === 'qq') return addQQSongs(account, playlist, tracks);
        return neteaseMusicPost('/playlist/manipulate/tracks', {
            op: 'add', pid: playlist.id, trackIds: JSON.stringify(tracks.map((track) => track.numberId)), imme: true,
        });
    }

    async function addMusicToPlaylist(service, kind, item, expectedId, selected) {
        const tracks = kind === 'album' ? await musicAlbumTracks(service, item) : [item];
        if (!tracks.length || tracks.some((track) => !track.numberId)) throw new Error('请选择包含有效曲目的条目。');
        const unique = [...new Map(tracks.map((track) => [track.numberId, track])).values()];
        if (unique.length > 1000) throw new Error('这张专辑曲目过多，请在官网添加。');
        if (service === 'qq') unique.forEach(qqPlaylistSong);
        const account = await musicAccount(service, expectedId);
        const playlists = await musicOwnedPlaylists(service, account);
        const playlist = playlists.find((choice) => choice.id === selected.id && choice.dirId === selected.dirId);
        if (!playlist) throw new Error('该歌单已不属于当前账号，请重新选择。');
        const existing = new Set((await musicPlaylistTracks(service, account, playlist)).map((track) => track.numberId));
        const pending = unique.filter((track) => !existing.has(track.numberId));
        if (!pending.length) return `「${playlist.name}」已有全部所选曲目。`;
        if (service === 'netease') {
            await appendMusicTracks(service, await musicAccount(service, expectedId), playlist, pending);
        } else {
            for (let index = 0; index < pending.length; index += 50) {
                const active = await musicAccount(service, expectedId);
                await appendMusicTracks(service, active, playlist, pending.slice(index, index + 50));
            }
        }
        const after = new Set((await musicPlaylistTracks(service, await musicAccount(service, expectedId), playlist))
            .map((track) => track.numberId));
        if (!pending.every((track) => after.has(track.numberId))) throw new Error('平台已接收请求，歌单曲目尚未全部核对。');
        return `已在「${playlist.name}」核对 ${pending.length} 首新增曲目。`;
    }

    // #region 双平台联动收藏
    function otherMusicService(service) {
        return service === 'netease' ? 'qq' : 'netease';
    }

    function loadSyncFavouriteEnabled() {
        return getJSON(MUSIC_SYNC_FAV_KEY, true) !== false;
    }

    function saveSyncFavouriteEnabled(enabled) {
        setJSON(MUSIC_SYNC_FAV_KEY, Boolean(enabled));
    }

    function musicSyncSourceLabel(service) {
        return MUSIC_PROVIDERS[service]?.label || (service === 'rym' ? 'RYM 榜单' : '另一平台');
    }

    function musicSyncFavouriteUrl(service, kind, item, fromService, options = {}) {
        const { action = 'fav', then = '', close = false, skipMissing = false, history = [] } = options;
        const query = [item.title, item.artist].filter(Boolean).join(' ').slice(0, 200);
        const url = new URL(musicSearchUrl(service, query, kind));
        const payload = {
            v: 1, from: fromService, kind,
            title: plainText(item.title).slice(0, 200),
            artist: plainText(item.artist).slice(0, 200),
        };
        if (action === 'unfav') payload.action = 'unfav';
        if (then) payload.then = then;
        if (close) payload.close = true;
        if (skipMissing) payload.skipMissing = true;
        if (history.length) payload.history = history;
        url.hash = MUSIC_SYNC_FAV_HASH + toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
        return url.href;
    }

    function readMusicSyncFavourite() {
        if (!location.hash.startsWith(MUSIC_SYNC_FAV_HASH)) return null;
        const encoded = location.hash.slice(MUSIC_SYNC_FAV_HASH.length);
        if (!encoded || encoded.length > MUSIC_SYNC_FAV_MAX_LENGTH || encoded.length % 4 === 1 || !/^[A-Za-z0-9_-]+$/.test(encoded)) {
            throw new Error('联动收藏数据无效。');
        }
        let data;
        try {
            data = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded)));
        } catch {
            throw new Error('联动收藏数据无效。');
        }
        const from = ['netease', 'qq', 'rym'].includes(data?.from) ? data.from : '';
        const title = typeof data?.title === 'string' ? plainText(data.title).slice(0, 200) : '';
        const artist = typeof data?.artist === 'string' ? plainText(data.artist).slice(0, 200) : '';
        if (data?.v !== 1 || !from || !['album', 'song'].includes(data.kind) || !title) {
            throw new Error('联动收藏数据不完整。');
        }
        const action = data.action === 'unfav' ? 'unfav' : 'fav';
        const then = ['netease', 'qq'].includes(data.then) ? data.then : '';
        const history = Array.isArray(data.history)
            ? data.history.filter((entry) => entry && ['netease', 'qq'].includes(entry.service)
                && (entry.status === 'done' || entry.status === 'skipped'))
                .slice(0, 4).map((entry) => ({ service: entry.service, status: entry.status }))
            : [];
        return {
            from, kind: data.kind, title, artist, action, then,
            close: data.close === true, skipMissing: data.skipMissing === true, history,
        };
    }

    function syncRowFavouriteToPlatforms(data, action) {
        if (!loadSyncFavouriteEnabled()) return '';
        const title = plainText(data?.title).slice(0, 200);
        if (!title) return '';
        const key = String(data?.key || '');
        const isRelease = key.startsWith('/release/') && !key.startsWith('/release/song/');
        const kind = isRelease ? 'album' : 'song';
        const first = 'netease';
        const url = musicSyncFavouriteUrl(first, kind,
            { title, artist: plainText(data?.artist || '').slice(0, 200) }, 'rym',
            { action, then: otherMusicService(first), close: true, skipMissing: true });
        let opened = null;
        try {
            opened = window.open(url, '_blank');
        } catch {
            opened = null;
        }
        return opened ? 'opened' : 'blocked';
    }

    function syncFavouriteMatchScore(candidate, target) {
        const titleKey = lastfmTitleKey(candidate?.title);
        const targetTitle = lastfmTitleKey(target?.title);
        if (!titleKey || !targetTitle) return 0;
        const exactTitle = titleKey === targetTitle;
        const closeTitle = exactTitle || (titleKey.length >= 4 && targetTitle.length >= 4
            && (titleKey.includes(targetTitle) || targetTitle.includes(titleKey)));
        const candidateArtist = importMatchKey(candidate?.artist);
        const targetArtist = importMatchKey(target?.artist);
        const exactArtist = Boolean(candidateArtist && targetArtist && candidateArtist === targetArtist);
        const artistMatch = exactArtist || (target?.artist
            ? lastfmArtistMatches(lastfmTokens(candidate?.artist), lastfmTokens(target.artist))
            : true);
        if (exactTitle && exactArtist) return 100;
        if (exactTitle && artistMatch) return 90;
        if (exactTitle) return target?.artist ? 55 : 70;
        if (closeTitle && artistMatch) return 60;
        if (closeTitle) return 30;
        return 0;
    }

    let platformFavouriteSyncBound = false;

    function musicKindForPath(key) {
        return /^\/(?:album|release)\//.test(key) && !key.startsWith('/release/song/') ? 'album' : 'song';
    }

    function platformFavouriteRowKind(row) {
        return musicKindForPath(row?.data?.key || '');
    }

    function findPlatformFavouriteRow(message) {
        if (!state.rows.length) return null;
        const key = typeof message.key === 'string' ? message.key : '';
        const kind = message.kind === 'album' || message.kind === 'song' ? message.kind : '';
        if (key) {
            const row = state.rows.find((item) => item.key === key);
            if (row && (!kind || platformFavouriteRowKind(row) === kind)) return row;
        }
        const target = {
            title: plainText(message.title).slice(0, 200),
            artist: plainText(message.artist).slice(0, 200),
        };
        if (!target.title) return null;
        const ranked = state.rows
            .filter((row) => !kind || platformFavouriteRowKind(row) === kind)
            .map((row, index) => ({ row, index, score: syncFavouriteMatchScore(target, row.data) }))
            .filter(({ score }) => score >= 90)
            .sort((a, b) => b.score - a.score || a.index - b.index);
        return ranked[0]?.row || null;
    }

    function applyPlatformFavouriteSync(message) {
        const service = message.service === 'netease' || message.service === 'qq' ? message.service : '';
        if (!service) return;
        const row = findPlatformFavouriteRow(message);
        if (!row) return;
        const action = message.action === 'unfav' ? 'unfav' : 'fav';
        const label = formatItemLabel(row.data.artist, row.data.title);
        const serviceLabel = MUSIC_PROVIDERS[service].label;
        const has = state.marks.fav.has(row.key);
        if (action === 'fav' && !has) {
            state.marks.fav.add(row.key);
            saveMarks();
            for (const item of state.actionRows) if (item.key === row.key) syncRow(item);
            applyFilters({ persist: false });
        } else if (action === 'unfav' && has) {
            state.marks.fav.delete(row.key);
            saveMarks();
            for (const item of state.actionRows) if (item.key === row.key) syncRow(item);
            applyFilters({ persist: false });
        }
        flash(action === 'fav'
            ? `已同步：${serviceLabel}已收藏「${label}」，RYM 列表已标记 ★。`
            : `已同步：${serviceLabel}已取消收藏，RYM 列表已取消 ★「${label}」。`);
    }

    function bindPlatformFavouriteSync() {
        if (platformFavouriteSyncBound) return;
        platformFavouriteSyncBound = true;
        window.addEventListener('message', (event) => {
            const data = event.data;
            if (!data || typeof data !== 'object' || data.v !== 1 || data.type !== MUSIC_PLATFORM_FAV_MESSAGE) return;
            const service = data.service === 'netease' || data.service === 'qq' ? data.service : '';
            if (!service) return;
            const expectedOrigin = new URL(MUSIC_PROVIDERS[service].endpoint).origin;
            if (event.origin !== expectedOrigin) return;
            applyPlatformFavouriteSync(data);
        });
    }

    function showMusicSyncProblem(results, message) {
        const box = element('section', '', 'rymtk-music-sync err');
        box.setAttribute('role', 'status');
        const actions = element('div', '', 'rymtk-music-actions');
        actions.append(button('忽略', () => {
            try { history.replaceState(null, '', location.pathname + location.search + MUSIC_SEARCH_HASH); } catch { }
            box.remove();
        }, 'rymtk-music-chip'));
        box.append(element('strong', '双平台联动收藏'), element('p', message, 'rymtk-music-sync-status'), actions);
        results.prepend(box);
    }

    function renderSyncFavourite(service, sync, kind, items, list, results) {
        const fromLabel = musicSyncSourceLabel(sync.from);
        const targetLabel = MUSIC_PROVIDERS[service].label;
        const kindLabel = kind === 'album' ? '专辑' : '单曲';
        const actionLabel = sync.action === 'unfav' ? '取消收藏' : '收藏';
        const saver = sync.action === 'unfav' ? unsaveMusicItem : saveMusicItem;
        const box = element('section', '', 'rymtk-music-sync');
        box.setAttribute('role', 'status');
        box.setAttribute('aria-live', 'polite');
        const heading = element('strong', `双平台联动${actionLabel} · 来自${fromLabel}`);
        const targetLine = element('p', `${kindLabel}《${sync.title}》${sync.artist ? ' · ' + sync.artist : ''}`);
        const status = element('p', '正在匹配…', 'rymtk-music-sync-status');
        const actions = element('div', '', 'rymtk-music-actions');
        box.append(heading, targetLine, status, actions);
        results.prepend(box);
        const clearHash = () => {
            try { history.replaceState(null, '', location.pathname + location.search + MUSIC_SEARCH_HASH); } catch { }
        };
        const setNote = (text, tone = '') => {
            status.textContent = text;
            box.classList.toggle('ok', tone === 'ok');
            box.classList.toggle('err', tone === 'err');
        };
        const ignoreButton = button('忽略', () => { clearHash(); box.remove(); }, 'rymtk-music-chip');
        const candidates = (items || []).filter((item) => item && item.numberId);
        if (!candidates.length) {
            setNote(items?.length ? `没有可${actionLabel}的${kindLabel}条目（缺少平台编号），未完成联动。`
                : `没有拿到${targetLabel}的搜索结果，未完成联动。可在上方搜索框重试。`, 'err');
            actions.append(ignoreButton);
            return;
        }
        const ranked = candidates.map((item, index) => ({ item, index, score: syncFavouriteMatchScore(item, sync) }))
            .sort((a, b) => b.score - a.score || a.index - b.index);
        const best = ranked[0];
        const confident = best.score >= 90 && (ranked.length === 1 || ranked[1].score < best.score);
        let chosen = confident ? best.item : (best.score > 0 ? best.item : null);
        let pickBox = null;
        let picker = null;
        let confirmButton = null;
        let busy = false;

        function highlightRow(item) {
            const row = [...list.children].find((node) => node.dataset.musicId === item.id);
            if (!row) return;
            row.classList.add('rymtk-sync-target');
            row.scrollIntoView({ block: 'nearest' });
        }

        function recordAndContinue(item, entryStatus, accountName = '') {
            const history = [...sync.history, { service, status: entryStatus }];
            if (sync.then) {
                const nextUrl = musicSyncFavouriteUrl(sync.then, kind, item, service, {
                    action: sync.action, close: sync.close, skipMissing: sync.skipMissing, history,
                });
                heading.textContent = `双平台联动${actionLabel}`;
                setNote(entryStatus === 'done'
                    ? `已在${targetLabel}${actionLabel}「${item.title}」，正在前往${musicSyncSourceLabel(sync.then)}…`
                    : `${targetLabel}未登录，已跳过，正在前往${musicSyncSourceLabel(sync.then)}…`, 'ok');
                actions.replaceChildren();
                clearHash();
                setTimeout(() => location.assign(nextUrl), 200);
                return;
            }
            clearHash();
            if (pickBox) pickBox.remove();
            if (sync.skipMissing) {
                box.classList.remove('err');
                const doneCount = history.filter((entry) => entry.status === 'done').length;
                if (doneCount) {
                    heading.textContent = `✅ ${actionLabel}同步完成`;
                    const summary = history.map((entry) => `${musicSyncSourceLabel(entry.service)}：${entry.status === 'done' ? actionLabel + '成功' : '未登录，已跳过'}`).join('；');
                    setNote(summary + '。', 'ok');
                    const buttons = [];
                    if (entryStatus === 'done') buttons.push(linkElement(`查看${targetLabel}条目`, musicWebLink(service, kind, item), 'rymtk-music-chip'));
                    buttons.push(ignoreButton);
                    actions.replaceChildren(...buttons);
                    if (entryStatus === 'done') highlightRow(item);
                    if (sync.close) setTimeout(() => { try { window.close(); } catch { /* 保留页面 */ } }, 1400);
                    return;
                }
                heading.textContent = `双平台联动${actionLabel}`;
                setNote(`没有检测到已登录的音乐平台，未${actionLabel}。请先在同一浏览器登录网易云音乐或 QQ 音乐后再试。`, 'err');
                const restartUrl = musicSyncFavouriteUrl('netease', kind, { title: sync.title, artist: sync.artist }, 'rym', {
                    action: sync.action, then: 'qq', close: true, skipMissing: true,
                });
                actions.replaceChildren(
                    button('重试同步', () => location.assign(restartUrl), 'rymtk-music-chip'),
                    linkElement('登录网易云音乐', MUSIC_PROVIDERS.netease.login, 'rymtk-music-chip'),
                    linkElement('登录 QQ 音乐', MUSIC_PROVIDERS.qq.login, 'rymtk-music-chip'),
                    ignoreButton,
                );
                return;
            }
            heading.textContent = `✅ 双平台联动${actionLabel}完成`;
            setNote(`已在${targetLabel}（${accountName}）${actionLabel}「${item.title}」${item.artist ? ' · ' + item.artist : ''}；${fromLabel}的${actionLabel}已完成。`, 'ok');
            actions.replaceChildren(
                linkElement(`查看${targetLabel}条目`, musicWebLink(service, kind, item), 'rymtk-music-chip'),
                ignoreButton,
            );
            highlightRow(item);
        }

        async function run(item) {
            if (busy || !item) return;
            busy = true;
            box.classList.remove('ok', 'err');
            if (confirmButton) confirmButton.disabled = true;
            if (picker) picker.disabled = true;
            setNote(`正在检测${targetLabel}账号并${actionLabel}「${item.title}」…`);
            try {
                let account;
                try {
                    account = await musicAccount(service);
                } catch (error) {
                    if (sync.skipMissing && /未检测到可用账号/.test(error.message || '')) {
                        recordAndContinue(item, 'skipped');
                        return;
                    }
                    throw error;
                }
                await saver(service, kind, item, account.id);
                if (!box.isConnected) return;
                recordAndContinue(item, 'done', account.name);
            } catch (error) {
                if (!box.isConnected) return;
                setNote(`联动${actionLabel}未完成：${error.message}`, 'err');
                if (service === 'netease' && !box.querySelector('.rymtk-music-sync-hint')) {
                    box.append(element('p', NETEASE_LOGIN_HINT, 'rymtk-music-sync-hint'));
                }
                const loginLink = linkElement('官网登录', MUSIC_PROVIDERS[service].login, 'rymtk-music-chip');
                if (confirmButton && pickBox) {
                    confirmButton.disabled = false;
                    if (!actions.querySelector('a')) actions.insertBefore(loginLink, ignoreButton);
                } else {
                    actions.replaceChildren(
                        button(`重试在${targetLabel}${actionLabel}`, () => run(item), 'rymtk-music-chip'),
                        loginLink,
                        ignoreButton,
                    );
                }
                if (picker) picker.disabled = false;
            } finally {
                busy = false;
            }
        }

        if (!confident) {
            pickBox = element('label', '', 'rymtk-music-sync-pick');
            pickBox.append(element('span', `未找到唯一匹配，请核对要在${targetLabel}${actionLabel}的条目：`));
            picker = element('select');
            picker.setAttribute('aria-label', `选择要在${targetLabel}${actionLabel}的条目`);
            picker.append(new Option('选择候选条目', ''));
            for (const { item } of ranked.slice(0, 12)) {
                picker.append(new Option(`${item.title}${item.artist ? ' · ' + item.artist : ''}`, item.id));
            }
            picker.value = chosen ? chosen.id : '';
            picker.addEventListener('change', () => {
                chosen = candidates.find((item) => item.id === picker.value) || null;
                if (confirmButton) confirmButton.disabled = busy || !chosen;
            });
            pickBox.append(picker);
            box.append(pickBox);
            confirmButton = button(`确认在${targetLabel}${actionLabel}`, () => run(chosen), 'rymtk-music-primary-action');
            confirmButton.disabled = !chosen;
            actions.append(confirmButton, ignoreButton);
            setNote(chosen ? '已按标题和艺人选了最接近的候选，请核对后确认。' : '未找到确定匹配，请选择候选条目。');
            return;
        }
        actions.append(ignoreButton);
        setNote(`已匹配：${best.item.title}${best.item.artist ? ' · ' + best.item.artist : ''}，正在${actionLabel}…`);
        run(best.item);
    }
    // #endregion

    function notifyPlatformFavourite(source, service, kind, item, action = 'fav') {
        if (!source || !window.opener || kind === 'artist') return false;
        try {
            window.opener.postMessage({
                v: 1, type: MUSIC_PLATFORM_FAV_MESSAGE, service, action, kind,
                key: source.key || '',
                title: plainText(item?.title).slice(0, 200),
                artist: plainText(item?.artist).slice(0, 200),
            }, '*');
            return true;
        } catch {
            return false;
        }
    }

    function musicAccountControls(service, title, source = null) {
        let writing = false;
        const login = element('div', '', 'rymtk-music-login');
        const status = element('span', '', 'rymtk-music-account-status');
        status.setAttribute('role', 'status');
        status.textContent = '查询中…';
        login.append(status, linkElement('官网登录', MUSIC_PROVIDERS[service].login, 'rymtk-music-head-link'));
        title.append(login);
        let detecting = false;
        async function refreshLogin() {
            if (detecting || document.hidden) return;
            detecting = true;
            try {
                const account = await musicAccount(service);
                status.textContent = '已登录';
                status.title = account.name;
                status.dataset.state = 'ok';
            } catch (error) {
                status.textContent = error.cause === 'signed-out' ? '未登录' : '状态未知';
                status.title = error.message;
                delete status.dataset.state;
            } finally {
                detecting = false;
            }
        }
        refreshLogin();
        document.addEventListener('visibilitychange', refreshLogin);
        window.addEventListener('focus', refreshLogin);

        function showAction(label, kind, item, toPlaylist) {
            openModal(label, (body) => {
                const message = element('p', '正在检测官网登录…');
                message.setAttribute('role', 'status');
                body.append(element('p', item.title), message);
                const otherService = otherMusicService(service);
                const canLinkFavourite = !toPlaylist && kind !== 'artist';
                async function prepare() {
                    try {
                        const account = await musicAccount(service);
                        const playlists = toPlaylist ? await musicOwnedPlaylists(service, account) : [];
                        if (!body.isConnected) return;
                        message.textContent = `账号 ${account.name}`;
                        if (toPlaylist && !playlists.length) {
                            message.textContent = '当前账号没有可写入的自建歌单。';
                            return;
                        }
                        const target = element('select');
                        target.setAttribute('aria-label', '目标歌单');
                        const placeholder = element('option', '选择自建歌单');
                        placeholder.value = '';
                        target.append(placeholder);
                        for (const playlist of playlists) {
                            const option = element('option', playlist.name);
                            option.value = playlist.id;
                            target.append(option);
                        }
                        let linkCheck = null;
                        let linkOption = null;
                        if (canLinkFavourite) {
                            linkOption = element('label', '', 'rymtk-music-sync-option');
                            linkCheck = element('input');
                            linkCheck.type = 'checkbox';
                            linkCheck.checked = loadSyncFavouriteEnabled();
                            linkOption.append(linkCheck, element('span', `同时联动收藏到${MUSIC_PROVIDERS[otherService].label}`));
                        }
                        const confirm = button(`确认${label}`, async () => {
                            if (writing) {
                                message.textContent = '另一项账号操作正在提交，请稍后重试。';
                                return;
                            }
                            writing = true;
                            confirm.disabled = true;
                            target.disabled = true;
                            message.textContent = '正在提交…';
                            try {
                                if (toPlaylist) {
                                    const playlist = playlists.find((choice) => choice.id === target.value);
                                    if (!playlist) throw new Error('请选择歌单。');
                                    message.textContent = await addMusicToPlaylist(service, kind, item, account.id, playlist);
                                } else {
                                    const linked = Boolean(linkCheck?.checked);
                                    await saveMusicItem(service, kind, item, account.id);
                                    const synced = notifyPlatformFavourite(source, service, kind, item, 'fav');
                                    if (linked) {
                                        const relay = musicSyncFavouriteUrl(otherService, kind, item, service);
                                        message.textContent = `已在${MUSIC_PROVIDERS[service].label}收藏「${item.title}」${synced ? '并同步 RYM ★' : ''}，正在前往${MUSIC_PROVIDERS[otherService].label}联动收藏…`;
                                        setTimeout(() => location.assign(relay), 300);
                                        return;
                                    }
                                    message.textContent = `平台已接受请求：${label}「${item.title}」${synced ? '，已同步 RYM 列表 ★' : ''}。`;
                                }
                            } catch (error) {
                                message.textContent = `${error.message} 请先在官网核对，再决定是否重试。`;
                            } finally {
                                writing = false;
                            }
                        }, 'rymtk-primary');
                        const syncConfirmLabel = () => {
                            if (!linkCheck) return;
                            confirm.textContent = linkCheck.checked ? '确认双平台收藏' : `确认${label}`;
                        };
                        if (linkCheck) {
                            linkCheck.addEventListener('change', () => {
                                saveSyncFavouriteEnabled(linkCheck.checked);
                                syncConfirmLabel();
                            });
                            syncConfirmLabel();
                        }
                        if (toPlaylist) {
                            confirm.disabled = true;
                            target.addEventListener('change', () => { confirm.disabled = !target.value; });
                            body.append(field(kind === 'album' ? '添加整张专辑到' : '添加选中曲目到', target));
                        } else if (linkOption) {
                            body.append(linkOption, element('p',
                                `选中后会先在${MUSIC_PROVIDERS[service].label}收藏，再自动前往${MUSIC_PROVIDERS[otherService].label}完成收藏。`,
                                'rymtk-music-sync-hint'));
                        }
                        body.append(confirm);
                    } catch (error) {
                        if (!body.isConnected) return;
                        message.textContent = error.message;
                        body.append(linkElement('打开官网登录', MUSIC_PROVIDERS[service].login, 'rymtk-button'));
                        if (service === 'netease') body.append(element('p', NETEASE_LOGIN_HINT));
                    }
                }
                queueMicrotask(prepare);
            });
        }

        return (container, kind, item) => {
            if (!item.numberId) return;
            const name = kind === 'artist' ? '关注' : '收藏';
            container.append(button(name, () => showAction(name, kind, item, false), 'rymtk-music-chip'));
            if (kind !== 'artist') container.append(button('加入歌单', () => showAction('加入歌单', kind, item, true), 'rymtk-music-chip'));
        };
    }
    // #endregion

    function showArtistMusicSearch() {
        const name = pageArtistName();
        if (!name) {
            flash('没有识别到当前页面的艺人名称。');
            return;
        }
        openModal('搜索艺人', (body) => {
            const actions = element('div', '', 'rymtk-music-actions');
            for (const [service, provider] of Object.entries(MUSIC_PROVIDERS)) {
                actions.append(linkElement(provider.label, musicSearchUrl(service, name.slice(0, 200), 'artist'), 'rymtk-button'));
            }
            body.append(element('p', name), actions);
        });
    }

    function renderMusicSearchPage(service, parentOrigin = '', detailQueries = {}) {
        const { query, kind: initialKind } = readMusicSearch(service);
        const context = readMusicSearchSource();
        const sourceKind = context && musicKindForPath(context.key);
        const sourceQuery = context && [context.artist, context.title].filter(Boolean).join(' ').slice(0, 200);
        const source = initialKind === sourceKind && query === sourceQuery ? context : null;
        const tabQueries = context ? { artist: context.artist, [sourceKind]: sourceQuery } : detailQueries;
        let items = null;
        try {
            items = musicSearchResults(service, JSON.parse(document.body.textContent), initialKind);
        } catch { }

        const { label } = MUSIC_PROVIDERS[service];
        const otherService = service === 'netease' ? 'qq' : 'netease';
        const otherLabel = otherService === 'qq' ? '切到 QQ' : '切到网易云';
        const meta = document.querySelector('meta[name="viewport"]') || element('meta');
        meta.name = 'viewport';
        meta.content = 'width=device-width, initial-scale=1';
        if (!meta.isConnected) (document.head || document.documentElement).append(meta);
        addStyle();
        document.title = `${label}搜索`;
        document.body.classList.add('rymtk-music-page');
        const page = element('main', '', 'rymtk-ui rymtk-music-results');
        page.dataset.service = service;
        const head = element('header', '', 'rymtk-music-header');
        const title = element('div', '', 'rymtk-music-title rymtk-search-title');
        const brand = element('div', '', 'rymtk-music-brand');
        const minimize = button('−', () => {
            if (parentOrigin) {
                window.parent.postMessage('rymtk-minimize', parentOrigin);
                return;
            }
            const collapsed = page.classList.toggle('rymtk-collapsed');
            minimize.textContent = collapsed ? '+' : '−';
            minimize.setAttribute('aria-label', collapsed ? '展开搜索' : '缩小搜索');
            minimize.setAttribute('aria-expanded', String(!collapsed));
        }, 'rymtk-minimize');
        minimize.setAttribute('aria-label', '缩小搜索');
        minimize.setAttribute('aria-expanded', 'true');
        brand.append(minimize, element('h1', label));
        const officialHref = (keyword, kind) => {
            const encoded = encodeURIComponent(keyword);
            return service === 'netease'
                ? `https://music.163.com/#/search?s=${encoded}&type=${MUSIC_KINDS[kind].netease}`
                : `https://y.qq.com/n/ryqq/search?w=${encoded}&t=${{ song: 0, album: 8, artist: 9 }[kind]}`;
        };
        const headLinks = element('div', '', 'rymtk-music-head-links');
        if (items) headLinks.append(element('span', `${items.length} 条`, 'rymtk-music-count'));
        const switchLink = element('a', otherLabel, 'rymtk-music-head-link');
        switchLink.rel = 'noopener noreferrer';
        const officialLink = linkElement('官网搜索', officialHref(query, initialKind), 'rymtk-music-head-link');
        headLinks.append(switchLink, officialLink);
        if (parentOrigin) {
            const close = () => window.parent.postMessage('rymtk-close', parentOrigin);
            const dismiss = button('关闭', close, 'rymtk-music-head-link');
            headLinks.append(dismiss);
            document.addEventListener('keydown', event => {
                if (event.key === 'Escape' && !state.modal && !event.defaultPrevented) close();
            });
        }
        title.append(brand);

        const form = element('form');
        const search = element('div', '', 'rymtk-music-query');
        const input = element('input');
        input.type = 'search';
        input.value = query;
        input.maxLength = 200;
        input.required = true;
        input.placeholder = '输入歌名、专辑或艺人…';
        input.setAttribute('aria-label', '歌手和标题');
        const types = element('fieldset', '', 'rymtk-music-types');
        types.setAttribute('aria-label', '搜索类型');
        const selectedKind = () => form.querySelector('input[name="kind"]:checked')?.value || initialKind;
        const searchContext = keyword => keyword === query || keyword === tabQueries[selectedKind()] ? context : null;
        const syncHeaderLinks = () => {
            const keyword = input.value.trim() || query;
            const kind = selectedKind();
            officialLink.href = officialHref(keyword, kind);
            switchLink.hidden = !keyword;
            if (keyword) switchLink.href = musicSearchUrl(otherService, keyword, kind, searchContext(keyword));
        };
        for (const [value, type] of Object.entries(MUSIC_KINDS)) {
            const tab = element('label', '', 'rymtk-music-type');
            const radio = element('input');
            radio.type = 'radio';
            radio.name = 'kind';
            radio.value = value;
            radio.checked = value === initialKind;
            radio.addEventListener('change', () => {
                if (tabQueries[value]) input.value = tabQueries[value];
                syncHeaderLinks();
                if (input.value.trim()) form.requestSubmit();
            });
            tab.append(radio, element('span', type.label));
            types.append(tab);
        }
        input.addEventListener('input', syncHeaderLinks);
        const submit = element('button', '搜索');
        submit.type = 'submit';
        search.append(input, submit);
        form.append(search, types);
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            const keyword = input.value.trim();
            if (keyword) location.assign(musicSearchUrl(service, keyword, selectedKind(), searchContext(keyword)));
        });
        syncHeaderLinks();
        head.append(title, headLinks, form);
        const results = element('div', '', 'rymtk-music-results-body');
        page.append(head, results);
        const addAccountActions = musicAccountControls(service, title, source);
        if (source) results.append(element('p', `来自 RYM 列表：点「收藏」后会同步把「${source.title || source.key}」标记为 ★。`, 'rymtk-music-sync-hint'));
        if (!items?.length) {
            const empty = element('section', '', 'rymtk-music-empty');
            empty.append(element('p', items ? '没有找到匹配结果，可以换个关键词或切换另一家平台试试。'
                : '平台暂时无法返回搜索结果，可以重试或直接打开官网搜索。'));
            const emptyActions = element('div', '', 'rymtk-music-actions');
            if (!items) emptyActions.append(button('重试搜索', () => location.reload(), 'rymtk-music-primary-action'));
            if (query) {
                const alt = element('a', `去${MUSIC_PROVIDERS[otherService].label}搜`, items ? 'rymtk-music-primary-action' : 'rymtk-music-chip');
                alt.href = musicSearchUrl(otherService, query, initialKind, context);
                alt.rel = 'noopener noreferrer';
                emptyActions.append(alt);
            }
            emptyActions.append(linkElement('打开官网搜索', officialHref(query, initialKind), 'rymtk-music-chip'));
            empty.append(emptyActions);
            results.append(empty);
        }
        const list = element('ul', '', 'rymtk-music-list');
        for (const item of items || []) list.append(musicResultRow(service, initialKind, item, addAccountActions));
        if (list.childElementCount) results.append(list);
        document.body.replaceChildren(page);
        if (location.hash.startsWith(MUSIC_SYNC_FAV_HASH)) {
            let sync = null;
            try {
                sync = readMusicSyncFavourite();
            } catch (error) {
                showMusicSyncProblem(results, error.message);
            }
            if (sync) {
                if (sync.from === service || sync.kind !== initialKind || (sync.then && sync.then === service)) {
                    showMusicSyncProblem(results, '联动收藏链接与当前页面不匹配，请回到原平台重新发起收藏。');
                } else {
                    renderSyncFavourite(service, sync, initialKind, items, list, results);
                }
            }
        }
    }

    // #region 清单批量导入

    // 片段仅供目标标签页里的脚本读取，不作为搜索参数发送。
    const MUSIC_IMPORT_MAX_LENGTH = 500000;

    function musicImportUrl(service, name, rows) {
        const bytes = new TextEncoder().encode(JSON.stringify([name, rows]));
        if (bytes.length > MUSIC_IMPORT_MAX_LENGTH * 0.75) throw new Error('清单超过手机浏览器的单次转交容量，可以改用 TXT 导出。');
        const payload = toBase64Url(bytes);
        const url = new URL(musicSearchUrl(service, 'RYM', 'song'));
        url.hash = MUSIC_IMPORT_HASH + payload;
        return url.href;
    }

    function readMusicImport() {
        const payload = location.hash.slice(MUSIC_IMPORT_HASH.length);
        if (payload.length > MUSIC_IMPORT_MAX_LENGTH || payload.length % 4 === 1 || !/^[A-Za-z0-9_-]+$/.test(payload)) {
            throw new Error('清单转交数据无效。');
        }
        const bytes = fromBase64Url(payload);
        const [name, rows] = JSON.parse(new TextDecoder().decode(bytes));
        if (typeof name !== 'string' || !Array.isArray(rows) || !rows.length
            || rows.some((row) => !Array.isArray(row) || row.length !== 4 || !row[0]
                || row.slice(0, 3).some((value) => typeof value !== 'string') || typeof row[3] !== 'boolean')) {
            throw new Error('清单转交数据不完整。');
        }
        return { name, rows };
    }

    async function searchImportTracks(service, query) {
        const url = new URL(musicSearchUrl(service, query, 'song'));
        url.hash = '';
        const candidates = musicSearchResults(service, await musicJson(url), 'song');
        if (!candidates) throw new Error('平台未完成搜索，可单独重试。');
        return candidates.filter((candidate) => candidate.numberId && (service !== 'qq'
            || (Number.isSafeInteger(Number(candidate.numberId)) && Number.isSafeInteger(candidate.songType) && candidate.songType >= 0)));
    }

    function importMatchKey(value) {
        return normalize(value).replace(/[^\p{L}\p{N}]/gu, '');
    }

    function sameTrackOrder(first, second) {
        return first.length === second.length && first.every((id, index) => id === second[index]);
    }

    async function orderImportedTracks(service, account, playlist, tracks) {
        if (service === 'netease') {
            await neteaseMusicPost('/playlist/manipulate/tracks', {
                op: 'update', pid: playlist.id, trackIds: JSON.stringify(tracks.map((track) => track.numberId)),
            });
            return;
        }
        const result = await qqMusicRpc('music.musicasset.PlaylistDetailWrite', 'SeqSonglist', {
            dirId: playlist.dirId, tid: Number(playlist.id), bFmtUtf8: true, v_songPair: tracks.map(qqPlaylistSong),
        }, account);
        if (result.retCode !== 0) throw new Error('QQ 音乐未确认歌单排序。');
    }

    async function runMusicImport(service, plan, only, progress) {
        const { accountId, playlist, original, tracks, expected, attempted } = plan;
        const originalSet = new Set(original);
        const wanted = new Set(tracks.map((track) => track.numberId));
        const untouched = original.filter((id) => !wanted.has(id));
        const initialAccount = await musicAccount(service, accountId);
        const owned = await musicOwnedPlaylists(service, initialAccount);
        if (!owned.some((item) => item.id === playlist.id && item.dirId === playlist.dirId)) {
            throw new Error('未确认当前账号仍拥有此歌单，请重新选择。');
        }
        const read = async () => {
            const account = await musicAccount(service, accountId);
            const current = await musicPlaylistTracks(service, account, playlist);
            const ids = current.map((track) => track.numberId);
            const have = new Set(ids);
            if (have.size !== ids.length || original.some((id) => !have.has(id))
                || ids.some((id) => !originalSet.has(id) && !attempted.has(id))
                || (!attempted.size && !plan.sortAttempted && !sameTrackOrder(ids, original))
                || !sameTrackOrder(ids.filter((id) => !wanted.has(id)), untouched)) {
                throw new Error('歌单在核对后发生变化，已暂停。请到官网检查内容，再重新核对。');
            }
            return { account, current, ids, have };
        };
        let snapshot = await read();
        for (const id of plan.retryIds) if (snapshot.have.has(id)) plan.retryIds.delete(id);
        const pending = tracks.filter((track) => !snapshot.have.has(track.numberId) && (!only || track.numberId === only));
        const batchSize = service === 'qq' ? 50 : 200;
        for (let offset = 0; offset < pending.length; offset += batchSize) {
            const batch = pending.slice(offset, offset + batchSize);
            for (const track of batch) {
                plan.retryIds.add(track.numberId);
                attempted.add(track.numberId);
            }
            progress(`正在写入第 ${offset + 1}–${offset + batch.length} 首…`);
            await appendMusicTracks(service, snapshot.account, playlist, batch);
            snapshot = await read();
            for (const id of plan.retryIds) if (snapshot.have.has(id)) plan.retryIds.delete(id);
            if (batch.some((track) => plan.retryIds.has(track.numberId))) {
                throw new Error('本批部分曲目未核对到，已暂停；可单独重试下面标记的曲目。');
            }
        }
        if (expected.some((id) => !snapshot.have.has(id))) return false;
        if (!sameTrackOrder(snapshot.ids, expected)) {
            const byId = new Map(snapshot.current.map((track) => [track.numberId, track]));
            progress('正在按原清单顺序排列并核对…');
            plan.sortAttempted = true;
            await orderImportedTracks(service, snapshot.account, playlist, expected.map((id) => byId.get(id)));
            snapshot = await read();
        }
        if (!sameTrackOrder(snapshot.ids, expected)) throw new Error('平台返回的歌单顺序还未核验通过。可重试核对。');
        return true;
    }

    function renderMusicImportPage(service) {
        const provider = MUSIC_PROVIDERS[service];
        const title = `批量导入${provider.label}`;
        document.title = title;
        const meta = document.querySelector('meta[name="viewport"]') || element('meta');
        meta.name = 'viewport';
        meta.content = 'width=device-width, initial-scale=1';
        if (!meta.isConnected) (document.head || document.documentElement).append(meta);
        addStyle();
        document.body.classList.add('rymtk-music-page');
        const page = element('main', '', 'rymtk-ui rymtk-music-results');
        page.dataset.service = service;
        const head = element('header', '', 'rymtk-music-header');
        const heading = element('div', '', 'rymtk-music-title');
        const brand = element('div', '', 'rymtk-music-brand');
        const brandDot = element('span', '', 'rymtk-music-brand-dot');
        brandDot.setAttribute('aria-hidden', 'true');
        brand.append(brandDot, element('h1', title));
        heading.append(brand, linkElement('官网登录', provider.login, 'rymtk-music-head-link'));
        const summary = element('p', '', 'rymtk-import-source');
        const results = element('div', '', 'rymtk-music-results-body');
        head.append(heading, summary);
        page.append(head, results);
        document.body.replaceChildren(page);

        let source;
        try {
            source = readMusicImport();
        } catch {
            results.append(element('p', '没有读到完整清单，请返回 RYM 重新打开批量导入。'));
            return;
        }

        const entries = source.rows.map(([name, song, artist, skipped], index) => ({ name, song, artist, index, skipped }));
        const list = element('ol', '', 'rymtk-music-list');
        const footer = element('footer', '', 'rymtk-music-account rymtk-import-controls');
        const actions = element('div', '', 'rymtk-music-actions');
        const status = element('span');
        status.setAttribute('role', 'status');
        const loginHint = element('p', NETEASE_LOGIN_HINT, 'rymtk-import-source');
        loginHint.hidden = true;
        const target = element('select');
        target.setAttribute('aria-label', '目标歌单');
        const match = button('开始匹配', matchPending, 'rymtk-primary');
        const filter = button('只看待处理', () => {
            pendingOnly = !pendingOnly;
            filter.textContent = pendingOnly ? '查看全部' : '只看待处理';
            refresh();
        });
        const accountButton = button('检测登录并读取歌单', loadPlaylists);
        const review = button('核对目标歌单', reviewTarget);
        const confirm = button('确认导入', () => submit(), 'rymtk-primary');
        const actionsBelow = element('div', '', 'rymtk-music-actions');
        actions.append(match, filter, accountButton);
        actionsBelow.append(review, confirm);
        footer.append(actions, target, actionsBelow, status, loginHint);
        const empty = element('p', '当前没有待处理条目，可点「查看全部」或选择目标歌单核对。', 'rymtk-muted');
        empty.hidden = true;
        results.append(list, empty);
        page.append(footer);
        let pendingOnly = false;
        let busy = false;
        let accountId;
        let playlists = [];
        let plan = null;
        let complete = false;

        function locked() {
            return complete || Boolean(plan?.attempted.size || plan?.sortAttempted);
        }

        function refresh() {
            const matched = entries.filter((entry) => entry.chosen && !entry.skipped).length;
            const skipped = entries.filter((entry) => entry.skipped).length;
            const unresolved = entries.length - matched - skipped;
            summary.textContent = `${source.name} · 已匹配 ${matched} · 待处理 ${unresolved} · 已跳过 ${skipped}`;
            match.disabled = busy || locked() || !entries.some((entry) => !entry.skipped && !entry.chosen && entry.song);
            match.textContent = entries.some((entry) => entry.searched) ? '匹配剩余曲目' : '开始匹配';
            accountButton.disabled = busy || locked();
            target.disabled = busy || locked();
            review.disabled = busy || locked() || !target.value || !matched || unresolved > 0;
            confirm.hidden = !plan || complete;
            confirm.disabled = busy;
            confirm.textContent = locked() ? '继续导入或核对顺序' : '确认导入';
            let visibleCards = 0;
            for (const entry of entries) {
                const { card, controls, retryWrite } = entry;
                const failedWrite = Boolean(entry.chosen && plan?.retryIds.has(entry.chosen.numberId));
                card.hidden = pendingOnly && !failedWrite && (entry.skipped || Boolean(entry.chosen));
                card.classList.toggle('rymtk-import-matched', Boolean(entry.chosen) && !entry.skipped && !failedWrite);
                card.classList.toggle('rymtk-import-skipped', entry.skipped && !failedWrite);
                if (!card.hidden) visibleCards++;
                controls.disabled = busy || locked();
                retryWrite.hidden = !failedWrite || complete;
                retryWrite.disabled = busy;
            }
            empty.hidden = !pendingOnly || visibleCards > 0;
        }

        function clearReview() {
            plan = null;
            status.textContent = '';
            refresh();
        }

        function createEntry(entry) {
            const card = element('li');
            const name = element('strong', `${entry.index + 1}. ${entry.name}`);
            const label = [entry.song && entry.song !== entry.name ? entry.song : '', entry.artist].filter(Boolean).join(' · ');
            const defaultNote = () => entry.song ? '等待匹配' : 'RYM 条目没有选定曲目，可输入歌名和歌手，或跳过。';
            const note = element('p', entry.skipped ? '已跳过。' : defaultNote());
            const controls = element('fieldset', '', 'rymtk-import-controls');
            controls.style.cssText = 'margin:0;padding:0;border:0';
            const candidates = element('select');
            candidates.setAttribute('aria-label', `第 ${entry.index + 1} 条候选曲目`);
            candidates.hidden = true;
            const details = element('details');
            const query = element('input');
            query.type = 'search';
            query.value = [entry.song, entry.artist].filter(Boolean).join(' ');
            query.maxLength = 200;
            let skip;
            const retry = button('重试这首', () => {
                if (busy || locked()) return;
                if (entry.skipped) {
                    entry.skipped = false;
                    skip.textContent = '跳过';
                }
                return matchRows([entry]);
            });
            skip = button(entry.skipped ? '取消跳过' : '跳过', () => {
                if (busy || locked()) return;
                entry.skipped = !entry.skipped;
                skip.textContent = entry.skipped ? '取消跳过' : '跳过';
                note.textContent = entry.skipped ? '已跳过。'
                    : entry.chosen ? trackLabel(entry.chosen)
                        : entry.candidates?.length ? '请核对并选择一首候选曲目。'
                            : defaultNote();
                clearReview();
            });
            details.append(element('summary', '修改搜索词'), field('歌名和歌手', query));
            const rowActions = element('div', '', 'rymtk-music-actions');
            rowActions.append(retry, skip);
            controls.append(candidates, details, rowActions);
            const retryWrite = button('重试写入这首', () => submit(entry.chosen?.numberId));
            retryWrite.hidden = true;
            candidates.addEventListener('change', () => {
                entry.chosen = entry.candidates?.find((track) => track.numberId === candidates.value) || null;
                note.textContent = entry.chosen ? trackLabel(entry.chosen) : '请核对并选择一首候选曲目。';
                clearReview();
            });
            card.append(name, element('span', label, 'rymtk-music-artist'), note, controls, retryWrite);
            Object.assign(entry, { card, note, controls, candidatesSelect: candidates, query, retryWrite });
            list.append(card);
        }

        function trackLabel(track) {
            return [track.title, track.artist, track.album ? `《${track.album}》` : ''].filter(Boolean).join(' · ');
        }

        function matchPending() {
            return matchRows(entries.filter((entry) => entry.song && !entry.chosen && !entry.skipped));
        }

        async function matchRows(batch) {
            if (busy || locked()) return;
            clearReview();
            busy = true;
            refresh();
            for (const entry of batch) {
                entry.searched = true;
                entry.chosen = null;
                entry.candidatesSelect.hidden = true;
                entry.note.textContent = '正在匹配…';
                status.textContent = `正在匹配第 ${entry.index + 1} 条…`;
                try {
                    const keyword = entry.query.value.trim().slice(0, 200);
                    if (!keyword) throw new Error('请先打开「修改搜索词」，输入歌名和歌手。');
                    const candidates = await searchImportTracks(service, keyword);
                    entry.candidates = candidates;
                    const titleKey = importMatchKey(entry.song);
                    const artistKey = importMatchKey(entry.artist);
                    const exact = candidates.filter((track) => titleKey && artistKey && titleKey === importMatchKey(track.title)
                        && artistKey === importMatchKey(track.artist));
                    const select = entry.candidatesSelect;
                    select.replaceChildren(new Option('选择匹配曲目', ''), ...candidates.map((track) => new Option(trackLabel(track), track.numberId)));
                    select.hidden = !candidates.length;
                    entry.chosen = exact.length === 1 ? exact[0] : null;
                    if (entry.chosen) select.value = entry.chosen.numberId;
                    entry.note.textContent = entry.chosen ? trackLabel(entry.chosen)
                        : candidates.length ? '请核对并选择一首候选曲目。' : '没有匹配结果，可修改搜索词后重试。';
                } catch (error) {
                    entry.candidates = [];
                    entry.note.textContent = error.message;
                }
                if (batch.length > 1 && entry !== batch.at(-1)) await wait(450);
            }
            busy = false;
            const remaining = entries.filter((entry) => !entry.skipped && !entry.chosen).length;
            status.textContent = batch.length === 1 && !batch[0].chosen
                ? batch[0].note.textContent
                : remaining ? '请核对匹配结果，处理完待处理条目后选择目标歌单。'
                    : '全部条目已处理，请选择目标歌单并核对。';
            refresh();
        }

        async function loadPlaylists() {
            if (busy || locked()) return;
            clearReview();
            busy = true;
            accountId = undefined;
            playlists = [];
            target.replaceChildren(new Option('选择自建歌单', ''));
            loginHint.hidden = true;
            status.textContent = '正在检测登录并读取歌单…';
            refresh();
            try {
                const account = await musicAccount(service);
                playlists = await musicOwnedPlaylists(service, account);
                accountId = account.id;
                target.append(...playlists.map((playlist) => new Option(playlist.name, playlist.id)));
                status.textContent = playlists.length ? `已登录 ${account.name}` : '当前没有可写入的自建歌单，可到官网新建后重新读取。';
            } catch (error) {
                status.textContent = error.message;
                loginHint.hidden = service !== 'netease';
            } finally {
                busy = false;
                refresh();
            }
        }

        async function reviewTarget() {
            if (busy || locked()) return;
            const playlist = playlists.find((item) => item.id === target.value);
            if (!playlist || !accountId) return;
            clearReview();
            busy = true;
            status.textContent = '正在读取目标歌单…';
            refresh();
            try {
                const account = await musicAccount(service, accountId);
                const current = await musicPlaylistTracks(service, account, playlist);
                const original = current.map((track) => track.numberId);
                if (new Set(original).size !== original.length) throw new Error('目标歌单含重复曲目，无法安全核验排序。请选择另一份歌单。');
                const selected = entries.filter((entry) => !entry.skipped && entry.chosen).map((entry) => entry.chosen);
                const unique = new Map();
                for (const track of selected) if (!unique.has(track.numberId)) unique.set(track.numberId, track);
                const tracks = [...unique.values()];
                const expected = [...original.filter((id) => !unique.has(id)), ...unique.keys()];
                const overlap = original.filter((id) => unique.has(id)).length;
                plan = { accountId, playlist, original, tracks, expected, attempted: new Set(), retryIds: new Set() };
                status.textContent = `「${playlist.name}」将收录 ${tracks.length} 首，其中 ${overlap} 首已存在。导入曲目将按 RYM 清单顺序集中排列在末尾。`
                    + (selected.length > tracks.length ? ` 重复匹配的 ${selected.length - tracks.length} 条只保留首次出现。` : '')
                    + (entries.length > selected.length ? ` 本次跳过 ${entries.length - selected.length} 条。` : '');
            } catch (error) {
                status.textContent = error.message;
            } finally {
                busy = false;
                refresh();
            }
        }

        async function submit(only) {
            if (!plan || busy || complete || (only && !plan.retryIds.has(only))) return;
            busy = true;
            refresh();
            try {
                const run = () => runMusicImport(service, plan, only, (message) => { status.textContent = message; });
                complete = navigator.locks ? await navigator.locks.request(`rymtk-playlist-${plan.accountId}-${plan.playlist.id}`, run) : await run();
                status.textContent = complete ? `已核对「${plan.playlist.name}」中 ${plan.tracks.length} 首曲目及顺序。` : '已完成这首曲目的核对，可继续导入剩余曲目。';
            } catch (error) {
                status.textContent = error.message;
            } finally {
                busy = false;
                refresh();
            }
        }

        entries.forEach(createEntry);
        target.addEventListener('change', clearReview);
        target.append(new Option('选择自建歌单', ''));
        refresh();
    }

    // #endregion

    const APPLE_MUSIC_API_ORIGIN = 'https://itunes.apple.com';
    const APPLE_MUSIC_GEO_ORIGIN = 'https://geo.music.apple.com';
    const APPLE_MUSIC_COUNTRY = 'us';
    const APPLE_MUSIC_APP_SCHEME = 'apple-music://';
    const APPLE_MUSIC_APP_TIMEOUT = 5000;
    const APPLE_MUSIC_CACHE_KEY = 'rymtk:apple-music-links';
    const APPLE_MUSIC_CACHE_LIMIT = 300;
    const APPLE_MUSIC_CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
    const appleMusicResolveCache = new Map();

    function isAndroidDevice() {
        return /Android/i.test(navigator.userAgent || '');
    }

    function readAppleMusicCachedLink(cacheKey) {
        try {
            const cache = getJSON(APPLE_MUSIC_CACHE_KEY, {});
            const entry = cache && typeof cache === 'object' && !Array.isArray(cache) ? cache[cacheKey] : null;
            if (!entry || typeof entry !== 'object') return null;
            if (!Number.isFinite(entry.at) || Date.now() - entry.at > APPLE_MUSIC_CACHE_TTL) return null;
            if (typeof entry.web !== 'string' || !entry.web.startsWith(`${APPLE_MUSIC_GEO_ORIGIN}/`)) return null;
            if (typeof entry.app !== 'string' || !entry.app.startsWith(APPLE_MUSIC_APP_SCHEME)) return null;
            return { web: entry.web, app: entry.app };
        } catch {
            return null;
        }
    }

    function writeAppleMusicCachedLink(cacheKey, resolved) {
        try {
            const raw = getJSON(APPLE_MUSIC_CACHE_KEY, {});
            const cache = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
            cache[cacheKey] = { web: resolved.web, app: resolved.app, at: Date.now() };
            const keys = Object.keys(cache);
            if (keys.length > APPLE_MUSIC_CACHE_LIMIT) {
                keys.sort((a, b) => (Number(cache[a]?.at) || 0) - (Number(cache[b]?.at) || 0));
                for (const key of keys.slice(0, keys.length - APPLE_MUSIC_CACHE_LIMIT)) delete cache[key];
            }
            setJSON(APPLE_MUSIC_CACHE_KEY, cache);
        } catch { /* 缓存失败不影响打开。 */ }
    }

    async function appleMusicApi(path, params) {
        const url = new URL(`${APPLE_MUSIC_API_ORIGIN}${path}`);
        for (const [key, value] of Object.entries(params)) {
            if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
        }
        const response = await fetch(url.href, {
            credentials: 'omit',
            signal: AbortSignal.timeout(6000),
        });
        if (!response.ok) throw new Error(`Apple Music 接口返回 ${response.status}`);
        const data = await response.json();
        return Array.isArray(data?.results) ? data.results : [];
    }

    function appleMusicArtistScore(candidate, target) {
        const candidateKey = importMatchKey(candidate);
        const targetKey = importMatchKey(target);
        if (!candidateKey || !targetKey) return 0;
        if (candidateKey === targetKey) return 100;
        const candidateTokens = lastfmTokens(candidate);
        const targetTokens = lastfmTokens(target);
        if (!candidateTokens.size || !targetTokens.size) return 0;
        const [small, large] = candidateTokens.size <= targetTokens.size
            ? [candidateTokens, targetTokens] : [targetTokens, candidateTokens];
        if (large.size - small.size > 1) return 0;
        let shared = 0;
        for (const token of small) if (large.has(token)) shared++;
        return shared === small.size ? 85 : 0;
    }

    function appleMusicArtistSlugScore(item, target) {
        try {
            const parts = new URL(item?.artistLinkUrl || '').pathname.split('/').filter(Boolean);
            const slug = decodeURIComponent(parts[parts.length - 2] || '').replace(/-/g, ' ');
            return slug ? appleMusicArtistScore(slug, target) : 0;
        } catch {
            return 0;
        }
    }

    function appleMusicResultScore(item, target, kind, artistId = '') {
        const titleKey = lastfmTitleKey(kind === 'album' ? item?.collectionName : item?.trackName);
        const targetKey = lastfmTitleKey(target.title);
        if (!titleKey || titleKey !== targetKey) return 0;
        if (!target.artist) return 100;
        const artistScore = artistId && String(item?.artistId) === String(artistId)
            ? 100 : appleMusicArtistScore(item?.artistName, target.artist);
        return artistScore ? 100 + artistScore : 0;
    }

    function appleMusicUrlsFromViewUrl(viewUrl) {
        try {
            const url = new URL(viewUrl);
            if (url.protocol !== 'https:' || url.hostname !== 'music.apple.com') return null;
            url.searchParams.delete('uo');
            const suffix = `${url.pathname}${url.search}`;
            // geo 域名会按访问者所在地区跳转到对应商店，并保留专辑 / 歌曲路径。
            return {
                web: `${APPLE_MUSIC_GEO_ORIGIN}${suffix}`,
                app: `${APPLE_MUSIC_APP_SCHEME}${url.host}${suffix}`,
            };
        } catch {
            return null;
        }
    }

    async function appleMusicFindArtist(artist) {
        const raw = plainText(artist).slice(0, 100);
        if (!raw) return null;
        const parts = raw.split(/\s+\/\s+/).map((part) => part.trim()).filter(Boolean);
        const variants = [...new Set([raw, ...parts])].slice(0, 3);
        for (const variant of variants) {
            let results = [];
            try {
                results = await appleMusicApi('/search', {
                    term: variant, entity: 'musicArtist', limit: 5, country: APPLE_MUSIC_COUNTRY,
                });
            } catch {
                continue;
            }
            const ranked = results.map((item, index) => ({
                item, index,
                score: Math.max(appleMusicArtistScore(item?.artistName, variant), appleMusicArtistSlugScore(item, variant)),
            })).filter(({ item, score }) => item?.artistId && item?.primaryGenreName && score >= 85)
                .sort((a, b) => b.score - a.score || a.index - b.index);
            if (ranked.length) return ranked[0].item;
        }
        return null;
    }

    async function resolveAppleMusicItem(data, kind) {
        const target = {
            title: plainText(data?.title).slice(0, 200),
            artist: plainText(data?.artist).slice(0, 200),
        };
        if (!target.title) return null;
        const cacheKey = `${kind}|${normalize(target.artist)}|${normalize(target.title)}`;
        if (appleMusicResolveCache.has(cacheKey)) return appleMusicResolveCache.get(cacheKey);
        const cached = readAppleMusicCachedLink(cacheKey);
        if (cached) {
            const hit = Promise.resolve(cached);
            appleMusicResolveCache.set(cacheKey, hit);
            return hit;
        }
        const resolve = (async () => {
            const entity = kind === 'album' ? 'album' : 'song';
            const viewKey = kind === 'album' ? 'collectionViewUrl' : 'trackViewUrl';
            const pick = (results, artistId = '') => {
                const ranked = results.map((item, index) => ({
                    item, index, score: appleMusicResultScore(item, target, kind, artistId),
                })).filter(({ item, score }) => item?.[viewKey] && score >= 180)
                    .sort((a, b) => b.score - a.score || a.index - b.index);
                return ranked[0] ? appleMusicUrlsFromViewUrl(ranked[0].item[viewKey]) : null;
            };
            // 搜索接口和艺人目录两条路并行：搜索命中就直接返回，未命中时通常已查到艺人目录。
            const fromSearch = (async () => {
                try {
                    const query = [target.artist, target.title].filter(Boolean).join(' ').slice(0, 120);
                    const results = await appleMusicApi('/search', {
                        term: query, entity, limit: 25, country: APPLE_MUSIC_COUNTRY,
                    });
                    return pick(results);
                } catch {
                    return null;
                }
            })();
            const fromArtist = (async () => {
                let artist = null;
                try {
                    artist = await appleMusicFindArtist(target.artist);
                } catch {
                    artist = null;
                }
                if (!artist?.artistId) return null;
                try {
                    const results = await appleMusicApi('/lookup', {
                        id: artist.artistId, entity, limit: 200, country: APPLE_MUSIC_COUNTRY,
                    });
                    return pick(results, artist.artistId);
                } catch {
                    return null;
                }
            })();
            const found = await fromSearch;
            return found || await fromArtist;
        })().then((result) => {
            if (result) writeAppleMusicCachedLink(cacheKey, result);
            return result;
        }).catch(() => null);
        if (appleMusicResolveCache.size > 300) appleMusicResolveCache.clear();
        appleMusicResolveCache.set(cacheKey, resolve);
        return resolve;
    }

    // Android 浏览器不会把网页版链接交给 Apple Music App；改用 apple-music:// 唤起，
    // 若 App 未安装（或用户未确认）浏览器不会离开当前页，超时后回到网页版保底。
    function armAppleMusicFallback(webUrl) {
        state.appleMusicFallback?.cancel();
        let timer = 0;
        let settled = false;
        const cancel = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('pagehide', cancel);
            if (state.appleMusicFallback?.cancel === cancel) state.appleMusicFallback = null;
        };
        const onVisibility = () => {
            if (document.hidden) cancel();
        };
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('pagehide', cancel);
        timer = setTimeout(() => {
            if (settled) return;
            const hidden = document.hidden;
            cancel();
            if (hidden || !webUrl) return;
            closeMenus();
            location.href = webUrl;
        }, APPLE_MUSIC_APP_TIMEOUT);
        state.appleMusicFallback = { cancel };
    }

    function enhanceAppleMusicLink(anchor, data, fallbackUrl) {
        const isRelease = data.key.startsWith('/release/') && !data.key.startsWith('/release/song/');
        const kind = isRelease ? 'album' : 'song';
        // 解析完成前先指向 App 搜索页并去掉 target：即使马上点击也优先打开 App 而不是跳到网页。
        anchor.href = `${APPLE_MUSIC_APP_SCHEME}music.apple.com/search`;
        anchor.removeAttribute('target');
        anchor.dataset.appleApp = '1';
        anchor.dataset.appleWeb = fallbackUrl;
        anchor.addEventListener('click', () => {
            if (anchor.dataset.appleApp === '1') armAppleMusicFallback(anchor.dataset.appleWeb || fallbackUrl);
            setTimeout(() => closeMenus(), 0);
        });
        resolveAppleMusicItem(data, kind).then((resolved) => {
            if (!resolved || !anchor.isConnected) return;
            anchor.href = resolved.app;
            anchor.dataset.appleApp = '1';
            anchor.dataset.appleWeb = resolved.web;
        }).catch(() => {});
    }

    function playLinks(data) {
        const query = [data.artist, data.title].filter(Boolean).join(' ');
        const encoded = encodeURIComponent(query);
        const kind = musicKindForPath(data.key);
        const source = musicSearchSource(data);
        const artistPath = encodeURIComponent(data.artist).replace(/%20/g, '+');
        const titlePath = encodeURIComponent(data.title).replace(/%20/g, '+');
        return [
            [MUSIC_PROVIDERS.netease.label, query && musicSearchUrl('netease', query.slice(0, 200), kind, source)],
            [MUSIC_PROVIDERS.qq.label, query && musicSearchUrl('qq', query.slice(0, 200), kind, source)],
            ['YouTube', `https://www.youtube.com/results?search_query=${encoded}`],
            ['YouTube Music', `https://music.youtube.com/search?q=${encoded}`],
            ['Spotify', `https://open.spotify.com/search/${encoded}`],
            ['Apple Music', `https://music.apple.com/search?term=${encoded}`],
            ['Bandcamp', `https://bandcamp.com/search?q=${encoded}`],
            ['Genius 歌词', `https://genius.com/search?q=${encoded}`],
            ['Last.fm', data.artist && data.title ? `https://www.last.fm/music/${artistPath}/_/${titlePath}` : ''],
            ['MusicBrainz', `https://musicbrainz.org/search?query=${encoded}&type=recording`],
        ].filter(([, href]) => href);
    }

    function detailMediaAnchor() {
        const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
        const rows = '.media_links_btn_list, .ui_media_link_btn_list, .media_links, #media_links, [class*="media_link_list"]';
        const apple = [...document.querySelectorAll('a[href*="music.apple.com"], a[href*="itunes.apple.com"], [title*="Apple Music" i], [aria-label*="Apple Music" i], img[alt*="Apple Music" i], [class*="apple_music" i], [class*="applemusic" i], [class*="link_btn_apple" i], [data-service*="apple" i], img[src*="apple" i]')]
            .find(node => visible(node) && !node.closest('.rymtk-ui, nav, footer, .review, .tracklist')
                && (node.closest(rows) || node.getBoundingClientRect().width <= 80));
        if (apple) {
            let anchor = apple.closest('a, button, [role="button"]') || apple;
            const row = anchor.closest(rows);
            while (anchor.parentElement !== row && anchor.parentElement?.matches('span, div, li')
                && anchor.parentElement.children.length === 1 && anchor.parentElement.getBoundingClientRect().width <= 80) {
                anchor = anchor.parentElement;
            }
            return anchor.parentElement.matches('li') ? anchor.parentElement : anchor;
        }
        for (const row of document.querySelectorAll(rows)) {
            const first = [...row.children].find(node => !node.matches('.rymtk-detail-search, script, style') && visible(node));
            if (first && !first.matches(rows)) return first;
        }
        const platform = [...document.querySelectorAll('a[href*="spotify.com"], a[href*="bandcamp.com"], a[href*="tidal.com"], a[title*="Spotify" i]')]
            .find(link => visible(link) && link.getBoundingClientRect().width <= 80
                && !link.closest('.rymtk-ui, nav, footer, .review, .tracklist'));
        if (!platform) return null;
        const slot = platform.parentElement.matches('li') ? platform.parentElement : platform;
        const first = slot.parentElement.firstElementChild;
        const sibling = first?.matches('.rymtk-detail-search') ? first.nextElementSibling : first;
        return sibling && visible(sibling) && sibling.getBoundingClientRect().width <= 80 ? sibling : null;
    }

    function detailSearchQueries(title, artist, kind) {
        if (kind === 'artist') return { artist: title.slice(0, 200) };
        const withArtist = name => [name, artist].filter(Boolean).join(' ').slice(0, 200);
        const queries = { [kind]: withArtist(title), artist: artist.slice(0, 200) };
        if (kind === 'song') {
            const album = document.querySelector('.page_song_header_info_rest a.album, .page_song_header_main_info a[href*="/release/album/"], .song_album a, [itemprop="inAlbum"] [itemprop="name"], a[itemprop="inAlbum"]');
            const name = cleanText(album?.querySelector('.ui_name_locale_original') || album);
            if (name) queries.album = withArtist(name);
        }
        return queries;
    }

    function openDetailSearch(title, artist, kind) {
        const existing = document.querySelector('.rymtk-restore');
        if (existing) {
            existing.click();
            return;
        }
        const query = detailSearchQueries(title, artist, kind)[kind];
        const dialog = element('dialog', '', 'rymtk-ui rymtk-inline');
        dialog.setAttribute('aria-label', MUSIC_KINDS[kind].label + '搜索');
        const frame = element('iframe');
        frame.title = '网易云音乐 / QQ 音乐搜索';
        frame.referrerPolicy = 'no-referrer';
        const loading = element('div', '', 'rymtk-loading');
        const message = element('span', '正在加载音乐搜索…');
        const close = button('关闭', () => dialog.close());
        const restore = button('', () => {
            restore.remove();
            dialog.showModal();
        }, 'rymtk-ui rymtk-restore');
        const url = musicSearchUrl('netease', query, kind);
        const fallback = linkElement('独立打开搜索页', url, 'rymtk-button');
        loading.append(message, fallback, close);
        dialog.append(frame, loading);
        let timer;
        function waitForSearch() {
            clearTimeout(timer);
            timer = setTimeout(() => {
                message.textContent = '浏览器未能加载内嵌搜索页，可独立打开。';
                loading.hidden = false;
            }, 12000);
        }
        waitForSearch();
        function receive(event) {
            if (event.source !== frame.contentWindow || !Object.values(MUSIC_PROVIDERS)
                .some(provider => new URL(provider.endpoint).origin === event.origin)) return;
            if (event.data === 'rymtk-init') {
                waitForSearch();
                frame.contentWindow.postMessage({
                    type: 'rymtk-render', queries: detailSearchQueries(title, artist, kind),
                }, event.origin);
            } else if (event.data === 'rymtk-ready') {
                clearTimeout(timer);
                loading.hidden = true;
            } else if (event.data === 'rymtk-minimize' && dialog.open) {
                const provider = Object.values(MUSIC_PROVIDERS).find(item => new URL(item.endpoint).origin === event.origin);
                restore.textContent = '+ ' + provider.label;
                restore.setAttribute('aria-label', '恢复' + provider.label + '搜索');
                document.body.append(restore);
                dialog.close();
                restore.focus({ preventScroll: true });
            } else if (event.data === 'rymtk-close') dialog.close();
        }
        window.addEventListener('message', receive);
        dialog.addEventListener('close', () => {
            if (restore.isConnected || dialog.open) return;
            clearTimeout(timer);
            window.removeEventListener('message', receive);
            dialog.remove();
        });
        dialog.addEventListener('click', event => {
            if (event.target === dialog) dialog.close();
        });
        frame.src = url;
        document.body.append(dialog);
        dialog.showModal();
    }

    function artistPhotoAnchor() {
        const visible = img => img.getClientRects().length && getComputedStyle(img).visibility !== 'hidden'
            && !img.closest('.rymtk-ui, .disco_item, .disco_mainline, .review, nav, footer, a[href*="/release/"]');
        const photos = document.querySelectorAll('.artist_image img, .artist_photo img, .artist_pic img, .artist_img img, .artist_images img, #artist_image img, img.artist_image, img.artist_photo, .page_artist_image img, a[href*="/images/artist/"] img, a[href*="/artist/"][href*="/images"] img, [itemtype*="MusicGroup"] img[itemprop="image"]');
        const photo = [...photos].find(visible) || [...document.querySelectorAll('img[src*="snmc.io/i/"]')]
            .find(img => visible(img) && img.getBoundingClientRect().width >= 100 && !img.closest('a[href*="/artist/"]'));
        if (!photo) return null;
        const link = photo.closest('a') || photo.closest('picture') || photo;
        return link.closest('figure') || link;
    }

    function mountDetailSearch() {
        if (!/^\/(?:release|album|song|artist)\//.test(location.pathname)) return;
        const artistPage = location.pathname.startsWith('/artist/');
        const heading = artistPage ? document.querySelector('h1.artist_name_hdr, h1.artist_name, h1')
            : document.querySelector('.page_song_header_main_info h1, h1.page_title, h1.album_title')
            || document.querySelector('.album_title, h1');
        if (!heading) return;
        const anchor = artistPage ? artistPhotoAnchor() : detailMediaAnchor();
        let entry = document.querySelector('.rymtk-detail-search');
        if (!anchor) {
            entry?.remove();
            return;
        }
        if (!entry) {
            entry = button('', event => {
                event.stopPropagation();
                const titleNode = entry.__heading.cloneNode(true);
                titleNode.querySelectorAll('.album_shortcut, .album_artist_small, .subtext, .album_artist').forEach(node => node.remove());
                for (const span of titleNode.querySelectorAll('span[style]')) {
                    if (span.style.color && /em$/.test(span.style.fontSize) && parseFloat(span.style.fontSize) < 1) span.remove();
                }
                const title = cleanText(titleNode.querySelector('.ui_name_locale_original') || titleNode);
                if (!title) return;
                if (artistPage) {
                    openDetailSearch(title, '', 'artist');
                    return;
                }
                const artistNode = document.querySelector('.page_song_header_info_artist a, .song_artist a, .album_artist a, .album_artist_small a, [itemprop="byArtist"] a, table.album_info a.artist, #title_bar a[href*="/artist/"]')
                    || document.querySelector('.page_song_header_info_artist, .song_artist, [itemprop="byArtist"]');
                const artist = cleanText(artistNode?.querySelector('.ui_name_locale_original') || artistNode) || pageArtistName();
                openDetailSearch(title, artist, musicKindForPath(location.pathname));
            }, 'rymtk-ui rymtk-detail-search');
            const logo = element('img');
            logo.alt = '';
            logo.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAARkklEQVR4nIWaeZwdVZXHv+fW8pbe16QDSdhiZBlkFCIZBFGQTQUhIjoOoKIfGZGdUfCjMgzjR2RGxXHl4wwjMI6AirsYcAIZdlkTFjESSEjSnaX37tfvvaq698wfVW/rNM79fKr79atb9+zn/M6pFoC7wPsA2E0Xn5Ib+OXDn3JR9Tzn3CHO2gBBAJRsKYiAIs3fAgKq9Y+1vbXPqiAiLbdA6+c1P6j1BxVAjTGJZ/wXTRje+ux+b/7uO9avr9R4FgUj4F5746LDOqYmbgltclSkShUyTpuZpIVg4858YVoF0KZdLQLX7ixEJ7tf+zon6VX1gqdmO7s/uuxPu5/LeIfhQxcfXBgbeyi0ce+0SqKCZ0Dqh+xFvEFD5hGqM5Rpt1mW2kMi0qzgBZhvtTiACqqK6xL1Ei+YKPf0Hjv0x10vyKZTTsl1PLvukW4Xv3lCJTZo0NDY62h2Lz3B60tZY0AQz4M4RuN0v/hA4KcCW9tCq37m3oLFXaLBjBc+W165erUML++8sKs8+90pVWvAa9Z6s4X/0mpV/gLuYAwaW3QGpMfDW7IveD46PorbPQUxSJdkzpzRblJes5JEwCq224g3l2//tE+1+olYnQoiaaA1HlpIo7qAUPO3KZJ5kaKeQUsW09lB25WXkz/rHLxl+4HnoZMTJM9vpPLTH1G+83aILJI34Ob53jwCBiRSpzaufkKGB/2qpzZUapmidfN8J1pIABVBjJftzzRoLWTMe/sfQPd//4zg0MPTe87VLVM7Jnr0ISbPOxs3thsJBFXXopzmRKCAKKjvJTIyYHRhP5cmwXXhSDAGMQYtx2iJ1AG9jEq7B7EiuTb61j2Gv/IQXLWCGA8JgvS8KEpPdxaTL1D6/jeZvugSTH8ASbKXK80TAQR8VX0dd1k4+aVfSabdBC1bvAOGyJ14CuHxJ2J6+ih94waiB9ejZaXt4gtT5isVJAzBGOJNLyGdnfiLl6RUKuX02L7+JnKCoAsorymfKfgLOHCj+DT9rMmtxiDOoaMJwWErKH7qMnJnnYPX21c/wluxktG3rgQbkTvtTFCXCi3CzLX/wOxXv4bp76Lw/g/RfvnVePssxY6NMvedm5CcoE4brrjgShOFCvgtvC8QAy1y+x7MJJAL6PjHayhechWmvQMFXKZFky/gZmfQyEFekK5uVAwS+Ki1lO++AzEOLU0y+43vUPn5j/AP+2vs5j9ht+zAtBnU2Xql3zuGM1VmpcRIE4d1zJDVltoFgO/jxhP8FSvo/e162j93HdLWnjLuHCZfQPIFoqefZPrTF0Di0DK4ncMpySjG+D7hkUdDYjD5PN7iAjo1QXTvOuz2HUibh7OttUCaE1KWS7XOpmDqf9WE2/vPlPnRmNw7j6PvvocJV63GVatoEmPyBTSOmLv9FsZOehtjJ64ieuIJpDOEWCjfcWuzDcmdeCqu7LBjZdzOMloFugKkEKLWtSSOejHXhoJVM6GytNniQs1OV7OGBB46HpM/6Xh6fvwbKBRx1SoSBogYKr/5OTP/9AXiZ55HApB2gxQC3HgFFJLnN+ImJ5DOLtRZ8mecTf/6/bDDO0g2PE300P3EGzbgqmC6TerDrjWFzneglt/D/aLC6+Apk+Zx/5A30nffo6k/R1UkzEFUZeozlzL3vZsxIdAWpM9Yh05ZwuNW03bZZwnf+S4Ic2mFzs5sZkytI370QUo3f5PKz34KHpiijya21SvmAd26QCP90sJ2PWhEQAUkpO/+xwgOPTzVfC6HTk0y8bdnUr3nAbxFQZoRVMEqxErHdV+meOlnEBHUOTRJUhyUaUlVwdm02IUhxksdobL2N0xfcRH2la2YngCNkxZgWHftRhxjlJTPZtFqGcdNWto/f23GfAXxfXRujolz3k313gcwQznU2rRqOoFE6L79Ttou+yzqLK5SAWMwYQheWqk1E0LCHKZQRDwfV6ngooj8ye+m7/7HCI89BjcRQ+BRZ7tmwVrRkvQs0wDs6ZeSoUadTQjespK2T16GJklqes9j6rKPU73vEcxgDuIoU4NBpxM6/uXr5E8/G1etgFNMPo/dsY3pr3wJu20riCDG4HaNMH7GCczc+CXs1lcw+Tzi+7hqBTO4mJ677yE4+kh0KqkLDkoNhZM1VGkv0C/acg2IjiwOdEeAln54i6qq2rk5VVUt3fVfusNDR4ZCHRkw6bXY1+ECOvqe49K9UVVtHKX777xNR5b16jbQ0h23pferVXXW6q5VK3U76Mi+nTp9/efVxVV1qmorFXWqGr+2RUeW9+lwt9HhQU+HBzLest+1z0ZE6pKll0HnYvwVQ+RPfz/qHJILcbOzzF5/DdKWYfd6oUit3HbRVVkQW4wfUFn7aybOPQ+dm8QUfeKH7s/uJ4gx5E97H5LzIZ5j+ov/zPjpJ6Hjo0guRCsV/KXL6fjSjbhZ10gAtbrUlEoN85dn0DkITz49rbIZACv/5EckL25Din4DTYqg1QRveT/B6mPT4AwCNImZvv4axJc03XoJ0R8exkURhCEA4bHvBC9JSQ7lqN67nolz3gNz5dSd4pjiBz9C+DdH4GaSDCXuvYyq1hUJpEx4kD/hlFRcz0OB8l23QZD2dXVzGYPGYIaWYbq6UWsRzyfZvg23eRPSBhrHkBeSVzdjX3kZ8XwU8N94CKa3iMYJGseYRTkqv3+c6S9cgfh+ainPULzgIjSiGTPUE40y3wIikFikJ8Q/9PAU54c57PbXSDY+jbSbLM+muFlrqcsmDSCliunohDCHRgphiNo030uh0KAVhOmVJRCNYsxgQOnmm4meeBSTz6POkTv5PZihDqjGqcVpBdfzXEjQSDEDizGLhlKNAvGLz2FH5nBViysl2FKCnUvQKEbyBrt9K250T9obJDFeXz9tV30RnQO3p4JOK+2XX4O/fH80ihBV3O5duMlp8EyTY4NGUPq3G1NekgR/0WKCI96ClsmKYKsl/OaGQUXAguntQwoFNKqC52FffQV/qJ/i0UcgxTZIEpLR3VQ3b8aOjZO8NkV13e8onnMe6hS1lo6LryJ86zHEG58jOPRgcquPRZ2tQ+vq/9yDTjtkIICs6qqzSKdQXbeWZPtrePssTY31piOp/vYBRAzgWhSeNjTNRUxBgjC7n2K9/IEHULjwI3gDi1Frs6IiuNkZKs9vZPq39zF93RcovHcNUmxDoyqqSm7VanKrVqfnJglqLSaXx47tofStm5B2kwG4tP6LagYcy0QPP0DxnPMA8A48qGnI08QnmrnQvI5Ny3NptcwkM109gMHOzOBmZ9HZWVxpBoyhuGo1A5dehFQjRte8G+ZmMWEurdpRFVcpp9nH9zG5HG58jPEPr8FuG8ka+IZGNWt61Arx0080/LynDwyoc7RgCsDUmFTNNnhgx0fR0myjCuZymXCC5PNQKKQB6Hm4JMb0DzBw+aXI8DZ2vvUIyr+4G52dSeFCvoCEIW5slLkf/oDd71hFtP5BTFcK2MTzwPdBHRq51MKhIdm2paFT0whVpbXp8lsMoCCB4Eb3YEeG8VesTO/19EMYplod3oHbtiMVUARpa4O+PsySJfRdfDGTd97B7vetITx4H4JDDoNCER0fxW56iWTrHiQH0umncet5uFKCVsHr9fF6e9C5Eq48h87O1oGlm54CV8NRGXZrjoFm98H30YmY5PkNBAe9IdXIwCDS3kly/zr01S2ZrFIzShoPxQKybDldp55GeNBBTN51B6U/7sD4ICFIDkx/PkWjSQwlBxbCVW+meO5HCd9+AqZ/AJ2ZofSdbxC98EydrWTrqw3Vt/S8mmah1j5YcBaq639P4cwPQBIj+QK2VEU3PgcDg+kYRATPM1inOKeYJMH78ybc1i3kDn8TA5deQenJJyk/9QfceAmdBZ1JmxxTgHD10bRdeAn5sz6QulHNE/r66brxJqoP/B6NYyQISDY8DR7pwKvZXQDZ0WdUmucPYqBq8fZbysBjLyG5XGrqRx8ivvAj0NaOL1COEraNTDA9U8Y6RxD4dHYWWdTTTmdo0P5+WLUKHVpCtGcPyc6dqFO8ZfuTO+FkwiNXZbGn6OieNL329CFBllZ9D1Rx01PsOeoNuF17IOe1BL0grQLUXEM8g5tI6P3xjymc8X5c1oVFnzwf89jDTEnI8y9tJ4pijDH1bs6pw/c9Bge6WD7YSdEDu2QfvNXHYI46Gg58A9Lbh0YR9pmncA/ej3vxeXR0T1o0OzrxP/h3+B/+KJokmFyO8q/uZnzNGqTHB+uatJ+WNNnRZxqDH7L86nm46Zj824+m73ePptUzCNBNL1H+0Fk8vWmESiUm8MxesxsFkiQhzAXsv28/Qx0hUp4j8Xzo6kSCHJRL6ORkmnmCEPwAFfCchdIs/s/vwzv0cESEsbNPofzLtZiezDJSqwHpMgq4DNDVXMxZCx0+5XWPUfnV3ZgwTJuNlQdT/tSVlEpTBGGQzmDnj2AUAt/HJo6XNu9kw5ZRJiWHV8gTVCqYyXGIY6SrG3r6MMU2/FxIrlgktsrORQegQ/siIlQef4S5e+6DTg9nLa4pDGo8y/beBWajImkVLlv8A5Yz+PBGpFhIzRzmePmqq3n1q18hyHdm/a2rY5R6NGWvk6x1INDTkWegt42OYp5c4NX7WquOSqKMTcywc+cYh/zuXgZOOB5V2HPqMUQPPILpTIdidd5qrkJtMlfv5JscwVlMm0/8whamrr6Enm//ZzopSGJW/OsNeMUiL19/LR4hXqGI1hBp0xFpqk+L0MRMhfHpMr4xhIGHZwwq4MSjPD2FxXL4bbczcMLxAMzcdAPVex/B9Dcx38S41MJ4e69o7cVBQ4NNqMPzcWMx3d/6Oh1/f1na7xoPEwTs+snd/PmKK5nbtgVfcphcPoW7zqVQpFk7Wb9dm6gpoNUqliody/fn4Ju/R8/JJwFQvucXjK05Eyl4pOCt9ZVis65lW086F2qeCreoUAQwuFJC7/f/nbZzL8DFUdq053JEe0Z57es3MXLr7VSGX8tO8BATIp7JXCmbc1qH2hhHDEB+cAlLzj+XZVdeQbBoMGP+l4x/+BzURekrKNVsTq0NDTdJINt6RVu8Z74FyIRwgitZur78ZTqvuDoNpHIZL2tSotExxteuZXztvcw8s4Hq9mGS6Rmci7IjfPz2NnJDQ7Qf8Vf0nvQu+k49hdySJXW+Zr/5VaY+9xnEUwhMmjZfd3qeOdGOXqOtg+wmC7QIIyiCm7S0fXANXTd8DX/pstQVymVMPl/3Q5ckxLt3E+0ZJZmZBVW8Yp6wr49gcBCvWGzhJ376Saau+zzlX6/F6zZp+2hdY4LVtLmFUxFke39QEZvkVNJ+V5qjfC9ZBDyDG0/w9umj4+IrKJ53Ad7govo2jWMkmyH9peWqVaLHH6V06/cp330XWkow3Vmxmo/PWmVoqNnzI9k2mHu8kERHlVUUdK8pxbzn0+V7aDVBZ8Dfb4DCaaeTP/W9BEe8BW/x0F7M19zN7dpJ8scXqD78v1TWrSXesBGtgOkS8DzE2jrB+QE7jwdXEKQahE/J8NLu84tz0z+YdmoF8eZvrWWOhlZqg8mUqFZiKAE+mIEOzL5L8RYvwXT3pP1EuYwbH8PuGsHtHMGNz6Fxik6lzQNjGnOmOr1awEo2AGoqvwoObJcRr9TW8XG5/9pr/QO/d8MDPUl0zLiT2EDQUHujILVOrptNbNJso5qOSCLSF9k12JLWRAhAAhovtp2bf+g815kXvRk/Dol7xAWTQe6x3Wecf5woyM6Vy5eb8eGHijbZZ0KxGeo2C+XdhcK9hWitLWwkz+xdQzaVrtcH5p3UhIgXWKopiugR9SpBuLM8sOhty1/Ytrn+zx5bVyw7oDi16xY/id+eqFLNOp/XzWL/36pZ/nUUIPMO+4vnKuRQAmOIg+DBct/Ax5a9uP1lrY27akKgKruXdn/MxZWPucS+SdUV67lI6z8yhTVJ10K9lZX6a9x5YqQ1UubF1gJiCmqMV/aNeZZ8/gff3jr5H9eJuBrP/wd/8BnwTVRLpgAAAABJRU5ErkJggg==';
            entry.append(logo);
            entry.title = '搜索网易云音乐 / QQ 音乐';
            entry.setAttribute('aria-label', entry.title);
            entry.setAttribute('aria-haspopup', 'dialog');
        }
        entry.__heading = heading;
        entry.classList.toggle('rymtk-artist-search', artistPage);
        if (artistPage) {
            entry.style.setProperty('--logo-size', '38px');
            if (anchor.nextElementSibling !== entry) anchor.after(entry);
            return;
        }
        const size = Math.round(anchor.getBoundingClientRect().width);
        entry.style.setProperty('--logo-size', (size >= 24 && size <= 60 ? size : 36) + 'px');
        if (anchor.previousElementSibling !== entry) anchor.before(entry);
    }

    function openPlayMenu(row, anchor) {
        closeMenus();
        if (!anchor) return;
        const data = row.data;
        const menu = element('div', '', 'rymtk-ui rymtk-menu');
        menu.setAttribute('role', 'menu');
        menu.dataset.anchor = row.key;
        menu.append(element('div', formatItemLabel(data.artist, data.title) || '未命名条目', 'rymtk-menu-label'));
        const platformSearchLabels = new Set([MUSIC_PROVIDERS.netease.label, MUSIC_PROVIDERS.qq.label]);
        for (const [label, href] of playLinks(data)) {
            const item = linkElement(label, href);
            item.setAttribute('role', 'menuitem');
            if (label === 'Apple Music' && isAndroidDevice()) {
                enhanceAppleMusicLink(item, data, href);
            } else if (platformSearchLabels.has(label)) {
                // 用 window.open 保留 window.opener，搜索页收藏后才能把 ★ 同步回当前 RYM 列表。
                item.addEventListener('click', (event) => {
                    event.preventDefault();
                    let opened = null;
                    try {
                        opened = window.open(href, '_blank');
                    } catch {
                        opened = null;
                    }
                    setTimeout(() => closeMenus(), 0);
                    if (!opened) location.href = href;
                });
            } else {
                item.addEventListener('click', () => closeMenus());
            }
            menu.append(item);
        }
        menu.append(element('hr'));
        if (data.url) {
            const rym = linkElement('打开 RYM 条目', data.url);
            rym.setAttribute('role', 'menuitem');
            rym.addEventListener('click', () => closeMenus());
            menu.append(rym);
        }
        const copy = button('复制「歌手 – 歌名」', async () => {
            const ok = await copyText(formatItemLabel(data.artist, data.title));
            closeMenus();
            flash(ok ? '已复制歌手和歌名。' : '复制失败，请手动选择。');
        });
        copy.setAttribute('role', 'menuitem');
        const lyricoSearch = button('用 Lyrico 搜歌/下载', () => {
            closeMenus();
            const q = new URLSearchParams({
                action: 'search',
                title: data.title || '',
                artist: data.artist || '',
                url: data.url || '',
            });
            location.href = `${LYRICO_CALLBACK_URL}?${q.toString()}`;
        });
        lyricoSearch.setAttribute('role', 'menuitem');
        menu.append(copy, lyricoSearch);
        const backdrop = element('div', '', 'rymtk-menu-backdrop');
        backdrop.setAttribute('aria-hidden', 'true');
        backdrop.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            closeMenus();
        });
        document.body.append(backdrop, menu);
        state.menuBackdrop = backdrop;
        positionMenu(menu, anchor);
        menu.__anchor = anchor;
        anchor.setAttribute('aria-expanded', 'true');
        state.playMenu = menu;
    }

    function positionMenu(menu, anchor) {
        const { width: vw, height: vh } = viewportSize();
        const rect = anchor.getBoundingClientRect();
        const width = menu.offsetWidth;
        const height = menu.offsetHeight;
        const left = Math.min(Math.max(8, rect.left), Math.max(8, vw - width - 8));
        let top = rect.bottom + 5;
        if (top + height > vh - 8) top = rect.top - height - 5;
        top = Math.min(Math.max(8, top), Math.max(8, vh - height - 8));
        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;
    }

    function closeMenus({ restoreFocus = false } = {}) {
        const anchor = state.playMenu?.__anchor;
        anchor?.setAttribute('aria-expanded', 'false');
        state.playMenu?.remove();
        state.playMenu = null;
        state.menuBackdrop?.remove();
        state.menuBackdrop = null;
        if (restoreFocus && anchor?.isConnected) anchor.focus({ preventScroll: true });
    }

    function bindMenus() {
        document.addEventListener('click', (event) => {
            if (!state.playMenu) return;
            if (event.target.closest?.('.rymtk-play, .rymtk-menu')) return;
            event.preventDefault();
            event.stopPropagation();
            closeMenus();
        }, true);
        window.addEventListener('scroll', () => closeMenus(), { passive: true });
        window.addEventListener('resize', () => closeMenus(), { passive: true });
    }

    function openRow(row) {
        if (!row?.data.url) {
            flash('这首歌没有可打开的链接。');
            return;
        }
        window.open(row.data.url, '_blank', 'noopener');
    }

    function focusRow(row) {
        for (const item of state.rows) item.el.classList.remove('rymtk-focus');
        row.el.classList.add('rymtk-focus');
        state.highlightedKey = row.key;
        row.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    function moveHighlight(step) {
        const rows = visibleRows();
        if (!rows.length) return false;
        let index = rows.findIndex((row) => row.key === state.highlightedKey);
        if (index < 0) index = step > 0 ? -1 : rows.length;
        const next = rows[index + step];
        if (!next) return false;
        focusRow(next);
        return true;
    }

    function currentRow() {
        return visibleRows().find((row) => row.key === state.highlightedKey) || null;
    }

    function randomRow() {
        const rows = visibleRows();
        if (!rows.length) {
            flash('当前筛选下没有可随机的条目。');
            return;
        }
        const row = rows[Math.floor(Math.random() * rows.length)];
        focusRow(row);
        openRow(row);
        flash(`随机选中：${formatItemLabel(row.data.artist, row.data.title)}`);
    }

    // #endregion
    // #region 统计

    function countBy(rows, getter) {
        const map = new Map();
        for (const row of rows) {
            const keys = getter(row);
            for (const key of Array.isArray(keys) ? keys : [keys]) {
                if (!key) continue;
                map.set(key, (map.get(key) || 0) + 1);
            }
        }
        return [...map.entries()].sort((a, b) => b[1] - a[1]);
    }

    function statCard(grid, label, value) {
        const card = element('div', '', 'rymtk-stat');
        card.append(element('span', label), element('b', value));
        grid.append(card);
    }

    function barList(container, entries, onSelect) {
        if (!entries.length) {
            container.append(element('p', '没有数据。', 'rymtk-muted'));
            return;
        }
        const max = entries.reduce((largest, [, value]) => Math.max(largest, value), 1);
        for (const [label, value] of entries) {
            const row = button('', () => onSelect(label), 'rymtk-bar-row');
            const track = element('span', '', 'rymtk-bar-track');
            const fill = element('span', '', 'rymtk-bar-fill');
            track.setAttribute('aria-hidden', 'true');
            fill.style.width = value ? `${Math.max(2, (value / max) * 100)}%` : '0%';
            track.append(fill);
            const valueNode = element('span', formatNumber(value), 'rymtk-bar-value');
            row.append(element('span', label, 'rymtk-bar-label'), track, valueNode);
            row.title = `筛选 ${label}`;
            container.append(row);
        }
    }

    function artistNames(data) {
        return [...new Set(data.artist.split(/\s+\/\s+/).map((name) => name.trim()).filter(Boolean))];
    }

    function filterFromStat(kind, label) {
        ui.search.value = `${kind}:${label}`;
        applyFilters();
        closeModal();
        setPanelOpen(true);
        flash(`已筛选${kind}：${label}`);
    }

    function facetEntries(kind, rows) {
        const map = new Map();
        for (const row of rows) {
            const values = kind === 'artist'
                ? artistNames(row.data)
                : row.data.genres;
            for (const raw of values) {
                const value = String(raw || '').trim();
                if (!value) continue;
                map.set(value, (map.get(value) || 0) + 1);
            }
        }
        return [...map.entries()].map(([name, count]) => ({ name, count }));
    }

    function showFacet(kind) {
        const label = kind === 'artist' ? '歌手' : '流派';
        openModal(`${label}列表`, (body) => {
            const rows = visibleRows();
            body.append(element('p', `基于当前筛选显示的 ${rows.length} 条，点击条目即可搜索（筛选当前榜单）。`, 'rymtk-muted'));
            const entries = facetEntries(kind, rows);
            if (!entries.length) {
                body.append(element('p', '没有数据。', 'rymtk-muted'));
                return;
            }
            const controls = element('div', '', 'rymtk-facet-controls');
            const sort = element('select');
            sort.setAttribute('aria-label', `${label}排序方式`);
            for (const [value, text] of [
                ['count-desc', '出现次数（多→少）'], ['count-asc', '出现次数（少→多）'],
                ['name-asc', '名称 A→Z'], ['name-desc', '名称 Z→A'],
            ]) {
                const option = element('option', text);
                option.value = value;
                sort.append(option);
            }
            controls.append(sort, element('span', `${entries.length} 个${label}`, 'rymtk-muted'));
            const list = element('div', '', 'rymtk-facet-list');
            body.append(controls, list);
            const render = () => {
                const compare = {
                    'count-desc': (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-Hans-CN'),
                    'count-asc': (a, b) => a.count - b.count || a.name.localeCompare(b.name, 'zh-Hans-CN'),
                    'name-asc': (a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'),
                    'name-desc': (a, b) => b.name.localeCompare(a.name, 'zh-Hans-CN'),
                }[sort.value] || ((a, b) => b.count - a.count);
                list.textContent = '';
                for (const entry of [...entries].sort(compare)) {
                    const item = element('button', '', 'rymtk-facet-item');
                    item.type = 'button';
                    item.append(element('span', entry.name, 'rymtk-facet-name'), element('span', formatNumber(entry.count), 'rymtk-facet-count'));
                    item.title = `搜索：${entry.name}`;
                    item.addEventListener('click', () => {
                        ui.search.value = `${label}:${entry.name}`;
                        applyFilters();
                        closeModal();
                        flash(`已筛选${label}：${entry.name}`);
                    });
                    list.append(item);
                }
            };
            sort.addEventListener('change', render);
            render();
        });
    }

    function showStats() {
        openModal('榜单统计', (body) => {
            const rows = visibleRows();
            body.append(element('p', `基于当前筛选显示的 ${rows.length} 首（共 ${state.rows.length} 首）。`, 'rymtk-muted'));
            if (!rows.length) return;
            body.append(element('p', '点击评分区间、年代、歌手或流派即可筛选。', 'rymtk-muted'));

            const rated = rows.filter((row) => row.data.rating > 0);
            const average = rated.length ? rated.reduce((sum, row) => sum + row.data.rating, 0) / rated.length : 0;
            const weightSum = rated.reduce((sum, row) => sum + row.data.ratings, 0);
            const weighted = weightSum ? rated.reduce((sum, row) => sum + row.data.rating * row.data.ratings, 0) / weightSum : 0;
            const totalRatings = rows.reduce((sum, row) => sum + row.data.ratings, 0);
            const years = rows.map((row) => row.data.year).filter(Boolean).sort((a, b) => a - b);
            const favorites = rows.filter((row) => state.marks.fav.has(row.key)).length;

            const grid = element('div', '', 'rymtk-stat-grid');
            statCard(grid, '条目', formatNumber(rows.length));
            statCard(grid, '平均评分', average ? average.toFixed(2) : '—');
            statCard(grid, '加权平均', weighted ? weighted.toFixed(2) : '—');
            statCard(grid, '评价总数', totalRatings ? formatNumber(totalRatings) : '—');
            statCard(grid, '年份跨度', years.length ? `${years[0]}–${years[years.length - 1]}` : '—');
            statCard(grid, '收藏', formatNumber(favorites));
            body.append(grid);

            const ratingSection = element('section');
            ratingSection.append(element('h3', '评分分布'));
            barList(ratingSection, RATING_BINS.map(([label, test]) => [label, rows.filter((row) => test(row.data.rating)).length]),
                (label) => filterFromStat('评分', label));
            body.append(ratingSection);

            const decadeMap = new Map();
            for (const row of rows) {
                if (!row.data.year) continue;
                const decade = `${Math.floor(row.data.year / 10) * 10}s`;
                decadeMap.set(decade, (decadeMap.get(decade) || 0) + 1);
            }
            const decades = [...decadeMap.entries()].sort((a, b) => Number.parseInt(a[0], 10) - Number.parseInt(b[0], 10));
            const decadeSection = element('section');
            decadeSection.append(element('h3', '年代分布'));
            barList(decadeSection, decades, (label) => filterFromStat('年代', label));
            body.append(decadeSection);

            const artistSection = element('section');
            artistSection.append(element('h3', '全部歌手'));
            barList(artistSection, countBy(rows, (row) => artistNames(row.data)), (label) => filterFromStat('歌手', label));
            body.append(artistSection);

            const genreSection = element('section');
            genreSection.append(element('h3', '流派分布'));
            barList(genreSection, countBy(rows, (row) => row.data.genres).slice(0, 10), (label) => filterFromStat('流派', label));
            body.append(genreSection);
        });
    }

    // #endregion
    // #region 导出

    function csvCell(value) {
        const text = String(value ?? '');
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }

    function markdownCell(value) {
        return String(value ?? '')
            .replace(/\|/g, '\\|').replace(/\[/g, '\\[').replace(/\]/g, '\\]')
            .replace(/\r?\n/g, ' ');
    }

    function exportRecord(row) {
        const data = row.data;
        return {
            rank: data.rank || '',
            title: data.title,
            artist: data.artist,
            year: data.year || '',
            rating: data.rating ? data.rating.toFixed(2) : '',
            ratings: data.ratings || '',
            genres: data.genres.join('; '),
            url: data.url,
            cover: data.cover,
        };
    }

    function buildExport(rows, format) {
        const records = rows.map(exportRecord);
        const meta = FORMATS[format] || FORMATS.csv;
        if (format === 'json') {
            return { text: JSON.stringify(records, null, 2), ...meta };
        }
        if (format === 'markdown') {
            const lines = [
                '| 排名 | 歌名 | 歌手 | 年份 | 评分 | 评分数 | 流派 |',
                '| ---: | --- | --- | ---: | ---: | ---: | --- |',
            ];
            for (const record of records) {
                const safeUrl = record.url
                    ? record.url.replace(/[()|\s]/g, (ch) => ({ '(': '%28', ')': '%29', '|': '%7C' }[ch] || encodeURIComponent(ch)))
                    : '';
                const title = safeUrl ? `[${markdownCell(record.title)}](${safeUrl})` : markdownCell(record.title);
                lines.push(`| ${record.rank} | ${title} | ${markdownCell(record.artist)} | ${record.year} | ${record.rating} | ${record.ratings} | ${markdownCell(record.genres)} |`);
            }
            return { text: lines.join('\n'), ...meta };
        }
        if (format === 'text') {
            const lines = records.map((record) => {
                const metaLine = [record.year && `(${record.year})`, record.rating && `★${record.rating}`, record.ratings && `${record.ratings} 人评分`]
                    .filter(Boolean).join(' ');
                const name = formatItemLabel(record.artist, record.title);
                return `${record.rank ? `${record.rank}. ` : ''}${name}${metaLine ? ` ${metaLine}` : ''}${record.url ? `\n   ${record.url}` : ''}`;
            });
            return { text: lines.join('\n'), ...meta };
        }
        const separator = format === 'tsv' ? '\t' : ',';
        const header = ['排名', '歌名', '歌手', '年份', '评分', '评分人数', '流派', '链接', '封面'];
        const keys = ['rank', 'title', 'artist', 'year', 'rating', 'ratings', 'genres', 'url', 'cover'];
        const cell = format === 'tsv'
            ? (value) => String(value ?? '').replace(/[\t\r\n]+/g, ' ')
            : csvCell;
        const lines = [header, ...records.map((record) => keys.map((key) => record[key]))]
            .map((cells) => cells.map(cell).join(separator));
        return { text: '\uFEFF' + lines.join('\r\n'), ...meta };
    }

    function exportFilename(ext) {
        const slug = (location.pathname.replace(/^\/charts\/?/, '') || 'chart')
            .replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'chart';
        const date = new Date().toISOString().slice(0, 10);
        return `rym-${slug}-${date}.${ext}`;
    }

    function showExport() {
        openModal('导出榜单', (body) => {
            const controls = element('div', '', 'rymtk-form-row');
            const scopeLabel = element('label');
            scopeLabel.append(element('span', '范围'));
            const scope = element('select');
            for (const [value, label] of [
                ['visible', `当前筛选（${visibleRows().length}）`],
                ['all', `全部（${state.rows.length}）`],
                ['fav', `仅收藏（${state.rows.filter((row) => state.marks.fav.has(row.key)).length}）`],
                ['heard', `已听（${state.rows.filter((row) => state.marks.heard.has(row.key)).length}）`],
            ]) {
                const option = element('option', label);
                option.value = value;
                scope.append(option);
            }
            scopeLabel.append(scope);

            const formatLabel = element('label');
            formatLabel.append(element('span', '格式'));
            const formatSelect = element('select');
            for (const [value, item] of Object.entries(FORMATS)) {
                const option = element('option', item.label);
                option.value = value;
                formatSelect.append(option);
            }
            formatLabel.append(formatSelect);
            controls.append(scopeLabel, formatLabel);

            const info = element('p', '', 'rymtk-muted');
            const preview = element('pre', '', 'rymtk-export-preview');
            const tools = element('div', '', 'rymtk-tools');
            let last = { text: '', ext: 'csv', mime: FORMATS.csv.mime };

            function collect() {
                if (scope.value === 'all') return state.rows;
                if (scope.value === 'fav') return state.rows.filter((row) => state.marks.fav.has(row.key));
                if (scope.value === 'heard') return state.rows.filter((row) => state.marks.heard.has(row.key));
                return visibleRows();
            }

            function refresh() {
                const selected = collect();
                const empty = !selected.length;
                last = buildExport(selected, formatSelect.value);
                preview.textContent = empty ? '当前范围没有可导出的条目。'
                    : `${last.text.slice(0, 1600)}${last.text.length > 1600 ? '\n…' : ''}`;
                info.textContent = `${selected.length} 条 · ${(FORMATS[formatSelect.value] || FORMATS.csv).label} · ${last.text.length} 字符`;
                copy.disabled = save.disabled = toLyrico.disabled = playlist.disabled = empty;
            }

            const copy = button('复制到剪贴板', async () => {
                const ok = await copyText(last.text);
                flash(ok ? '导出内容已复制到剪贴板。' : '复制失败，可在下方预览中手动选择。');
            });
            const save = button('下载文件', () => {
                download(last.text, exportFilename(last.ext), last.mime);
                flash(`已开始下载 ${exportFilename(last.ext)}。`);
            }, 'rymtk-primary');
            const toLyrico = button('回传到 Lyrico', async () => {
                const selected = collect();
                if (!selected.length) {
                    flash('当前范围没有可回传的条目。');
                    return;
                }
                closeModal();
                await sendToLyrico(parseChartForLyrico(selected));
            });
            const playlist = button('生成歌单文本', () => showPlaylistExport(collect()));
            tools.append(copy, toLyrico, save, playlist);
            if (RYM_LIST_PAGE.test(location.pathname)) tools.append(button('导出整份 RYM 清单', showWholeRymListExport));

            scope.addEventListener('change', refresh);
            formatSelect.addEventListener('change', refresh);
            body.append(controls, info, preview, tools);
            refresh();
        });
    }

    function rymTracklistTitle(item) {
        return cleanText(item.querySelector('.tracklist_title a.song[itemprop="name"], .tracklist_title a.song'))
            || cleanText(item.querySelector('.tracklist_title'));
    }

    function readRymListEntries(doc, base) {
        const container = doc.querySelector('#list_items, #user_list, .list_table, .list_items, .list_entries');
        const cells = [...doc.querySelectorAll(RYM_LIST_ENTRY_SELECTOR)];
        const links = cells.length
            ? cells.flatMap((cell) => itemLinks(cell))
            : (container || doc).querySelectorAll(GENERIC_LINK_SELECTOR);
        const entries = new Map();
        for (const link of links) {
            if (link.closest('.list_item_comment, .list_comment, .list_notes, .list_description')) continue;
            const row = cells.length ? link.closest(RYM_LIST_ENTRY_SELECTOR)?.parentElement
                : link.closest(container ? '.list_item, .list_entry, tr, li' : '.list_item, .list_entry');
            if (!row || entries.has(row) || row.closest('header, footer, nav')) continue;
            let url;
            try { url = new URL(link.getAttribute('href'), base); } catch { continue; }
            const key = url.pathname.replace(/\/+$/, '');
            if (!/^\/(song|release)\//.test(key) || url.origin !== base.origin) continue;
            const title = cleanText(link) || plainText(link.getAttribute('title'));
            if (!title) continue;
            const artistLinks = [...row.querySelectorAll('a[href*="/artist/"]')].map(cleanText).filter(Boolean);
            const artist = [...new Set(artistLinks)].join(' / ') || cleanText(row.querySelector('.list_artist'))
                || cleanText([...row.querySelectorAll('h2, h3, h4')].find((head) => !head.contains(link)));
            entries.set(row, { data: { key, url: url.href, title, artist } });
        }
        return [...entries.values()];
    }

    function nextRymListPage(doc, current, listPath) {
        const currentPage = Number(current.pathname.match(RYM_LIST_PAGE)?.[2] || current.searchParams.get('page') || 1);
        let next = null;
        let nextNumber = Infinity;
        for (const anchor of doc.querySelectorAll('a[href]')) {
            let url;
            try { url = new URL(anchor.getAttribute('href'), current); } catch { continue; }
            const match = url.pathname.match(RYM_LIST_PAGE);
            const number = Number(match?.[2] || url.searchParams.get('page') || 1);
            if (url.origin === current.origin && match?.[1] === listPath
                && Number.isSafeInteger(number) && number > currentPage && number < nextNumber) {
                const numberedPath = match[2] ? `${listPath}/${number}/` : `${listPath}/?page=${number}`;
                next = new URL(numberedPath, current.origin);
                nextNumber = number;
            }
        }
        return next;
    }

    function showWholeRymListExport() {
        const listPath = location.pathname.match(RYM_LIST_PAGE)?.[1];
        if (!listPath) return;
        openModal('读取整份 RYM 清单', (body) => {
            const status = element('p', '正在读取第 1 页…');
            status.setAttribute('role', 'status');
            body.append(status);
            async function load() {
                const rows = [];
                let next = new URL(listPath + '/', location.origin);
                try {
                    for (let count = 1; next && count <= 100; count++) {
                        if (!body.isConnected) return;
                        status.textContent = `正在读取第 ${count} 页，已取得 ${rows.length} 条…`;
                        const response = await fetch(next, { credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(12000) });
                        if (!response.ok) throw new Error(`RYM 清单读取失败（HTTP ${response.status}）。`);
                        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
                        const entries = readRymListEntries(doc, next);
                        if (!entries.length) throw new Error('这一页未找到音乐条目，请在 RYM 核对访问状态。');
                        rows.push(...entries);
                        next = nextRymListPage(doc, next, listPath);
                        if (next) await wait(450);
                    }
                    if (next) throw new Error('清单超过 100 页，已停止读取。');
                    if (body.isConnected) showPlaylistExport(rows, cleanText(document.querySelector('h1')) || 'RYM 清单');
                } catch (error) {
                    status.textContent = error.message;
                    if (rows.length && body.isConnected) body.append(button('导出已读取条目', () => showPlaylistExport(rows)));
                }
            }
            queueMicrotask(load);
        });
    }

    async function playlistReleaseTracks(url) {
        if (url.origin !== location.origin || !/^\/release\//.test(url.pathname)) {
            throw new Error('缺少可读取的 RYM 专辑链接。');
        }
        const response = await fetch(url, {
            credentials: 'same-origin', signal: AbortSignal.timeout(12000),
        });
        if (!response.ok || new URL(response.url).origin !== location.origin) {
            throw new Error(`专辑页无法读取（HTTP ${response.status}）。`);
        }
        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
        const items = [...doc.querySelectorAll('ul#tracks li')];
        const tracks = items.map((item) => ({
            title: rymTracklistTitle(item),
            artist: cleanText(item.querySelector('.tracklist_artist, [itemprop="byArtist"]')),
        })).filter((item) => item.title);
        if (!tracks.length) throw new Error('未找到曲目表，请打开 RYM 专辑页核对。');
        return tracks;
    }

    function showPlaylistExport(rows, listName = '') {
        openModal('生成歌单文本', (body) => {
            const entries = rows.map(({ data }) => {
                const song = /^\/(?:release\/)?song\//.test(data.key);
                const album = !song && /^\/release\//.test(data.key);
                return { data, album, selected: song && data.title && data.artist
                    ? { title: data.title, artist: data.artist } : null };
            });
            const info = element('p');
            info.setAttribute('role', 'status');
            const preview = element('textarea', '', 'rymtk-export-preview rymtk-playlist-preview');
            preview.readOnly = true;
            preview.rows = 8;
            preview.wrap = 'soft';
            preview.setAttribute('aria-label', '歌单文本预览');
            const controls = element('div', '', 'rymtk-tools');
            const load = button('读取专辑曲目', () => loadTracks(entries.filter((entry) => entry.album && !entry.tracks)));
            const copy = button('复制歌单文本', async () => {
                const ok = await copyText(preview.value);
                copy.textContent = ok ? '已复制' : '复制失败，可在预览中选择';
                if (!ok) preview.select();
            });
            const save = button('下载 TXT', () => download(preview.value, exportFilename('playlist.txt'), 'text/plain;charset=utf-8'));
            controls.append(load, copy, save);
            const links = listName ? element('div', '', 'rymtk-tools rymtk-import-links') : null;
            const importHint = links ? element('p', '读取专辑曲目后，可到音乐平台预览并批量导入。') : null;
            const choices = element('div', '', 'rymtk-playlist-choices');
            for (const entry of entries.filter((record) => record.album)) {
                const field = element('div');
                const name = [entry.data.artist, entry.data.title].filter(Boolean).join(' – ');
                const label = element('label');
                const select = element('select');
                select.hidden = true;
                const status = element('p', '待读取曲目。');
                label.append(element('strong', name), select);
                const retry = button('重试读取此专辑', () => loadTracks([entry]));
                retry.hidden = true;
                field.append(label, status, retry);
                choices.append(field);
                entry.select = select;
                entry.status = status;
                entry.retry = retry;
            }
            body.append(info, controls, preview);
            if (links) body.append(importHint, links);
            body.append(choices);
            let reading = false;

            function refresh() {
                const lines = entries.filter((entry) => entry.selected?.title && entry.selected?.artist)
                    .map(({ selected }) => `${plainText(selected.title)} - ${plainText(selected.artist)}`);
                preview.value = lines.join('\n');
                copy.textContent = '复制歌单文本';
                copy.disabled = save.disabled = !lines.length;
                info.textContent = `已生成 ${lines.length} 首 · 未选入 ${entries.length - lines.length} 条`;
                for (const entry of entries) {
                    if (entry.retry) entry.retry.disabled = reading;
                }
                if (!links) return;
                links.hidden = !entries.length || reading || entries.some((entry) => entry.album && !entry.attempted);
                importHint.hidden = !entries.length || !links.hidden;
            }

            if (links) {
                for (const [service, provider] of Object.entries(MUSIC_PROVIDERS)) {
                    const link = linkElement(`批量导入${provider.label}`, '#', 'rymtk-button');
                    link.addEventListener('click', (event) => {
                        if (links.hidden) {
                            event.preventDefault();
                            return;
                        }
                        try {
                            link.href = musicImportUrl(service, listName, entries.map(({ data, selected, album, tracks }) => [
                                plainText(data.title) || plainText(selected?.title) || '未命名条目',
                                plainText(selected?.title || (album ? '' : data.title)),
                                plainText(selected?.artist || data.artist),
                                Boolean(tracks && !selected),
                            ]));
                        } catch (error) {
                            event.preventDefault();
                            info.textContent = error.message;
                        }
                    });
                    links.append(link);
                }
            }

            async function loadTracks(batch) {
                if (reading) return;
                reading = true;
                load.disabled = true;
                refresh();
                for (const entry of batch) {
                    if (!body.isConnected) return;
                    const { data, select, status, retry } = entry;
                    retry.hidden = true;
                    status.textContent = '正在读取…';
                    try {
                        const tracks = await playlistReleaseTracks(new URL(data.url, location.origin));
                        if (!body.isConnected) return;
                        entry.tracks = tracks;
                        const skip = element('option', '跳过此专辑');
                        skip.value = '-1';
                        const options = [skip];
                        tracks.forEach((track, index) => {
                            const option = element('option', track.title);
                            option.value = String(index);
                            options.push(option);
                        });
                        select.replaceChildren(...options);
                        select.hidden = false;
                        status.hidden = true;
                        function choose() {
                            const track = tracks[Number(select.value)];
                            entry.selected = track ? { title: track.title, artist: track.artist || data.artist } : null;
                            refresh();
                        }
                        select.onchange = choose;
                        select.value = '0';
                        choose();
                    } catch (error) {
                        status.textContent = error.message;
                        retry.hidden = false;
                    }
                    entry.attempted = true;
                    if (entry !== batch.at(-1)) await wait(450);
                }
                reading = false;
                const unresolved = entries.some((entry) => entry.album && !entry.tracks);
                load.textContent = unresolved ? '重试未读取专辑' : '专辑曲目已读取';
                load.disabled = !unresolved;
                refresh();
            }

            load.hidden = !entries.some((entry) => entry.album);
            refresh();
        });
    }

    // #endregion
    // #region Lyrico 联动解析

    let lyricoCtx = null;

    function toBase64Url(bytes) {
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    }

    function fromBase64Url(encoded) {
        let b64 = String(encoded || '').replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes;
    }

    function readLyricoContext() {
        const hash = String(location.hash || '');
        const match = hash.match(/lyrico_ctx=([^&]+)/);
        if (match && match[1]) {
            try {
                const jsonText = new TextDecoder().decode(fromBase64Url(decodeURIComponent(match[1])));
                const parsed = JSON.parse(jsonText);
                if (parsed && typeof parsed === 'object') {
                    sessionStorage.setItem(LYRICO_CTX_KEY, JSON.stringify(parsed));
                    const cleanedHash = hash
                        .replace(/([#&])lyrico_ctx=[^&]+(&|$)/, (_, prefix, tail) => (tail === '&' ? prefix : ''))
                        .replace(/^#$/, '');
                    try {
                        history.replaceState(null, '', location.pathname + location.search + cleanedHash);
                    } catch { /* ignore history restrictions */ }
                    return parsed;
                }
            } catch { /* ignore invalid fragment */ }
        }
        try {
            const raw = sessionStorage.getItem(LYRICO_CTX_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function toAbsoluteRymUrl(rawUrl) {
        const raw = String(rawUrl || '').trim();
        if (!raw || /^data:/i.test(raw)) return '';
        if (raw.startsWith('//')) return `https:${raw}`;
        if (raw.startsWith('/')) return `https://rateyourmusic.com${raw}`;
        return raw;
    }

    function detectLyricoPageKind() {
        const path = location.pathname || '/';
        if (/^\/artist\/[^/]+/i.test(path) && document.querySelector('h1.artist_name_hdr')) return 'artist';
        if (/^\/(?:release|album)\//i.test(path) && document.querySelector('div.album_title, table.album_info')) return 'album';
        if (/^\/song\//i.test(path) && document.querySelector('.page_song_header_main_info')) return 'song';
        if (state.rows.length > 0 || IS_CHART_PAGE || /^\/list\//i.test(path)) return 'chart';
        if (/^\/search/i.test(path)) return 'search';
        return null;
    }

    function extractAdjacentHeaderText(headerNode) {
        const parts = [];
        let cursor = headerNode.nextSibling;
        while (cursor) {
            if (cursor.nodeType === 1) {
                const el = cursor;
                if (el.classList?.contains('info_hdr') || el.classList?.contains('clear') || el.tagName === 'HR') break;
                const text = cleanText(el);
                if (text) parts.push(text);
            } else if (cursor.nodeType === 3) {
                const text = String(cursor.textContent || '').replace(/\s+/g, ' ').trim();
                if (text) parts.push(text);
            }
            cursor = cursor.nextSibling;
        }
        return parts.join(' ').replace(/\s+/g, ' ').trim();
    }

    function parseArtistForLyrico() {
        const name = cleanText(document.querySelector('h1.artist_name_hdr'));
        if (!name) throw new Error('当前页面未识别到 RYM 歌手标题。');
        const fields = [];
        for (const header of document.querySelectorAll('div.artist_info div.info_hdr')) {
            const label = cleanText(header);
            const value = extractAdjacentHeaderText(header);
            if (label && value && !/^share$/i.test(label)) {
                fields.push({ label, value });
            }
        }
        const followersText = cleanText(document.querySelector('span.label_num_followers'))
            .replace(/\s*followers\b/i, '')
            .replace(/,/g, '')
            .trim();
        if (followersText) fields.push({ label: 'Followers', value: followersText });
        return {
            v: 1,
            kind: 'artist',
            sourceUrl: location.href.split('#')[0],
            context: lyricoCtx || undefined,
            name,
            fields,
        };
    }

    function parseAlbumForLyrico() {
        const titleContainer = document.querySelector('div.album_title');
        const rawLines = String(titleContainer?.innerText || titleContainer?.textContent || '')
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);
        const title = rawLines[0] || cleanText(titleContainer?.querySelector('a')) || cleanText(document.querySelector('h1'));
        if (!title) throw new Error('当前页面未识别到 RYM 专辑标题。');

        const artistLink = document.querySelector('div.album_title a.artist[href], div.album_title a[href*="/artist/"], a.artist[href*="/artist/"]');
        const byLine = rawLines.find((line) => /^by\s+/i.test(line));
        const artist = cleanText(artistLink) || (byLine ? byLine.replace(/^by\s+/i, '').trim() : '');
        const artistUrl = toAbsoluteRymUrl(artistLink?.getAttribute('href'));

        const fields = [];
        const addField = (label, value) => {
            const l = plainText(label);
            const v = plainText(value);
            if (l && v && !/^share$/i.test(l) && !fields.some((f) => f.label === l)) {
                fields.push({ label: l, value: v });
            }
        };

        const priGenres = [...document.querySelectorAll('.release_pri_genres a.genre')].map(cleanText).filter(Boolean);
        if (priGenres.length) addField('Primary Genres', priGenres.join(', '));
        const secGenres = [...document.querySelectorAll('.release_sec_genres a.genre')].map(cleanText).filter(Boolean);
        if (secGenres.length) addField('Secondary Genres', secGenres.join(', '));

        const avgRatingText = cleanText(document.querySelector('.avg_rating, .page_section_main_info_music_rating_value_rating, [itemprop="ratingValue"]'));
        const avgMatch = avgRatingText.match(/([0-5](?:\.\d{1,2})?)/);
        let rymRating = avgMatch ? Number.parseFloat(avgMatch[1]) : null;

        const numRatingsRaw = cleanText(document.querySelector('.num_ratings, .page_section_main_info_music_rating_value_number, [itemprop="ratingCount"]'));
        const numMatch = numRatingsRaw.replace(/,/g, '').match(/\d+/);
        let rymRatingCount = numMatch ? Number.parseInt(numMatch[0], 10) : null;

        for (const row of document.querySelectorAll('table.album_info tr')) {
            const label = cleanText(row.querySelector('th'));
            const value = cleanText(row.querySelector('td'));
            if (!label || !value || /^share$/i.test(label)) continue;
            if (/^RYM\s*Rating$/i.test(label)) {
                const rowRatingMatch = value.match(/([0-5](?:\.\d{1,2})?)/);
                if (!rymRating && rowRatingMatch) {
                    rymRating = Number.parseFloat(rowRatingMatch[1]);
                }
                const rowCountMatch = value.match(/from\s+([\d,]+)\s+ratings?/i)
                    || value.match(/([\d,]+)\s+ratings?/i);
                if (!rymRatingCount && rowCountMatch) {
                    rymRatingCount = Number.parseInt(rowCountMatch[1].replace(/,/g, ''), 10) || null;
                }
                if (rymRating) addField('Rating', rymRating.toFixed(2));
                if (rymRatingCount) addField('Ratings', `${rymRatingCount} ratings`);
                continue;
            }
            addField(label, value);
        }

        if (rymRating) addField('Rating', rymRating.toFixed(2));
        if (rymRatingCount) addField('Ratings', `${rymRatingCount} ratings`);

        let rymOverallRank = null;
        const bodyRankText = cleanText(document.querySelector('table.album_info'));
        const rankMatch = bodyRankText.match(/#([\d,]+)\s+overall/i);
        if (rankMatch) rymOverallRank = Number.parseInt(rankMatch[1].replace(/,/g, ''), 10) || null;

        const coverImg = document.querySelector('.coverart_img, img[alt*="cover" i], img[src*="snmc.io"], img[data-src*="snmc.io"]');
        const artworkUrl = toAbsoluteRymUrl(coverUrl(coverImg));

        const tracks = [];
        document.querySelectorAll('ul#tracks li').forEach((item, index) => {
            const trackTitle = rymTracklistTitle(item);
            if (!trackTitle) return;
            const trackLabel = cleanText(item.querySelector('.tracklist_num')) || String(index + 1);
            const numericIdx = Number.parseInt(trackLabel, 10);
            tracks.push({
                index: Number.isFinite(numericIdx) ? numericIdx : null,
                displayIndex: trackLabel,
                title: trackTitle,
                duration: cleanText(item.querySelector('.tracklist_duration')),
                songUrl: toAbsoluteRymUrl(item.querySelector('a[href*="/song/"]')?.getAttribute('href')),
                rawText: cleanText(item),
            });
        });

        return {
            v: 1,
            kind: 'album',
            sourceUrl: location.href.split('#')[0],
            context: lyricoCtx || undefined,
            title,
            artist,
            artistUrl,
            artworkUrl,
            rymRating,
            rymRatingCount,
            rymOverallRank,
            fields,
            tracks,
        };
    }

    function parseSongForLyrico() {
        const header = document.querySelector('.page_song_header_main_info');
        if (!header) throw new Error('当前页面未识别到 RYM 歌曲信息。');
        const title = cleanText(header.querySelector('h1 .ui_name_locale_original, h1 .ui_name_locale, h1'));
        const artist = cleanText(header.querySelector('.page_song_header_info_artist a.artist .ui_name_locale_original, .page_song_header_info_artist a.artist .ui_name_locale, .page_song_header_info_artist a.artist'));
        const albumTitle = cleanText(header.querySelector('.page_song_header_info_rest a.album'));

        const fields = [];
        const addField = (label, value) => {
            if (label && value && !fields.some((f) => f.label === label)) {
                fields.push({ label, value });
            }
        };
        const priGenres = [...header.querySelectorAll('.page_song_header_info_genre_item_primary a.genre')].map(cleanText).filter(Boolean);
        if (priGenres.length) addField('Primary Genres', priGenres.join(', '));
        const secGenres = [...header.querySelectorAll('.page_song_header_info_genre_item_secondary a.genre')].map(cleanText).filter(Boolean);
        if (secGenres.length) addField('Secondary Genres', secGenres.join(', '));

        for (const node of header.querySelectorAll('.page_song_header_info_rest .pipe_separated')) {
            const text = cleanText(node);
            if (/^song$/i.test(text)) addField('Category', 'Song');
            else if (/^released\s+/i.test(text)) addField('Released', text.replace(/^released\s+/i, '').trim());
            else if (/^ranked\s+/i.test(text)) addField('Ranked', text.replace(/^ranked\s+/i, '').trim());
        }
        let trackLabel = '';
        let trackIndex = null;
        for (const restNode of header.querySelectorAll('.page_song_header_info_rest')) {
            const text = cleanText(restNode);
            if (/^track\s+/i.test(text) && /\s+on\s+/i.test(text)) {
                trackLabel = text.split(/\s+on\s+/i)[0].trim();
                addField('Track', trackLabel);
                const num = Number.parseInt(trackLabel.replace(/\D+/g, ''), 10);
                if (Number.isFinite(num)) trackIndex = num;
                break;
            }
        }

        const ratingEl = document.querySelector('.page_section_main_info_music_rating_value_rating, .release_rating, [class*="rating_value_rating"], [itemprop="ratingValue"]');
        const ratingRaw = (ratingEl?.getAttribute('content') || cleanText(ratingEl)).replace(/rating/gi, '').trim();
        const rMatch = ratingRaw.match(/([0-5](?:\.\d{1,2})?)/);
        const rymRating = rMatch ? Number.parseFloat(rMatch[1]) : null;
        if (rymRating) addField('Rating', rymRating.toFixed(2));

        const ratingsEl = document.querySelector('.page_section_main_info_music_rating_value_number, [class*="rating_value_number"], [itemprop="ratingCount"]');
        const ratingsRaw = (ratingsEl?.getAttribute('content') || cleanText(ratingsEl)).replace(/,/g, '').trim();
        const cntMatch = ratingsRaw.match(/\d+/);
        const rymRatingCount = cntMatch ? Number.parseInt(cntMatch[0], 10) : null;
        if (rymRatingCount) addField('Ratings', `${rymRatingCount} ratings`);

        const coverImg = document.querySelector('.page_song_header_art img, .coverart_img, img[src*="snmc.io"], img[data-src*="snmc.io"]');
        const artworkUrl = toAbsoluteRymUrl(coverUrl(coverImg));

        return {
            v: 1,
            kind: 'song',
            sourceUrl: location.href.split('#')[0],
            context: lyricoCtx || undefined,
            title,
            artist,
            albumTitle,
            artworkUrl,
            rymRating,
            rymRatingCount,
            trackIndex,
            trackLabel,
            fields,
        };
    }

    function parseChartForLyrico(rows) {
        const list = Array.isArray(rows) && rows.length ? rows : visibleRows();
        if (!list.length) throw new Error('当前列表没有可回传的条目。');
        const listKind = activeList?.kind === 'albums' || /\/charts\/.*\/album\b/i.test(location.pathname)
            ? 'albums'
            : 'songs';
        const heading = cleanText(document.querySelector('#page_charts_section_charts_header h1, h1')) || activeList?.display || 'RYM Chart';
        const entries = list.map((row) => {
            const d = row.data;
            return {
                rank: d.rank || 0,
                title: d.title || '',
                artist: d.artist || '',
                year: d.year ? String(d.year) : '',
                releaseDate: d.releaseDate || '',
                releaseType: d.releaseType || '',
                rating: d.rating ? d.rating.toFixed(2) : '',
                ratings: d.ratings ? String(d.ratings) : '',
                genres: Array.isArray(d.genres) ? d.genres.join('; ') : '',
                url: toAbsoluteRymUrl(d.url),
                cover: toAbsoluteRymUrl(d.cover),
            };
        });
        return {
            v: 1,
            kind: 'chart',
            sourceUrl: location.href.split('#')[0],
            sourceName: heading,
            listKind,
            chartType: listKind === 'albums' ? 'album' : 'song',
            context: lyricoCtx || undefined,
            entries,
        };
    }

    async function deflateRawBase64Url(text) {
        if (typeof CompressionStream === 'undefined') return null;
        const stream = new Blob([new TextEncoder().encode(text)])
            .stream()
            .pipeThrough(new CompressionStream('deflate-raw'));
        const buffer = await new Response(stream).arrayBuffer();
        return toBase64Url(new Uint8Array(buffer));
    }

    async function sendToLyrico(payload) {
        const jsonText = JSON.stringify(payload);
        let uri = '';
        try {
            const compressed = await deflateRawBase64Url(jsonText);
            if (compressed) uri = `${LYRICO_CALLBACK_URL}?z=${encodeURIComponent(compressed)}`;
        } catch { /* fallback below */ }

        if (!uri) {
            const plainB64 = toBase64Url(new TextEncoder().encode(jsonText));
            uri = `${LYRICO_CALLBACK_URL}?payload=${encodeURIComponent(plainB64)}`;
        }

        if (uri.length > LYRICO_MAX_URI_LEN) {
            const ok = await copyText(`${LYRICO_CLIPBOARD_PREFIX}${jsonText}`);
            if (!ok) {
                flash('数据较大且剪贴板写入失败，请尝试缩小筛选范围或使用导出文件。');
                return;
            }
            uri = `${LYRICO_CALLBACK_URL}?source=clipboard`;
        }
        flash('正在将解析结果回传给 Lyrico…');
        location.href = uri;
    }

    let lyricoSending = false;

    async function handleLyricoParseClick() {
        if (lyricoSending) return;
        lyricoSending = true;
        if (ui?.lyricoSendButton) ui.lyricoSendButton.disabled = true;
        const kind = detectLyricoPageKind();
        try {
            if (kind === 'artist') {
                await sendToLyrico(parseArtistForLyrico());
            } else if (kind === 'album') {
                await sendToLyrico(parseAlbumForLyrico());
            } else if (kind === 'song') {
                await sendToLyrico(parseSongForLyrico());
            } else if (kind === 'chart') {
                if (!state.rows.length) scan();
                await sendToLyrico(parseChartForLyrico(visibleRows()));
            } else {
                alert('请先在页面中打开具体的歌手（/artist/）、专辑（/release/）、歌曲（/song/）或榜单（/charts/）页面，再点击「回传 Lyrico」。');
            }
        } catch (error) {
            alert(error?.message || '解析当前 RYM 页面失败。');
        } finally {
            lyricoSending = false;
            if (ui?.lyricoSendButton) ui.lyricoSendButton.disabled = false;
        }
    }

    // #endregion
    // #region 快照与帮助

    function saveSnapshot() {
        const ranks = {};
        for (const row of state.rows) {
            if (row.data.rank) ranks[row.key] = row.data.rank;
        }
        state.snapshots[state.chartKey] = { savedAt: Date.now(), ranks };
        const persisted = setJSON(SNAPSHOT_KEY, state.snapshots);
        for (const row of state.rows) updateDelta(row);
        return persisted;
    }

    function armDanger(node, label, action) {
        let timer = 0;
        let armed = false;
        let hadDanger = false;
        const disarm = () => {
            armed = false;
            if (node.dataset.label !== undefined) node.textContent = node.dataset.label;
            if (!hadDanger) node.classList.remove('rymtk-danger');
        };
        node.addEventListener('click', () => {
            if (!armed) {
                armed = true;
                hadDanger = node.classList.contains('rymtk-danger');
                node.dataset.label = node.textContent;
                node.textContent = `再点一次确认：${label}`;
                node.classList.add('rymtk-danger');
                timer = setTimeout(disarm, 4000);
                return;
            }
            clearTimeout(timer);
            disarm();
            action();
        });
        return node;
    }

    function showSnapshot() {
        openModal('排名快照', (body, close) => {
            const snapshot = state.snapshots[state.chartKey];
            body.append(element('p', '快照会记录当前榜单的排名；之后再次打开同一榜单时，条目旁会显示 ↑ / ↓ / NEW。'));
            body.append(element('p', snapshot
                ? `最近快照：${new Date(snapshot.savedAt).toLocaleString('zh-CN')}，记录 ${Object.keys(snapshot.ranks || {}).length} 条排名。`
                : '这个榜单还没有保存过快照。', snapshot ? '' : 'rymtk-muted'));

            const tools = element('div', '', 'rymtk-tools');
            const save = button('保存当前排名', () => {
                const persisted = saveSnapshot();
                const count = Object.keys(state.snapshots[state.chartKey].ranks).length;
                close();
                flash(persisted ? `快照已保存（${count} 条）。`
                    : `快照已记录（${count} 条），但浏览器存储空间不足，仅本次有效。`);
            }, 'rymtk-primary');
            save.disabled = !state.rows.length;
            const clear = armDanger(button('清除本榜快照', () => {}), '清除快照', () => {
                delete state.snapshots[state.chartKey];
                setJSON(SNAPSHOT_KEY, state.snapshots);
                for (const row of state.rows) updateDelta(row);
                close();
                flash('本榜快照已清除。');
            });
            const clearMarks = armDanger(button('清空所有标记', () => {}), '清空收藏 / 已听 / 隐藏', () => {
                state.marks.fav.clear();
                state.marks.heard.clear();
                state.marks.hidden.clear();
                saveMarks();
                for (const row of state.actionRows) syncRow(row);
                applyFilters({ persist: false });
                close();
                flash('所有收藏、已听和隐藏标记已清空。');
            });
            clear.disabled = !snapshot;
            clearMarks.classList.add('rymtk-danger');
            tools.append(save, clear, clearMarks);
            body.append(tools);
        });
    }

    function diagnose() {
        const section = document.querySelector(CHART_SECTION_SELECTOR);
        const report = [
            'RYM 榜单工具包诊断信息',
            `URL: ${location.href}`,
            `条目数: ${listItems().length}`,
            `榜单容器: ${section ? '已找到' : '未找到'}`,
            `下一页: ${findNextUrl() || '未找到'}`,
            '',
            (section || document.body).outerHTML.slice(0, 6000),
        ].join('\n');
        console.log('[RYM 榜单工具包] 诊断信息\n' + report);
        copyText(report).then((ok) => flash(ok ? '诊断信息已复制到剪贴板。' : '诊断信息已输出到控制台。'));
    }

    function showHelp() {
        openModal('RYM 榜单工具包 · 帮助', (body) => {
            body.append(element('p', '所有筛选、排序、标记和快照都只保存在本机浏览器（localStorage），不会同步到 RYM 账号。'));
            body.append(element('h3', '快捷键'));
            const keys = element('dl', '', 'rymtk-keys');
            for (const [key, description] of SHORTCUTS) {
                const term = element('dt');
                term.append(element('kbd', key));
                keys.append(term, element('dd', description));
            }
            body.append(keys);

            body.append(element('h3', '能做什么'));
            const list = element('ul');
            for (const text of [
                '搜索、年份、评分、评分人数（可设上下限）、发行满月数筛选；按评分、年份、歌手等排序。',
                '「档位筛选」提供三档预设：精选经典库（3.80+ 且 5,000+ 人，或 3.90+ 且 2,000+ 人，发行满 24 个月）、日常探索库（3.60+ 且 1,000+ 人，发行满 6 个月，不满 6 个月需 3,000+ 人）、小众宝藏库（3.75+ 且 100–999 人，发行满 12 个月）。选择档位会自动填入评分、人数和发行月数条件，可继续手动修改；修改后转为自定义筛选。发行日期只显示年份时按当年 7 月估算，只显示年月时按当月 15 日估算。',
                '调整筛选条件或列表有新条目后，面板会出现「只看新加入」，勾选后只显示新加入当前结果的条目。',
                '搜索框下的「歌手 / 流派」会列出当前显示条目的歌手或流派，可按次数或名称排序，点条目直接筛选。',
                '统计当前筛选结果的评分、年代、全部歌手和流派；点击图表条目会把对应的筛选条件填入搜索框。',
                '「当前列表」用于切换同一页面内要筛选、排序和统计的列表，例如唱片目录和热门歌曲。',
                '封面下显示 RYM 提供的评分和评分人数。作品名和歌手名超出一行时会滚动，可在面板调整速度，设为 0 可关闭。',
                '「去广告」会收起 RYM 的广告位和订阅促销横幅，连带空白占位一起隐藏，可在面板里开关。',
                'RYM 评论页（专辑评论、单条评论、用户评论列表）每条评论旁有「译」按钮，点击只翻译这一条为中文（Google 免费翻译接口，需要网络或代理能访问 Google 翻译；译文缓存在本机）。',
                '导出 CSV / TSV / Markdown / JSON / 纯文本；CSV 带 BOM，Excel 打开中文不乱码。',
                '每首歌旁有收藏、听过、试听菜单和隐藏按钮；★ 收藏默认同步到已登录的网易云音乐 / QQ 音乐，可在面板关闭「收藏同步到音乐平台」；从试听菜单打开网易云 / QQ 搜索页后，在搜索页点收藏也会自动把对应条目同步为 ★；试听菜单可直接跳到 YouTube、Spotify、Apple Music、Last.fm 等；手机上有 Apple Music App 时优先打开 App 对应页面，否则回退网页版。',
                '保存排名快照，下次打开同一榜单时看到排名的涨跌。',
                'Last.fm 导入：填写用户名和免费 API Key，把 Last.fm 的热门专辑/歌曲、最近播放或喜欢的歌曲匹配到当前榜单，标为已听或收藏（只读取，不写回 Last.fm）。',
                '「加载更多」会抓取榜单的下一页并接在当前列表后面；RYM 的第 2 页起需要登录，未登录时会提示先登录。',
                '悬浮球可以拖动，位置会记住；面板宽度、筛选状态按榜单分别记住。',
            ]) list.append(element('li', text));
            body.append(list);

            body.append(element('h3', '如果页面结构变了'));
            body.append(element('p', '如果工具条显示未识别到条目，或「加载更多」找不到下一页，可以复制诊断信息后反馈。'));
            const diag = button('复制诊断信息', () => diagnose());
            body.append(diag);
        });
    }

    // #endregion
    // #region 加载更多

    function findNextUrl(doc = document, base = location.href) {
        let anchor = doc.querySelector('a[rel="next"]');
        if (!anchor) {
            const scope = doc.querySelector('.ui_pagination, .pagination, nav.pagination');
            if (scope) {
                anchor = [...scope.querySelectorAll('a[href]')].find((item) =>
                    /\bnext\b|[›»→]/i.test(item.textContent));
            }
        }
        if (!anchor) {
            anchor = [...doc.querySelectorAll('a.ui_pagination_next, a.pagination_next, .ui_pagination_next a, .pagination_next a')]
                .find((item) => item.getAttribute('href'));
        }
        const href = anchor?.getAttribute('href');
        if (!href) return '';
        try {
            const baseUrl = new URL(base, location.href);
            const url = new URL(href, baseUrl);
            if (url.origin !== location.origin) return '';
            return url.href === baseUrl.href ? '' : url.href;
        } catch {
            return '';
        }
    }

    let loading = false;

    async function loadMore() {
        if (loading || !ui) return;
        if (state.nextUrl === null) {
            const found = findNextUrl();
            if (!found) {
                flash('没有找到下一页链接，可能已经到最后一页。');
                return;
            }
            state.nextUrl = found;
        }
        const url = state.nextUrl;
        if (!url) {
            flash('没有找到下一页链接，可能已经到最后一页。');
            return;
        }
        const targetList = activeList;
        const targetKey = state.chartKey;
        loading = true;
        ui.more.disabled = true;
        ui.more.textContent = '加载中…';
        try {
            const response = await fetch(url, { credentials: 'same-origin' });
            if (!isSameList(activeList, targetList) || state.chartKey !== targetKey) return;
            if (!response.ok) throw new Error(`请求失败：HTTP ${response.status}（可能需要登录或稍后重试）`);
            const html = await response.text();
            if (!isSameList(activeList, targetList) || state.chartKey !== targetKey) return;
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const section = doc.querySelector(CHART_SECTION_SELECTOR);
            const items = [...(section || doc).querySelectorAll(ITEM_SELECTOR)];
            if (!items.length) {
                const pageTitle = doc.title || '';
                if (/log in|sign in|登录/i.test(pageTitle) || doc.querySelector('input[name="username"], input[name="password"], form[action*="login"]')) {
                    throw new Error('下一页需要登录 RYM：请先在 Via 里登录，再点「加载更多」。');
                }
                if (/just a moment|请稍候|quick verification/i.test(pageTitle)) {
                    throw new Error('下一页被 Cloudflare 拦截，请稍后重试。');
                }
                throw new Error('下一页没有识别到榜单条目，页面结构可能已变化。');
            }
            const container = listContainer();
            if (!container) throw new Error('没有找到当前榜单的列表容器。');
            const seen = new Set(state.rows.map((row) => row.key));
            const baseRank = state.rows.reduce((max, row) => Math.max(max, row.data.rank || 0), state.rows.length);
            let added = 0;
            for (const item of items) {
                const data = extract(item, 0, targetList);
                if (!data.key || seen.has(data.key)) continue;
                seen.add(data.key);
                // 下一页的 wrapper 自带正确的全局排名（counter-reset），
                // 因此连同 wrapper 一起克隆并追加到真正的列表容器里；
                // 只追加裸条目或塞进第一个 wrapper 会让排名全部显示为 1。
                const sourceWrapper = itemWrapper(item);
                const globalRank = data.rank || wrapperRank(sourceWrapper) || baseRank + added + 1;
                const clone = document.importNode(sourceWrapper || item, true);
                clone.removeAttribute('id');
                for (const node of clone.querySelectorAll('[id]')) node.removeAttribute('id');
                if (sourceWrapper && !wrapperRank(sourceWrapper)) {
                    clone.setAttribute('style', `counter-reset:component_charts_counter ${globalRank};`);
                }
                const cloneItem = sourceWrapper
                    ? clone.querySelector(ITEM_SELECTOR) || clone
                    : clone;
                cloneItem.dataset.rymtkRank = String(globalRank);
                cloneItem.dataset.rymtkAppended = '1';
                container.append(clone);
                activateLazyMedia(clone);
                added++;
            }
            const next = findNextUrl(doc, url);
            state.nextUrl = next && next !== url ? next : '';
            scan();
            flash(added ? `已加载下一页，新增 ${added} 条。` : '下一页的条目都已经在当前列表中。');
        } catch (error) {
            flash(error.message || '加载下一页失败。');
        } finally {
            loading = false;
            if (state.nextUrl === '' && activeList?.type === 'charts') {
                ui.more.disabled = true;
                ui.more.textContent = '已到最后一页';
            } else if (state.nextUrl !== '') {
                ui.more.disabled = false;
                ui.more.textContent = '加载更多';
            }
        }
    }

    // #endregion
    // #region 扫描与快捷键

    function syncActionRow(item, index, list) {
        let row = item.__rymtkRow;
        const data = extract(item, index, list);
        if (data.key) {
            if (row && row.key !== data.key) {
                cleanupRow(row);
                row = null;
            }
            if (!row) {
                row = { el: item, key: data.key, data, order: index, actions: null };
                item.__rymtkRow = row;
            } else {
                data.rank = data.rank || row.data.rank;
                row.data = data;
            }
        }
        if (!row) return null;
        if (!row.data.rank) row.data.rank = row.order + 1;
        if (!row.actions || !item.contains(row.actions.wrap)) {
            removeRowActions(row);
            buildActions(row);
        }
        placeActions(row);
        syncRow(row);
        return row;
    }

    function syncInactiveListActions(actionRows) {
        for (const list of state.lists) {
            if (list === activeList || list.type !== 'generic') continue;
            listItems(list).forEach((item, index) => {
                if (actionRows.has(item.__rymtkRow)) return;
                const row = syncActionRow(item, index, list);
                if (!row) return;
                row.el.classList.remove('rymtk-off', 'rymtk-focus');
                itemWrapper(row.el)?.classList.remove('rymtk-off');
                row.actions.delta.hidden = true;
                actionRows.add(row);
            });
        }
    }

    function scan() {
        if (state.scanning || !ui) return;
        state.scanning = true;
        try {
            const rows = [];
            const actionRows = new Set();
            listItems().forEach((item, index) => {
                if (actionRows.has(item.__rymtkRow)) return;
                const row = syncActionRow(item, index, activeList);
                if (!row) return;
                updateDelta(row);
                rows.push(row);
                actionRows.add(row);
            });
            syncInactiveListActions(actionRows);
            for (const row of state.actionRows) {
                if (!actionRows.has(row)) cleanupRow(row);
            }
            state.rows = rows;
            state.actionRows = actionRows;
            if (activeList) {
                activeList.count = rows.length;
                const option = ui.listSelect?.options?.[state.lists.indexOf(activeList)];
                const label = `${activeList.display || activeList.label}（${rows.length}）`;
                if (option && option.textContent !== label) option.textContent = label;
            }
            syncListPresentation();
            sortRows(ui.sort.value);
            applyFilters({ persist: false });
            if (!state.statusTimer) ui.status.textContent = defaultStatus();
            domObserver?.takeRecords();
        } finally {
            state.scanning = false;
        }
    }

    function isOwnUi(node) {
        return isOwnNode(node);
    }

    let domObserver = null;
    let adsObserver = null;

    function observe() {
        if (adsObserver) {
            adsObserver.disconnect();
            adsObserver = null;
        }
        if (domObserver) return;
        let timer = 0;
        domObserver = new MutationObserver((records) => {
            if (state.sorting) return;
            const relevant = records.some((record) => {
                if (isOwnUi(record.target.nodeType === 1 ? record.target : record.target.parentElement)) return false;
                if (record.type === 'characterData') return true;
                const nodes = [...record.addedNodes, ...record.removedNodes];
                return nodes.some((node) => node.nodeType === 1 && !isOwnUi(node));
            });
            if (!relevant) return;
            clearTimeout(timer);
            timer = setTimeout(() => {
                mountDetailSearch();
                scan();
            }, 200);
            scheduleAdsCleanup();
        });
        domObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
    }

    // 非榜单页只关心广告节点：DOM 变化后重新清理，不触发榜单扫描。
    function observeAds() {
        if (adsObserver || domObserver) return;
        let timer = 0;
        adsObserver = new MutationObserver((records) => {
            const relevant = records.some((record) =>
                [...record.addedNodes].some((node) => node.nodeType === 1 && !isOwnUi(node)));
            if (!relevant) return;
            clearTimeout(timer);
            timer = setTimeout(cleanupAds, 300);
        });
        adsObserver.observe(document.body, { childList: true, subtree: true });
    }

    function isTyping(node) {
        const target = node instanceof Element ? node : node?.parentElement;
        return !!(target?.isContentEditable
            || target?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]'));
    }

    function bindKeyboard() {
        document.addEventListener('keydown', (event) => {
            if (event.isComposing || event.defaultPrevented) return;
            const targetEl = event.target instanceof Element ? event.target : event.target?.parentElement;
            const typing = isTyping(targetEl);
            if (event.key === 'Escape') {
                if (state.modal) {
                    closeModal();
                    event.preventDefault();
                    return;
                }
                if (state.playMenu) {
                    closeMenus({ restoreFocus: true });
                    event.preventDefault();
                    return;
                }
                if (ui && event.target === ui.search) {
                    if (ui.search.value) {
                        ui.search.value = '';
                        applyFilters();
                    } else {
                        setPanelOpen(false);
                    }
                    event.preventDefault();
                    return;
                }
                if (typing && !targetEl?.closest?.('.rymtk-ui')) return;
                if (ui && !ui.panel.hidden) {
                    setPanelOpen(false);
                    event.preventDefault();
                }
                return;
            }
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (typing || state.modal) return;
            const key = event.key.toLowerCase();
            if (key === '/') {
                event.preventDefault();
                setPanelOpen(true);
                ui?.search.focus();
                ui?.search.select();
                return;
            }
            if (event.key === '?') {
                event.preventDefault();
                showHelp();
                return;
            }
            if (key === 'j' || key === 'k') {
                event.preventDefault();
                moveHighlight(key === 'j' ? 1 : -1);
                return;
            }
            if (event.key === 'Enter') {
                if (event.repeat || targetEl?.closest?.('a, button, [role="button"]')) return;
                const row = currentRow();
                if (row) {
                    event.preventDefault();
                    openRow(row);
                }
                return;
            }
            if (key === 'p') {
                if (event.repeat) return;
                const row = currentRow();
                if (row) {
                    event.preventDefault();
                    togglePlayMenu(row, row.actions?.play);
                } else {
                    flash('先用 j / k 选中一首。');
                }
                return;
            }
            if (key === 'f' || key === 'v' || key === 'x') {
                const row = currentRow();
                if (!row) {
                    flash('先用 j / k 选中一首。');
                    return;
                }
                if (event.repeat) return;
                event.preventDefault();
                if (key === 'f') toggleMark('fav', row);
                if (key === 'v') toggleMark('heard', row);
                if (key === 'x') toggleMark('hidden', row);
                return;
            }
            if (key === 'r') {
                if (event.repeat) return;
                event.preventDefault();
                randomRow();
                return;
            }
            if (key === 't') {
                if (event.repeat) return;
                event.preventDefault();
                showStats();
                return;
            }
            if (key === 'e') {
                if (event.repeat) return;
                event.preventDefault();
                showExport();
            }
        });
    }

    // #endregion
    // #region 弹窗与状态

    function onModalKeyDown(event) {
        if (event.key !== 'Escape' || event.isComposing || !state.modal) return;
        event.preventDefault();
        closeModal();
    }

    function openModal(title, build) {
        const returnFocus = state.modal?.returnFocus
            ?? (typeof HTMLElement === 'function' && document.activeElement instanceof HTMLElement ? document.activeElement : null);
        closeModal({ restoreFocus: false });
        closeMenus();
        const backdrop = element('div', '', 'rymtk-ui rymtk-backdrop');
        const modal = element('section', '', 'rymtk-modal');
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', title);
        const head = element('div', '', 'rymtk-modal-head');
        head.append(element('h2', title), button('关闭', () => closeModal()));
        const body = element('div', '', 'rymtk-modal-body');
        build(body, () => closeModal());
        modal.append(head, body);
        backdrop.append(modal);
        backdrop.addEventListener('click', (event) => {
            if (event.target === backdrop) closeModal();
        });
        document.body.append(backdrop);
        document.body.classList.add('rymtk-modal-open');
        document.addEventListener('keydown', onModalKeyDown);
        state.modal = { backdrop, returnFocus, close: () => closeModal() };
        modal.querySelector('button, [href], input, select, textarea')?.focus({ preventScroll: true });
    }

    function closeModal({ restoreFocus = true } = {}) {
        const current = state.modal;
        if (!current) return;
        state.modal = null;
        current.backdrop.remove();
        document.body.classList.remove('rymtk-modal-open');
        document.removeEventListener('keydown', onModalKeyDown);
        if (restoreFocus && current.returnFocus?.isConnected) current.returnFocus.focus({ preventScroll: true });
    }

    function defaultStatus() {
        if (!state.rows.length) {
            const kind = detectLyricoPageKind();
            if (kind === 'artist' || kind === 'album' || kind === 'song') {
                return '已识别当前页面，可点击「回传 Lyrico」解析回传。';
            }
            return '未识别到歌曲 / 专辑条目：可在「帮助 → 复制诊断信息」里反馈页面结构。';
        }
        const favorites = state.rows.filter((row) => state.marks.fav.has(row.key)).length;
        const heard = state.rows.filter((row) => state.marks.heard.has(row.key)).length;
        const parts = [];
        if (favorites) parts.push(`收藏 ${favorites}`);
        if (heard) parts.push(`已听 ${heard}`);
        if (!mobileChartLayout.matches) parts.push('按 / 搜索', 'j / k 移动', '? 快捷键');
        else parts.push('点悬浮球开合面板');
        return parts.join(' · ');
    }

    function flash(message) {
        if (!ui) return;
        ui.status.textContent = message;
        if (!ui.panel.hidden && !mobileChartLayout.matches) ui.place();
        clearTimeout(state.statusTimer);
        state.statusTimer = setTimeout(() => {
            state.statusTimer = 0;
            if (ui) {
                ui.status.textContent = defaultStatus();
                if (!ui.panel.hidden && !mobileChartLayout.matches) ui.place();
            }
        }, 4800);
    }

    // #endregion
    // #region 评论翻译

    const REVIEW_TRANSLATE_URL = 'https://translate.googleapis.com/translate_a/single';
    const REVIEW_TRANSLATE_CACHE_KEY = 'rymtk:review-translations';
    const REVIEW_TRANSLATE_CACHE_LIMIT = 80;
    const REVIEW_TRANSLATE_CHUNK_SIZE = 1200;
    const REVIEW_TRANSLATE_TIMEOUT = 25000;
    let reviewTranslatorStarted = false;
    let reviewTranslatorObserver = null;
    let reviewTranslatorTimer = 0;
    let reviewTranslationCache = null;

    function normalizeReviewText(value) {
        return String(value || '')
            .replace(/\r\n?/g, '\n')
            .replace(/\u00a0/g, ' ')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n[ \t]+/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    function readReviewText(content) {
        if (!content) return '';
        let text = '';
        try {
            text = content.innerText || '';
        } catch {
            /* 页面未渲染时回退到 textContent。 */
        }
        if (!text.trim()) text = content.textContent || '';
        return normalizeReviewText(text);
    }

    function reviewTranslationKey(text) {
        let hash = 2166136261;
        for (let index = 0; index < text.length; index += 1) {
            hash ^= text.charCodeAt(index);
            hash = Math.imul(hash, 16777619);
        }
        return `${(hash >>> 0).toString(36)}:${text.length}`;
    }

    function getReviewTranslationCache() {
        if (reviewTranslationCache) return reviewTranslationCache;
        const raw = getJSON(REVIEW_TRANSLATE_CACHE_KEY, {});
        reviewTranslationCache = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        return reviewTranslationCache;
    }

    function readCachedReviewTranslation(text) {
        const entry = getReviewTranslationCache()[reviewTranslationKey(text)];
        return entry && typeof entry.t === 'string' ? entry.t : '';
    }

    function saveCachedReviewTranslation(text, translated) {
        const cache = getReviewTranslationCache();
        cache[reviewTranslationKey(text)] = { t: translated, at: Date.now() };
        const entries = Object.entries(cache)
            .filter(([, entry]) => entry && typeof entry.t === 'string')
            .sort((left, right) => (Number(right[1].at) || 0) - (Number(left[1].at) || 0));
        reviewTranslationCache = Object.fromEntries(entries.slice(0, REVIEW_TRANSLATE_CACHE_LIMIT));
        setJSON(REVIEW_TRANSLATE_CACHE_KEY, reviewTranslationCache);
    }

    function splitReviewTranslationChunks(text, limit = REVIEW_TRANSLATE_CHUNK_SIZE) {
        const chunks = [];
        let rest = text.trim();
        while (rest.length > limit) {
            const window = rest.slice(0, limit);
            let cut = -1;
            for (const separator of ['\n', '。', '！', '？', '；', '. ', '! ', '? ', '; ', ', ', '，']) {
                const index = window.lastIndexOf(separator);
                if (index >= 0) cut = Math.max(cut, index + separator.length);
            }
            if (cut < limit * 0.45) {
                const space = window.lastIndexOf(' ');
                cut = space >= limit * 0.45 ? space + 1 : limit;
            }
            chunks.push(rest.slice(0, cut).trim());
            rest = rest.slice(cut).trimStart();
        }
        if (rest) chunks.push(rest);
        return chunks.filter(Boolean);
    }

    async function translateReviewText(text, onProgress) {
        const chunks = splitReviewTranslationChunks(text);
        if (!chunks.length) throw new Error('empty review');
        const translated = [];
        for (let index = 0; index < chunks.length; index += 1) {
            if (onProgress) onProgress(index + 1, chunks.length);
            const params = new URLSearchParams({
                client: 'gtx',
                sl: 'auto',
                tl: 'zh-CN',
                dt: 't',
                ie: 'UTF-8',
                oe: 'UTF-8',
                q: chunks[index],
            });
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), REVIEW_TRANSLATE_TIMEOUT);
            let response;
            try {
                response = await fetch(REVIEW_TRANSLATE_URL, {
                    method: 'POST',
                    body: params,
                    signal: controller.signal,
                    credentials: 'omit',
                    referrerPolicy: 'no-referrer',
                });
            } finally {
                clearTimeout(timer);
            }
            if (!response.ok) {
                const error = new Error(`HTTP ${response.status}`);
                error.status = response.status;
                throw error;
            }
            const data = await response.json();
            const segments = Array.isArray(data?.[0]) ? data[0] : [];
            const part = segments
                .map((segment) => (Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : ''))
                .join('');
            if (!part.trim()) throw new Error('empty translation');
            translated.push(part.trim());
        }
        return translated.join('\n');
    }

    function reviewTranslationError(error) {
        if (error?.name === 'AbortError') return '翻译超时，请检查网络后点「重试」。';
        if (error?.status === 429) return '翻译请求过于频繁，请稍后再点「重试」。';
        return '翻译失败：请确认当前网络或代理可以访问 Google 翻译，然后点「重试」。';
    }

    function resolveReviewTarget(container) {
        if (container.matches('.review')) {
            const body = container.querySelector('.review_body');
            if (!body) return null;
            const description = body.querySelector('[itemprop="description"]');
            // 评论正文在 description 里；同一 review_body 里可能还有曲目评分列表的 rendered_text，必须避开。
            const content = description?.querySelector('.rendered_text')
                || [...body.querySelectorAll('.rendered_text')].find((node) =>
                    !node.closest('.track_rating_hide, .tracks, .tracklist_line'))
                || description;
            if (!content) return null;
            return {
                content,
                addButton(btn) {
                    const bar = element('div', '', 'rymtk-tr-bar');
                    bar.append(btn);
                    body.prepend(bar);
                },
                addBox(box) {
                    const wrapper = content.closest('[itemprop="description"]');
                    if (wrapper && body.contains(wrapper)) wrapper.before(box);
                    else content.before(box);
                },
            };
        }
        if (container.matches('.or_q_review')) {
            const content = container.querySelector('.rendered_text');
            if (!content) return null;
            return {
                content,
                addButton(btn) {
                    const bar = element('div', '', 'rymtk-tr-bar');
                    bar.append(btn);
                    container.prepend(bar);
                },
                addBox(box) {
                    if (content.parentElement === container) container.insertBefore(box, content);
                    else container.append(box);
                },
            };
        }
        if (container.matches('.page_feature_review')) {
            const body = container.querySelector('.page_review_feature_body');
            const content = body?.querySelector('.page_review_feature_body_inner .rendered_text')
                || body?.querySelector('.rendered_text');
            if (!body || !content) return null;
            return {
                content,
                addButton(btn) {
                    const author = container.querySelector('.page_review_feature_author');
                    if (author) {
                        btn.classList.add('rymtk-tr-btn-inline');
                        author.append(btn);
                    } else {
                        const bar = element('div', '', 'rymtk-tr-bar');
                        bar.append(btn);
                        body.before(bar);
                    }
                },
                addBox(box) {
                    body.before(box);
                },
            };
        }
        return null;
    }

    function mountReviewTranslator(container, target) {
        const btn = element('button', '译', 'rymtk-tr-btn');
        btn.type = 'button';
        btn.title = '翻译这条评论为中文';
        btn.setAttribute('aria-label', '翻译这条评论为中文');
        btn.setAttribute('aria-expanded', 'false');
        const box = element('div', '', 'rymtk-tr-box');
        box.hidden = true;
        box.lang = 'zh-CN';
        box.setAttribute('aria-live', 'polite');
        const label = element('div', '中文翻译 · Google', 'rymtk-tr-label');
        const output = element('div', '', 'rymtk-tr-text');
        box.append(label, output);
        target.addBox(box);
        target.addButton(btn);

        let status = 'idle';

        function setButton(text, title, options = {}) {
            btn.textContent = text;
            btn.title = title;
            btn.setAttribute('aria-label', title);
            btn.disabled = Boolean(options.disabled);
            btn.setAttribute('aria-busy', options.busy ? 'true' : 'false');
            btn.setAttribute('aria-expanded', options.expanded ? 'true' : 'false');
        }

        function showDone(translated, expanded) {
            box.classList.remove('rymtk-tr-loading', 'rymtk-tr-error');
            box.hidden = !expanded;
            output.textContent = translated;
            setButton(expanded ? '收起' : '译', expanded ? '收起中文翻译' : '显示中文翻译', { expanded });
        }

        btn.addEventListener('click', async (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (status === 'loading') return;
            if (status === 'done') {
                showDone(output.textContent, box.hidden);
                return;
            }
            const text = readReviewText(target.content);
            if (!text) return;
            const cached = readCachedReviewTranslation(text);
            if (cached) {
                status = 'done';
                showDone(cached, true);
                return;
            }
            status = 'loading';
            box.hidden = false;
            box.classList.remove('rymtk-tr-error');
            box.classList.add('rymtk-tr-loading');
            output.textContent = '翻译中…';
            setButton('译中…', '正在翻译', { disabled: true, busy: true, expanded: true });
            try {
                const translated = await translateReviewText(text, (index, total) => {
                    if (status !== 'loading' || !box.isConnected) return;
                    output.textContent = total > 1 ? `翻译中…（${index}/${total}）` : '翻译中…';
                });
                status = 'done';
                saveCachedReviewTranslation(text, translated);
                showDone(translated, true);
            } catch (error) {
                status = 'error';
                box.hidden = false;
                box.classList.remove('rymtk-tr-loading');
                box.classList.add('rymtk-tr-error');
                output.textContent = reviewTranslationError(error);
                setButton('重试', '重新翻译', { expanded: true });
            }
        });
    }

    function scanReviewTranslators() {
        const targets = [
            ...document.querySelectorAll('.review, .or_q_review, .page_feature_review'),
        ];
        for (const container of targets) {
            if (container.dataset.rymtkTrReady === '1') continue;
            if (container.closest('.rymtk-tr-box')) continue;
            const target = resolveReviewTarget(container);
            if (!target) continue;
            if (!readReviewText(target.content)) continue;
            container.dataset.rymtkTrReady = '1';
            mountReviewTranslator(container, target);
        }
    }

    function scheduleReviewTranslatorScan() {
        if (reviewTranslatorTimer) return;
        reviewTranslatorTimer = setTimeout(() => {
            reviewTranslatorTimer = 0;
            scanReviewTranslators();
        }, 180);
    }

    function initReviewTranslators() {
        if (reviewTranslatorStarted) return;
        reviewTranslatorStarted = true;
        scanReviewTranslators();
        scheduleReviewTranslatorScan();
        reviewTranslatorObserver = new MutationObserver((mutations) => {
            if (mutations.some((mutation) =>
                [...mutation.addedNodes].some((node) =>
                    node.nodeType === Node.ELEMENT_NODE
                    && !node.classList.contains('rymtk-tr-box')
                    && !node.classList.contains('rymtk-tr-bar')
                    && !node.classList.contains('rymtk-tr-btn')))) {
                scheduleReviewTranslatorScan();
            }
        });
        reviewTranslatorObserver.observe(document.body || document.documentElement, { childList: true, subtree: true });
    }

    // #endregion
    // #region 启动

    function mount() {
        addStyle();
        initReviewTranslators();
        lyricoCtx = readLyricoContext();
        // 去广告是全站功能，默认开启。
        document.body.classList.toggle('rymtk-noads', loadSettings().noAds !== false);
        // 只要页面上有成组的歌曲 / 专辑列表，或是歌手 / 专辑 / 歌曲单页，就挂载工具面板。
        const lyricoKind = detectLyricoPageKind();
        const isLyricoEntityPage = lyricoKind === 'artist' || lyricoKind === 'album' || lyricoKind === 'song';
        state.lists = detectLists();
        if (state.lists.length || IS_CHART_PAGE || isLyricoEntityPage || /^\/(?:release|album|song|artist)\//.test(location.pathname) || RYM_LIST_PAGE.test(location.pathname)) {
            if (!state.lists.length && IS_CHART_PAGE) {
                // 榜单条目可能稍后才渲染，先占位，稍后再扫。
                state.lists.push({ type: 'charts', selector: ITEM_SELECTOR, label: '榜单', display: '榜单', count: 0 });
            }
            startToolkit();
        } else {
            // 列表或页面主体可能是脚本注入后才渲染的，稍后再试一次。
            setTimeout(() => {
                state.lists = detectLists();
                const lateKind = detectLyricoPageKind();
                if (state.lists.length || lateKind === 'artist' || lateKind === 'album' || lateKind === 'song') {
                    startToolkit();
                }
            }, 2000);
        }
        observeAds();
        cleanupAds();
        setTimeout(cleanupAds, 1500);
        setTimeout(cleanupAds, 4000);
    }

    function startToolkit() {
        if (ui) return;
        activeList = state.lists[0] || null;
        mountUI();
        bindKeyboard();
        bindMenus();
        mountDetailSearch();
        bindPlatformFavouriteSync();
        syncMarqueeViewport();
        window.addEventListener('resize', syncMarqueeViewport, { passive: true });
        window.visualViewport?.addEventListener('resize', syncMarqueeViewport, { passive: true });
        window.visualViewport?.addEventListener('scroll', syncMarqueeViewport, { passive: true });
        reducedMotion.addEventListener('change', refreshMarquees);
        if (activeList) scan();
        observe();
        mobileChartLayout.addEventListener('change', scan);
        const matchActiveList = (found) => {
            if (!activeList) return found[0] || null;
            return (activeList.container && found.find((list) => list.container === activeList.container))
                || (activeList.type === 'charts' && found.find((list) => list.type === 'charts'))
                || found.find((list) => list.display === activeList.display)
                || found[state.lists.indexOf(activeList)]
                || found[0]
                || null;
        };
        const reconcileLists = (force) => {
            const found = detectLists();
            const stale = !activeList || (activeList.container && !activeList.container.isConnected);
            if (found.length && (force || found.length !== state.lists.length || stale)) {
                activeList = matchActiveList(found);
                state.lists = found;
                refreshListSelect();
                updateToolVisibility();
                scan();
            }
            cleanupAds();
        };
        setTimeout(() => reconcileLists(true), 1500);
        setTimeout(() => reconcileLists(false), 4000);
        setTimeout(cleanupAds, 8000);
    }

    const musicService = Object.keys(MUSIC_PROVIDERS).find((service) =>
        location.origin === new URL(MUSIC_PROVIDERS[service].endpoint).origin);
    const musicImport = location.hash.startsWith(MUSIC_IMPORT_HASH);
    const musicSyncFavourite = location.hash.startsWith(MUSIC_SYNC_FAV_HASH);
    const musicSearch = location.hash === MUSIC_SEARCH_HASH || location.hash.startsWith(`${MUSIC_SEARCH_HASH}=`);
    if (musicService && (location.origin + location.pathname !== MUSIC_PROVIDERS[musicService].endpoint
        || (!musicImport && !musicSyncFavourite && !musicSearch))) return;
    function startEmbeddedSearch() {
        if (!musicService || (!musicSearch && !musicSyncFavourite)) return;
        // 只在 RYM 顶层页面确认这是它创建的搜索框后才显示账号操作。
        function receive(event) {
            if (event.source !== window.parent || !rymOrigins.includes(event.origin) || event.data?.type !== 'rymtk-render') return;
            window.removeEventListener('message', receive);
            renderMusicSearchPage(musicService, event.origin, event.data.queries);
            window.parent.postMessage('rymtk-ready', event.origin);
        }
        window.addEventListener('message', receive);
        window.parent.postMessage('rymtk-init', '*');
    }
    const start = embedded ? startEmbeddedSearch : musicService ? () => (musicImport ? renderMusicImportPage(musicService) : renderMusicSearchPage(musicService)) : mount;
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });

    // #endregion
})();
