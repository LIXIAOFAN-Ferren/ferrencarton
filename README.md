# 卡通化 · 照片风格转换

上传一张照片，选择风格（INS风格 / 复古风格 / 夏日风格 / 国风），生成对应的卡通插画。

后端用的是 OpenAI `gpt-image-1` 图像编辑接口，需要你自己的 OpenAI API Key（会按张收费，具体价格看
https://platform.openai.com/docs/pricing ）。

## 首次运行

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

## 目录结构

```
cartoonify-app/
├── server/app.py      # Flask 后端，处理上传 + 调用 OpenAI 图像接口
├── public/             # 前端静态页面（原生 HTML/CSS/JS）
├── requirements.txt
└── .env.example
```

## 想加新风格？

在 `server/app.py` 里的 `STYLE_PROMPTS` 和 `STYLE_LABELS` 各加一条，前端 `public/script.js` 里
`STYLE_META` 加个 emoji 就行，风格卡片是自动从后端拉取渲染的。
