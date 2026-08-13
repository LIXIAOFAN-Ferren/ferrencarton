# Ferren的卡通馆 — 项目说明

给 Claude 自己看的项目背景，人类使用说明在 [README.md](README.md)。

## 是什么

上传照片 → 选风格 → 调 OpenAI `gpt-image-1` 或 Gemini `gemini-2.5-flash-image` 生成卡通插画 +
一句配文。Flask 后端 + 原生 HTML/CSS/JS 前端（无构建步骤，改完直接刷新页面）。

- `server/app.py` — 全部后端逻辑，单文件
- `public/` — 前端三件套，`index.html` / `style.css` / `script.js`
- `render.yaml` — Render 部署配置（**只在用 "New Blueprint" 部署时才会被自动读取**，
  普通 New Web Service 向导会忽略它，需要手动把 Start Command 抄进 Render 网页）

## 双引擎是有意为之，两边 prompt 不能合并

`BASE_STYLE_PROMPT`（OpenAI）和 `GEMINI_BASE_STYLE_PROMPT`（Gemini）是分开维护的，
`STYLE_SUFFIXES` 是共享的风格描述片段，`_build_prompt(style, engine, extra)` 负责拼装。

**不要把两个 base prompt 合并成一个**——这是踩过坑之后才拆开的：

- OpenAI (`gpt-image-1`) 本身敢大改，约束多一点也不会缩手缩脚
- Gemini 默认非常保守，同一句"必须保留身份特征"的话，它会理解成"简单调个滤镜就行"

## Gemini 的 prompt 调参教训（血泪史，别重蹈覆辙）

这版 prompt 是来回调了五六轮才落地的，中间踩过的坑：

1. **约束的"正式程度"会影响它对整段话的态度**——写成"硬性规则/最高优先级/绝对不能违反"
   这种命令式条款，会把模型拉进"谨慎合规模式"，连带着"大胆重绘"的部分也执行得畏首畏尾。
   随性的创作型语气（"把这张照片当灵感，天马行空地画！"）效果更好。
2. **"大胆""夸张"这种抽象形容词，模型会自己打折扣**——给具体参照系（"接近皮克斯/迪士尼
   动画角色设定图的尺度"）比空泛地说"大胆"有用。
3. **只强调"要跟照片不一样"，不强调"但要协调好看"，会导致五官变形、比例失衡**——
   "大胆"和"好看"必须同时出现在 prompt 里，缺一个都会出问题（要么太保守像加滤镜，
   要么冲过头变成脸崩了的"随便扭曲"）。
4. 人数保留（多人合照不丢人/不合并人物）是**目前唯一稳定有效**的一条约束，作为顺带提醒
   放在结尾，没有正式措辞也能生效——这条不需要再调了。

如果以后还要继续调这个 prompt：**先复现问题，别凭感觉改**——用户反馈"不够卡通"和
"脸崩了"是完全相反的两个方向，改错方向会白费一轮真实 API 调用的钱。

## 本地开发注意事项

- 依赖装在项目自带的 `.venv` 里（`./.venv/Scripts/python.exe`），不是系统 Python
- 改 `.py` 文件，Flask debug reloader 会自动重启；改 `.env` **不会**自动生效，
  需要手动 `preview_stop` + `preview_start` 重启
- 本地跑用 `mcp__Claude_Browser__preview_start` + `name: "cartoonify-app"`
  （配置在工作区根目录的 `.claude/launch.json`），不要用 Bash 起服务
- 真实生成一次图片要花用户自己的 OpenAI/Gemini 额度（quality=medium 大概几秒到几十秒，
  Gemini 也差不多），**改完代码想验证效果时，能用最少的真实调用验证就不要多测**，
  没必要的对比测试（比如同时测两个引擎、测好几种风格）会让用户多花钱

## 部署踩过的坑（完整版见 README「常见问题」）

- Render 免费网关硬超时（约 100 秒）比 OpenAI `quality: high` 常见的 1~2 分钟短，
  所以默认画质是 `IMAGE_QUALITY=medium`，别轻易调回 `high`
- Gemini 配额报 429 `free_tier limit: 0`，不是没绑卡/没充值的问题，是 Google Cloud
  的计费账号本身还处于"免费试用"状态，必须在结算账号详情页手动点"升级"
- `.env` 里写 `KEY=`（空值）在 Python 里会被 `os.environ.get("KEY", default)` 读成
  空字符串而不是走 default，所有类似的可选环境变量都要 `.strip() or default`，
  不能只靠 `os.environ.get` 的默认参数兜底

## 别做的事

- 别把 OpenAI 和 Gemini 的 base prompt 合并或共用同一份——上面解释过原因
- 别在没有用户明确要求的情况下把 `IMAGE_QUALITY` 或 Gemini 的 prompt 强度调得更激进，
  这两者都在"效果更好"和"更容易出问题（超时/脸崩）"之间有真实的取舍，用户的偏好
  已经在上面记录过，不要凭自己判断"应该更好"就改
