# userscripts

自用油猴脚本，同时托管在 Gitee 和 GitHub。安装与自动更新走 jsDelivr（返回 `application/javascript`，Via / Tampermonkey 会直接弹安装框）。

| 脚本 | 安装 / 更新地址 |
| --- | --- |
| 番号搜索与纸鸢批量磁力 | https://cdn.jsdelivr.net/gh/York2858/userscripts@master/JAV-Kiteyuan-Batch.user.js |
| RYM 榜单工具包 | https://cdn.jsdelivr.net/gh/York2858/userscripts@master/RYM-Charts-Toolkit.user.js |
| 98T-Helper（Via Mobile） | https://cdn.jsdelivr.net/gh/York2858/userscripts@master/98T-Helper-Via-Mobile.user.js |

仓库：

- Gitee：https://gitee.com/lijiaxin2858/userscripts
- GitHub：https://github.com/York2858/userscripts

## 更新流程

1. 修改脚本，并递增 `// @version`（例如 `1.6.0` → `1.6.1`）。
2. 提交并推送。`origin` 已配置为同时推 Gitee 和 GitHub：

   ```bash
   git add -A
   git commit -m "update: xxx"
   git push
   ```

3. 刷新 jsDelivr 缓存（不刷新的话最长要等 12 小时）：

   ```bash
   curl https://purge.jsdelivr.net/gh/York2858/userscripts@master/JAV-Kiteyuan-Batch.user.js
   curl https://purge.jsdelivr.net/gh/York2858/userscripts@master/RYM-Charts-Toolkit.user.js
   curl https://purge.jsdelivr.net/gh/York2858/userscripts@master/98T-Helper-Via-Mobile.user.js
   ```

脚本头部已写入：

```
// @updateURL    https://cdn.jsdelivr.net/gh/York2858/userscripts@master/<文件名>.user.js
// @downloadURL  https://cdn.jsdelivr.net/gh/York2858/userscripts@master/<文件名>.user.js
```

## 说明

- Gitee 的 raw 固定返回 `text/plain`，Via / 油猴不会弹安装框，所以安装地址用 jsDelivr。
- Gitee 与 GitHub 内容保持一致，一次 `git push` 同时更新两边。
