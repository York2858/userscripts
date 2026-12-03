# userscripts

自用油猴脚本，托管在 Gitee，供 Tampermonkey / Violentmonkey 自动检查更新。

| 脚本 | 安装 / 更新地址 |
| --- | --- |
| 番号搜索与纸鸢批量磁力 | https://gitee.com/lijiaxin2858/userscripts/raw/master/JAV-Kiteyuan-Batch.user.js |
| RYM 榜单工具包 | https://gitee.com/lijiaxin2858/userscripts/raw/master/RYM-Charts-Toolkit.user.js |
| 98T-Helper（Via Mobile） | https://gitee.com/lijiaxin2858/userscripts/raw/master/98T-Helper-Via-Mobile.user.js |

## 更新流程

1. 修改本地脚本，并递增 `// @version`（例如 `1.5.7` → `1.5.8`）。
2. 提交并推送：

   ```bash
   git add -A
   git commit -m "update: xxx"
   git push
   ```

3. 浏览器里的脚本管理器会在下次检查时（默认每天）读取 `@updateURL` 并提示更新。

脚本头部已写入：

```
// @updateURL    https://gitee.com/lijiaxin2858/userscripts/raw/master/<文件名>.user.js
// @downloadURL  https://gitee.com/lijiaxin2858/userscripts/raw/master/<文件名>.user.js
```
