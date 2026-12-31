<a href="https://lyrapower.github.io/bodymap/"><img src="docs/hero.zh.webp" width="100%" alt="哪里疼？三维人体转一圈，点一下左肩，视角一直走到肌肉和骨骼，最后变成给医生看的一页" /></a>

<p align="right">简体中文 · <a href="README.md">English</a></p>

<h1 align="center">哪里疼？指给它看。</h1>

<p align="center">
RELAE 是一个可以点的三维人体。在疼的地方点一下，直到肌肉和骨骼。<br/>
几周后见医生，递上一页，不用再努力回想。
</p>

<p align="center"><b><a href="https://lyrapower.github.io/bodymap/">▶ 在浏览器里打开</a></b> &nbsp;·&nbsp; 手机电脑都行 &nbsp;·&nbsp; 不用注册 &nbsp;·&nbsp; 记录不离开你的设备</p>

<p align="center">如果你会用到，或者认识会用到的人，点个 ⭐ 能让他们更容易找到。</p>

---

**怎样的不舒服都能记下来。没有问题，没有评判。**

<p align="center">
  <img src="docs/demo.zh.gif" width="300" alt="手机上：转动人体，点左肩，靠近，看到肌肉，打开给医生看的那一页" />
</p>

## 三步试一下

1. 点一下人体，再在皮肤、肌肉、骨之间切换。
2. 选一个像什么（发紧、刺痛、发麻……）和强度。细节可以以后再补。
3. 打开「更多」，导出给医生看的一页。试完可以在「历史」里删掉这条记录。

## 它能做什么

- **在三维人体上标记**：418 个有名字的部位，分左右；皮肤、肌肉、骨、深部；点状、片状、线状、放射。
- **记下是什么感觉**：用平常的词，加 0 到 10 的强度，什么时候开始，什么时候过去。
- **疼的时候只点一下**：细节以后再补。
- **身体和心情在同一条时间线上**：压力、心情、睡眠，都是可选的。
- **给医生看的一页**：从上次就诊到现在，按医生问诊的顺序排好，并列出已经查过什么。
- **该去看哪个科**：你问的时候，它列出两三个常见的起点，不替你判断。
- **断网也能打开**：第一次打开后，应用和人体模型都存在手机上。
- **都是你的**：没有账号，没有服务器，没有统计。随时可以导出备份。

这是记录，不是诊断。RELAE 不是医疗器械。如果现在的情况像是急症，请先打急救电话。

更习惯用纸？这里有一张[可以打印的疼痛日记](https://lyrapower.github.io/pain-diary/)。

## 已经在 Safari 里用了？

添加到主屏幕前，先在 **更多 → 导出备份** 保存 JSON 文件，历史记录不一定会自动带过去。打开主屏幕上的应用，检查 **历史**；如果缺了，用 **更多 → 导入备份**。

## 自己运行

```
git clone https://github.com/Lyrapower/bodymap
cd bodymap/app
npm ci
npm run dev            # 用手机打开：npm run dev -- --host
```

工作原理、数据格式、测试和人体模型的来源，见[英文说明](README.md#how-it-works)。

## 参与

欢迎提 issue 和 PR，中文也可以。请先看 [CONTRIBUTING.md](CONTRIBUTING.md)。有两条不能动：只记录，不评判；记录是一个个点，中间不补。

**你在用 RELAE，或者把人体模型用进了自己的项目？** [说说怎么用的](https://github.com/Lyrapower/bodymap/issues/new?template=using-it.yml)，不用了也可以说原因。表单是公开的，请别写自己的症状。

代码 [AGPL-3.0](LICENSE)，人体模型 CC BY-SA 4.0，见 [ATTRIBUTION.md](ATTRIBUTION.md)。
