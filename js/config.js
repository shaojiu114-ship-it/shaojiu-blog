/**
 * 文件名称：js/config.js
 * 文件作用：集中存放个人资料、联系方式与全部文章数据。
 *
 * 使用说明：
 * 1. 想换成自己的博客，只需要修改本文件；一般无需改动 index.html 和 app.js。
 * 2. 邮箱、微信号、社交链接目前是示例值，请务必替换成真实信息。
 * 3. 文章正文使用结构化数据（段落 / 小标题 / 引用 / 列表），不存放 HTML 字符串，
 *    这样可以从根源上避免把不可信内容当作 HTML 执行，降低 XSS 风险。
 * 4. 本文件使用 ES5 语法，Windows 7 上的 Chrome 109 / Firefox 115 ESR 均可直接运行。
 */
(function (window) {
  'use strict';

  var BLOG_CONFIG = {
    /* -------------------- 个人资料 -------------------- */
    profile: {
      name: 'shaojiu',
      englishName: 'SHAO JIU',
      brand: 'shaojiu notes',
      brandEn: 'SHAOJIU· NOTES',
      role: '一个普通的人',
      availability: 'welcome！',
      heroIntro: '欢迎访问我的博客',
      location: 'CHINA · UTC+8',
      experience: '普通学生一个。。。',
      currentFocus: '以后再说吧',
      email: 'shaojiu114@gmail.com', // TODO: 换成你的真实邮箱
    },

    /* -------------------- 社交渠道 --------------------
       这些链接会显示在“联系”区；external 为 true 时会在新窗口安全打开。
       请把 href 换成你自己的主页，避免误指向他人账号。 */
    socials: [
      {
        id: 'email',
        label: '电子邮箱',
        handle: 'shaojiu114@gmail.com',
        href: 'mailto:shaojiu114@gmail.com',
        initial: '@',
        external: false
      },
      {
        id: 'bilibili',
        label: '哔哩哔哩',
        handle: 'UID 3747577824544772',
        href: 'https://space.bilibili.com/zh-Hans/3747577824544772?spm_id_from=333.1007.0.0',
        initial: 'B',
        external: true
      },
      {
        id: 'github',
        label: 'GitHub',
        handle: '@shaojiu114-ship-it',
        href: 'https://github.com/shaojiu114-ship-it',
        initial: 'GH',
        external: true
      },
      {
        id: 'facebook',
        label: 'Facebook',
        handle: '个人主页',
        href: 'https://www.facebook.com/profile.php?id=61592327235891',
        initial: 'FB',
        external: true
      }
    ],

    /* -------------------- 文章数据 --------------------
       字段说明：
       - slug：文章唯一标识，会出现在地址栏 #post/slug 中，用于复制与直达。
       - category：必须是“技术”“生活”“思考”之一，才能被对应筛选按钮命中。
       - date：ISO 日期，用于 datetime 属性；dateLabel：页面展示日期。
       - readTime：预计阅读时间。
       - summary：列表摘要；tags：标签数组。
       - body：正文区块数组，支持 p / h3 / quote / list 四种类型。 */
    posts: [
      {
        slug: 'jiuxi-hiking',
        category: '生活',
        date: '2026-09-08',
        dateLabel: '2026.09.08',
        readTime: '4 分钟',
        title: '周末徒步：九溪十八涧的雨后',
        summary: '一场没有目的地的散步，治好了我一周的屏幕疲劳。',
        tags: ['徒步', '自然', '周末'],
        body: [
          { type: 'p', text: '周六早上刚下过雨，临时决定去九溪走走。没有做攻略，也没有设目标，只带了一瓶水和一把伞。从公交站下车后，沿着溪水慢慢往里走，路边的茶叶被雨水洗得发亮。' },
          { type: 'p', text: '工作日里，我大部分时间都在和抽象的东西打交道：需求、指标、组件、文档。走进山里之后，注意力会自然落到很具体的事物上——石头上滑不滑、前面那棵树是什么品种、水声从哪个方向传来。这种切换本身就是休息。' },
          { type: 'quote', text: '山不会帮你解决问题，但它会让问题暂时变得没那么大。' },
          { type: 'p', text: '走到一半开始下雨，伞面被敲得噼里啪啦。本来想折返，后来索性找了块石头坐下，听了一会儿雨。溪水涨起来，颜色从清亮变成浅黄，几只鸟从对岸飞过去。那一刻突然觉得，一周里那些反复纠结的事情，其实也没有那么紧急。' },
          { type: 'h3', text: '一些实用的小记录' },
          { type: 'list', items: [
            '雨后石阶很滑，鞋子要选抓地力好的，别穿新鞋。',
            '九溪入口和溪中溪附近有补给点，不用背太多水。',
            '工作日人少，周末建议上午早点到，下午返程更从容。',
            '无痕徒步：垃圾带走，不摘茶叶，不惊扰小动物。'
          ] },
          { type: 'p', text: '回城的公交上，鞋还是湿的，小腿也有点酸。但周一打开电脑时，我发现自己比想象中更有耐心。可能这就是徒步的意义：不是为了征服哪座山，而是给大脑换一种频率。' }
        ]
      }
    ]
  };

  // 暴露到全局，供 app.js 读取；不使用模块打包工具，保证双击即可运行
  window.BLOG_CONFIG = BLOG_CONFIG;
})(window);
