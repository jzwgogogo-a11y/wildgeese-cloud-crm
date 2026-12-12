// 后台主页面（首页、询盘、网站数据、博客、订阅）的入口脚本，原来内嵌在 index.html 里
// 先按原来的顺序加载各功能模块，再执行原来脚本末尾的启动代码。
import "./base.js";
import "./nav-home.js";
import "./inquiries.js";
import "./data.js";
import "./seo-utm.js";
import "./blog-list.js";
import "./blog-editor.js";
import "./subscribers.js";
import { updateHomeGreetingHeader } from "./nav-home.js";
import { loadAnalytics } from "./data.js";
import { loadInquiries } from "./inquiries.js";
import { loadPipeline } from "./subscribers.js";
import { loadPosts } from "./blog-list.js";
import { state } from "./base.js";
import { blogEditView } from "./blog-editor.js";

      /* ================= 启动加载与每 10 分钟自动刷新 ================= */
      updateHomeGreetingHeader();
      loadAnalytics();
      loadInquiries();
      loadPipeline();
      loadPosts();

      setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        if (state.page === 'blog' && blogEditView.style.display !== 'none') return;
        loadAnalytics();
        loadInquiries();
      }, 600000);
