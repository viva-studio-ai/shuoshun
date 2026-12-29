# 用到的别人的东西

打包时，下面前两张表里的授权原文和版权声明会一起收进 `dist/licenses.txt`，跟着网页走，在网页的「设置」里能打开。新加了依赖、又找不到它的授权原文，就不让打包。上游的包里没带原文的几样，原文从它们的官方仓库取来，放在 [`licenses/`](licenses/)。

## 打包进网页的

| 名字 | 用来做什么 | 授权 |
|---|---|---|
| [React](https://github.com/facebook/react) | 界面 | MIT |
| [Transformers.js](https://github.com/huggingface/transformers.js) | 在浏览器里跑听写模型 | Apache-2.0 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | 同上，底层计算 | MIT，它自己用到的别人的东西见 [`licenses/onnxruntime-notices.txt`](licenses/onnxruntime-notices.txt) |
| [Phosphor Icons](https://github.com/phosphor-icons/core) | 图标，存在 `src/ui/icons.json` | MIT |
| [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) | 英文字体 | OFL-1.1 |

## 第一次用时下载的模型

| 名字 | 用来做什么 | 授权 |
|---|---|---|
| [whisper-base.en](https://huggingface.co/openai/whisper-base.en)、[whisper-tiny.en](https://huggingface.co/openai/whisper-tiny.en)，用的是 [onnx-community 转好的版本](https://huggingface.co/onnx-community/whisper-base.en_timestamped) | 听写 | [OpenAI 的仓库](https://github.com/openai/whisper)写明代码和模型都是 MIT，Hugging Face 上原版标的是 Apache-2.0，都允许再分发。转好的版本自己的页面没有写授权，只写了是从原版转来的 |
| [Silero VAD](https://github.com/snakers4/silero-vad)，用的是 [onnx-community 转好的版本](https://huggingface.co/onnx-community/silero-vad) | 找哪里有人声、哪里停了 | MIT |

## 做的时候用到，不在网页里

| 名字 | 用来做什么 | 授权 |
|---|---|---|
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)（用的是[会报每个音多长的那一版](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped)）、[kokoro-js](https://github.com/hexgrad/kokoro) | 合成配音，用了 8 种自带的声音，没有克隆谁的声音 | Apache-2.0 |
| [speechocean762](https://www.openslr.org/101/) | 量准不准。只在评测时下载，仓库里不带 | CC BY 4.0 |

speechocean762 的出处：Junbo Zhang 等，*speechocean762: An Open-Source Non-native English Speech Corpus For Pronunciation Assessment*，Interspeech 2021。
