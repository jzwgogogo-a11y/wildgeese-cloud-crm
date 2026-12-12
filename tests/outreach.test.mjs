// 发信合规纯函数测试：node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
const g = await import("../functions/api/_outreach_guard.js");
const { buildTrackedHtml } = await import("../functions/api/_email_tracking.js");

test("退订说明按语言追加在正文末尾，重复调用不重复加", () => {
  const url = g.unsubscribeUrl("https://crm.wildgeeseworkwear.com", "a".repeat(36));
  const de = g.withUnsubscribeFooter("Hallo\n\nGrüße", "de", url);
  assert.match(de, /abmelden: https:\/\/crm\.wildgeeseworkwear\.com\/api\/track\/unsubscribe\?t=a{36}$/);
  assert.equal(g.withUnsubscribeFooter(de, "de", url), de);
  assert.match(g.withUnsubscribeFooter("Hi", "xx", url), /unsubscribe here/);
});

test("List-Unsubscribe 邮件头符合 RFC 8058", () => {
  const h = g.unsubscribeHeaders("https://x.test/u?t=1", "sales@mail.wildgeeseworkwear.com");
  assert.equal(h[0], "List-Unsubscribe: <https://x.test/u?t=1>, <mailto:sales@mail.wildgeeseworkwear.com?subject=unsubscribe>");
  assert.equal(h[1], "List-Unsubscribe-Post: List-Unsubscribe=One-Click");
});

test("HTML 版里退订链接不包点击追踪，官网链接照常追踪", () => {
  const token = "b".repeat(36);
  const url = g.unsubscribeUrl("https://crm.wildgeeseworkwear.com", token);
  const html = buildTrackedHtml(`See https://wildgeeseworkwear.com/products\n\n--\nUnsubscribe: ${url}`, { origin: "https://crm.wildgeeseworkwear.com", token });
  assert.match(html, /\/api\/track\/click\?t=b{36}&amp;u=https%3A%2F%2Fwildgeeseworkwear\.com%2Fproducts/);
  assert.match(html, /<a href="https:\/\/crm\.wildgeeseworkwear\.com\/api\/track\/unsubscribe\?t=b{36}">/);
  assert.doesNotMatch(html, /u=https%3A%2F%2Fcrm/);
});

test("每日上限默认 50，可用环境变量改", () => {
  assert.equal(g.dailyLimitOf({}), 50);
  assert.equal(g.dailyLimitOf({ OUTREACH_DAILY_LIMIT: "25" }), 25);
  assert.equal(g.dailyLimitOf({ OUTREACH_DAILY_LIMIT: "abc" }), 50);
});

// 极简假数据库：按 SQL 关键字返回预设结果
function fakeEnv({ unsub = false, used = 0, recent = null } = {}) {
  return {
    DB: {
      prepare(sql) {
        const stmt = { bind() { return stmt; }, async first() {
          if (/FROM crm_unsubscribes/.test(sql)) return unsub ? { email: "x" } : null;
          if (/COUNT\(\*\) AS cnt FROM crm_email_logs/.test(sql)) return { cnt: used };
          if (/FROM crm_email_logs/.test(sql)) return recent;
          return null;
        } };
        return stmt;
      }
    }
  };
}
const args = { lead: { status: "new" }, toEmail: "a@b.de", fromEmail: "sales@mail.wildgeeseworkwear.com", stage: "intro" };

test("发送前检查：放行、退订、上限、重复、退信", async () => {
  assert.equal(await g.checkBeforeSend(fakeEnv(), args), null);
  assert.equal((await g.checkBeforeSend(fakeEnv({ unsub: true }), args)).error, "unsubscribed");
  assert.equal((await g.checkBeforeSend(fakeEnv(), { ...args, lead: { do_not_contact: 1 } })).error, "unsubscribed");
  assert.equal((await g.checkBeforeSend(fakeEnv({ used: 50 }), args)).error, "daily_limit_reached");
  assert.equal((await g.checkBeforeSend(fakeEnv({ recent: { id: 1, stage: "intro", created_at: "2026-12-01" } }), args)).error, "duplicate_recent");
  assert.equal(await g.checkBeforeSend(fakeEnv({ recent: { id: 1 } }), { ...args, confirmDuplicate: true }), null);
  assert.equal((await g.checkBeforeSend(fakeEnv(), { ...args, lead: { status: "bounced" } })).error, "lead_bounced");
});
