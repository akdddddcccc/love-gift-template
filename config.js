/**
 * Little Gift — 修改这个文件，就能做一份个人版礼物。
 * 默认是完全通用的展示内容，不含任何真实人物或私人素材。
 * 准备公开仓库时请保留示例内容；给特定的人定制时请另存私人副本。
 */
export const giftConfig = {
  demo: true,
  siteTitle: "Little Gift · 给你的一点浪漫",
  recipient: "亲爱的你",
  sender: "一直惦记你的人",
  occasion: "HAPPY BIRTHDAY",
  date: "为每一个值得庆祝的今天",
  titleLines: ["给你一份", "小小的浪漫"],
  intro: "今天的快乐值得被好好收藏。这里有一封信、几张小贴纸，还有藏起来的一点惊喜。",
  theme: {
    paper: "#fff5ed",
    accent: "#d82a66",
    accentDark: "#a91247",
    ink: "#38222e",
    pink: "#ffc9dc",
  },
  media: {
    poster: "./assets/poster.svg", // 可以换成自己的海报 / 插画
    posterAlt: "原创示例插画：粉色爱心与礼物信封",
    video: "", // 可选，例如 ./assets/personal/gift.mp4；确保文件存在
    autoplay: true,
  },
  momentsTitle: "把喜欢留在日常里",
  moments: [
    { icon: "✿", label: "一件小事", title: "那些小小的开心", text: "把一杯喜欢的饮料、一句日常问候，或者一次散步的好心情写在这里。" },
    { icon: "✧", label: "一个愿望", title: "愿你一直漂亮地生活", text: "愿你做喜欢的事，有自己的节奏，也能安心地被爱。" },
    { icon: "♡", label: "一份心意", title: "值得被认真对待的今天", text: "不需要盛大的理由，把认真准备的这一页送给你。" },
  ],
  stickers: [
    { title: "爱心收好", src: "./assets/stickers/heart.svg", shade: "#ffe3ec" },
    { title: "送你一朵花", src: "./assets/stickers/flower.svg", shade: "#fff1c6" },
    { title: "今天要快乐", src: "./assets/stickers/cake.svg", shade: "#fce7dd" },
    { title: "好运满满", src: "./assets/stickers/star.svg", shade: "#f0e5ff" },
    { title: "小礼物给你", src: "./assets/stickers/gift.svg", shade: "#e3f3e7" },
    { title: "晚安好梦", src: "./assets/stickers/moon.svg", shade: "#e4ecff" },
  ],
  letterTitleLines: ["想说的话，", "都藏在这里"],
  // 以下为示例句子。换成自己的真实祝福，不必保留这些文字。
  letterParagraphs: [
    "今天想认真送你一份小小的心意。希望打开这一页的时候，你会有一点意外，也有一点开心。",
    "愿你被温柔地对待，能够自由地做自己喜欢的事。在每个平常的日子里，也记得给自己留一点浪漫。",
    "这份礼物没有有效期。什么时候想起来，就什么时候来看看。",
  ],
  finale: "愿你今天，也特别快乐。",
  finaleText: "把这束好运带在身边，今天和以后的每一天。",
  secret: "被喜欢的事物包围，是我送你的愿望。",
  // 分享时默认使用当前站点地址；自定义公开部署后也可填写完整网址。
  shareUrl: "",
};
