// 后台主页面：常量、页面状态、通用格式化与请求函数
// （从 index.html 原样搬出，逻辑未改；文件长度规则见仓库根目录 AGENTS.md）

      'use strict';

      /* ================= 常量与辅助函数 ================= */
      export const LANG_ORDER = ['en', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'ar'];
      export const LANG_SHORT = { en: '英', zh: '中', es: '西', fr: '法', de: '德', pt: '葡', ru: '俄', ar: '阿' };
      export const LANG_NAME = {
        en: '英文', zh: '中文', es: '西班牙语', fr: '法语',
        de: '德语', pt: '葡萄牙语', ru: '俄语', ar: '阿拉伯语'
      };
      const COUNTRY_NAMES = {
        US: '美国', DE: '德国', GB: '英国', AU: '澳大利亚', CA: '加拿大',
        CN: '中国', FR: '法国', NL: '荷兰', BE: '比利时', AE: '阿联酋',
        RU: '俄罗斯', NZ: '新西兰', SG: '新加坡', JP: '日本', KR: '韩国',
        IN: '印度', BR: '巴西', AR: '阿根廷', MX: '墨西哥', ZA: '南非',
        SA: '沙特', IT: '意大利', ES: '西班牙', PL: '波兰', SE: '瑞典',
        NO: '挪威', HK: '中国香港', TW: '中国台湾', TR: '土耳其', VN: '越南',
        TH: '泰国', MY: '马来西亚', ID: '印度尼西亚', PH: '菲律宾', CO: '哥伦比亚',
        CL: '智利', PE: '秘鲁', EG: '埃及', MA: '摩洛哥', QA: '卡塔尔',
        KW: '科威特', OM: '阿曼', IE: '爱尔兰', CH: '瑞士', AT: '奥地利',
        PT: '葡萄牙', CZ: '捷克', RO: '罗马尼亚', UA: '乌克兰', KZ: '哈萨克斯坦',
        UZ: '乌兹别克斯坦', PK: '巴基斯坦', BD: '孟加拉国', IQ: '伊拉克',
        XX: '未知地区'
      };
      export const CHANNEL_LABELS = {
        podcast: '播客',
        geo_ai: 'AI 搜索',
        social: '社交媒体',
        search: '搜索引擎',
        referral: '其他网站',
        direct: '直接打开网址'
      };
      export const ACTION_LABELS = {
        click_whatsapp: '点击 WhatsApp 咨询',
        click_email: '点击发邮件',
        copy_email: '复制企业邮箱',
        click_phone: '点击拨打电话',
        form_start: '开始填写询价表',
        click_social: '点击社媒主页'
      };
      const PAGE_NAMES = {
        '/': '首页',
        '/index': '首页',
        '/About': '关于我们',
        '/Project': '产品总览',
        '/Blog': '博客列表',
        '/Contact': '联系我们',
        '/Privacy': '隐私政策',
        '/FR-Workwear': '阻燃与防静电服',
        '/hi-vis-vests': '安全背心',
        '/hi-vis-sweatshirts-hoodies': '反光卫衣和连帽衫',
        '/hi-vis-jackets': '安全夹克',
        '/hi-vis-rainwear': '反光雨衣',
        '/hi-vis-work-suits': '反光工装套装',
        '/hi-vis-polo-t-shirts': '反光 Polo 和 T 恤',
        '/casual-workwear': '休闲工装',
        '/classic-hi-vis-safety-vest': '经典安全背心',
        '/hi-vis-surveyor-vest': '测绘安全背心',
        '/two-tone-hi-vis-vest': '双色安全背心',
        '/hi-vis-breakaway-vest': '防撕裂安全背心',
        '/hi-vis-adjustable-vest': '可调节安全背心',
        '/hi-vis-value-vest': '经济型安全背心',
        '/two-tone-hi-vis-hoodie': '双色反光连帽衫',
        '/hi-vis-crew-neck-sweatshirt': '圆领反光卫衣',
        '/hi-vis-quarter-zip-fleece': '半拉链反光抓绒衣',
        '/hi-vis-bomber-jacket': '反光飞行员夹克',
        '/hi-vis-insulated-jacket': '反光棉服夹克',
        '/hi-vis-rain-jacket': '反光雨衣夹克',
        '/hi-vis-rain-suit': '反光雨衣套装',
        '/hi-vis-work-suit': '反光工装套装',
        '/hi-vis-polo-shirt': '反光 Polo 衫',
        '/hi-vis-t-shirt': '反光 T 恤',
        '/camo-raglan-work-tee': '迷彩插肩工作 T 恤',
        '/hi-vis-plaid-work-shirt': '反光格子工作衬衫',
        '/denim-reflective-work-shirt': '反光牛仔工装衬衫',
        '/khaki-twill-work-shirt': '卡其斜纹工作衬衫',
        '/canvas-work-jacket': '帆布工作夹克',
        '/hooded-canvas-work-jacket': '连帽帆布工作夹克',
        '/canvas-chore-coat': '帆布工装外套'
      };

      export const state = {
        page: 'home',
        days: 30,
        filterBots: true,
        dataMode: 'basic',
        advTab: 'buyers',
        visitorFilter: 'external',
        analytics: null,
        seo: null,
        inquiriesAll: [],
        inqStatusFilter: 'new',
        inqQuery: '',
        inqSelectedId: null,
        postsRaw: [],
        subscribers: []
      };

      export function esc(s) {
        const d = document.createElement('div');
        d.textContent = s == null ? '' : String(s);
        return d.innerHTML;
      }

      export function numFmt(n) {
        return Number(n || 0).toLocaleString('zh-CN');
      }

      export function countryText(code) {
        const c = String(code || '').toUpperCase();
        if (!c || c === 'XX') return '未知地区';
        return COUNTRY_NAMES[c] || c;
      }

      export function friendlySourceName(raw) {
        const s = String(raw || '').trim();
        if (!s || s.includes('Direct') || s.includes('直接访问')) return '直接打开网址';
        return s.replace(/\s*\(Direct\)/i, '').trim();
      }

      export function friendlyPageName(rawPath) {
        if (!rawPath) return '官网页面';
        let p = String(rawPath).split('?')[0].replace(/\.html$/i, '') || '/';
        let langSfx = '';
        const blogMatch = p.match(/^\/(?:(zh|es|fr|de|pt|ru|ar)\/)?blog\/(.+)$/i);
        if (blogMatch) {
          const lg = blogMatch[1];
          const slug = blogMatch[2];
          return (lg ? LANG_NAME[lg] + '博客：' : '博客：') + slug.replace(/-/g, ' ');
        }
        const m = p.match(/^(.+)-(zh|es|fr|de|pt|ru|ar)$/i);
        if (m) {
          p = m[1];
          langSfx = '（' + (LANG_NAME[m[2].toLowerCase()] || m[2]) + '）';
        }
        const base = PAGE_NAMES[p] || PAGE_NAMES[p.replace(/\/$/, '')] || p;
        return base + langSfx;
      }

      export function fmtMonthDay(dayStr) {
        if (!dayStr) return '';
        const parts = String(dayStr).split('-');
        if (parts.length !== 3) return dayStr;
        return `${Number(parts[1])} 月 ${Number(parts[2])} 日`;
      }

      export function fmtTimeShort(iso) {
        if (!iso) return '';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return iso;
        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
          return `今天 ${hm}`;
        }
        const yest = new Date(now.getTime() - 86400000);
        if (d.getFullYear() === yest.getFullYear() && d.getMonth() === yest.getMonth() && d.getDate() === yest.getDate()) {
          return `昨天 ${hm}`;
        }
        return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${hm}`;
      }

      export function fmtRelative(iso) {
        if (!iso) return '';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        const mins = Math.max(1, Math.floor((Date.now() - d.getTime()) / 60000));
        if (mins < 60) return `${mins} 分钟前`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs} 小时前`;
        const days = Math.floor(hrs / 24);
        if (days < 7) return `${days} 天前`;
        return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
      }

      export function fmtDateFull(iso) {
        if (!iso) return '';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return iso;
        return d.toLocaleString('zh-CN', { hour12: false });
      }

      export function parseInquiryPage(raw) {
        const parts = String(raw || '').split(' | 来源: ');
        return {
          cleanPage: parts[0] || '/Contact',
          source: parts[1] ? friendlySourceName(parts[1]) : '直接打开网址'
        };
      }

      export function buildMailtoHref(item) {
        const { cleanPage } = parseInquiryPage(item.page);
        const pageLabel = friendlyPageName(cleanPage);
        const subj = encodeURIComponent(`Re: WILD GEESE Workwear Inquiry (${pageLabel})`);
        return `mailto:${encodeURIComponent(item.email || '')}?subject=${subj}`;
      }

      export function buildWaHref(phone) {
        const digits = String(phone || '').replace(/[^\d]/g, '');
        return digits.length >= 6 ? `https://wa.me/${digits}` : '';
      }

      export function postUrlPath(slug, lang) {
        const s = encodeURIComponent(slug || '');
        if (!lang || lang === 'en') return `/blog/${s}`;
        return `/${lang}/blog/${s}`;
      }

      export async function apiFetch(url, opts) {
        const res = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}));
        if (res.status === 401) {
          location.reload();
          throw new Error('登录已过期，正在跳转登录页');
        }
        return res.json();
      }
