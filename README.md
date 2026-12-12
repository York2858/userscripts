# userscripts

自用油猴脚本，同时托管在 Gitee 和 GitHub。安装与自动更新走 GitHub Pages（返回 `application/javascript`，Via / Tampermonkey 会直接弹安装框）。

| 脚本 | 安装 / 更新地址 |
| --- | --- |
| 番号搜索与纸鸢批量磁力 | https://york2858.github.io/userscripts/JAV-Kiteyuan-Batch.user.js |
| RYM 榜单工具包 | https://york2858.github.io/userscripts/RYM-Charts-Toolkit.user.js |
| 98T-Helper（Via Mobile） | https://york2858.github.io/userscripts/98T-Helper-Via-Mobile.user.js |

仓库：

- Gitee：https://gitee.com/lijiaxin2858/userscripts
- GitHub：https://github.com/York2858/userscripts

## 用 Reex 搜索

从脚本 1.2.0 起，在 JavTrailers 或 SupJav 勾选后点「Reex 搜索」，也可以从 JavTrailers 单条菜单或纸鸢批量面板打开。原有纸鸢搜索仍可单独使用。

需安装支持 `reexlite://search` 的 Android 版 Reex。脚本一次发送去重后的番号，每批最多 100 个。单项预填搜索框，多项进入批量页，在 Reex 选源并开始。Reex 直接请求所选站点，独立于纸鸢的引擎设置，不会自动添加下载任务。

## 更新流程

1. 修改脚本，并递增 `// @version`（例如 `1.6.0` → `1.6.1`）。
2. 提交并推送。`origin` 已配置为同时推 Gitee 和 GitHub：

   ```bash
   git add -A
   git commit -m "update: xxx"
   git push
   ```

3. GitHub Pages 会自动构建，约 1 分钟后新版本生效；手机上点链接或点「更新」即可拉到新版本。

脚本头部已写入：

```
// @updateURL    https://york2858.github.io/userscripts/<文件名>.user.js
// @downloadURL  https://york2858.github.io/userscripts/<文件名>.user.js
```

## 说明

- Gitee 的 raw 固定返回 `text/plain`，Via / 油猴不会弹安装框，所以安装地址用 GitHub Pages。
- jsDelivr 也可以访问（`https://cdn.jsdelivr.net/gh/York2858/userscripts@master/<文件名>`），但 `@master` 有最长 12 小时缓存，不适合频繁更新。
- Gitee 与 GitHub 内容保持一致，一次 `git push` 同时更新两边。
