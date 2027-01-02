# 访问统计后台

后台入口： [admin.html](https://stardreamaurona.github.io/StudyQuiz/admin.html)，使用本站已经授权的 StudyQuiz 邮箱账号登录。

## 统计口径
- 访问量（PV）：打开页面或切换课程计一次，服务器对同一匿名编号的3秒内重复计数进行抑制。
- 独立访客（UV）：北京时间当天不同随机浏览器编号数；跨设备、不共享存储的浏览器会分别计数，不代表真实人数。
- 在线：北京时间当天最近2分钟有成功心跳的浏览器编号；仅可见页面每45秒心跳，模式变化时也会尝试更新，管理页可见时每15秒刷新。
- 最近30天的每日 PV/UV、今日课程访问和在线分布、当前模式分布、已验证注册账号总数。无部署前访问历史。
- 记录每日轮换，不关联用户账号，不收集账号身份、IP、用户代理、来源地址、题目或作答。可在网站页脚关闭匿名统计，尊重 Do Not Track 和 Global Privacy Control。过期记录在新的访客到来时清理。仅正式站点启用统计。
- 每日最多存储5,000个随机浏览器编号，同一编号各课程页面计数上限1,440次。匿名统计不能阻止所有人为刷量，仅作为趋势参考。

## 部署
1. 使用 [supabase/analytics.sql](supabase/analytics.sql) 为现有 Supabase 项目建立私有 schema、两张 RLS 表和权限受限的 RPC；先应用账号同步所需 schema。
2. 使用数据库管理权限，通过 SQL 单独授权你确认拥有的已验证账号（不要把个人邮箱写入公共仓库）：

```sql
insert into studyquiz_analytics.admins(user_id)
select id from auth.users
where lower(email) = lower('YOUR_VERIFIED_EMAIL')
  and email_confirmed_at is not null
on conflict do nothing;
```

3. 配置 `account-config.js` 的公开 publishable key。不要使用 service-role 或 secret key。若迁移部署域名，相应修改 `analytics.js` 中的 productionSite。
4. 发布静态文件。访客只有权限调用匿名写入 RPC；管理员通过会话登录，后台只读取汇总数据。数据库端检查 admin allowlist，而非仅在前端隐藏页面。
