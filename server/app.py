import base64
import io
import os

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory
from PIL import Image
import requests

load_dotenv()

OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
GEMINI_IMAGE_MODEL = os.environ.get("GEMINI_IMAGE_MODEL", "").strip() or "gemini-2.5-flash-image"
# 默认用哪个引擎生图；没配置对应 Key 时 /api/cartoonify 会直接报错提示去配置
# .env 里写了 "IMAGE_ENGINE=" 这种空值时，os.environ 里它是空字符串而不是"没设置"，
# 所以这里要额外 strip().or 一下，不能只靠 os.environ.get 的默认值兜底。
IMAGE_ENGINE_DEFAULT = os.environ.get("IMAGE_ENGINE", "").strip() or ("openai" if OPENAI_API_KEY else "gemini")
ACCESS_CODE = os.environ.get("ACCESS_CODE", "").strip()
# Render 等免费/入门档托管平台的网关自带一个不受我们控制的硬超时（通常在 100 秒上下），
# 比 quality=high 经常要的 1~2 分钟短，超时后平台会先返回一个 HTML 错误页，
# 前端当 JSON 解析就会报 "Unexpected token '<'"。默认降到 medium 换稳定性，
# 本地跑或部署在没有这个限制的环境时可以在 .env 里把 IMAGE_QUALITY 调回 high。
IMAGE_QUALITY = os.environ.get("IMAGE_QUALITY", "medium")
OPENAI_IMAGES_EDIT_URL = "https://api.openai.com/v1/images/edits"
OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions"
GEMINI_GENERATE_URL = (
    f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_IMAGE_MODEL}:generateContent"
)
CAPTION_MODEL = "gpt-4o-mini"

CAPTION_PROMPT = (
    "请看这张卡通插画的画面内容、色彩和氛围，为它配一句15到40字的走心文字，"
    "可以是温暖的心灵鸡汤、优美的散文式描写，也可以是贴切的比喻句，风格自选但要契合画面。"
    "只输出这一句话本身，不要加引号、不要任何解释、前缀或标点符号之外的说明文字。"
)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")

MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15MB，留出转码余量，接口上限是25MB
MAX_EDGE = 1536  # 超过此边长按比例缩小，控制体积和费用
MAX_EXTRA_CHARS = 200  # 用户自定义补充描述的长度上限

# 质感和保真度是用户明确反馈的痛点，所以基础 prompt 把"圆润可爱、线条干净、
# 保留人物身份特征"这几件事说得非常具体，而不是泛泛地说"卡通化"。
# "必须保留每一个人物、人数不能减少"是专门针对多人合照容易被模型漏画/合并人物加的。
# 这版是给 OpenAI 用的：它本身就敢大刀阔斧地重绘，所以约束多一点也不会画得畏手畏脚。
BASE_STYLE_PROMPT = (
    "把这张照片转换成一幅精美的Q版卡通插画：脸型和五官适度圆润可爱，"
    "线条干净流畅、粗细均匀无毛边，色彩细腻有层次，光影柔和自然，整体画质精致不粗糙。"
    "必须完整保留人物的发型、发色、肤色、服装款式和颜色、五官特征、表情和整体姿态构图，"
    "让人一眼能认出是同一个人，只是画风变成了卡通插画，不要大幅改动人物身份特征、"
    "更不要改变画面的构图和视角。特别重要：如果原图里有多个人，必须把每一个人都画出来，"
    "人数必须和原图完全一致，不允许省略、合并或替换任何一个人物。"
)

# 上一版"随性语气+抽象形容词"人数保住了，但夸张程度还是不够——问题可能是
# Gemini 对"大胆""夸张"这种形容词没有明确标准，容易自己打折扣。这版给它两个
# 具体的参照系（皮克斯动画/日系赛璐璐动画，大家都有共同认知的夸张程度），
# 并且加一句自查标准："如果看起来还像照片只是调了色，说明没做到位"，
# 让它有个可判断的及格线，而不是靠自己拿捏"大胆"的尺度。
GEMINI_BASE_STYLE_PROMPT = (
    "把这张照片完全重新设计、重新绘制成一幅专业卡通插画，夸张程度要接近皮克斯/迪士尼"
    "动画角色设定图，或者日系赛璐璐动画截图那种程度——不是照片加滤镜，不是轻微美化，"
    "而是从头用插画的方式重新诠释这个人物。"
    "彻底抛弃照片式的真实皮肤质感、真实光影渐变和真实五官比例：眼睛要明显放大，"
    "鼻子和嘴要简化成几笔线条，脸型改成卡通式的圆润或棱角造型，线条粗犷分明，"
    "色彩用大块平涂加简单阴影分层，不要出现照片式的连续色调过渡或皮肤纹理细节。"
    "自查标准：如果结果放在原图旁边看起来还像是同一张照片只是调了色/加了滤镜，"
    "说明改得完全不够，需要再大胆、再夸张一些，直到任何人一眼就能看出这是插画而不是照片。"
    "发型、服装颜色、大致姿态能让人认出对应关系就行，其他都可以自由发挥。"
    "对了，画之前数一下原图里一共有几个人——插画里也要画出同样数量的人物，"
    "不要漏画谁、也不要把两个人合成一个。"
)

STYLE_SUFFIXES = {
    "ins": (
        "画面呈现INS风（Instagram风）质感：柔和粉彩色调，自然清新的光影，"
        "简约文艺的时尚博主氛围。"
    ),
    "vintage": "画面呈现复古怀旧风格：偏暖的做旧胶片色调，轻微褪色质感，怀旧的老照片氛围。",
    "summer": (
        "画面呈现清凉夏日风格：明亮饱和的色彩，阳光透射的光斑效果，"
        "清爽的蓝天白云或海边元素点缀。"
    ),
    "guofeng": (
        "画面呈现中国国风水墨插画风格：柔和的水墨渲染笔触，留白构图，"
        "淡雅的传统中式配色，可点缀祥云、花卉等古风元素，同时保持线条干净、人物清晰可辨。"
    ),
    "anime": (
        "画面呈现日系动漫插画风格：眼睛明亮有神，干净的赛璐璐上色，"
        "锐利流畅的线稿，少年/少女漫画质感。"
    ),
    "pixar3d": (
        "画面呈现美式3D卡通电影质感：立体渲染的柔和光影，圆润饱满的造型，"
        "明亮温暖的色彩，类似动画电影角色的精致质感。"
    ),
    "korean_chibi": (
        "画面呈现韩系Q版萌系风格：头身比例可爱夸张，粉嫩配色，"
        "圆润的线条和腮红点缀，治愈系氛围。夸张程度请参考迪士尼/皮克斯动画角色设定图的"
        "尺度，不要画得偏写实、偏克制。"
    ),
    "watercolor": (
        "画面呈现水彩手绘风格：柔和的水彩晕染笔触，色彩自然过渡，"
        "纸张肌理质感，清新文艺。"
    ),
    "cyberpunk": (
        "画面呈现赛博朋克风格：高对比的霓虹紫蓝粉色调，未来科技感光效，"
        "都市夜景氛围点缀。"
    ),
    "pixel": (
        "画面呈现精致像素艺术风格：清晰的像素方块构成，复古游戏质感的配色，"
        "同时尽量保持人物五官可辨识。"
    ),
    "minimal_line": (
        "画面呈现极简线条插画风格：简洁的单色或双色线条勾勒，大面积留白，"
        "现代简约的杂志插画质感。"
    ),
    "storybook": (
        "画面呈现童话绘本插画风格：柔和梦幻的色彩，温馨细腻的手绘笔触，"
        "如同儿童绘本封面般的治愈感。"
    ),
    "popart": (
        "画面呈现波普艺术风格：高饱和撞色色块，粗黑轮廓线，网点纹理，"
        "复古广告海报般的强烈视觉冲击力。"
    ),
    "clay": (
        "画面呈现立体粘土定格动画风格：圆润饱满如粘土雕塑般的造型，"
        "柔和的哑光材质光泽，可爱治愈的定格动画质感。"
    ),
}


def _build_prompt(style, engine, extra):
    base = GEMINI_BASE_STYLE_PROMPT if engine == "gemini" else BASE_STYLE_PROMPT
    prompt = base + STYLE_SUFFIXES[style]
    if extra:
        prompt += f" 另外请尽量满足这个补充要求：{extra}"
    return prompt

STYLE_LABELS = {
    "ins": "INS风格",
    "vintage": "复古风格",
    "summer": "夏日风格",
    "guofeng": "国风",
    "anime": "日系动漫风",
    "pixar3d": "美式3D卡通风",
    "korean_chibi": "韩系Q萌风",
    "watercolor": "水彩手绘风",
    "cyberpunk": "赛博朋克风",
    "pixel": "像素艺术风",
    "minimal_line": "极简线条风",
    "storybook": "童话绘本风",
    "popart": "波普艺术风",
    "clay": "立体粘土风",
}

app = Flask(__name__, static_folder=None)


@app.get("/")
def index():
    return send_from_directory(PUBLIC_DIR, "index.html")


@app.get("/<path:filename>")
def static_files(filename):
    return send_from_directory(PUBLIC_DIR, filename)


@app.get("/api/styles")
def list_styles():
    return jsonify([{"id": k, "label": v} for k, v in STYLE_LABELS.items()])


@app.get("/api/engines")
def engines():
    return jsonify({
        "default": IMAGE_ENGINE_DEFAULT,
        "available": {
            "openai": bool(OPENAI_API_KEY),
            "gemini": bool(GEMINI_API_KEY),
        },
    })


@app.get("/api/access-status")
def access_status():
    return jsonify({"required": bool(ACCESS_CODE)})


@app.post("/api/check-access")
def check_access():
    if not ACCESS_CODE:
        return jsonify({"ok": True})
    provided = request.form.get("access_code") or ""
    ok = provided == ACCESS_CODE
    return jsonify({"ok": ok}), (200 if ok else 401)


def _access_granted():
    if not ACCESS_CODE:
        return True
    provided = request.form.get("access_code") or request.headers.get("X-Access-Code") or ""
    return provided == ACCESS_CODE


def _prepare_image(file_storage):
    """把上传的图统一转成 PNG，并按需缩小，返回 bytes。"""
    raw = file_storage.read()
    if len(raw) > MAX_UPLOAD_BYTES:
        raise ValueError("图片太大了，请上传 15MB 以内的图片")

    img = Image.open(io.BytesIO(raw))
    img = img.convert("RGBA")

    w, h = img.size
    longest = max(w, h)
    if longest > MAX_EDGE:
        scale = MAX_EDGE / longest
        img = img.resize((max(1, int(w * scale)), max(1, int(h * scale))))

    out = io.BytesIO()
    img.save(out, format="PNG")
    out.seek(0)
    return out.read()


def _generate_with_openai(png_bytes, prompt):
    """返回 (b64_png, error_message)，成功时 error_message 为 None。"""
    try:
        resp = requests.post(
            OPENAI_IMAGES_EDIT_URL,
            headers={"Authorization": f"Bearer {OPENAI_API_KEY}"},
            data={
                "model": "gpt-image-1",
                "prompt": prompt,
                "size": "auto",
                "quality": IMAGE_QUALITY,
                "input_fidelity": "high",
            },
            files={"image": ("input.png", png_bytes, "image/png")},
            timeout=170,
        )
    except requests.RequestException as e:
        return None, f"调用 OpenAI 图像生成失败: {e}"

    if resp.status_code != 200:
        return None, f"OpenAI 图像生成出错 ({resp.status_code}): {resp.text[:500]}"

    data = resp.json()
    items = data.get("data") or []
    if not items or "b64_json" not in items[0]:
        return None, "OpenAI 未返回图片"
    return items[0]["b64_json"], None


def _generate_with_gemini(png_bytes, prompt):
    """返回 (b64_png, error_message)，成功时 error_message 为 None。"""
    img_b64 = base64.b64encode(png_bytes).decode("ascii")
    body = {
        "contents": [{
            "parts": [
                {"text": prompt},
                {"inline_data": {"mime_type": "image/png", "data": img_b64}},
            ]
        }],
        "generationConfig": {"responseModalities": ["IMAGE"]},
    }
    try:
        resp = requests.post(
            GEMINI_GENERATE_URL,
            params={"key": GEMINI_API_KEY},
            json=body,
            timeout=170,
        )
    except requests.RequestException as e:
        return None, f"调用 Gemini 图像生成失败: {e}"

    if resp.status_code != 200:
        return None, f"Gemini 图像生成出错 ({resp.status_code}): {resp.text[:500]}"

    data = resp.json()
    try:
        parts = data["candidates"][0]["content"]["parts"]
    except (KeyError, IndexError, TypeError):
        return None, f"Gemini 未返回图片，原始响应: {str(data)[:500]}"

    for part in parts:
        inline = part.get("inlineData") or part.get("inline_data")
        if inline and inline.get("data"):
            return inline["data"], None

    text_parts = [p.get("text") for p in parts if p.get("text")]
    detail = " / ".join(text_parts) if text_parts else str(parts)[:500]
    return None, f"Gemini 未返回图片，模型说: {detail}"


def _generate_caption(image_b64):
    """给生成结果配一句应景文字；失败就静默跳过，不影响主流程。"""
    if not OPENAI_API_KEY:
        return None
    try:
        resp = requests.post(
            OPENAI_CHAT_URL,
            headers={"Authorization": f"Bearer {OPENAI_API_KEY}"},
            json={
                "model": CAPTION_MODEL,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": CAPTION_PROMPT},
                            {
                                "type": "image_url",
                                "image_url": {"url": f"data:image/png;base64,{image_b64}"},
                            },
                        ],
                    }
                ],
                "max_tokens": 120,
                "temperature": 0.9,
            },
            timeout=30,
        )
        if resp.status_code != 200:
            return None
        data = resp.json()
        text = data["choices"][0]["message"]["content"].strip()
        text = text.strip("\"'“”‘’ \n")
        return text[:120] if text else None
    except Exception:
        return None


@app.post("/api/cartoonify")
def cartoonify():
    if not _access_granted():
        return jsonify({"error": "访问码不正确，请重新输入"}), 401

    engine = request.form.get("engine") or IMAGE_ENGINE_DEFAULT
    if engine not in ("openai", "gemini"):
        engine = IMAGE_ENGINE_DEFAULT

    if engine == "gemini" and not GEMINI_API_KEY:
        return jsonify({"error": "服务器未配置 GEMINI_API_KEY，请先在 .env 中设置"}), 500
    if engine == "openai" and not OPENAI_API_KEY:
        return jsonify({"error": "服务器未配置 OPENAI_API_KEY，请先在 .env 中设置"}), 500

    style = request.form.get("style", "ins")
    if style not in STYLE_SUFFIXES:
        return jsonify({"error": f"未知风格: {style}"}), 400

    if "image" not in request.files:
        return jsonify({"error": "没有收到图片"}), 400

    file_storage = request.files["image"]
    if not file_storage.filename:
        return jsonify({"error": "没有收到图片"}), 400

    try:
        png_bytes = _prepare_image(file_storage)
    except Exception as e:
        return jsonify({"error": f"图片处理失败: {e}"}), 400

    extra = (request.form.get("extra") or "").strip()[:MAX_EXTRA_CHARS]
    prompt = _build_prompt(style, engine, extra)

    if engine == "gemini":
        b64, err = _generate_with_gemini(png_bytes, prompt)
    else:
        b64, err = _generate_with_openai(png_bytes, prompt)

    if err:
        return jsonify({"error": err}), 502

    caption = None
    if request.form.get("with_caption", "1") != "0":
        caption = _generate_caption(b64)

    return jsonify({"image": f"data:image/png;base64,{b64}", "caption": caption, "engine": engine})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5050"))
    app.run(host="127.0.0.1", port=port, debug=True)
