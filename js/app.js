/**
 * 文件名称：js/app.js
 * 文件作用：个人博客的全部交互逻辑。
 *
 * 主要功能：
 * 1. 把 config.js 中的资料安全地写入页面（只使用 textContent，不拼接 HTML）。
 * 2. 深浅色主题切换，并把选择保存在 localStorage。
 * 3. 移动端菜单、导航高亮、返回顶部、滚动入场。
 * 4. 文章分类筛选、关键词搜索、无结果状态。
 * 5. 文章阅读弹层：打开 / 关闭、Esc、焦点陷阱、深链接、复制链接。
 * 6. 复制邮箱 / 微信号；Clipboard API 不可用时回退到旧式复制方案。
 *
 * 兼容性：
 * - 全部使用 ES5 写法，可在 Windows 7 的 Chrome 109、Firefox 115 ESR 上运行。
 * - 所有外部数据都通过 textContent 写入，避免 XSS。
 * - 不发起任何网络请求，不依赖第三方库。
 */
(function (window, document) {
  'use strict';

  /* ======================================================================
     0. 启动前检查与基础工具
     ====================================================================== */

  // 如果配置文件没有正确加载，给出明确提示并停止执行，避免页面出现半截交互。
  if (!window.BLOG_CONFIG) {
    if (window.console && window.console.error) {
      window.console.error('[博客] 未找到 BLOG_CONFIG，请确认 js/config.js 已正确引入。');
    }
    return;
  }

  var config = window.BLOG_CONFIG;
  var profile = config.profile || {};
  var posts = Array.isArray(config.posts) ? config.posts.slice() : [];
  var socials = Array.isArray(config.socials) ? config.socials : [];

  // 页面运行状态集中管理，避免散落的全局变量。
  var state = {
    filter: 'all',
    query: '',
    activePost: null,
    lastFocused: null,
    toastTimer: null,
    toastWriteTimer: null,
    backToTopTimer: null,
    backToTopVisible: false,
    scrollTicking: false
  };

  // 常用 DOM 节点缓存；在 init 中赋值。
  var els = {};

  /**
   * 按 id 获取元素。
   * @param {string} id 元素 id
   * @returns {HTMLElement|null}
   */
  function byId(id) {
    return document.getElementById(id);
  }

  /**
   * 创建元素，可选地设置 class 与纯文本内容。
   * @param {string} tagName 标签名
   * @param {string} [className] class 名称
   * @param {string} [text] 文本内容（始终按纯文本处理）
   * @returns {HTMLElement}
   */
  function createElement(tagName, className, text) {
    var node = document.createElement(tagName);
    if (className) {
      node.className = className;
    }
    if (typeof text === 'string') {
      node.textContent = text;
    }
    return node;
  }

  /**
   * 绑定事件的小封装，统一使用冒泡阶段。
   * @param {EventTarget} target 目标
   * @param {string} type 事件名
   * @param {Function} handler 处理函数
   */
  function on(target, type, handler) {
    if (target) {
      target.addEventListener(type, handler, false);
    }
  }

  /**
   * NodeList 兼容遍历：不依赖 NodeList.prototype.forEach，兼容旧浏览器。
   * @param {NodeList|Array} list 节点集合
   * @param {Function} callback 回调
   */
  function eachNode(list, callback) {
    var i;
    for (i = 0; i < list.length; i += 1) {
      callback(list[i], i);
    }
  }

  /**
   * 向上查找最近的匹配祖先，等价于 Element.closest 的兼容实现。
   * @param {Element} start 起始节点
   * @param {string} selector CSS 选择器
   * @param {Element} [root] 查询边界
   * @returns {Element|null}
   */
  function closest(start, selector, root) {
    var node = start;
    var limit = root || document.body;

    while (node && node !== limit) {
      if (node.nodeType === 1 && matches(node, selector)) {
        return node;
      }
      node = node.parentNode;
    }

    // 边界元素自身也需要检查一次
    if (node && node.nodeType === 1 && matches(node, selector)) {
      return node;
    }
    return null;
  }

  /**
   * Element.matches 的兼容封装（覆盖旧版 WebKit 前缀）。
   * @param {Element} node 节点
   * @param {string} selector 选择器
   * @returns {boolean}
   */
  function matches(node, selector) {
    var fn = node.matches || node.msMatchesSelector || node.webkitMatchesSelector;
    return fn ? fn.call(node, selector) : false;
  }

  /**
   * 安全读取 localStorage，隐私模式或禁用存储时不会报错。
   * @param {string} key 键名
   * @returns {string|null}
   */
  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  /**
   * 安全写入 localStorage。
   * @param {string} key 键名
   * @param {string} value 值
   */
  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      // 存储不可用时静默降级：主题仍可在当前页面切换，只是刷新后不记忆。
    }
  }

  /**
   * 限制链接协议，避免配置被误改成 javascript: 等危险地址。
   * @param {string} href 原始链接
   * @returns {string} 安全链接或 # 
   */
  function sanitizeHref(href) {
    var value = String(href || '').trim();
    if (/^(https?:\/\/|mailto:)/i.test(value)) {
      return value;
    }
    return '#';
  }

  /**
   * 构造文章的深链接，方便分享。
   * @param {string} slug 文章标识
   * @returns {string}
   */
  function buildPostUrl(slug) {
    var base = window.location.href.split('#')[0];
    return base + '#post/' + encodeURIComponent(slug);
  }

  /* ======================================================================
     1. 资料绑定与联系渠道
     ====================================================================== */

  /**
   * 将个人资料写入带有 data-bind 属性的元素。
   * 只使用 textContent，因此即使配置内容包含特殊字符也不会被当成 HTML。
   */
  function applyProfile() {
    var map = {
      name: profile.name,
      englishName: profile.englishName,
      brand: profile.brand,
      brandEn: profile.brandEn,
      role: profile.role,
      availability: profile.availability,
      heroIntro: profile.heroIntro,
      location: profile.location,
      experience: profile.experience,
      currentFocus: profile.currentFocus
    };

    eachNode(document.querySelectorAll('[data-bind]'), function (node) {
      var key = node.getAttribute('data-bind');
      if (Object.prototype.hasOwnProperty.call(map, key) && map[key]) {
        node.textContent = map[key];
      }
    });

    // 同步浏览器标题和描述，便于收藏与分享。
    if (profile.brand && profile.name) {
      document.title = profile.brand + ' · ' + profile.name + '的个人博客';
    }

    var description = document.querySelector('meta[name="description"]');
    if (description) {
      description.setAttribute(
        'content',
        (profile.name || '我') + '的个人博客：' + (profile.role || '自我介绍') +
          '。这里记录技术笔记、生活随笔与一些长期思考。'
      );
    }
  }

  /**
   * 生成“联系”区的渠道列表。
   * 邮箱项会跟随 profile.email 自动同步，避免重复维护。
   */
  function renderChannels() {
    if (!els.channelList) {
      return;
    }

    // 清空占位内容
    while (els.channelList.firstChild) {
      els.channelList.removeChild(els.channelList.firstChild);
    }

    eachNode(socials, function (social) {
      var isEmail = social.id === 'email';
      var href = isEmail ? 'mailto:' + (profile.email || '') : sanitizeHref(social.href);
      var handle = isEmail ? (profile.email || social.handle || '') : (social.handle || '');
      var label = social.label || '联系方式';
      var initial = social.initial || label.charAt(0);
      var isExternal = !isEmail && social.external === true && /^https?:\/\//i.test(href);

      var item = document.createElement('li');
      var link = createElement('a', 'channel-link');
      link.href = href;

      if (isExternal) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label', label + '（在新窗口打开）');
      }

      var identity = createElement('span', 'channel-identity');
      var badge = createElement('span', 'channel-initial', initial);
      badge.setAttribute('aria-hidden', 'true');

      var text = createElement('span', 'channel-text');
      text.appendChild(createElement('span', 'channel-label', label));
      text.appendChild(createElement('span', 'channel-handle', handle));

      var arrow = createElement('span', 'channel-arrow', '↗');
      arrow.setAttribute('aria-hidden', 'true');

      identity.appendChild(badge);
      identity.appendChild(text);
      link.appendChild(identity);
      link.appendChild(arrow);
      item.appendChild(link);
      els.channelList.appendChild(item);
    });
  }

  /* ======================================================================
     2. 主题切换
     ====================================================================== */

  /**
   * 应用主题并同步按钮语义与浏览器主题色。
   * @param {string} theme 'light' 或 'dark'
   */
  function applyTheme(theme) {
    var isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');

    if (els.themeToggle) {
      els.themeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      els.themeToggle.setAttribute('aria-label', isDark ? '切换浅色模式' : '切换深色模式');
      els.themeToggle.setAttribute('title', isDark ? '切换浅色模式' : '切换深色模式');
    }

    if (els.themeColorMeta) {
      els.themeColorMeta.setAttribute('content', isDark ? '#0b1626' : '#f2f5fa');
    }
  }

  /**
   * 初始化主题：优先读取用户保存的选择，否则跟随系统偏好。
   */
  function initTheme() {
    var stored = storageGet('zh-yuan-blog-theme');
    var prefersDark = false;

    if (window.matchMedia) {
      prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    var initialTheme = stored === 'dark' || stored === 'light'
      ? stored
      : (prefersDark ? 'dark' : 'light');

    applyTheme(initialTheme);

    on(els.themeToggle, 'click', function () {
      var current = document.documentElement.getAttribute('data-theme');
      var next = current === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      storageSet('zh-yuan-blog-theme', next);
      showToast(next === 'dark' ? '已切换到深色模式' : '已切换到浅色模式');
    });
  }

  /* ======================================================================
     3. 移动端导航与导航高亮
     ====================================================================== */

  /**
   * 打开或关闭移动端导航。
   * @param {boolean} open 是否打开
   * @param {boolean} [focusFirst] 打开后是否把焦点移到第一个链接
   */
  function setMobileNav(open, focusFirst) {
    if (!els.siteHeader || !els.menuToggle) {
      return;
    }

    if (open) {
      els.siteHeader.classList.add('nav-open');
    } else {
      els.siteHeader.classList.remove('nav-open');
    }

    els.menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    els.menuToggle.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');

    if (open && focusFirst && els.navLinks.length) {
      window.setTimeout(function () {
        els.navLinks[0].focus();
      }, 30);
    }
  }

  /**
   * 初始化移动端菜单行为：按钮、链接、Esc、点击外部、窗口尺寸变化。
   */
  function initMobileNav() {
    on(els.menuToggle, 'click', function () {
      var isOpen = els.siteHeader.classList.contains('nav-open');
      setMobileNav(!isOpen, !isOpen);
    });

    eachNode(els.navLinks, function (link) {
      on(link, 'click', function () {
        setMobileNav(false, false);
      });
    });

    // 点击左上角品牌回到首页时，也顺便收起移动端菜单
    var brandLink = document.querySelector('.site-header .brand');
    on(brandLink, 'click', function () {
      setMobileNav(false, false);
    });

    on(document, 'click', function (event) {
      if (!els.siteHeader.classList.contains('nav-open')) {
        return;
      }
      if (!closest(event.target, '.site-header', document.body)) {
        setMobileNav(false, false);
      }
    });

    on(document, 'keydown', function (event) {
      var key = event.key || '';
      if ((key === 'Escape' || event.keyCode === 27) &&
          els.siteHeader.classList.contains('nav-open')) {
        setMobileNav(false, false);
        els.menuToggle.focus();
      }
    });

    on(window, 'resize', function () {
      if (window.innerWidth > 880) {
        setMobileNav(false, false);
      }
    });
  }

  /**
   * 根据滚动位置更新顶部导航的高亮项。
   */
  function updateActiveNav() {
    var currentId = 'home';
    var i;
    var section;
    // 以视口上方约 35% 处作为“当前阅读线”：
    // 比单纯用 scrollTop + 固定值更符合视觉感受，也能正确处理区块内的大段留白。
    var readingLine = Math.min(window.innerHeight * 0.35, 420);

    for (i = 0; i < els.sections.length; i += 1) {
      section = els.sections[i];
      if (section.getBoundingClientRect().top <= readingLine) {
        currentId = section.id;
      }
    }

    for (i = 0; i < els.navLinks.length; i += 1) {
      var link = els.navLinks[i];
      var isActive = link.getAttribute('data-nav') === currentId;
      if (isActive) {
        link.classList.add('is-active');
        link.setAttribute('aria-current', 'location');
      } else {
        link.classList.remove('is-active');
        link.removeAttribute('aria-current');
      }
    }
  }

  /**
   * 滚动相关的状态更新：头部背景、当前导航、返回顶部按钮。
   */
  function handleScroll() {
    var scrollTop = window.pageYOffset || document.documentElement.scrollTop || 0;

    if (els.siteHeader) {
      if (scrollTop > 24) {
        els.siteHeader.classList.add('is-scrolled');
      } else {
        els.siteHeader.classList.remove('is-scrolled');
      }
    }

    setBackToTop(scrollTop > 620);
    updateActiveNav();
  }

  /**
   * 使用 requestAnimationFrame 合并高频滚动事件，减少主线程压力。
   */
  function onScroll() {
    if (state.scrollTicking) {
      return;
    }
    state.scrollTicking = true;

    var raf = window.requestAnimationFrame || function (callback) {
      return window.setTimeout(callback, 16);
    };

    raf(function () {
      handleScroll();
      state.scrollTicking = false;
    });
  }

  /**
   * 显示或隐藏返回顶部按钮。
   * @param {boolean} show 是否显示
   */
  function setBackToTop(show) {
    if (!els.backToTop || state.backToTopVisible === show) {
      return;
    }

    state.backToTopVisible = show;
    window.clearTimeout(state.backToTopTimer);

    if (show) {
      els.backToTop.hidden = false;
      // 下一帧再加类名，保证 CSS 过渡能够生效。
      state.backToTopTimer = window.setTimeout(function () {
        if (state.backToTopVisible) {
          els.backToTop.classList.add('is-visible');
        }
      }, 20);
    } else {
      els.backToTop.classList.remove('is-visible');
      state.backToTopTimer = window.setTimeout(function () {
        if (!state.backToTopVisible) {
          els.backToTop.hidden = true;
        }
      }, 260);
    }
  }

  /**
   * 初始化滚动监听、返回顶部和“跳到内容”链接。
   */
  function initScroll() {
    on(window, 'scroll', onScroll, false);
    on(window, 'resize', onScroll, false);

    on(els.backToTop, 'click', function () {
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (error) {
        window.scrollTo(0, 0);
      }
      // 滚动后把焦点交还到页面顶部，方便键盘用户继续浏览。
      var brand = document.querySelector('.site-header .brand');
      if (brand) {
        brand.focus();
      }
    });

    handleScroll();
  }

  /* ======================================================================
     4. 滚动入场动画
     ====================================================================== */

  /**
   * 给带 data-reveal 的元素添加进入视口后的动画。
   * 如果不支持 IntersectionObserver，则直接全部显示，保证内容永不丢失。
   */
  function initReveal() {
    var revealNodes = document.querySelectorAll('[data-reveal]');

    if (!('IntersectionObserver' in window)) {
      eachNode(revealNodes, function (node) {
        node.classList.add('is-revealed');
      });
      return;
    }

    var observer = new IntersectionObserver(function (entries) {
      eachNode(entries, function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      });
    }, {
      threshold: 0.12,
      rootMargin: '0px 0px -40px 0px'
    });

    eachNode(revealNodes, function (node) {
      observer.observe(node);
    });
  }

  /* ======================================================================
     5. 文章列表：筛选、搜索与生成卡片
     ====================================================================== */

  /**
   * 根据当前状态筛选文章。
   * @returns {Array} 符合条件的文章数组
   */
  function getFilteredPosts() {
    var query = state.query.toLowerCase();

    return posts.filter(function (post) {
      var categoryMatch = state.filter === 'all' || post.category === state.filter;
      if (!categoryMatch) {
        return false;
      }
      if (!query) {
        return true;
      }

      var searchable = [
        post.title || '',
        post.summary || '',
        post.category || '',
        (post.tags || []).join(' ')
      ].join(' ').toLowerCase();

      return searchable.indexOf(query) !== -1;
    });
  }

  /**
   * 生成一张文章卡片。
   * @param {Object} post 文章对象
   * @returns {HTMLElement}
   */
  function buildPostCard(post) {
    var card = createElement('article', 'post-card');
    var link = createElement('a', 'post-card__link');
    link.href = '#post/' + post.slug;
    link.setAttribute('data-post-id', post.slug);
    link.setAttribute('aria-label', '阅读文章：' + post.title);

    // 顶部：分类 + 日期
    var top = createElement('div', 'post-card__top');
    var category = createElement('span', 'post-category', post.category);
    category.setAttribute('data-category', post.category);
    var time = createElement('time', 'post-date', post.dateLabel);
    time.setAttribute('datetime', post.date || '');
    top.appendChild(category);
    top.appendChild(time);

    // 标题与摘要
    var title = createElement('h3', '', post.title);
    var summary = createElement('p', 'post-summary', post.summary);

    // 标签
    var tags = createElement('ul', 'post-card__tags');
    tags.setAttribute('aria-label', '文章标签');
    eachNode(post.tags || [], function (tag) {
      tags.appendChild(createElement('li', '', tag));
    });

    // 底部：阅读时长 + 箭头
    var foot = createElement('div', 'post-card__foot');
    foot.appendChild(createElement('span', '', '阅读约 ' + post.readTime));
    var arrow = createElement('span', 'post-arrow', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    foot.appendChild(arrow);

    link.appendChild(top);
    link.appendChild(title);
    link.appendChild(summary);
    link.appendChild(tags);
    link.appendChild(foot);
    card.appendChild(link);

    return card;
  }

  /**
   * 生成“没有找到文章”的空状态。
   * @returns {HTMLElement}
   */
  function buildEmptyState() {
    var wrap = createElement('div', 'empty-state');
    var title = createElement('h3', '', '没有找到匹配的文章');
    var description = createElement('p', '', '换一个关键词，或者清除筛选条件看看全部内容。');
    var reset = createElement('button', 'button button--ghost button--small', '清除筛选条件');
    reset.type = 'button';

    on(reset, 'click', function () {
      resetFilters();
    });

    wrap.appendChild(title);
    wrap.appendChild(description);
    wrap.appendChild(reset);
    return wrap;
  }

  /**
   * 重新渲染文章列表和结果计数。
   */
  function renderPosts() {
    if (!els.postList) {
      return;
    }

    var filtered = getFilteredPosts();

    // 安全清空容器
    while (els.postList.firstChild) {
      els.postList.removeChild(els.postList.firstChild);
    }

    if (filtered.length === 0) {
      els.postList.appendChild(buildEmptyState());
    } else {
      eachNode(filtered, function (post) {
        els.postList.appendChild(buildPostCard(post));
      });
    }

    if (els.resultCount) {
      var message;
      if (state.query && state.filter !== 'all') {
        message = '筛选“' + state.filter + '”，搜索“' + state.query + '”，找到 ' +
          filtered.length + ' 篇 / 共 ' + posts.length + ' 篇';
      } else if (state.query) {
        message = '搜索“' + state.query + '”，找到 ' + filtered.length +
          ' 篇 / 共 ' + posts.length + ' 篇';
      } else if (state.filter !== 'all') {
        message = '分类“' + state.filter + '”，找到 ' + filtered.length +
          ' 篇 / 共 ' + posts.length + ' 篇';
      } else {
        message = '共 ' + posts.length + ' 篇文章，按发布时间从新到旧排列';
      }
      els.resultCount.textContent = message;
    }

    if (els.searchClear) {
      els.searchClear.hidden = !state.query;
    }
  }

  /**
   * 清除所有筛选条件，恢复到全部文章。
   */
  function resetFilters() {
    state.filter = 'all';
    state.query = '';

    if (els.searchInput) {
      els.searchInput.value = '';
    }

    eachNode(els.filterButtons, function (button) {
      var active = button.getAttribute('data-filter') === 'all';
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    renderPosts();
  }

  /**
   * 初始化分类筛选与搜索。
   */
  function initPostControls() {
    eachNode(els.filterButtons, function (button) {
      on(button, 'click', function () {
        var nextFilter = button.getAttribute('data-filter') || 'all';
        state.filter = nextFilter;

        eachNode(els.filterButtons, function (item) {
          var active = item === button;
          item.classList.toggle('is-active', active);
          item.setAttribute('aria-pressed', active ? 'true' : 'false');
        });

        renderPosts();
      });
    });

    if (els.searchInput) {
      els.searchInput.setAttribute('maxlength', '60');
      on(els.searchInput, 'input', function () {
        state.query = els.searchInput.value.trim();
        renderPosts();
      });

      on(els.searchInput, 'keydown', function (event) {
        var key = event.key || '';
        if (key === 'Escape' || event.keyCode === 27) {
          els.searchInput.value = '';
          state.query = '';
          renderPosts();
          els.searchInput.focus();
        }
      });
    }

    on(els.searchClear, 'click', function () {
      if (els.searchInput) {
        els.searchInput.value = '';
        els.searchInput.focus();
      }
      state.query = '';
      renderPosts();
    });

    // 使用事件委托处理动态生成的卡片，避免给每个链接重复绑定事件。
    on(els.postList, 'click', function (event) {
      var link = closest(event.target, '[data-post-id]', els.postList);
      if (!link) {
        return;
      }
      event.preventDefault();
      openPost(link.getAttribute('data-post-id'), link);
    });
  }

  /* ======================================================================
     6. 文章阅读弹层
     ====================================================================== */

  /**
   * 根据 slug 查找文章。
   * @param {string} slug 文章标识
   * @returns {Object|null}
   */
  function findPost(slug) {
    var found = null;
    eachNode(posts, function (post) {
      if (post.slug === slug) {
        found = post;
      }
    });
    return found;
  }

  /**
   * 构建文章正文区块。
   * 支持 p / h3 / quote / list / image 五种结构；全部使用 textContent，杜绝 HTML 注入。
   * @param {Array} blocks 区块数组
   * @returns {DocumentFragment}
   */
  function buildArticleBody(blocks) {
    var fragment = document.createDocumentFragment();

    eachNode(blocks || [], function (block) {
      if (!block || !block.type) {
        return;
      }

      if (block.type === 'p') {
        fragment.appendChild(createElement('p', '', block.text || ''));
      } else if (block.type === 'h3') {
        fragment.appendChild(createElement('h3', '', block.text || ''));
      } else if (block.type === 'quote') {
        fragment.appendChild(createElement('blockquote', '', block.text || ''));
      } else if (block.type === 'list') {
        var list = createElement('ul', '');
        eachNode(block.items || [], function (item) {
          list.appendChild(createElement('li', '', item));
        });
        fragment.appendChild(list);
      } else if (block.type === 'image') {
        var figure = createElement('figure', 'article-figure');
        var image = createElement('img', 'article-figure__image');
        image.src = block.src || '';
        image.alt = block.alt || '';
        image.loading = 'lazy';
        image.decoding = 'async';
        if (block.width) {
          image.width = block.width;
        }
        if (block.height) {
          image.height = block.height;
        }
        figure.appendChild(image);

        if (block.caption) {
          figure.appendChild(createElement('figcaption', 'article-figure__caption', block.caption));
        }
        fragment.appendChild(figure);
      }
    });

    return fragment;
  }

  /**
   * 把文章内容填入弹层，但先不显示。
   * @param {Object} post 文章对象
   */
  function populateModal(post) {
    els.modalCategory.textContent = post.category || '';
    els.modalTitle.textContent = post.title || '';

    // 元信息：日期、阅读时长、作者
    while (els.modalMeta.firstChild) {
      els.modalMeta.removeChild(els.modalMeta.firstChild);
    }
    var time = createElement('time', '', post.dateLabel || '');
    time.setAttribute('datetime', post.date || '');
    els.modalMeta.appendChild(time);
    els.modalMeta.appendChild(createElement('span', '', '阅读约 ' + (post.readTime || '几分钟')));
    els.modalMeta.appendChild(createElement('span', '', '作者：' + (profile.name || '我')));

    // 标签
    while (els.modalTags.firstChild) {
      els.modalTags.removeChild(els.modalTags.firstChild);
    }
    eachNode(post.tags || [], function (tag) {
      els.modalTags.appendChild(createElement('li', '', '#' + tag));
    });

    // 正文
    while (els.modalBody.firstChild) {
      els.modalBody.removeChild(els.modalBody.firstChild);
    }
    els.modalBody.appendChild(buildArticleBody(post.body));
  }

  /**
   * 打开文章弹层。
   * @param {string} slug 文章标识
   * @param {HTMLElement} [trigger] 触发打开的元素，用于关闭后恢复焦点
   */
  function openPost(slug, trigger) {
    var post = findPost(slug);
    if (!post || !els.modal) {
      return;
    }

    state.activePost = post;
    // 优先回到触发元素；从分享链接直接进入时，回到页面品牌链接，避免焦点丢失。
    state.lastFocused = trigger ||
      (document.activeElement && document.activeElement !== document.body
        ? document.activeElement
        : document.querySelector('.site-header .brand'));

    populateModal(post);
    els.modal.hidden = false;
    document.body.classList.add('is-locked');

    // 弹层打开后从顶部开始阅读
    els.modalScroll.scrollTop = 0;

    // 更新地址栏，支持复制分享；replaceState 不会新增历史记录。
    try {
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', '#post/' + encodeURIComponent(slug));
      } else {
        window.location.hash = 'post/' + encodeURIComponent(slug);
      }
    } catch (error) {
      // 某些 file:// 环境会限制 History API，降级为直接修改 hash，仍可分享文章。
      try {
        window.location.hash = 'post/' + encodeURIComponent(slug);
      } catch (hashError) {
        // 极端旧环境下连 hash 也不能写，静默忽略，不影响阅读。
      }
    }

    document.title = (post.title || '文章') + ' · ' + (profile.brand || '博客');

    // 延迟聚焦关闭按钮，确保读屏软件能识别弹层出现。
    window.setTimeout(function () {
      if (els.modalClose) {
        els.modalClose.focus();
      }
    }, 40);
  }

  /**
   * 关闭文章弹层，并恢复焦点与页面标题。
   * @param {boolean} [keepHash] 是否保留地址栏 hash（用于内部清理）
   */
  function closeModal(keepHash) {
    if (!els.modal || els.modal.hidden) {
      return;
    }

    els.modal.hidden = true;
    document.body.classList.remove('is-locked');
    state.activePost = null;

    if (!keepHash) {
      try {
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } else {
          window.location.hash = '';
        }
      } catch (error) {
        // 与打开时相同：历史 API 不可用时退化为清空 hash。
        try {
          window.location.hash = '';
        } catch (hashError) {
          // 忽略，不影响关闭弹层。
        }
      }
    }

    document.title = profile.brand && profile.name
      ? profile.brand + ' · ' + profile.name + '的个人博客'
      : '个人博客';

    if (state.lastFocused && typeof state.lastFocused.focus === 'function') {
      state.lastFocused.focus();
    }
    state.lastFocused = null;
  }

  /**
   * 获取弹层内当前可见的可聚焦元素，用于实现 Tab 焦点陷阱。
   * @returns {Array}
   */
  function getFocusableElements() {
    var selector = 'a[href], button:not([disabled]), input:not([disabled]), ' +
      'textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    var nodes = els.modalDialog.querySelectorAll(selector);
    var result = [];

    eachNode(nodes, function (node) {
      // 只收集真正占据布局的元素
      if (node.offsetWidth > 0 || node.offsetHeight > 0 || node.getClientRects().length > 0) {
        result.push(node);
      }
    });

    return result;
  }

  /**
   * 初始化弹层关闭、Esc 和焦点陷阱。
   */
  function initModal() {
    // 关闭按钮与背景遮罩都带 data-close-modal
    eachNode(document.querySelectorAll('[data-close-modal]'), function (node) {
      on(node, 'click', function () {
        closeModal(false);
      });
    });

    on(document, 'keydown', function (event) {
      if (!els.modal || els.modal.hidden) {
        return;
      }

      var key = event.key || '';
      var isEsc = key === 'Escape' || event.keyCode === 27;
      var isTab = key === 'Tab' || event.keyCode === 9;

      if (isEsc) {
        event.preventDefault();
        closeModal(false);
        return;
      }

      if (!isTab) {
        return;
      }

      var focusable = getFocusableElements();
      if (!focusable.length) {
        event.preventDefault();
        els.modalDialog.focus();
        return;
      }

      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      var active = document.activeElement;

      if (event.shiftKey && (active === first || active === els.modalDialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    });

    // 复制当前文章链接
    on(els.copyArticleLink, 'click', function () {
      if (!state.activePost) {
        return;
      }
      copyText(buildPostUrl(state.activePost.slug), '文章链接已复制，可以直接分享');
    });

    // 支持从分享链接直接打开对应文章，例如 index.html#post/why-i-still-write
    var hashMatch = /^#post\/([A-Za-z0-9_-]+)$/.exec(window.location.hash || '');
    if (hashMatch) {
      var slug = decodeURIComponent(hashMatch[1]);
      if (findPost(slug)) {
        openPost(slug, null);
      }
    }
  }

  /* ======================================================================
     7. 复制功能与操作提示
     ====================================================================== */

  /**
   * 显示一条短暂的操作提示。
   * @param {string} message 提示文本
   */
  function showToast(message) {
    if (!els.toast) {
      return;
    }

    window.clearTimeout(state.toastTimer);
    window.clearTimeout(state.toastWriteTimer);

    // 先清空再写入，确保连续复制相同内容时读屏软件也会再次播报。
    els.toast.textContent = '';
    state.toastWriteTimer = window.setTimeout(function () {
      els.toast.textContent = message;
      els.toast.classList.add('is-visible');
    }, 20);

    state.toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, 2400);
  }

  /**
   * 旧式复制回退方案：创建屏幕外文本域，选中后执行 execCommand('copy')。
   * 仅在 Clipboard API 不可用（例如部分 file:// 场景）时调用。
   * @param {string} text 要复制的文本
   * @param {string} successMessage 成功提示
   */
  function legacyCopy(text, successMessage) {
    var helper = createElement('textarea', 'copy-helper');
    var copied = false;

    helper.value = text;
    helper.setAttribute('readonly', 'readonly');
    helper.setAttribute('aria-hidden', 'true');
    helper.setAttribute('tabindex', '-1');
    document.body.appendChild(helper);

    try {
      helper.focus();
      helper.select();
      helper.setSelectionRange(0, helper.value.length);
      copied = document.execCommand('copy');
    } catch (error) {
      copied = false;
    }

    document.body.removeChild(helper);

    if (copied) {
      showToast(successMessage);
    } else {
      showToast('复制失败，请手动选择：' + text);
    }
  }

  /**
   * 复制文本：优先使用现代 Clipboard API，失败时自动回退。
   * @param {string} text 要复制的文本
   * @param {string} successMessage 成功提示
   */
  function copyText(text, successMessage) {
    var value = String(text || '');
    if (!value) {
      showToast('没有可复制的内容');
      return;
    }

    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(value).then(function () {
        showToast(successMessage);
      }, function () {
        legacyCopy(value, successMessage);
      });
      return;
    }

    legacyCopy(value, successMessage);
  }

  /**
   * 初始化所有带 data-copy 的按钮（邮箱、微信号）。
   */
  function initCopyButtons() {
    on(document, 'click', function (event) {
      var button = closest(event.target, '[data-copy]', document.body);
      if (!button) {
        return;
      }

      var kind = button.getAttribute('data-copy');
      var value = '';
      var message = '';

      if (kind === 'email') {
        value = profile.email || '';
        message = '邮箱已复制：' + value;
      } else if (kind === 'wechat') {
        value = profile.wechat || '';
        message = '微信号已复制：' + value;
      } else {
        return;
      }

      copyText(value, message);
    });
  }

  /* ======================================================================
     8. 初始化入口
     ====================================================================== */

  /**
   * 缓存 DOM 节点并启动所有模块。
   */
  function init() {
    // 标记 JS 可用，滚动入场样式才会生效；无 JS 时内容始终可见。
    document.documentElement.className += (document.documentElement.className ? ' ' : '') + 'js';

    els.siteHeader = byId('site-header');
    els.menuToggle = byId('menu-toggle');
    els.themeToggle = byId('theme-toggle');
    els.themeColorMeta = byId('theme-color-meta');
    els.navLinks = document.querySelectorAll('.nav-link');
    els.sections = document.querySelectorAll('main section[id]');
    els.backToTop = byId('back-to-top');
    els.postList = byId('post-list');
    els.resultCount = byId('result-count');
    els.searchInput = byId('post-search');
    els.searchClear = byId('search-clear');
    els.filterButtons = document.querySelectorAll('.filter-button');
    els.channelList = byId('contact-channels');
    els.modal = byId('article-modal');
    els.modalDialog = byId('modal-dialog');
    els.modalClose = byId('modal-close');
    els.modalCategory = byId('modal-category');
    els.modalTitle = byId('modal-title');
    els.modalMeta = byId('modal-meta');
    els.modalTags = byId('modal-tags');
    els.modalBody = byId('modal-body');
    els.modalScroll = document.querySelector('#article-modal .modal-scroll');
    els.copyArticleLink = byId('copy-article-link');
    els.toast = byId('toast');

    applyProfile();
    renderChannels();
    initTheme();
    initMobileNav();
    initScroll();
    initModal();
    initPostControls();
    renderPosts();
    initCopyButtons();
    initReveal();

    // 年份自动更新，避免页脚写死时间
    var yearNode = byId('current-year');
    if (yearNode) {
      yearNode.textContent = String(new Date().getFullYear());
    }

    // 文章总数展示为两位数，例如 06
    var totalNode = byId('post-total-number');
    if (totalNode) {
      var total = posts.length < 10 ? '0' + posts.length : String(posts.length);
      totalNode.textContent = total;
    }
  }

  /**
   * DOM 就绪后启动；脚本位于 body 末尾，正常情况下会立即执行。
   */
  function boot() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init, false);
    } else {
      init();
    }
  }

  boot();
})(window, document);
