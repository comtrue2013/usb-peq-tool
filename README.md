# ComTrue USB PEQ Tool

[開啟 PEQ Tool](https://comtrue2013.github.io/usb-peq-tool/)

使用桌面版 Chrome 或 Edge 開啟網頁，或下載專案後直接開啟 index.html。離線可調整 15 個頻段、檢視頻率響應、載入 .txt 或 .json 設定、儲存 .txt 設定及輸出 PEQTable.h。

## 連接裝置

1. 按「連接 USB」，選擇相容的 ComTrue HID 裝置。請先停止其他暫存器工具。
2. 2FC6:7035 會自動讀取播放時脈。停止播放時可能保留上次的取樣率，可手動選擇。
3. 確認取樣率與模式，降低播放音量後再按「寫入裝置」。寫入會覆蓋目前的 PEQ 係數，請勿中途拔除裝置。

本工具使用 WebHID。僅在確認韌體的暫存器配置相容時才變更 VID 和 PID。
