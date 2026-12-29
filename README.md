# 说顺

听一句，说一句，说完就看到哪里漏了、哪里卡了。

照 2026 年 TOEFL iBT® 口语考试（托福）的两种题来练：**听后复述**（听一遍，一字不差地说出来）和**模拟面试**（对方问四个问题，每个答 45 秒，没有准备时间）。手机、平板、电脑用浏览器打开就能练，不用注册，录音不离开你的设备。

**打开就能用：<https://viva-studio-ai.github.io/shuoshun/>**

用之前先知道三件事：**分数是估的，不是官方分数；听不出发音好坏；会听错。** 这个项目和 ETS 没有关系，没有得到 ETS 的认可或批准。

[English](README.en.md) · [准不准](docs/accuracy.md) · [用到的别人的东西](THIRD_PARTY.md)

| 复述完一句 | 做完一套 | 面试完 |
|---|---|---|
| ![一句的结果：漏掉的词划掉，停顿的地方标出秒数](docs/img/sentence.png) | ![一套的小结：几个词以内说得全，丢得最多的小词，卡得最久的一下](docs/img/summary.png) | ![面试的报告：说了多少秒、多快、停在哪里](docs/img/interview.png) |

## 它能告诉你什么

**复述**：哪个词漏了，哪个说成了别的，哪个词尾的 s、ed 丢了；在哪两个词中间停住，停了几秒。每句照 [ETS 公开的评分说明](https://www.ets.org/content/dam/ets-org/pdfs/toefl/speaking-rubrics.pdf)估 0 到 5 分。做完一套，挑几件最值得改的说：几个词以上的句子开始漏，哪几个小词丢得最多，哪一下卡得最久。

**面试**：每题说了多少秒，每分钟多少个词，一口气最多说几个词，哪里停了一秒以上。

现在有 12 套复述（84 句）和 12 套面试（48 问），都是新写的，没有用任何真题或官方样题。只有开场那句的说法（You are learning to…、You have agreed to take part in…）照着官方的样式，好让人先习惯。

## 它做不到什么

- 听不出发音标不标准、语调自不自然。
- 不评面试的内容和语法。可以一键复制文字稿，贴给你常用的聊天机器人，让它评。
- 估分不是官方分数。它只看词对不对、全不全；官方没有公开怎么把它换成 1 到 6 分的成绩，所以这里也不换算。
- 会听错。拿 71 个中国学习者的真人录音考过：英语说得好的人，读对的词几乎不会被误判；说得一般的，有 2.4% 会被误判成错。漏掉的词，在说得还不错的句子里（专家给 6 分以上，满分 10 分）97% 抓得出来，读得吃力的没测过。怎么考的、什么时候容易错，见[准不准](docs/accuracy.md)。

## 录音去哪了

哪里都不去。听写模型在你的浏览器里跑，录音和成绩存在这台设备的浏览器里，在「设置」里可以一次清空。没有账号，没有统计，录音和成绩不往外发。

要从网上取的只有两样：网页自己，连配音一共二十来 MB；还有听写模型，第一次用时下一次，82 MB（轻快版 46 MB）。模型先从网站自己取，没有就去[魔搭](https://www.modelscope.cn/)，再没有才去 [Hugging Face](https://huggingface.co/)。取的时候，那两家网站会看到你的网络地址，和打开别的网页一样。都存好以后断网也能练。

## 在自己电脑上跑

要有 [Node.js](https://nodejs.org/) 22.18 以上。

```bash
npm install
npm run models          # 下载听写模型；国内可以用 npm run models -- --cn 从魔搭下
npm run build
npm start               # 打开 http://localhost:5210
npm start -- --lan      # 同一个 Wi-Fi 下的手机、平板也能开，见下面
```

浏览器只在 https 下才让用麦克风，所以 `--lan` 会现做一张自签的证书，第一次打开时浏览器会提醒「不安全」，选继续访问就行。这种方式只适合在家里试，断网功能也用不了。

改代码时用 `npm run dev`，`npm test` 跑单元测试。

## 放到网上

`npm run build` 以后，把 `dist/` 整个放到任何能放静态网页的地方，要有 https。

- 模型不想放在自己网站上，构建前删掉 `public/models/` 就行，网页会自己去魔搭或 Hugging Face 取。Cloudflare Pages 只能这样，它[单个文件不能超过 25 MB](https://developers.cloudflare.com/pages/platform/limits/)。GitHub Pages 也最好这样：它[每月流量大约 100 GB](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)，模型里还有一个文件超过 50 MB，推上去会警告。
- 听写用多线程能快三倍，需要网站给两个响应头。Cloudflare Pages 和 Netlify 会认 `dist/_headers`，不用管。GitHub Pages 不让设，网页会用 service worker 自己补上，第一次打开时会自动重开一下。

放到 GitHub Pages，不用 GitHub Actions：

```bash
npm run pages                  # 打包，存进本机的 gh-pages 分支，不带听写模型，不推送
git push origin gh-pages
```

第一次推完，到仓库的 Settings → Pages，来源选「Deploy from a branch」，分支选 `gh-pages`，文件夹选 `/ (root)`。以后改了东西，再跑一遍这两行就行。放在 `/仓库名/` 这样的子路径下也能用，不用改设置。

## 加一套题

1. 在 `content/repeat.json` 或 `content/interview.json` 里照样子加一段。**不要抄真题、官方样题或教辅书**，写自己的。
2. 图标从 [Phosphor](https://phosphoricons.com/) 里挑名字，跑 `node tools/icons.mjs`。
3. 合成配音（要有 [ffmpeg](https://ffmpeg.org/)）：`cd tools/voice && npm install && node gen.mjs repeat/你的套名`。
4. 让听写模型听一遍配音，看和题目对不对得上：`node tools/check-voice.ts repeat/你的套名`。自己也从头听一遍，它听不出语气怪不怪，也听不出 bow、close 这种一个写法两个读音的词念错了。念错的，在那一句里加一项 `say`，写成读音对的样子（bough、cloze），只用来念。

## 代码在哪

| 地方 | 是什么 |
|---|---|
| `src/core/` | 怎么比对、怎么估分、停顿怎么对到词缝里。不碰浏览器，都有单元测试 |
| `src/asr/` | 听写，在单独的线程里跑 |
| `src/audio/` | 放题、提示音、录音 |
| `src/screens/`、`src/ui/` | 界面 |
| `src/offline/` | 断网也能用 |
| `content/`、`public/audio/` | 题目和配音 |
| `tools/` | 下模型、合成配音、评测 |

## 授权

代码用 [MIT](LICENSE)，题目和配音用 [CC BY 4.0](content/LICENSE.md)。用到的别人的东西见 [THIRD_PARTY.md](THIRD_PARTY.md)。

TOEFL®、TOEFL iBT® 和「托福」是 ETS 的注册商标。这个项目和 ETS 没有关系，没有得到 ETS 的认可或批准。

TOEFL and TOEFL iBT are registered trademarks of ETS. This product is not endorsed or approved by ETS.
