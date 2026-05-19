# Deploy trên máy private — chỉ một tình huống

---

## Đã có sẵn image: `pgvector`, `redis`, `node` alpine, `python:3.13-slim` — chỉ cần start

Dockerfile dùng đúng các tag: **`node:22.14.0-alpine`**, **`python:3.13-slim`**; compose dùng **`pgvector/pgvector:pg16`**, **`redis:7-alpine`**. Image trên máy phải **trùng tên tag** (hoặc `docker tag` cho khớp).

1. **cd** vào thư mục gốc project (sau khi giải nén zip — có `backend/`, `frontend/`, `docker-compose.prod.yml`).
2. Tạo **`.env`**: `cp .env.example .env` rồi sửa `POSTGRES_*`, `DATABASE_URL` (host **`db`**), `SECRET_KEY`, … (chi tiết giống **mục 5** trong phần offline bên dưới).
3. Build image app + chạy stack:
   ```bash
   docker compose -f docker-compose.prod.yml build
   docker compose -f docker-compose.prod.yml up -d
   ```
4. Mở **`http://localhost/`** — docs: **`http://localhost/api/docs`**.

**Lưu ý:** Bước `build` chạy `npm ci` và `pip install` trong Dockerfile; lần đầu thường **cần có mạng** để tải package npm/pypi trừ khi máy đã có cache sẵn. Nếu **hoàn toàn không mạng**, dùng cách **`docker load`** image app đã build sẵn + **`docker-compose.registry.yml`** (phần dưới).

---

## Tình huống zip source + offline — nhận file `.tar` image

**Tình huống:** Bạn **T** nhận **file zip source** của project, giải nén trên máy **private** (không kết nối Internet để tải Docker image).

**Điều kiện bắt buộc:** Người gửi source phải đưa **kèm một file** `test-insight-docker-images.tar` (đã export sẵn trên máy có Docker và có mạng). **Chỉ có zip source không đủ** để chạy offline — Docker cần image có sẵn trong máy.

---

## Việc bạn T làm — theo đúng thứ tự

### 1. Cài Docker

Máy phải có **Docker Desktop** (Windows/macOS) hoặc **Docker Engine** + plugin **Compose** (Linux). Cài xong mở terminal, kiểm tra:

```bash
docker version
docker compose version
```

### 2. Giải nén zip

Giải nén vào một thư mục, ví dụ:

- Windows: `C:\test-insight`
- Linux/macOS: `/opt/test-insight`

Vào **thư mục gốc** của project — trong đó phải thấy các file/folder như `backend/`, `frontend/`, `docker-compose.registry.yml`, `.env.example`.

### 3. Copy file image vào cùng máy

Copy file **`test-insight-docker-images.tar`** (do người gửi đưa) vào máy của bạn — có thể đặt **cạnh** thư mục project hoặc **bên trong** thư mục project.

### 4. Load image vào Docker

Trong terminal, **cd** vào chỗ đặt file `.tar`, chạy:

```bash
docker load -i test-insight-docker-images.tar
```

Đợi xong, không báo lỗi là được.

### 5. Tạo file cấu hình `.env`

Trong **thư mục gốc project** (nơi có `docker-compose.registry.yml`):

```bash
cp .env.example .env
```

Mở file **`.env`** bằng editor, sửa cho khớp:

| Trường | Ghi chú |
|--------|---------|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Đặt mật khẩu mạnh, nhớ kỹ |
| `DATABASE_URL` | `postgresql://USER:PASSWORD@db:5432/DBNAME` — **USER / PASSWORD / DB** trùng với 3 dòng Postgres phía trên, chữ **`db`** là hostname **bắt buộc** |
| `SECRET_KEY` | Chuỗi ngẫu nhiên dài (không để mặc định) |
| `ENVIRONMENT` | Đặt `production` nếu dùng thật |
| `OPENAI_API_KEY` | Chỉ khi cần tính năng AI |

### 6. Báo Docker dùng đúng tên image đã load

Tag image đã thỏa thuận với người gửi (ví dụ `test-insight-api:1.0.0`). Trong terminal **cùng session** trước khi chạy compose:

**Windows PowerShell:**

```powershell
$env:TEST_INSIGHT_API_IMAGE="test-insight-api:1.0.0"
```

**Windows CMD:**

```cmd
set TEST_INSIGHT_API_IMAGE=test-insight-api:1.0.0
```

**Linux / macOS:**

```bash
export TEST_INSIGHT_API_IMAGE=test-insight-api:1.0.0
```

*(Đổi `1.0.0` đúng với tag người gửi đã build và ghi trong file hướng dẫn đi kèm.)*

Nếu cổng **80** trên máy bạn đã bị chiếm:

```bash
export HTTP_PORT=8080
```
(PowerShell: `$env:HTTP_PORT="8080"`)

### 7. Khởi động hệ thống

Vẫn trong **thư mục gốc project**:

```bash
docker compose -f docker-compose.registry.yml up -d
```

Không chạy `docker pull`.

### 8. Mở trình duyệt

- Nếu không đổi port: **`http://localhost/`**
- Nếu đặt `HTTP_PORT=8080`: **`http://localhost:8080/`**

Trang API tài liệu: thêm **`/api/docs`** (ví dụ `http://localhost/api/docs`).

### 9. Nếu có lỗi

```bash
docker compose -f docker-compose.registry.yml logs api
```

Nếu log báo lỗi migration database, chạy một lần:

```bash
docker compose -f docker-compose.registry.yml exec api alembic upgrade head
```

---

## Người gửi zip — làm trước khi đưa cho bạn T (máy có mạng + Docker)

Trong thư mục đã clone đủ source (có `frontend/`, `backend/`):

```bash
docker pull pgvector/pgvector:pg16
docker pull redis:7-alpine
docker build -f backend/Dockerfile --target production -t test-insight-api:1.0.0 .
docker save \
  test-insight-api:1.0.0 \
  pgvector/pgvector:pg16 \
  redis:7-alpine \
  -o test-insight-docker-images.tar
```

Sau đó:

1. Zip **toàn bộ source** (project).
2. Gửi kèm **`test-insight-docker-images.tar`**.
3. Nhắn bạn T: tag image là **`test-insight-api:1.0.0`** (đổi số version nếu bạn đã đổi khi build).
