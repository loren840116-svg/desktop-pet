# 桌面寵物 coco & lolo 🐶

住在電腦桌面底部的兩隻線條小狗，支援 Mac 和 Windows。

- **coco**：白色、戴蝴蝶結
- **lolo**：金色、戴鈴鐺項圈

## 下載安裝

到 [Releases](https://github.com/loren840116-svg/desktop-pet/releases/latest) 下載對應的壓縮檔：

| 電腦 | 檔案 |
|---|---|
| Windows | `DesktopPet-Windows.zip` |
| Mac（M1 以後） | `DesktopPet-Mac-AppleSilicon.zip` |
| Mac（Intel） | `DesktopPet-Mac-Intel.zip` |

**Windows**：解壓縮後，點兩下資料夾裡的 `DesktopPet.exe`。如果跳出藍色警告，按「其他資訊」→「仍要執行」。

**Mac**：解壓縮後，對 `DesktopPet` 按右鍵 →「打開」。如果出現「已損毀」，打開「終端機」貼上這行（可以把 App 拖進視窗帶入路徑）：

```
xattr -cr DesktopPet.app && codesign --force --deep -s - DesktopPet.app
```

## 怎麼玩

- 點牠：開心
- 在頭、下巴、肚子來回滑：摸摸（摸肚子會翻肚）
- 按住拖曳：抱起來
- 右鍵：選單（餵罐頭、丟球、洗澡、跟著滑鼠、換狗狗）
- 便便和尿尿點一下就清掉，不清牠會不開心
- 洗澡：用海綿刷 → 點一下放水沖 → 牠甩水、爬出澡盆 → 用毛巾擦乾
- 系統匣（Mac 是選單列）的狗狗圖示：版本、檢查更新、開機自動啟動

## 自動更新

App 每次打開、以及開著時每 30 分鐘，會檢查這個 repo 裡的 `web/manifest.json`。
版本號變大，就把新的遊戲檔案下載到自己的快取，每個檔案都會比對 sha256，全部正確才換上，換的時機會避開洗澡或被抱著的時候。
沒網路的時候就用上次下載的版本。存檔不受影響。

只有 `web/` 裡的東西會自動更新；`app/` 的程式（視窗、系統匣）改了需要重新安裝，這種情況系統匣會出現「有新版 App」。

### 發布新版（開發者）

```
# 改完 web/ 裡的東西後
node tools/manifest.mjs        # 版本號 +1，重算每個檔案的 sha256
git add -A && git commit -m "..." && git push
```

推上 `main` 之後幾分鐘內，大家的 App 就會更新（GitHub 的快取最多約 5 分鐘）。

### 重新打包安裝檔

```
bash tools/build.sh            # 產生 dist/ 裡的三個壓縮檔
```

## 檔案結構

```
web/     遊戲本體（HTML/CSS/JS + 圖片），會自動更新
app/     Electron 外殼：透明置頂視窗、系統匣、自動更新（updater.js）
tools/   manifest 產生器、打包腳本、Windows 圖示工具
```

角色圖為原創；走路動畫為 12 格手繪，依實際移動距離換格（每循環前進 W/2）。
