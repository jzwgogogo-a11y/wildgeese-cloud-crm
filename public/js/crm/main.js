// 赛得宝全自动获客 · 外贸 B2B 获客线索模块（原 public/crm.js）的入口
// 先按原来的顺序加载各功能模块，再执行原来脚本末尾的启动代码。
import "./constants.js";
import "./state.js";
import "./ui.js";
import "./styles.js";
import "./core.js";
import "./list-tab.js";
import "./lead-detail.js";
import "./muse-tab.js";
import "./settings-tab.js";
import "./lead-form.js";
import "./batch-send.js";
import "./outreach.js";
import { injectStyles } from "./styles.js";
import { loadLeads } from "./core.js";

  injectStyles();
  window.WG_ADMIN_CRM = {
    open() {
      loadLeads();
    }
  };
  loadLeads().catch(() => {});
