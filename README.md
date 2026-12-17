# 猫有空 · Cat at Leisure

今天不赶路，摸摸猫。

**[在线试玩猫有空](https://lyx0224.github.io/petcat-online/)**

在浏览器里选一只猫，从耳后慢慢摸到尾巴。指尖经过时，猫背会微微下陷，毛尖顺着手倒下。停一会儿，毛会慢慢蓬松起来，猫也可能回头看你。

![试玩动图，依次展示小煤球顺毛、小银握尾与回滑、橘子抬头](docs/preview.webp)

[快速开始](#快速开始) · [怎么玩](#怎么玩) · [开发与测试](#开发与测试) · [录屏动作分析](docs/录屏动作分析.md)

## 快速开始

只需 Git 和 Python 3.7 或更高版本。仓库已包含网页和全部运行素材，无需安装依赖或构建。

```sh
git clone https://github.com/lyx0224/petcat-online.git
cd petcat-online
python3 serve.py
```

打开 [http://127.0.0.1:4317](http://127.0.0.1:4317/)。在终端按 <kbd>Ctrl</kbd> + <kbd>C</kbd> 停止服务。

如果已经安装 npm，也可以在仓库根目录执行 `npm run dev`。本地服务会让浏览器每次打开页面时重新加载脚本和样式，图片仍可使用缓存。请通过 HTTP 访问，直接双击 `index.html` 可能导致浏览器拦截脚本和素材。

## 怎么玩

| 想试试 | 鼠标或触屏 | 键盘 |
| --- | --- | --- |
| 顺毛和逆毛 | 从猫头沿背部滑向尾根，再慢慢滑回来，观察手指和手腕的变化 | 按住 <kbd>空格</kbd> |
| 摸尾巴 | 刚摸到尾巴，猫会抬头看你，短短地叫一声。往回滑时尾尖会从指间露出来，松手后逐渐回卷 | 按住 <kbd>T</kbd> |
| 换手臂 | 点击画面下方的「男生」或「女生」预览并切换 | 按 <kbd>H</kbd>，全屏也可用 |
| 和猫打招呼 | 点击「喵呜」，等猫抬头与你对视、慢慢眨眼，再沿着猫背移动手指，看它的视线跟过来 | 按 <kbd>M</kbd> |

用键盘时，先点击画面或按 <kbd>Tab</kbd> 将焦点移到猫咪小屋。想听到呼噜和喵叫，点击扬声器开启声音。刷新后如果浏览器暂停了声音，按画面提示点一下，猫咪还在抬头时就能听到这次的叫声。

摸到尾巴时，呼噜声会停下来，猫咪会用气泡说「喵！别摸尾巴嘛。」持续摸只会回应一次，松开后隔几秒再摸，还能看到别的台词。关闭自动回应后，尾巴仍可以拖动。

把鼠标移开或松开手指，安静看几秒。猫咪偶尔会抖抖一只耳朵，或轻轻摆一下尾尖。再摸它时，动作会自然停下。系统开启「减少动态效果」时，这些小动作会暂停。

- **挑一只猫**　11 种外观共用短毛、长毛和无毛三种基础体型。每只猫的大小和圆润程度可以单独调整。
- **换个氛围**　可切换日光、月光和全屏。在设置里可以关闭自动回头和喵呜，手动打招呼仍然有效。
- **保留偏好**　手臂、花色、体型、主题、声音偏好和抚摸次数保存在当前浏览器的 `localStorage` 中。无需账号或麦克风，清除站点数据会重置这些记录。

### 两种手臂

男生款沿用鼠尾草绿针织袖，搭配黑色 Apple Watch。女生款的手指更纤细，搭配星星珍珠手链、奶油色麻花针织袖和绣花蕾丝袖口。点选时会短暂预览，不计入抚摸次数。换猫后仍保留同一款手臂。

![两款手臂的试玩截图，左侧为手表款，右侧为手链款](docs/arms.webp)

## 开发与测试

项目使用原生 HTML、CSS 和 JavaScript 模块。**`dist/` 直接存放可编辑的源码与素材**，修改后刷新页面即可。运行语法检查和自动测试建议使用 Node.js 22 或更高版本及 npm。

```sh
npm run check
npm test
```

测试覆盖顺逆毛换向、压痕恢复、握尾回滑、尾根接缝、抬头贴图更新和 WebGL 降级。手感和画质可按[录屏动作分析](docs/录屏动作分析.md)里的时间点对照检查。

| 要调整的部分 | 从这里开始 |
| --- | --- |
| 猫咪花色、互动反馈、尾巴运动 | [model.js](dist/model.js) |
| 指腹压力、手腕和前臂动作、毛发回弹 | [contact.js](dist/contact.js) |
| 毛丝方向、光泽和尾巴接缝 | [guard-hairs.js](dist/guard-hairs.js) · [tail-renderer.js](dist/tail-renderer.js) |
| 场景合成、毛色与抬头动画 | [renderer.js](dist/renderer.js) · [coat.js](dist/coat.js) · [pose-worker.js](dist/pose-worker.js) |
| 注视方向、眨眼、头颈和肩背联动 | [gaze.js](dist/gaze.js) · [neck.js](dist/neck.js) · [contact.js](dist/contact.js) |
| 页面、输入、偏好和声音 | [index.html](dist/index.html) · [style.css](dist/style.css) · [app.js](dist/app.js) · [audio.js](dist/audio.js) |

进一步阅读 [实现说明](docs/implementation-plan.md) 和 [自动化测试](tests/)。素材制作记录包括[猫咪与房间](docs/asset-prompts.json)、[表情](docs/expression-asset-prompt.txt)及[手势与回头动作](docs/interaction-asset-prompts.json)。

## 静态部署

本仓库通过 [GitHub Actions](.github/workflows/pages.yml) 发布到 [GitHub Pages](https://lyx0224.github.io/petcat-online/)。推送到 `main` 的改动涉及网页、测试、`package.json` 或发布流程时，会先执行语法检查和测试，通过后仅发布 `dist/`。也可以在 [Actions 页面](https://github.com/lyx0224/petcat-online/actions/workflows/pages.yml) 选择 `main` 手动运行。

把 `dist/` 设为静态站点的发布目录，保留其中的相对路径和 `assets/` 目录。入口为 `index.html`，无需后端服务。服务器应以 JavaScript 的 MIME 类型提供 `.js` 文件，包括后台处理抬头画面的 `pose-worker.js`。

建议使用支持 WebGL 2 的现代浏览器。若 WebGL 不可用，页面会切换到 Canvas 2D，毛发细节和流畅度可能有所变化。界面字体从 Google Fonts 加载，网络不可用时会使用系统字体。
