# 🎨 Ferren的卡通馆

上传一张照片，选一种风格（INS风格 / 复古风格 / 夏日风格 / 国风 / 日系动漫风 / 美式3D卡通风 /
韩系Q萌风 / 水彩手绘风 / 赛博朋克风 / 像素艺术风 / 极简线条风 / 童话绘本风 / 波普艺术风 /
立体粘土风），一键生成对应的卡通插画，还会配一句应景的文字。

支持两个图像生成引擎，可以随时切换对比：

- **OpenAI** `gpt-image-1`（图片）+ `gpt-4o-mini`（配文），https://platform.openai.com/docs/pricing
- **Gemini** `gemini-2.5-flash-image`（俗称 nano banana），多人合照时更不容易丢人/合并人物，
  https://ai.google.dev/gemini-api/docs/pricing

两个都要你自己的 API Key、按调用量计费；只配一个也能跑，网页上只会显示已配置的那个引擎，
两个都配了才会出现切换开关。

## 本地运行

1. 配置 API Key：把 `.env.example` 复制一份改名为 `.env`，至少填一个 `OPENAI_API_KEY` 或
   `GEMINI_API_KEY`（下面「环境变量说明」有完整列表）。
2. 启动服务：

   ```bash
   ./.venv/Scripts/python.exe server/app.py
   ```

3. 浏览器打开 http://127.0.0.1:5050

依赖已经装在项目自带的 `.venv` 虚拟环境里，不需要额外 `pip install`。如果要在别的机器上重装：

```bash
python -m venv .venv
./.venv/Scripts/python.exe -m pip install -r requirements.txt
```

## 环境变量说明

| 变量 | 必填 | 说明 |
|---|---|---|
| `OPENAI_API_KEY` | 二选一 | https://platform.openai.com/api-keys 申请，账号要有余额 |
| `GEMINI_API_KEY` | 二选一 | https://aistudio.google.com/apikey 申请，**账号必须升级出免费试用状态**才能真正调用（见下面踩坑记录） |
| `IMAGE_ENGINE` | 否 | 两个 Key 都配了时，默认用哪个：`openai` 或 `gemini`，不填就优先 `openai` |
| `GEMINI_IMAGE_MODEL` | 否 | Gemini 图像模型名，默认 `gemini-2.5-flash-image`，模型名以后可能变，出错先来这改 |
| `IMAGE_QUALITY` | 否 | OpenAI 画质档位 `low`/`medium`/`high`，默认 `medium`。部署在有网关超时限制的平台上别调 `high` |
| `ACCESS_CODE` | 否 | 邀请码门禁，见下一节 |
| `PORT` | 否 | 本地服务端口，默认 5050 |

## 邀请码门禁（公开部署前建议一定要开）

`.env` 里的 `ACCESS_CODE` 不填就完全没有门禁，适合自己本地用。

一旦部署到公网，**任何人都能访问、都会消耗你自己账号里的额度**，所以强烈建议设置一个
`ACCESS_CODE`（随便定一串暗号），网站会要求先输入这个码才能生成图片。

## 部署到 Render（免费）

1. 把这个仓库推到你自己的 GitHub 上（`.env` 已经在 `.gitignore` 里，不会被传上去，Key 是安全的）
2. 去 https://render.com 注册账号，New → Web Service，选中你的 GitHub 仓库
3. **Render 的 New Web Service 向导不会自动读 [render.yaml](render.yaml)**（只有用 "New
   Blueprint" 才会），它会自己猜一份 Flask 配置，其中 **Start Command 必须手动改成**：

   ```
   gunicorn --chdir server --timeout 180 -w 2 -b 0.0.0.0:$PORT app:app
   ```

   Build Command 保持它猜的 `pip install -r requirements.txt` 就行，Root Directory 留空。
4. Instance Type 选 **Free**
5. 在 Environment 里手动填环境变量（内容见上面「环境变量说明」），至少要有一个图像引擎的 Key，
   强烈建议加上 `ACCESS_CODE`
6. 点 Create Web Service，等几分钟构建，会拿到一个 `xxx.onrender.com` 的地址

## 常见问题 / 踩坑记录

**报错 `Unexpected token '<', "<!doctype "... is not valid JSON`**
不是代码报错，是 Render 免费网关有个我们改不了的硬超时（大约 100 秒），比 OpenAI
`quality: high` 经常要的 1～2 分钟短，网关先返回了一个 HTML 错误页，前端当 JSON 解析就报这个。
已经把默认画质降到 `medium` 缓解，如果还遇到可以在 Environment 里加 `IMAGE_QUALITY=low`。

**Gemini 一直报 429 配额超限，账户明明充值了**
充值余额、绑卡都不代表账号"生效"了。Google Cloud 的计费账号刚创建时状态是"免费试用"
（可以在 https://console.cloud.google.com/billing → 你的结算账号 → 点进具体账号 → 找
"升级"/"Upgrade" 按钮），必须显式升级成正式账号，配额才会从 0 变成正常值，光看有没有绑卡/
有没有余额判断不出来。升级入口不在项目列表页，在结算账号自己的详情页里。

**OpenAI Key 忘了/丢了**
OpenAI 出于安全考虑，Key 只在创建那一刻显示一次，之后没法再查看原文，只能去
https://platform.openai.com/api-keys 里 Revoke 旧的、Create 一个新的。如果只是本地找不到了，
先看看本机的 `cartoonify-app/.env` 里是不是已经存过。

## 目录结构

```
cartoonify-app/
├── server/app.py      # Flask 后端：上传处理 + 双引擎图像生成 + 配文 + 邀请码校验
├── public/             # 前端静态页面（原生 HTML/CSS/JS，无构建步骤）
├── render.yaml          # Render Blueprint 部署配置（New Web Service 向导不会自动用）
├── requirements.txt
└── .env.example
```

## 想加新风格？

在 `server/app.py` 里的 `STYLE_PROMPTS` 和 `STYLE_LABELS` 各加一条，前端 `public/script.js` 里
`STYLE_META` 加个 emoji 就行，风格卡片是自动从后端拉取渲染的。
