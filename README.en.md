# 说顺 (Shuoshun)

Hear a sentence, say it back, and see right away what you dropped and where you got stuck.

A speaking practice app for the two task types in the Speaking section of the 2026 TOEFL iBT® test: **Listen and Repeat** and **Take an Interview** (four questions, 45 seconds each, no preparation time). It runs in the browser on a phone, tablet or computer. No sign-up, and your recordings never leave your device.

**Try it: <https://viva-studio-ai.github.io/shuoshun/>**

Before you start: **the scores are estimates, not official ones; it cannot judge pronunciation; and it sometimes mishears.** This product is not endorsed or approved by ETS.

The interface is in Chinese, because it is made for Chinese speakers learning English. [中文说明](README.md) has more detail.

![Result for one sentence: dropped words are struck through and pauses are marked with their length](docs/img/sentence.png)

## What it tells you

- **Listen and Repeat:** which words you dropped, changed, or said with the wrong ending (missing -s or -ed), and between which two words you paused and for how long. Each sentence gets an estimated 0–5 score based on [ETS's published rubric](https://www.ets.org/content/dam/ets-org/pdfs/toefl/speaking-rubrics.pdf).
- **Interview:** how long you spoke, words per minute, your longest run without a pause, and every pause over one second. It does not judge content or grammar, but one tap copies the transcript so you can paste it into a chatbot of your choice.

There are 12 repeat sets (84 sentences) and 12 interviews (48 questions). All were written for this project. None come from real or official sample tests. Only the opening line of each set ("You are learning to…", "You have agreed to take part in…") follows the official style.

## What it can't do

- It does not judge pronunciation or intonation.
- The score is an estimate, not an official one. ETS has not published how raw scores convert to the 1–6 scale, so the app doesn't convert them.
- It makes mistakes. We tested it on 247 recordings of 71 Chinese learners from [speechocean762](https://www.openslr.org/101/) that were not used for tuning. For fluent readers, none of the 834 words that experts rated as well read were marked wrong. For average readers, 2.4% were. In sentences that experts rated 6 or higher out of 10, it caught 97% of simulated dropped words. Weaker readings were not tested for this. See [docs/accuracy.md](docs/accuracy.md) (in Chinese) for the method and its limits.

## Privacy

Speech recognition (Whisper base.en) runs in your browser. Recordings and results stay in browser storage on your device. There are no accounts and no analytics, and nothing you record or score is sent anywhere. Two things are downloaded: the app itself with its audio (a little over 20 MB), and the speech model, once, 82 MB (46 MB for the light version). The model comes from the site hosting the app if it is there, otherwise from [ModelScope](https://www.modelscope.cn/) or [Hugging Face](https://huggingface.co/). After that it works offline.

## Run it

Needs [Node.js](https://nodejs.org/) 22.18 or later.

```bash
npm install
npm run models     # download the speech model
npm run build
npm start          # http://localhost:5210
```

To host it, put `dist/` on any static host with HTTPS. To keep the speech model off your own site, delete `public/models/` before building, and the app will fetch it from ModelScope or Hugging Face. On Cloudflare Pages you have to do this, because [files there can't be larger than 25 MiB](https://developers.cloudflare.com/pages/platform/limits/). Multi-threaded recognition is about three times faster and needs cross-origin isolation headers. `dist/_headers` covers Cloudflare Pages and Netlify. On GitHub Pages, the app's service worker adds them.

To publish on GitHub Pages without GitHub Actions, run `npm run pages`. It builds the site and commits it, without the speech model, to your local `gh-pages` branch. Then run `git push origin gh-pages` and pick that branch under Settings → Pages. It works from a subpath such as `/shuoshun/`.

## License

Code: [MIT](LICENSE). Questions and audio: [CC BY 4.0](content/LICENSE.md). Third-party components: [THIRD_PARTY.md](THIRD_PARTY.md).

TOEFL and TOEFL iBT are registered trademarks of ETS. This product is not endorsed or approved by ETS, and has no affiliation with it.
