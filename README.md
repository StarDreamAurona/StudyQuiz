<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/title-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/title-light.svg" />
    <img alt="StudyQuiz" src="assets/title-light.svg" width="200" />
  </picture>

  <p>西南交通大学公共思政课刷题工具</p>

  <a href="https://stardreamaurona.github.io/StudyQuiz/?s=Ma">
    <img alt="在线刷题" src="https://img.shields.io/static/v1?label=%E5%9C%A8%E7%BA%BF%E8%AE%BF%E9%97%AE&amp;message=stardreamaurona.github.io%2FStudyQuiz&amp;color=18181b&amp;labelColor=18181b&amp;style=for-the-badge" />
  </a>
</div>

## 在线使用

[打开马原学习、练习与模拟考试](https://stardreamaurona.github.io/StudyQuiz/?s=Ma)。

- **学习与练习：** 各章节独立保存学习与练习的最后题号，切换设备或返回章节自动续做；题卡标记已学、已练对错，显示章节完成数量。点击当前题号可直接跳题，点击总题数可打开答题卡。
- **错题本：** 自动收集错题，支持筛选、重刷和移除。
- **马原模拟考试：** 固定抽取30道单选、10道多选、10道判断，题目不重复，8章全部覆盖，每章6～7题。答满50题提交后显示总成绩、按题型统计和逐题正误。
- **考试记录：** 保存历次考试的提交时间、成绩、抽题题号及作答；可以回看完整试卷，不会被新考试覆盖。未交卷试卷亦可续做。
- **账号同步：** 使用邮箱和密码注册/登录，同步学习位置、已学与已练题目、练习答案、错题本及考试记录。游客模式仍可使用，首次登录可合并本设备已有记录。

## 存储与隐私

本站采用 GitHub Pages 静态托管，题库、页面、样式、历史题库版本均在本仓库，无需数据库提供题目内容。Supabase 用于账号认证、跨设备同步及独立的匿名访问统计；每个账号只能读取和修改自己的记录。考试云端记录仅保存题号、题库版本、作答、时间与判分结果，题干和选项从静态历史题库读取。未登录时个人学习数据只保存在浏览器本机；断网时已保存的操作会在联网后补同步。

默认邮件服务用于个人使用，首次注册请使用 Supabase 项目所属组织的成员邮箱；确认邮箱后回本站登录即可。配置说明见 [ACCOUNT_SYNC.md](ACCOUNT_SYNC.md)。

匿名访问统计记录每日轮换的随机浏览器编号、页面打开次数、最近课程及模式，不关联账号，不上传题目、答案、IP 或浏览器指纹。可在页脚关闭，浏览器隐私偏好也会被尊重。管理后台只能由数据库授权账号访问。访问统计后端部署说明见 [ANALYTICS.md](ANALYTICS.md)。

## 题库

位于 `data/` 目录，共 5 门课 3,996 题：

| 文件 | 科目 | 章节 | 题数 | 题型 |
| --- | --- | ---: | ---: | --- |
| `data/Xi.json` | 习近平新时代中国特色社会主义思想概论 | 19 | 1,351 | 单选、多选、判断、填空 |
| `data/Si.json` | 思想道德与法治 | 7 | 1,021 | 单选、多选、判断 |
| `data/Ma.json` | 马克思主义基本原理 | 8 | 861 | 单选、多选、判断 |
| `data/Mao.json` | 毛泽东思想和中国特色社会主义理论体系概论 | 9 | 501 | 单选、多选、判断 |
| `data/Jin.json` | 中国近现代史纲要 | 15 | 241 | 单选、多选、判断 |

马原题库已按题干、题意和正确答案去重：原966题，去重及按考试范围筛选后保留861题（单选447、多选281、判断133）。保留每组第一次出现的题目及其原始题目 ID；含不同考点、不同正确选项内容的题目仍保留。原版本考试可继续作答、回看。

## 本地运行

```bash
git clone https://github.com/StarDreamAurona/StudyQuiz.git
cd StudyQuiz
python -m http.server 8000
```

浏览器打开 `http://localhost:8000`。静态托管（GitHub Pages / Cloudflare Pages / Nginx）直接指向仓库根目录即可。

## 题库格式

每个科目对应一个 JSON 文件，结构如下：

```json
{
  "chapters": ["导论", "第一章 ..."],
  "questions": [
    {
      "id": "q0001",
      "chapter": "导论",
      "type": "single",
      "question": "题干内容",
      "options": [
        { "label": "A", "text": "选项 A" },
        { "label": "B", "text": "选项 B" }
      ],
      "answers": ["A"]
    }
  ]
}
```

`type` 支持 `single`、`multi`、`judge`、`fill`（后两者无 `options`）。增删科目修改 `index.html` 顶部的 `SUBJECTS` 即可。

## 来源与许可

本项目 Fork 自 [B1AnKAlpha/StudyQuiz](https://github.com/B1AnKAlpha/StudyQuiz)，保留原项目题库和 MIT 许可，在此基础上增加马原考试、考试历史和个人账号同步功能。

## License

[MIT](LICENSE)
