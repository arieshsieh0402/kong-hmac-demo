# Kong HMAC 認證 Demo 專案

## 專案簡介

本專案示範如何使用 **Kong API Gateway（DB-less 模式）** 搭配 **HMAC-SHA256 認證**來保護後端 API。

主要功能包含：

- 以 Docker Compose 一鍵啟動整個環境
- Kong 使用 DB-less 模式，所有設定透過 `kong.yml` 靜態宣告，不需資料庫
- 後端為 Node.js / Express，提供一個簡單的 `GET /api/hello` 端點
- Kong 的 `hmac-auth` 外掛負責驗證每個請求的 HMAC-SHA256 簽章
- Postman Collection 附帶 Pre-request Script，自動產生合法的 `Authorization` 標頭

---

## 架構說明

```
┌─────────────┐        ┌──────────────────────────────┐        ┌─────────────────────┐
│   Postman   │──HTTP──▶  Kong API Gateway (port 8000)  │──HTTP──▶  Node.js Backend   │
│  (Client)   │        │  hmac-auth plugin 驗證簽章     │        │  (port 3000)        │
└─────────────┘        └──────────────────────────────┘        └─────────────────────┘
                                    │
                          讀取靜態設定檔
                                    │
                          ┌─────────────────┐
                          │  kong/kong.yml  │
                          │  (DB-less 模式)  │
                          └─────────────────┘
```

**資料流說明：**

1. Postman 的 Pre-request Script 自動計算 HMAC-SHA256 簽章，並加入 `Date` 與 `Authorization` 標頭
2. 請求送至 Kong（`localhost:8000`）
3. Kong 的 `hmac-auth` 外掛驗證簽章是否合法、時間戳記是否在允許的誤差範圍內（300 秒）
4. 驗證通過後，Kong 將請求轉發至後端 Node.js（`backend:3000`）
5. 後端回傳 JSON 回應，經由 Kong 傳回給 Postman

---

## 快速開始

### 前置需求

- [Docker](https://www.docker.com/) 與 [Docker Compose](https://docs.docker.com/compose/)
- [Postman](https://www.postman.com/)（用於發送測試請求）

### 啟動步驟

**1. 複製或下載專案**

```bash
git clone <your-repo-url> kong-hmac-demo
cd kong-hmac-demo
```

**2. 啟動所有服務**

```bash
docker-compose up -d
```

啟動後會有兩個容器運行：

- `kong-hmac-backend`：Node.js 後端，監聽 port 3000
- `kong-hmac-kong`：Kong Gateway，監聽 port 8000（Proxy）與 8001（Admin API）

**3. 確認服務正常運行**

```bash
# 查看容器狀態
docker-compose ps

# 檢查 Kong 是否就緒（應回傳 200）
curl -s -o /dev/null -w "%{http_code}" http://localhost:8001/status
```

**4. 匯入 Postman Collection**

請參考下方「Postman 使用說明」章節。

**5. 在 Postman 發送請求**

選擇 `GET Hello API` 請求後直接點擊 **Send**，Pre-request Script 會自動處理認證。

---

## HMAC 認證說明

### 什麼是 HMAC-SHA256？

HMAC（Hash-based Message Authentication Code）是一種使用密鑰（Secret Key）搭配雜湊函數（本專案使用 SHA-256）來產生訊息驗證碼的機制。

用途：確保請求來自持有合法密鑰的客戶端，並防止訊息在傳輸過程中被篡改。

### 本專案的簽章流程

**步驟一：取得當前時間（HTTP-date 格式）**

```
Sun, 08 Mar 2026 10:00:00 GMT
```

**步驟二：建立 Signing String**

只簽署 `date` 標頭，簽章字串格式如下：

```
date: Sun, 08 Mar 2026 10:00:00 GMT
```

**步驟三：計算 HMAC-SHA256**

使用密鑰（`demo-secret-key-12345`）對 Signing String 進行 HMAC-SHA256 運算，並將結果 Base64 編碼。

**步驟四：建立 Authorization 標頭**

```
hmac username="demo-user", algorithm="hmac-sha256", headers="date", signature="<base64_signature>"
```

### Kong 的驗證邏輯

Kong 收到請求後會：

1. 從 `Authorization` 標頭解析出 `username`、`algorithm`、`headers`、`signature`
2. 根據 `username` 從設定中取得對應的 `secret`
3. 用相同的方式重新計算簽章
4. 比對計算結果與請求中的簽章是否一致
5. 檢查 `Date` 標頭的時間戳記與伺服器時間的差距是否在 `clock_skew`（300 秒）內

---

## Kong 設定說明

### kong.yml 結構

```yaml
_format_version: "3.0"

services:
  - name: demo-service          # 後端服務名稱
    url: http://backend:3000    # 後端服務地址（Docker 網路內部）
    routes:
      - name: demo-route
        paths:
          - /api                # 匹配所有以 /api 開頭的路徑
        strip_path: false       # 不剔除路徑前綴，完整轉發
    plugins:
      - name: hmac-auth         # 啟用 HMAC 認證外掛
        config:
          algorithms:
            - hmac-sha256       # 允許的演算法
          enforce_headers:
            - date              # 必須納入簽章的標頭
          clock_skew: 300       # 允許的時間誤差（秒）

consumers:
  - username: demo-user         # 呼叫者帳號
    hmacauth_credentials:
      - username: demo-user     # HMAC 認證帳號
        secret: demo-secret-key-12345  # 對應的密鑰
```

### 重要設定說明

| 設定項目 | 值 | 說明 |
|---|---|---|
| `KONG_DATABASE` | `off` | DB-less 模式，不需要資料庫 |
| `KONG_DECLARATIVE_CONFIG` | `/etc/kong/kong.yml` | 靜態設定檔路徑 |
| `algorithms` | `hmac-sha256` | 只接受 HMAC-SHA256 演算法 |
| `headers` | `date` | 簽章必須涵蓋 Date 標頭 |
| `clock_skew` | `300` | 允許客戶端與伺服器最多 5 分鐘時差 |
| Consumer `secret` | `demo-secret-key-12345` | 簽章使用的密鑰 |

### 關於 Secret 的實務說明

本專案為示範用途，Consumer 的 `secret` 直接寫死在 `kong.yml` 中。**實務上不會這樣做**，常見的處理方式有以下幾種：

- **環境變數注入**：Kong DB-less 模式支援在 `kong.yml` 中使用 `${ENV_VAR}` 語法，secret 改由環境變數（`.env`、K8s Secret 等）在執行期注入，設定檔本身不含任何敏感值。
- **Kong Admin API**：若使用 DB 模式（搭配 PostgreSQL），Consumer 與 credential 透過 Admin API 在執行期建立，secret 只存在資料庫，完全不出現在設定檔或版本控制中。
- **Secret Manager 整合**：企業環境通常整合 HashiCorp Vault 或雲端 Secret Manager（AWS Secrets Manager、GCP Secret Manager），Kong 在啟動時動態取得 secret 值。

---

## Postman 使用說明

### 匯入 Collection

1. 開啟 Postman
2. 點擊左上角 **Import** 按鈕
3. 選擇 **File** 分頁
4. 上傳 `postman/kong-hmac-demo.postman_collection.json`
5. 點擊 **Import** 完成匯入

### Collection 變數

| 變數名稱 | 預設值 | 說明 |
|---|---|---|
| `kong_url` | `http://localhost:8000` | Kong Proxy 的地址 |
| `hmac_username` | `demo-user` | HMAC 認證使用的帳號 |
| `hmac_secret` | `demo-secret-key-12345` | 用於計算簽章的密鑰 |

如需修改這些變數，請在 Postman 中選擇該 Collection，進入 **Variables** 分頁進行編輯。

### Pre-request Script 說明

每次發送請求前，Postman 會自動執行以下邏輯：

```javascript
// 從 Collection 變數取得帳號與密鑰
const username = pm.collectionVariables.get('hmac_username');
const secret = pm.collectionVariables.get('hmac_secret');

// 取得當前時間（HTTP-date 格式）
const date = new Date().toUTCString();

// 建立簽章字串（只涵蓋 date 標頭）
const signingString = `date: ${date}`;

// 使用 CryptoJS 計算 HMAC-SHA256 並 Base64 編碼
const signature = CryptoJS.HmacSHA256(signingString, secret);
const signatureBase64 = CryptoJS.enc.Base64.stringify(signature);

// 組合 Authorization 標頭
const authHeader = `hmac username="${username}", algorithm="hmac-sha256", headers="date", signature="${signatureBase64}"`;

// 將標頭加入請求
pm.request.headers.add({ key: 'Date', value: date });
pm.request.headers.add({ key: 'Authorization', value: authHeader });
```

`CryptoJS` 是 Postman 內建的加密函式庫，不需要額外安裝。

---

## 驗證測試

### 成功回應（HTTP 200）

當 HMAC 簽章正確時，Kong 會將請求轉發給後端，並回傳：

```json
{
  "message": "Hello from backend!",
  "timestamp": "2026-03-08T10:00:00.000Z",
  "method": "GET",
  "path": "/api/hello"
}
```

### 失敗情境

**缺少 Authorization 標頭（HTTP 401）**

```json
{
  "message": "Unauthorized"
}
```

**簽章錯誤（HTTP 401）**

```json
{
  "message": "HMAC signature cannot be verified"
}
```

**時間戳記超過允許範圍（HTTP 401）**

```json
{
  "message": "HMAC signature cannot be verified, a valid date or x-date header is required for HMAC Authentication"
}
```

### 手動測試（使用 curl）

如需用 curl 手動測試，需自行計算簽章（以下為範例腳本）：

```bash
DATE=$(LC_ALL=C date -u '+%a, %d %b %Y %H:%M:%S GMT')
SECRET="demo-secret-key-12345"
SIGNING_STRING="date: ${DATE}"
SIGNATURE=$(echo -n "${SIGNING_STRING}" | openssl dgst -sha256 -hmac "${SECRET}" -binary | base64)

curl -s http://localhost:8000/api/hello \
  -H "Date: ${DATE}" \
  -H "Authorization: hmac username=\"demo-user\", algorithm=\"hmac-sha256\", headers=\"date\", signature=\"${SIGNATURE}\""
```

## 如何停止並清除所有容器？

```bash
# 停止並移除容器
docker-compose down

# 同時移除相關 image（完全清除）
docker-compose down --rmi all
```

---

## Log 查詢（ELK）

本 demo 整合 Elasticsearch + Kibana 收集 Kong Gateway 的 request log。

### 架構

```
Kong (http-log plugin)
    │ HTTP POST JSON
    ▼
Elasticsearch (port 9200)
    │
    ▼
Kibana (port 5601)
```

Kong 的每個 request 會透過 `http-log` plugin 即時送出結構化 JSON，直接寫入 Elasticsearch 的 `kong-logs` index，最後在 Kibana 查詢。

### 初次設定 Kibana Index Pattern

第一次使用 Kibana 前需要建立 Index Pattern：

1. 開啟瀏覽器前往 `http://localhost:5601`
2. 左側選單點擊 **Management** → **Stack Management**
3. 點擊 **Index Patterns** → **Create index pattern**
4. Index pattern 輸入 `kong-logs-*`，點擊 **Next step**
5. Time field 選擇 `@timestamp`，點擊 **Create index pattern**

### 查詢 Log

1. 左側選單點擊 **Discover**
2. 選擇剛建立的 `kong-logs-*` index pattern
3. 調整右上角的時間範圍（例如 **Last 15 minutes**）
4. 每筆 log 包含以下主要欄位：

| 欄位 | 說明 |
|---|---|
| `request.method` | HTTP 方法（GET、POST 等） |
| `request.uri` | 請求路徑 |
| `request.headers.x-consumer-username` | 通過認證的 Consumer 名稱 |
| `response.status` | 後端回應的 HTTP status code |
| `upstream_status` | 後端實際回傳的 status |
| `latencies.request` | 整體請求延遲（ms） |
| `latencies.kong` | Kong 處理時間（ms） |
| `latencies.proxy` | 後端回應時間（ms） |
| `started_at` | 請求開始時間（Unix timestamp ms） |
| `service.name` | Kong Service 名稱 |
| `route.name` | Kong Route 名稱 |

### Log 範例（Kong http-log 格式）

```json
{
  "request": {
    "method": "GET",
    "uri": "/api/hello",
    "url": "http://localhost:8000/api/hello",
    "headers": {
      "x-consumer-username": "demo-user",
      "authorization": "REDACTED"
    }
  },
  "response": {
    "status": 200
  },
  "latencies": {
    "request": 5,
    "kong": 2,
    "proxy": 3
  },
  "service": { "name": "demo-service" },
  "route": { "name": "demo-route" },
  "started_at": 1772950920634
}
```

> 注意：`authorization` header 的內容會被 Kong 自動遮蔽（顯示為 `REDACTED`），不會記錄實際的 HMAC 簽章。
