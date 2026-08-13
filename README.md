# 🎨 Ferren的卡通馆

上传一张照片，选一种风格（INS风格 / 复古风格 / 夏日风格 / 国风 / 日系动漫风 / 美式3D卡通风 /
韩系Q萌风 / 水彩手绘风 / 赛博朋克风 / 像素艺术风 / 极简线条风 / 童话绘本风 / 波普艺术风 /
立体粘土风），一键生成对应的卡通插画，还会配一句应景的文字。

后端用的是 OpenAI `gpt-image-1` 图像编辑接口（生成图片）+ `gpt-4o-mini`（生成配文），
需要你自己的 OpenAI API Key，按调用量计费，具体价格看
https://platform.openai.com/docs/pricing 。

## 本地运行

1. 配置 API Key：把 `.env.example` 复制一份改名为 `.env`，填入你的 `OPENAI_API_KEY`。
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

## 邀请码门禁（公开部署前建议一定要开）

`.env` 里的 `ACCESS_CODE` 不填就完全没有门禁，适合自己本地用。

一旦部署到公网，**任何人都能访问、都会消耗你自己账号里的 OpenAI 额度**，所以强烈建议设置一个
`ACCESS_CODE`（随便定一串暗号），网站会要求先输入这个码才能生成图片。

## 部署到 Render（免费）

1. 把这个仓库推到你自己的 GitHub 上（`.env` 已经在 `.gitignore` 里，不会被传上去，Key 是安全的）
2. 去 https://render.com 注册账号，New → Web Service，选中你的 GitHub 仓库
3. Render 会自动识别根目录的 [render.yaml](render.yaml)，按里面写好的配置装依赖、启动服务
4. 在 Render 的 Environment 里手动填两个环境变量：
   - `OPENAI_API_KEY`：你自己的 OpenAI Key
   - `ACCESS_CODE`：给公开访问设的邀请码（强烈建议设置，见上一节）
5. 点 Deploy，等几分钟，会拿到一个 `xxx.onrender.com` 的地址

注意：Render 免费套餐闲置一段时间会自动休眠，再次访问需要几十秒唤醒；`gpt-image-1` 用
`quality: high` 生成一张图有时要 1～2 分钟，如果遇到超时可以去 `render.yaml` 里调大
`--timeout` 的值。

## 目录结构

```
cartoonify-app/
├── server/app.py      # Flask 后端：上传处理 + 调用 OpenAI 图像/文字接口 + 邀请码校验
├── public/             # 前端静态页面（原生 HTML/CSS/JS，无构建步骤）
├── render.yaml          # Render 部署配置
├── requirements.txt
└── .env.example
```

## 想加新风格？

在 `server/app.py` 里的 `STYLE_PROMPTS` 和 `STYLE_LABELS` 各加一条，前端 `public/script.js` 里
`STYLE_META` 加个 emoji 就行，风格卡片是自动从后端拉取渲染的。
