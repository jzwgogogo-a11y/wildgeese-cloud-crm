-- 博客中文标题：后台列表显示英文标题的中文意思用。
-- 优先显示中文版(zh)文章标题；没有中文版时用此字段手动填写，不影响前台页面。
-- 接口会自动补列（functions/api/_schema.js POST_EXTRA），此文件供留档与手动执行。
ALTER TABLE posts ADD COLUMN title_zh TEXT DEFAULT '';
